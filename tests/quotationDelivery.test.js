import test from 'node:test';
import assert from 'node:assert/strict';
import { proposalEmail, proposalEmailDefaults, proposalWhatsAppText, quotationPublicUrl, whatsAppLink, whatsAppNumber } from '../src/lib/quotationDelivery.js';
import { emailQuotation, quotationEmailDraft, sendQuotationByChannel } from '../src/services/quotationDeliveryService.js';

// Enviar la propuesta al cliente al emitirla (reunión del 4 de noviembre de 2026): correo con el enlace para aceptar y el
// PDF adjunto, WhatsApp con el mensaje listo, y las dos registradas en el CRM como «Propuesta enviada».

const NOW = new Date('2026-11-04T20:00:00Z');
const quotation = {
    id: 'q1', consecutive: 42, uuid_slug: 'abc-123', status: 'ACTIVA', emisor_type: 'BRAIN_STUDIO', lead_id: 'lead-1',
    client_name: 'Darling Pérez', client_company: 'Café Altura', client_email: 'darling@cafealtura.test', client_phone: '300 123 4567',
    expires_at: new Date('2026-11-19T05:00:00Z')
};
const issuers = { BRAIN_STUDIO: { razonSocial: 'BRAIN STUDIO AGENCIA CREATIVA S.A.S' } };

const fakeDb = ({ quotations = [quotation] } = {}) => {
    const activities = [];
    const lead = { id: 'lead-1', company: 'Café Altura', stage: 'PROPUESTA_ENVIADA', archivedAt: null, activities: [] };
    return {
        activities,
        quotation: { findUnique: async ({ where }) => quotations.find((row) => row.id === where.id) || null },
        crmLead: {
            findUnique: async ({ where }) => (where.id === 'lead-1' ? { ...lead, activities, owner: null, request: null, quotations: [] } : null),
            update: async ({ data }) => ({ ...lead, ...data, activities, owner: null, request: null, quotations: [] })
        },
        crmActivity: {
            findUnique: async ({ where }) => activities.find((row) => row.requestId === where.authorId_requestId?.requestId && row.authorId === where.authorId_requestId?.authorId) || null,
            create: async ({ data }) => { const row = { id: `a${activities.length + 1}`, createdAt: NOW, ...data }; activities.push(row); return row; },
            update: async ({ where, data }) => Object.assign(activities.find((row) => row.id === where.id), data),
            findMany: async () => activities
        },
        $transaction: async (run) => run(fakeDbRef.current)
    };
};
const fakeDbRef = { current: null };
const makeDb = (options) => { fakeDbRef.current = fakeDb(options); return fakeDbRef.current; };

test('el correo saluda por el nombre, lleva el enlace para aceptar, la vigencia y el PDF adjunto', () => {
    const link = quotationPublicUrl('abc-123');
    assert.equal(link, 'https://labs.brainstudioagencia.com/cotizaciones/ver/abc-123');
    const email = proposalEmail({ consecutive: 42, clientName: 'Darling Pérez', clientCompany: 'Café Altura', link, issuerName: 'Brain Studio', expiresAt: quotation.expires_at });
    assert.equal(email.subject, 'Propuesta COT-0042 de Brain Studio para Café Altura');
    assert.match(email.text, /^Hola Darling,/);
    assert.match(email.text, /Puedes verla y aceptarla en este enlace:\nhttps:\/\/labs\.brainstudioagencia\.com\/cotizaciones\/ver\/abc-123/);
    assert.match(email.text, /vigencia hasta el 19 de noviembre de 2026/);
    assert.match(email.html, /<a href="https:\/\/labs\.brainstudioagencia\.com\/cotizaciones\/ver\/abc-123"[^>]*>/);
    assert.equal(email.attachmentName, 'Propuesta_COT-0042.pdf');
    assert.doesNotMatch(email.text, /vosotros|podéis/);
    const nameless = proposalEmail({ consecutive: 7, clientName: '', clientCompany: null, link });
    assert.match(nameless.text, /^Hola,\n/);
    assert.equal(nameless.subject, 'Propuesta COT-0007 de Brain Studio');
});

