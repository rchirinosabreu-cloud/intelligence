/**
 * Usar una propuesta anterior como base (reunión del 2 de diciembre de 2026: Francisco y Francys copiaban a mano la
 * propuesta anterior del cliente para armar la nueva). La nueva hereda servicios, precios, textos, condiciones y plan
 * de pagos; no hereda lo que era de la otra: su ficha ligada, sus adjuntos, su fecha, su tasa de cambio ni la opción
 * que el cliente eligió. Para otro cliente, los datos de contacto salen vacíos.
 */
const OWN_OF_THE_ORIGINAL = ['savedQuotationId', 'party', 'wasExpired', 'issuedAt', 'exchangeRate', 'exchangeRateSource', 'exchangeRateDate', 'attachments'];
const CONTACT = ['clientCompany', 'clientName', 'clientEmail', 'clientPhone'];

export const quotationAsBase = (form, empty, { keepClient = true } = {}) => ({
    ...form,
    ...Object.fromEntries([...OWN_OF_THE_ORIGINAL, ...(keepClient ? [] : CONTACT)].map(key => [key, empty[key]])),
    selectedItems: (form.selectedItems || []).map(({ selectedScenario: _chosen, ...item }) => item)
});

/** Las propuestas que sirven de base: todas menos las de la papelera, la más reciente primero. */
export const quotationBaseOptions = (quotations = [], search = '') => {
    const words = String(search).toLowerCase().split(/\s+/).filter(Boolean);
    return quotations
        .filter(q => q.status !== 'ELIMINADA')
        .filter(q => { const text = [q.consecutive_formatted, q.client_company, q.client_name].filter(Boolean).join(' ').toLowerCase(); return words.every(word => text.includes(word)); })
        .sort((a, b) => new Date(b.created_at || 0) - new Date(a.created_at || 0));
};
