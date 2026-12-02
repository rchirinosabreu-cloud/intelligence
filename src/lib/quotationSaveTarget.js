// A dónde va el guardado de una cotización (Elisa, 6 de octubre de 2026: guardó un borrador,
// ajustó el precio, emitió y quedaron dos cotizaciones). La página «Nueva propuesta» decidía por
// la dirección, que no cambia al guardar; ahora decide por la cotización que ya existe: la de la
// dirección o, si no hay, la que este mismo formulario acaba de crear.
export const quotationSaveTarget = (routeId, savedId) => {
    const quotationId = routeId || savedId || null;
    return quotationId
        ? { method: 'PUT', path: `/api/quotations/${quotationId}` }
        : { method: 'POST', path: '/api/quotations' };
};

// Huella del contenido guardado, para saber si un borrador local sigue siendo de esta versión. No lleva la fecha
// de modificación: ligar la oportunidad, enviar el correo o mover la etapa tocan la fila sin cambiar la propuesta
// y dejaban el formulario en pausa sin motivo (reunión del 2 de diciembre de 2026).
export const quotationFingerprint = data => JSON.stringify([data.status, data.accepted_at, data.items, data.proposal_details,
    data.terms_and_conditions, data.client_name, data.client_company, data.client_email, data.client_phone, data.currency,
    Number(data.duration_months) || 0, data.discount_type || '', Number(data.discount_value) || 0, data.discount_label || '', Boolean(data.is_tax_exempt)]);