// Rodny, 12 de noviembre de 2026: «se puede hacer que esto se vea mejor con html?». El correo lleva el logo, un resumen
// de la propuesta, un botón para verla y aceptarla y los datos de contacto; el texto plano sigue igual para quien no
// lee HTML.
test('el correo en HTML lleva logo, resumen, botón de aceptar con su enlace de respaldo y los datos de contacto', () => {
    const link = quotationPublicUrl('abc-123');
    const email = proposalEmail({ consecutive: 42, clientName: 'Darling Pérez', clientCompany: 'Café Altura ', link, issuerName: 'BRAIN STUDIO AGENCIA CREATIVA S.A.S', expiresAt: quotation.expires_at });
    assert.match(email.html, /^<!doctype html>/i);
    assert.match(email.html, /<img[^>]+src="https:\/\/labs\.brainstudioagencia\.com\/brainstudio-logo-horizontal\.png"[^>]+alt="Brain Studio"/);
    assert.match(email.html, /Hola Darling,/);
    assert.match(email.html, />COT-0042</);
    assert.match(email.html, />Café Altura</);
    assert.match(email.html, />19 de noviembre de 2026</);
    // El botón y el enlace de respaldo para quien no pueda tocarlo.
    assert.equal((email.html.match(/href="https:\/\/labs\.brainstudioagencia\.com\/cotizaciones\/ver\/abc-123"/g) || []).length, 2);
    assert.match(email.html, /Ver y aceptar la propuesta/);
    assert.match(email.html, /contacto@brainstudioagencia\.com/);
    assert.match(email.html, /\+57 323 6917177/);
    // Un nombre con espacio de más no deja «Café Altura .».
    assert.match(email.text, /COT-0042 para Café Altura\. Puedes/);
    assert.doesNotMatch(email.html, /Café Altura \./);
});

test('el HTML del correo escapa lo que escribió el equipo y sin vigencia no inventa fecha', () => {
    const email = proposalEmail({ consecutive: 3, clientName: '<b>Ana</b>', clientCompany: 'A & B "Co"', link: 'https://x/ver/1?a=1&b=2', issuerName: 'Brain Studio' });
    assert.doesNotMatch(email.html, /<b>Ana<\/b>/);
    assert.match(email.html, /&lt;b&gt;Ana&lt;\/b&gt;/);
    assert.match(email.html, /A &amp; B &quot;Co&quot;/);
    assert.match(email.html, /href="https:\/\/x\/ver\/1\?a=1&amp;b=2"/);
    assert.doesNotMatch(email.html, /Vigente hasta/);
});

test('el mensaje de WhatsApp y el enlace que abre el chat con el número colombiano completo', () => {
    const text = proposalWhatsAppText({ consecutive: 42, clientName: 'Darling Pérez', clientCompany: 'Café Altura', link: 'https://x/ver/abc' });
    assert.match(text, /^Hola Darling, te compartimos la propuesta COT-0042 para Café Altura\. Puedes verla y aceptarla aquí: https:\/\/x\/ver\/abc/);
    assert.equal(whatsAppNumber('300 123 4567'), '573001234567');
    assert.equal(whatsAppNumber('+57 301 324 5468'), '573013245468');
    assert.equal(whatsAppNumber('12'), null);
    assert.match(whatsAppLink('300 123 4567', 'hola mundo'), /^https:\/\/wa\.me\/573001234567\?text=hola%20mundo$/);
    assert.equal(whatsAppLink('', 'x'), null);
});

