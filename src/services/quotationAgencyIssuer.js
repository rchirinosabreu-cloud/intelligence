import { LEGAL_ENTITY } from '../components/public/legalEntity.js';
import { isFaroDemoProfile } from '../config/agencyModules.js';
import { getAgencyLogo } from '../config/agencyLogo.js';
import { isAgencyInstallation, publicAgencyConfig } from '../config/agencyProfile.js';

// Esta instalación usa una base por agencia. El valor histórico del enum conserva la fiscalidad de persona jurídica.
const legacyIdentity = /brain[\s._-]*studio|francisco\s+villa|fvilladigital|901[.\s]?533[.\s]?409|085[\s.-]?7917[\s.-]?0345/i;
const singleLine = (value, max) => typeof value === 'string' && value.length <= max && Boolean(value.trim()) &&
    ![...value].some(char => char < ' ' || char.charCodeAt(0) === 127);

export const isQuotationMailbox = value => singleLine(value, 254) && /^[a-z0-9_+.-]+@(?:[a-z0-9-]+\.)+[a-z]{2,63}$/i.test(value);

export class AgencyQuotationError extends Error {
    constructor(reason, message) {
        super(message);
        this.statusCode = 409;
        this.reason = reason;
    }
}

export function quotationIssuer(quotation, legacy, env = process.env) {
    if (!LEGAL_ENTITY.agencyInstallation && !isAgencyInstallation(env)) return legacy;
    const sample = isFaroDemoProfile(env);
    const name = sample ? 'Agencia Faro · emisor de muestra' : env.QUOTATION_LEGAL_NAME?.trim();
    const nit = sample ? '000000000-0' : env.QUOTATION_NIT?.trim();
    const email = sample ? 'propuestas@agenciafaro.test' : env.QUOTATION_FROM?.trim();
    if (quotation?.emisor_type !== 'BRAIN_STUDIO' || !singleLine(name, 100) ||
        !/^\d{8,10}-\d$/.test(nit || '') || !isQuotationMailbox(email) || [name, nit, email].some(value => legacyIdentity.test(value))) {
        throw new AgencyQuotationError('issuer-not-configured', 'Configura la razón social, el NIT y el correo del emisor jurídico de la agencia.');
    }
    // El texto comercial guardado puede proceder de una importación. Solo el equipo puede corregir un documento acordado.
    if ([quotation.terms_and_conditions, quotation.discount_label, JSON.stringify(quotation.items), JSON.stringify(quotation.proposal_details)].some(value => legacyIdentity.test(value))) {
        throw new AgencyQuotationError('issuer-review-required', 'Revisa las cláusulas, servicios y datos de pago de la propuesta antes de compartirla.');
    }
    return { agencyIssuer: true, razonSocial: name, nit, email };
}

export function quotationDocumentBranding(issuer, env = process.env) {
    if (!issuer?.agencyIssuer) return undefined;
    const { branding } = publicAgencyConfig(env);
    if (!branding) return undefined;
    return { ...branding, logo: branding.logoUrl ? getAgencyLogo() : null };
}

export function quotationMailOrigin(env) {
    if (isFaroDemoProfile(env)) throw new AgencyQuotationError('demo-preview', 'El envío de correo está desactivado en la demostración de Agencia Faro.');
    let url;
    try { url = new URL(env.APP_URL); } catch { /* Se indica a comercial qué falta. */ }
    if (!url || url.protocol !== 'https:' || url.username || url.password || url.pathname !== '/' || url.search || url.hash || legacyIdentity.test(url.hostname)) {
        throw new AgencyQuotationError('public-url-not-configured', 'Configura APP_URL con el origen HTTPS público de esta agencia.');
    }
    const port = Number(env.SMTP_PORT || 465);
    if (!env.SMTP_USER?.trim() || !env.SMTP_PASS || !env.SMTP_HOST?.trim() || legacyIdentity.test(env.SMTP_USER) || legacyIdentity.test(env.SMTP_HOST) || !Number.isInteger(port) || port < 1 || port > 65535) {
        throw new AgencyQuotationError('smtp-not-configured', 'Configura el SMTP de esta instalación para enviar la propuesta.');
    }
    return url.origin;
}
