import test from 'node:test';
import assert from 'node:assert/strict';
import { PDFParse } from 'pdf-parse';
import { emailQuotation } from '../src/services/quotationDeliveryService.js';
import { PLATFORM_OPERATIONS } from '../src/lib/platformCatalog.js';
import { sendEmail } from '../src/services/transactionalEmailService.js';
import { quotationIssuer } from '../src/services/quotationAgencyIssuer.js';
import { acceptQuotationBySlug } from '../src/services/quotationAcceptanceService.js';
import { servePublicQuotationFile } from '../src/services/quotationFileService.js';

const env = {
    AGENCY_NAME: 'Estudio Norte', QUOTATION_LEGAL_NAME: 'Estudio Norte & Arte S.A.S.',
    QUOTATION_NIT: '123456789-0', QUOTATION_FROM: 'propuestas@norte.example',
    APP_URL: 'https://oficina.norte.example/', SMTP_HOST: 'smtp.norte.example',
    SMTP_PORT: '587', SMTP_USER: 'smtp-user', SMTP_PASS: 'clave-ficticia'
};
const proposal = {
    id: 'q', consecutive: 8, emisor_type: 'BRAIN_STUDIO', status: 'ACTIVA', uuid_slug: 'slug-8',
    client_name: 'Ana Cliente', client_email: 'ana@cliente.example', client_company: 'El Taller',
    created_at: '2026-11-30', expires_at: '2026-12-15', terms_and_conditions: 'Las partes revisarán los entregables.',
    currency: 'COP', items: [{ name: 'Producción audiovisual', price: 1000, quantity: 1 }], subtotal: 1000,
    is_tax_exempt: true, tax_amount: 0, total_amount: 1000
};

function installEnv(t, values) {
    for (const [key, value] of Object.entries(values)) {
        const before = process.env[key];
        process.env[key] = value;
        t.after(() => { if (before === undefined) delete process.env[key]; else process.env[key] = before; });
    }
}

test('una agencia configurada entrega el PDF real con su emisor, correo, enlaces y transporte TLS', async t => {
    installEnv(t, { ...env, AGENCY_ACCENT_COLOR: '#5146C4' });
    let message;
    const send = mail => sendEmail(mail, {
        transporterFactory: config => {
            assert.equal(config.host, env.SMTP_HOST);
            assert.equal(config.port, 587);
            assert.equal(config.requireTLS, true);
            assert.deepEqual(config.auth, { user: env.SMTP_USER, pass: env.SMTP_PASS });
            return { sendMail: async value => { message = value; } };
        }
    });
    const files = async () => [{ id: 'video', name: 'Vídeo.mp4', size: 28 * 1024 * 1024 }];
    const result = await emailQuotation({}, proposal, { razonSocial: 'Brand accidentally passed by caller' }, {
        send, files, baseUrl: 'https://old.example'
    });
    assert.equal(result.sent, true);
    assert.equal(result.link, 'https://oficina.norte.example/cotizaciones/ver/slug-8');
    assert.equal(message.to, proposal.client_email);
    assert.deepEqual(message.from, { name: env.QUOTATION_LEGAL_NAME, address: env.QUOTATION_FROM });
    assert.equal(message.replyTo, env.QUOTATION_FROM);
    assert.equal('bcc' in message, false);
    assert.match(message.subject, /Estudio Norte & Arte S.A.S./);
    assert.match(message.html, /Estudio Norte &amp; Arte S.A.S./);
    assert.match(message.html, /bgcolor="#5146C4"/);
    assert.match(message.html, /https:\/\/oficina\.norte\.example\/api\/quotations\/public\/slug-8\/files\/video/);
    assert.equal(message.attachments.length, 1);
    const parser = new PDFParse({ data: message.attachments[0].content });
    try {
        const { text } = await parser.getText();
        assert.match(text, /Estudio Norte & Arte S.A.S./);
        assert.match(text, /NIT 123456789-0/);
        assert.match(text, /propuestas@norte.example/);
        assert.match(text, /revisarán los entregables/);
        assert.equal((await parser.getInfo()).info.Author, env.QUOTATION_LEGAL_NAME);
        assert.doesNotMatch([message.html, message.text, text].join('\n'), /brain\s?studio|villa|cartagena|whatsapp|old\.example|bancolombia|firma manuscrita|Brand accidentally/i);
    } finally { await parser.destroy(); }
});