test('al emitir, el correo sale con el PDF y queda como «Propuesta enviada» en la oportunidad; sin correo del cliente se dice', async () => {
    const db = makeDb();
    const sent = [];
    const send = async (mail) => { sent.push(mail); return { sent: true }; };
    const pdf = async (row) => Buffer.from(`pdf-${row.consecutive}`);
    const result = await emailQuotation(db, quotation, issuers.BRAIN_STUDIO, { send, pdf, actor: { userId: 'u-elisa' }, now: NOW });
    assert.deepEqual([result.sent, result.to], [true, 'darling@cafealtura.test']);
    assert.equal(sent.length, 1);
    assert.equal(sent[0].subject, 'Propuesta COT-0042 de BRAIN STUDIO AGENCIA CREATIVA S.A.S para Café Altura');
    assert.deepEqual(sent[0].attachments.map((file) => [file.filename, file.contentType, file.content.toString()]), [['Propuesta_COT-0042.pdf', 'application/pdf', 'pdf-42']]);
    // Rodny, 12 de noviembre de 2026: las propuestas salen de contacto@ y las respuestas del cliente vuelven ahí.
    assert.equal(sent[0].from, 'Brain Studio <contacto@brainstudioagencia.com>');
    assert.equal(sent[0].replyTo, 'contacto@brainstudioagencia.com');
    // Francys, 30 de noviembre de 2026: la copia oculta deja la propuesta en contacto@ para hacerle seguimiento.
    assert.equal(sent[0].bcc, 'contacto@brainstudioagencia.com');
    assert.equal(db.activities.length, 1);
    assert.equal(db.activities[0].type, 'PROPUESTA_ENVIADA');
    assert.match(db.activities[0].note, /Propuesta COT-0042 enviada por correo a darling@cafealtura\.test/);
    assert.equal(db.activities[0].authorId, 'u-elisa');

    const noEmail = await emailQuotation(makeDb(), { ...quotation, client_email: '' }, issuers.BRAIN_STUDIO, { send, pdf, now: NOW });
    assert.deepEqual([noEmail.sent, noEmail.reason], [false, 'sin-correo']);

    const unconfigured = await emailQuotation(makeDb(), quotation, issuers.BRAIN_STUDIO, { send: async () => ({ sent: false, reason: 'smtp-not-configured' }), pdf, now: NOW });
    assert.match(unconfigured.message, /no está configurado/);
    const failing = await emailQuotation(makeDb(), quotation, issuers.BRAIN_STUDIO, { send: async () => { throw new Error('SMTP caído'); }, pdf, now: NOW });
    assert.deepEqual([failing.sent, failing.reason], [false, 'error']);
    assert.match(failing.message, /SMTP caído/);
});

test('reenviar exige una propuesta emitida; WhatsApp solo registra la gestión, el envío lo hace la persona', async () => {
    const send = async () => ({ sent: true });
    const pdf = async () => Buffer.from('pdf');
    await assert.rejects(sendQuotationByChannel(makeDb(), 'q1', 'PALOMA', issuers, {}, { send, pdf }), { statusCode: 400 });
    await assert.rejects(sendQuotationByChannel(makeDb({ quotations: [] }), 'q1', 'CORREO', issuers, {}, { send, pdf }), { statusCode: 404 });
    await assert.rejects(sendQuotationByChannel(makeDb({ quotations: [{ ...quotation, status: 'BORRADOR' }] }), 'q1', 'CORREO', issuers, {}, { send, pdf }), { statusCode: 409 });
    const db = makeDb();
    const whatsapp = await sendQuotationByChannel(db, 'q1', 'WHATSAPP', issuers, { userId: 'u-francys' }, { now: NOW });
    assert.equal(whatsapp.recorded, true);
    assert.match(db.activities[0].note, /enviada por WhatsApp/);
    const again = await sendQuotationByChannel(db, 'q1', 'WHATSAPP', issuers, { userId: 'u-francys' }, { now: NOW });
    assert.equal(again.recorded, true);
    assert.equal(db.activities.length, 1, 'el mismo canal el mismo día no se repite en la bitácora');
    const resent = await sendQuotationByChannel(db, 'q1', 'CORREO', issuers, { userId: 'u-francys' }, { send, pdf, now: NOW });
    assert.equal(resent.sent, true);
    assert.equal(db.activities.length, 2);
});

