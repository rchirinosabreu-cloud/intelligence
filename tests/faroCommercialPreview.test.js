import assert from 'node:assert/strict';
import test from 'node:test';
import { commercialRequestConfig } from '../src/config/commercialRequestPrivacy.js';
import { visibleSteps } from '../src/lib/commercialRequestForm.js';
import { receiveCommercialRequest } from '../src/services/commercialRequestService.js';
import { emailQuotation } from '../src/services/quotationDeliveryService.js';
import { quotationIssuer } from '../src/services/quotationAgencyIssuer.js';
import { buildDemoRequest } from '../scripts/demo/comercialCompleto.js';
import { createCrmMemoryDb } from './fixtures/crmMemoryDb.js';

const env = { AGENCY_NAME: 'Agencia Faro', AGENCY_DEMO_PROFILE: 'faro', DEMO_MODE: 'true', DATABASE_URL: 'postgresql://localhost/faro_demo' };
const now = new Date('2026-12-01T12:00:00Z');
const quotation = { emisor_type: 'BRAIN_STUDIO', client_email: 'cliente@faro.test' };

test('solo el perfil completo de Faro publica la identidad y la casilla de práctica', () => {
    const config = commercialRequestConfig(env);
    assert.ok(config.available && config.policy.demo);
    const questions = visibleSteps({}, config.policy).flatMap(step => step.questions);
    assert.ok(questions.some(row => row.id === 'demoAcknowledgement' && row.required && !row.policyHref));
    assert.ok(!questions.some(row => row.id === 'dataAuthorization'));
    assert.equal(quotationIssuer(quotation, null, env).email, 'propuestas@agenciafaro.test');
    for (const change of [{ AGENCY_DEMO_PROFILE: undefined }, { AGENCY_NAME: 'Otra agencia' }, { DEMO_MODE: 'false' }, { DATABASE_URL: 'postgresql://localhost/operacion' }]) {
        const other = { ...env, ...change };
        assert.deepEqual(commercialRequestConfig(other), { available: false });
        assert.throws(() => quotationIssuer(quotation, null, other), error => error.reason === 'issuer-not-configured');
    }
});

test('una práctica de formulario requiere su propia casilla y conserva únicamente el acuse de práctica', async () => {
    const config = commercialRequestConfig(env);
    const db = createCrmMemoryDb();
    const { answers } = buildDemoRequest({ enteredAt: now, contactName: 'Ana de muestra', company: 'Jardín ficticio',
        email: 'ana@faro.test', phone: '+57 300 000 0110', serviceInterest: 'Sesión de fotografía de muestra.' });
    const submit = (data, policyVersion = config.policy.version) => receiveCommercialRequest(db, { answers: data, policyVersion }, { config, env, now });
    await assert.rejects(submit({ ...answers, dataAuthorization: true }), error => error.statusCode === 400);
    await assert.rejects(submit({ ...answers, demoAcknowledgement: true }, 'obsoleto'), error => error.statusCode === 409);
    assert.equal(db.state.requests.length, 0);
    await submit({ ...answers, dataAuthorization: true, demoAcknowledgement: true });
    const [{ answers: stored, meta }] = db.state.requests;
    assert.ok(stored.demoAcknowledgement);
    assert.equal(stored.dataAuthorization, undefined);
    assert.equal(meta.dataAuthorization, undefined);
    assert.deepEqual(meta.demoAcknowledgement, { version: config.policy.version, acknowledgedAt: now.toISOString() });
});

test('el perfil Faro detiene el envío antes de usar PDF, adjuntos o transporte SMTP', async () => {
    const forbidden = () => assert.fail('La demostración intentó preparar un envío');
    const result = await emailQuotation({}, quotation, null, { env: { ...env, APP_URL: 'https://faro.test', SMTP_HOST: 'smtp.faro.test', SMTP_PORT: '587', SMTP_USER: 'muestra', SMTP_PASS: 'muestra' },
        pdf: forbidden, send: forbidden, files: forbidden, readFiles: forbidden });
    assert.equal(result.sent, false);
    assert.equal(result.reason, 'demo-preview');
});