test('las dependencias faltantes y datos importados se identifican antes de generar o enviar contenido', async () => {
    const cases = [
        [{ QUOTATION_LEGAL_NAME: '' }, {}, 'issuer-not-configured'],
        [{ QUOTATION_NIT: '' }, {}, 'issuer-not-configured'],
        [{ QUOTATION_FROM: 'agencia@example.org,tercero@example.net' }, {}, 'issuer-not-configured'],
        [{ QUOTATION_FROM: 'contacto@brainstudioagencia.com' }, {}, 'issuer-not-configured'],
        [{}, { emisor_type: 'FRANCISCO_VILLA' }, 'issuer-not-configured'],
        [{ APP_URL: 'http://agencia.example' }, {}, 'public-url-not-configured'],
        [{ APP_URL: 'https://name:password@agencia.example' }, {}, 'public-url-not-configured'],
        [{ APP_URL: 'https://labs.brainstudioagencia.com' }, {}, 'public-url-not-configured'],
        [{ SMTP_USER: '', GMAIL_SMTP_USER: 'otro@example.net' }, {}, 'smtp-not-configured'],
        [{ SMTP_PASS: '' }, {}, 'smtp-not-configured'],
        [{ SMTP_HOST: '' }, {}, 'smtp-not-configured'],
        [{}, { terms_and_conditions: 'Honorarios de Brain Studio.' }, 'issuer-review-required'],
        [{}, { proposal_details: { referencesHtml: '<p>Francisco Villa</p>' } }, 'issuer-review-required'],
        [{}, { items: [{ note: 'Cuenta 08579170345' }] }, 'issuer-review-required'],
        [{}, { client_email: 'a@example.org,b@example.org' }, 'invalid-recipient']
    ];
    for (const [environment, data, reason] of cases) {
        let attempted = false;
        const result = await emailQuotation({}, { ...proposal, ...data }, null, {
            env: { ...env, ...environment }, pdf() { attempted = true; }, send() { attempted = true; }
        });
        assert.deepEqual([result.sent, result.reason, attempted], [false, reason, false]);
    }
});

test('la identidad pública excluye las credenciales y la aceptación y los adjuntos respetan la revisión del emisor', async t => {
    installEnv(t, env);
    assert.deepEqual(quotationIssuer(proposal), {
        agencyIssuer: true, razonSocial: env.QUOTATION_LEGAL_NAME, nit: env.QUOTATION_NIT, email: env.QUOTATION_FROM
    });
    const stored = { ...proposal, terms_and_conditions: 'Contrato con Brain Studio.' };
    const db = {
        $transaction: async run => run(db),
        quotation: { findUnique: async () => stored, updateMany: () => assert.fail('Debe revisarse antes de aceptar') },
        quotationFile: { findUnique: () => assert.fail('Debe revisarse antes de descargar') }
    };
    const rejected = error => error.reason === 'issuer-review-required' && error.statusCode === 409;
    await assert.rejects(acceptQuotationBySlug({ db, slug: proposal.uuid_slug, now: new Date('2026-12-01') }), rejected);
    await assert.rejects(servePublicQuotationFile({ params: { uuid_slug: proposal.uuid_slug, fileId: 'video' } }, {}, { db }), rejected);
});


test('la biblioteca de la agencia genera cláusulas neutrales y conserva las personalizadas para revisión', async t => {
    installEnv(t, env);
    const { CONTRACT_TERM_LIBRARY, buildContractTermsText } = await import('../src/services/quotationContractTerms.js?agency');
    assert.doesNotMatch(buildContractTermsText(CONTRACT_TERM_LIBRARY.map(term => term.id)), /brain\s*studio/i);
    const original = 'Contrato con Brain Studio celebrado antes de la importación.';
    assert.match(buildContractTermsText([], [original]), /Contrato con Brain Studio/);
    assert.ok(PLATFORM_OPERATIONS['GET /quotations/issuer']);
});