test('los adjuntos de la propuesta van en el correo y los que no caben van como enlace de descarga (Rodny, 27 de noviembre de 2026)', async () => {
    const MB = 1024 * 1024;
    const rows = [
        { id: 'f1', name: 'Portafolio.pdf', mimeType: 'application/pdf', size: 4 * MB, storageKey: 'quotations/f1.pdf' },
        { id: 'f2', name: 'Video del caso.mp4', mimeType: 'video/mp4', size: 30 * MB, storageKey: 'quotations/f2.mp4' },
        { id: 'f3', name: 'Ficha técnica.docx', mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', size: 2 * MB, storageKey: 'quotations/f3.docx' }
    ];
    const sent = [];
    const read = [];
    const result = await emailQuotation(makeDb(), quotation, issuers.BRAIN_STUDIO, {
        send: async (mail) => { sent.push(mail); return { sent: true }; },
        pdf: async () => Buffer.from('pdf'),
        files: async (_db, id) => (id === 'q1' ? rows : []),
        readFiles: async (picked) => { read.push(...picked.map(row => row.id)); return picked.map(row => ({ row, content: Buffer.from(row.id) })); },
        now: NOW
    });
    assert.equal(result.sent, true);
    assert.deepEqual(read, ['f1', 'f3'], 'solo se leen del bucket los que van adjuntos');
    assert.deepEqual(sent[0].attachments.map(file => file.filename), ['Propuesta_COT-0042.pdf', 'Portafolio.pdf', 'Ficha técnica.docx']);
    assert.match(sent[0].text, /Video del caso\.mp4: https:\/\/labs\.brainstudioagencia\.com\/api\/quotations\/public\/abc-123\/files\/f2/);
    assert.match(sent[0].html, /href="https:\/\/labs\.brainstudioagencia\.com\/api\/quotations\/public\/abc-123\/files\/f2"/);
    assert.match(sent[0].html, /junto con estos archivos: Portafolio\.pdf, Ficha técnica\.docx/);
    assert.deepEqual(result.linked, ['Video del caso.mp4']);
    assert.match(result.message, /«Video del caso\.mp4» fue como enlace de descarga/);
});

// Francisco, 2 de diciembre de 2026: «emitir una propuesta no es lo mismo que enviarla … quiero tener control del
// correo que se envía al cliente». El correo sale solo cuando la persona lo revisa y lo envía.
test('el correo arranca con un asunto y un mensaje que la persona puede cambiar; el botón, el enlace y el PDF no cambian', () => {
    const defaults = proposalEmailDefaults({ consecutive: 42, clientName: 'Darling Pérez', clientCompany: 'Café Altura', issuerName: 'Brain Studio' });
    assert.equal(defaults.subject, 'Propuesta COT-0042 de Brain Studio para Café Altura');
    assert.match(defaults.message, /^Hola Darling,\n\nTe compartimos nuestra propuesta\./);

    const link = 'https://labs.test/cotizaciones/ver/abc-123';
    const custom = proposalEmail({ consecutive: 42, clientName: 'Darling Pérez', clientCompany: 'Café Altura', link, subject: '  Actualización de  la plataforma ', message: 'Hola Darling:\n\nComo hablamos ayer, va la propuesta <final>.\nQuedo atento.' });
    assert.equal(custom.subject, 'Actualización de la plataforma');
    assert.match(custom.text, /^Hola Darling:\n\nComo hablamos ayer/);
    assert.ok(custom.text.includes(link));
    assert.doesNotMatch(custom.html, /Te compartimos nuestra propuesta/);
    assert.match(custom.html, /Como hablamos ayer, va la propuesta &lt;final&gt;\.<br>Quedo atento\./);
    assert.match(custom.html, /Ver y aceptar la propuesta/);

    const same = proposalEmail({ consecutive: 42, clientName: 'Darling Pérez', clientCompany: 'Café Altura', link });
    assert.equal(same.subject, defaults.subject);
    assert.match(same.html, /Te compartimos nuestra propuesta/);
});

test('enviar con destinatario, asunto y mensaje revisados: sale a ese correo y así queda en el CRM; un correo mal escrito no sale', async () => {
    const db = makeDb();
    const sentMail = [];
    const send = async (mail) => { sentMail.push(mail); return { sent: true }; };
    const deps = { send, pdf: async () => Buffer.from('pdf'), files: async () => [], readFiles: async () => [], now: NOW };

    const draft = await quotationEmailDraft(db, 'q1', issuers);
    assert.equal(draft.to, 'darling@cafealtura.test');
    assert.match(draft.subject, /^Propuesta COT-0042 de /);
    assert.match(draft.message, /^Hola Darling,/);
    await assert.rejects(() => quotationEmailDraft(db, 'nope', issuers), { statusCode: 404 });

    const result = await sendQuotationByChannel(db, 'q1', 'CORREO', issuers, { userId: 'u-francys' }, { ...deps, to: 'gerencia@cafealtura.test', subject: 'Propuesta ajustada', message: 'Hola equipo,\n\nVa la versión ajustada.' });
    assert.equal(result.sent, true);
    assert.equal(sentMail[0].to, 'gerencia@cafealtura.test');
    assert.equal(sentMail[0].subject, 'Propuesta ajustada');
    assert.match(sentMail[0].text, /^Hola equipo,/);
    assert.match(db.activities.at(-1).note, /gerencia@cafealtura\.test/);

    const bad = await sendQuotationByChannel(makeDb(), 'q1', 'CORREO', issuers, {}, { ...deps, to: 'no es un correo' });
    assert.equal(bad.sent, false);
    assert.equal(sentMail.length, 1);
});
