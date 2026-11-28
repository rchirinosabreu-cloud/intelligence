import { normalizeProposalDetails, normalizeProposalItemFields } from './quotationProposalDetails.js';
export const QUOTATION_VALIDITY_DAYS = 15;

const DAY_IN_MS = 24 * 60 * 60 * 1000;
const MAX_QUOTATION_ITEMS = 100;
const MAX_QUOTATION_DURATION_MONTHS = 60;
const BILLING_TYPES = new Set(['MONTHLY', 'ONE_TIME']);
const DISCOUNT_TYPES = new Set(['PERCENTAGE', 'FIXED']);

export class QuotationValidationError extends Error {
  constructor(message) {
    super(message);
    this.name = 'QuotationValidationError';
    this.statusCode = 400;
  }
}

const toFiniteNumber = (value, fieldName, { min = 0 } = {}) => {
  const parsed = Number(value);
  if (!Number.isFinite(parsed) || parsed < min) {
    throw new QuotationValidationError(`${fieldName} inválido`);
  }
  return parsed;
};

const toOptionalNumber = (value) => {
  if (value === null || value === undefined || value === '') return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
};

const roundMoney = (value) => Math.round((value + Number.EPSILON) * 100) / 100;
const roundPercentage = (value) => Math.round((value + Number.EPSILON) * 10) / 10;

// Para la pantalla: lo que haya en el campo o en un borrador local se lleva a un entero válido en vez de
// tumbar el formulario (Elisa, 23 de noviembre de 2026: una duración con decimales quedó en el borrador y
// «Nueva propuesta» fallaba cada vez que la abría). El servidor sigue validando con `normalizeQuotationDuration`.
export const clampQuotationDuration = (value, fallback = 1) => {
  const parsed = Math.round(Number(value));
  if (value === '' || value === null || value === undefined || !Number.isFinite(parsed)) return fallback;
  return Math.max(1, Math.min(MAX_QUOTATION_DURATION_MONTHS, parsed));
};

export const normalizeQuotationDuration = (value = 1) => {
  const durationMonths = Number(value ?? 1);
  if (!Number.isInteger(durationMonths) || durationMonths < 1 || durationMonths > MAX_QUOTATION_DURATION_MONTHS) {
    throw new QuotationValidationError('Duración de la propuesta inválida');
  }
  return durationMonths;
};

export const normalizeQuotationDiscount = ({ type, value, label } = {}) => {
  if (!type || value === null || value === undefined || value === '') {
    return { discountType: null, discountValue: 0, discountLabel: '' };
  }
  const discountType = String(type).toUpperCase();
  if (!DISCOUNT_TYPES.has(discountType)) {
    throw new QuotationValidationError('Tipo de descuento inválido');
  }
  const discountValue = toFiniteNumber(value, 'Valor del descuento');
  if (discountType === 'PERCENTAGE' && discountValue > 100) {
    throw new QuotationValidationError('El descuento porcentual no puede superar 100%');
  }
  return {
    discountType,
    discountValue,
    discountLabel: String(label || '').trim().slice(0, 200)
  };
};

const getBillingMultiplier = (item, durationMonths) => (
  (item?.billingType || 'MONTHLY') === 'ONE_TIME' ? 1 : durationMonths
);

// Los nombres se escriben como en español: mayúscula solo al empezar (Rodny, 23 de noviembre de 2026, con el
// equipo comercial: «la primera letra de cada palabra en mayúscula … ortográficamente no estaría bien»; sustituye
// la mayúscula en cada palabra). Se respeta lo que la persona escribió —nombres propios y siglas como «Meta Ads»
// o «CRM»—; solo un nombre de varias palabras TODO EN MAYÚSCULAS se pasa a minúsculas.
export const normalizeQuotationItemTitle = (value = '') => {
  const clean = String(value).trim().replace(/\s+/g, ' ');
  const shouting = /\s/.test(clean) && !/\p{Ll}/u.test(clean);
  const text = shouting ? clean.toLocaleLowerCase('es-CO') : clean;
  return text.replace(/\p{L}/u, letter => letter.toLocaleUpperCase('es-CO'));
};

export const addQuotationValidityDays = (date) => (
  new Date(new Date(date).getTime() + QUOTATION_VALIDITY_DAYS * DAY_IN_MS)
);

export const buildNewQuotationValidity = (status, now = new Date()) => ({
  issued_at: status === 'ACTIVA' ? now : null,
  reactivated_at: null,
  expires_at: addQuotationValidityDays(now)
});

export const buildQuotationValidityUpdate = (existing, targetStatus, now = new Date()) => {
  if (targetStatus !== 'ACTIVA') return {};

  const wasDraft = existing?.status === 'BORRADOR';
  const expiration = existing?.expires_at ? new Date(existing.expires_at) : null;
  const wasExpired = existing?.status === 'ACTIVA' && expiration && now > expiration;
  if (!wasDraft && !wasExpired) return {};

  return {
    issued_at: now,
    reactivated_at: wasExpired ? now : null,
    expires_at: addQuotationValidityDays(now)
  };
};

export const calculateServiceEconomics = ({ estimatedCost, currentPrice, finalPrice }) => {
  const normalizedCost = toFiniteNumber(estimatedCost, 'Costo estimado');
  const normalizedCurrent = toFiniteNumber(currentPrice, 'Precio actual');
  const normalizedFinal = toFiniteNumber(finalPrice, 'Precio final');
  const estimatedProfit = roundMoney(normalizedFinal - normalizedCost);

  return {
    estimatedCost: normalizedCost,
    currentPrice: normalizedCurrent,
    finalPrice: normalizedFinal,
    estimatedProfit,
    estimatedMargin: normalizedFinal > 0
      ? roundPercentage((estimatedProfit / normalizedFinal) * 100)
      : 0
  };
};

export const serializeCatalogService = (service) => {
  const estimatedCost = toOptionalNumber(service.costo_real_estimado);
  const currentPrice = toOptionalNumber(service.valor_neto_actual) ?? 0;
  const finalPrice = toOptionalNumber(service.valor_neto) ?? currentPrice;
  const economics = estimatedCost === null
    ? { estimatedProfit: null, estimatedMargin: null }
    : calculateServiceEconomics({ estimatedCost, currentPrice, finalPrice });

  return {
    ...service,
    descriptionHtml: service.description_html ?? null,
    costo_real_estimado: estimatedCost,
    valor_neto_actual: currentPrice,
    valor_neto: finalPrice,
    precio_comercial_sugerido: toOptionalNumber(service.precio_comercial_sugerido),
    ganancia_estimada: economics.estimatedProfit,
    margen_estimado: economics.estimatedMargin
  };
};

export const prepareQuotationItems = (items, catalogServices = [], trustedExistingItems = []) => {
  if (!Array.isArray(items)) throw new QuotationValidationError('Los servicios deben ser una lista válida');
  if (items.length > MAX_QUOTATION_ITEMS) throw new QuotationValidationError('La cotización supera el límite de servicios');

  const catalogById = new Map(catalogServices.map((service) => [service.id, service]));
  const existingByServiceId = new Map(
    trustedExistingItems
      .filter((item) => item?.serviceId)
      .map((item) => [item.serviceId, item])
  );

  return items.map((item, index) => {
    const name = normalizeQuotationItemTitle(item?.name);
    if (!name) throw new QuotationValidationError(`El servicio ${index + 1} no tiene nombre`);

    const price = toFiniteNumber(item.price, `Precio del servicio ${index + 1}`);
    const quantity = toFiniteNumber(item.quantity, `Cantidad del servicio ${index + 1}`, { min: 1 });
    if (!Number.isInteger(quantity)) throw new QuotationValidationError(`Cantidad del servicio ${index + 1} inválida`);

    const serviceId = typeof item.serviceId === 'string' ? item.serviceId : null;
    const catalogService = serviceId ? catalogById.get(serviceId) : null;
    const existingItem = serviceId ? existingByServiceId.get(serviceId) : null;
    const estimatedCost = toOptionalNumber(
      catalogService?.costo_real_estimado ?? existingItem?.estimatedCost
    );
    const catalogFinalPrice = toOptionalNumber(
      catalogService?.valor_neto ?? existingItem?.catalogFinalPrice
    );
    const billingType = String(item?.billingType || existingItem?.billingType || 'MONTHLY').toUpperCase();
    if (!BILLING_TYPES.has(billingType)) {
      throw new QuotationValidationError(`Periodicidad del servicio ${index + 1} inválida`);
    }

    const scenarioDiscount = item?.scenarioId
      ? normalizeQuotationDiscount({
        type: item.scenarioDiscountType,
        value: item.scenarioDiscountValue,
        label: item.scenarioDiscountLabel
      })
      : null;

    return {
      ...(serviceId ? { serviceId } : {}),
      name: name.slice(0, 5000),
      description: String(item.description || '').slice(0, 200000),
      ...normalizeProposalItemFields(item),
      price,
      quantity,
      note: String(item.note || '').slice(0, 20000),
      estimatedCost,
      catalogFinalPrice,
      billingType,
      ...(item?.scenarioId ? {
        scenarioId: String(item.scenarioId).slice(0, 100),
        scenarioName: String(item.scenarioName || 'Escenario').slice(0, 1000),
        scenarioDescription: String(item.scenarioDescription || '').slice(0, 20000),
        scenarioExternalBudget: toOptionalNumber(item.scenarioExternalBudget),
        scenarioExternalBudgetNote: String(item.scenarioExternalBudgetNote || '').slice(0, 1000),
        scenarioOrder: Math.max(0, Number.parseInt(item.scenarioOrder, 10) || 0),
        selectedScenario: Boolean(item.selectedScenario),
        scenarioDiscountType: scenarioDiscount.discountType,
        scenarioDiscountValue: scenarioDiscount.discountValue,
        scenarioDiscountLabel: scenarioDiscount.discountLabel
      } : {})
    };
  });
};

// Por qué el IVA no se puede tocar en una cotización, o `null` si es decisión de quien cotiza.
// En dólares nunca va IVA ('USD'). Francisco Villa emite como persona natural, así que con él
// como emisor la cotización es exenta siempre ('ISSUER'; Elisa, 20 de octubre de 2026: «el IVA
// solamente es para el tema de Brain»). La pantalla lee esta misma razón para no dibujar el
// interruptor, y el servidor la aplica antes de cualquier marca manual.
export const quotationTaxExemptionReason = ({ currency, emisorType }) => {
  if (currency === 'USD') return 'USD';
  if (emisorType === 'FRANCISCO_VILLA') return 'ISSUER';
  return null;
};

export const resolveQuotationTaxExemption = ({
  currency,
  emisorType,
  clientType,
  manualTaxExempt
}) => {
  if (quotationTaxExemptionReason({ currency, emisorType })) return true;
  if (typeof manualTaxExempt === 'boolean') return manualTaxExempt;
  return clientType === 'PERSONA_NATURAL';
};

export const normalizeQuotationTaxForCurrency = (quotation) => {
  if (!quotation || quotation.currency !== 'USD') return quotation;

  const normalized = {
    ...quotation,
    is_tax_exempt: true,
    tax_amount: 0,
    total_amount: quotation.subtotal
  };
  if (Object.prototype.hasOwnProperty.call(quotation, 'terms_and_conditions')) {
    normalized.terms_and_conditions = String(quotation.terms_and_conditions || '')
      .split('\n')
      .filter((line) => !/19% de IVA/i.test(line))
      .join('\n');
  }
  return normalized;
};

export const calculateQuotationTotals = (items = [], isTaxExempt, options = {}) => {
  const durationMonths = normalizeQuotationDuration(options.durationMonths ?? 1);
  const { discountType, discountValue } = normalizeQuotationDiscount({
    type: options.discountType,
    value: options.discountValue,
    label: options.discountLabel
  });
  const monthlySubtotal = roundMoney(items.reduce((sum, item) => (
    (item?.billingType || 'MONTHLY') === 'ONE_TIME'
      ? sum
      : sum + Number(item.price) * Number(item.quantity)
  ), 0));
  const oneTimeSubtotal = roundMoney(items.reduce((sum, item) => (
    item?.billingType === 'ONE_TIME'
      ? sum + Number(item.price) * Number(item.quantity)
      : sum
  ), 0));
  const grossSubtotal = roundMoney(monthlySubtotal * durationMonths + oneTimeSubtotal);
  const rawDiscount = discountType === 'PERCENTAGE'
    ? grossSubtotal * (discountValue / 100)
    : discountType === 'FIXED' ? discountValue : 0;
  const discountAmount = roundMoney(Math.min(grossSubtotal, rawDiscount));
  const subtotal = roundMoney(grossSubtotal - discountAmount);
  const taxAmount = isTaxExempt ? 0 : roundMoney(subtotal * 0.19);
  // La mensualidad con el descuento repartido en proporción (Francisco, 28 de noviembre de 2026: en un contrato anual
  // el cliente veía 3.000 al mes y solo el ahorro del año; debe ver «antes / ahora por mes»).
  const monthlyAfterDiscount = grossSubtotal > 0 ? roundMoney(monthlySubtotal * (subtotal / grossSubtotal)) : monthlySubtotal;
  return {
    durationMonths,
    monthlySubtotal,
    monthlyAfterDiscount,
    oneTimeSubtotal,
    grossSubtotal,
    discountAmount,
    subtotal,
    taxAmount,
    totalAmount: roundMoney(subtotal + taxAmount)
  };
};

export const calculateQuotationEconomics = (items = [], options = {}) => {
  const currency = options.currency || 'COP';
  const durationMonths = normalizeQuotationDuration(options.durationMonths ?? 1);
  const rawExchangeRate = Number(options.exchangeRate);
  if (currency === 'USD' && (!Number.isFinite(rawExchangeRate) || rawExchangeRate <= 0)) {
    let estimatedCost = 0;
    let pricedItems = 0;
    items.forEach((item) => {
      const unitCost = toOptionalNumber(item.estimatedCost);
      if (unitCost === null) return;
      pricedItems += 1;
      estimatedCost += unitCost * (Number(item.quantity) || 0) * getBillingMultiplier(item, durationMonths);
    });
    return {
      revenue: null,
      estimatedCost: roundMoney(estimatedCost),
      estimatedProfit: null,
      estimatedMargin: null,
      pricedItems,
      totalItems: items.length,
      hasCompleteCostData: pricedItems === items.length,
      hasExchangeRate: false
    };
  }
  const exchangeRate = currency === 'USD'
    ? rawExchangeRate
    : 1;
  let revenue = 0;
  let pricedRevenue = 0;
  let estimatedCost = 0;
  let pricedItems = 0;

  items.forEach((item) => {
    const quotedRevenue = (Number(item.price) || 0) * (Number(item.quantity) || 0) * getBillingMultiplier(item, durationMonths);
    const lineRevenue = quotedRevenue * exchangeRate;
    revenue += lineRevenue;
    const unitCost = toOptionalNumber(item.estimatedCost);
    if (unitCost === null) return;
    pricedItems += 1;
    pricedRevenue += lineRevenue;
    estimatedCost += unitCost * (Number(item.quantity) || 0) * getBillingMultiplier(item, durationMonths);
  });

  const totals = calculateQuotationTotals(items, true, {
    durationMonths,
    discountType: options.discountType,
    discountValue: options.discountValue
  });
  const netRevenue = totals.subtotal * exchangeRate;
  const pricedShare = revenue > 0 ? pricedRevenue / revenue : 0;
  const pricedNetRevenue = netRevenue * pricedShare;
  const estimatedProfit = roundMoney(pricedNetRevenue - estimatedCost);
  return {
    revenue: roundMoney(netRevenue),
    estimatedCost: roundMoney(estimatedCost),
    estimatedProfit,
    estimatedMargin: pricedNetRevenue > 0
      ? roundPercentage((estimatedProfit / pricedNetRevenue) * 100)
      : 0,
    pricedItems,
    totalItems: items.length,
    hasCompleteCostData: pricedItems === items.length
  };
};

export const normalizeQuotationExchangeRate = ({
  currency,
  exchangeRate,
  exchangeRateSource,
  exchangeRateDate
}) => {
  if (currency !== 'USD') {
    return {
      exchange_rate: null,
      exchange_rate_source: null,
      exchange_rate_date: null
    };
  }

  const normalizedRate = toFiniteNumber(exchangeRate, 'Tasa de cambio', { min: Number.EPSILON });
  const normalizedDate = exchangeRateDate ? new Date(exchangeRateDate) : new Date();
  if (Number.isNaN(normalizedDate.getTime())) {
    throw new QuotationValidationError('Fecha de tasa de cambio inválida');
  }

  return {
    exchange_rate: normalizedRate,
    exchange_rate_source: exchangeRateSource === 'SUPERFINANCIERA_TRM' ? 'SUPERFINANCIERA_TRM' : 'MANUAL',
    exchange_rate_date: normalizedDate
  };
};

const serializePublicItem = (item) => ({
  name: String(item?.name || ''),
  description: String(item?.description || ''),
  ...normalizeProposalItemFields(item || {}),
  price: Number(item?.price) || 0,
  quantity: Number(item?.quantity) || 0,
  note: String(item?.note || ''),
  billingType: item?.billingType === 'ONE_TIME' ? 'ONE_TIME' : 'MONTHLY',
  ...(item?.scenarioId ? {
    scenarioId: String(item.scenarioId),
    scenarioName: String(item.scenarioName || 'Escenario'),
    scenarioDescription: String(item.scenarioDescription || ''),
    scenarioExternalBudget: toOptionalNumber(item.scenarioExternalBudget),
    scenarioExternalBudgetNote: String(item.scenarioExternalBudgetNote || ''),
    scenarioOrder: Number(item.scenarioOrder) || 0,
    selectedScenario: Boolean(item.selectedScenario),
    scenarioDiscountType: DISCOUNT_TYPES.has(item.scenarioDiscountType) ? item.scenarioDiscountType : null,
    scenarioDiscountValue: toOptionalNumber(item.scenarioDiscountValue) ?? 0,
    scenarioDiscountLabel: String(item.scenarioDiscountLabel || '')
  } : {})
});

export const isScenarioQuotation = (items = []) => Array.isArray(items) && items.some((item) => item?.scenarioId);

export const groupQuotationScenarios = (items = []) => {
  const groups = new Map();
  items.forEach((item) => {
    if (!item?.scenarioId) return;
    if (!groups.has(item.scenarioId)) groups.set(item.scenarioId, {
      id: item.scenarioId,
      name: item.scenarioName || 'Escenario',
      description: item.scenarioDescription || '',
      externalBudget: toOptionalNumber(item.scenarioExternalBudget),
      externalBudgetNote: item.scenarioExternalBudgetNote || '',
      order: Number(item.scenarioOrder) || 0,
      selected: Boolean(item.selectedScenario),
      discountType: DISCOUNT_TYPES.has(item.scenarioDiscountType) ? item.scenarioDiscountType : null,
      discountValue: toOptionalNumber(item.scenarioDiscountValue) ?? 0,
      discountLabel: item.scenarioDiscountLabel || '',
      items: []
    });
    groups.get(item.scenarioId).items.push(item);
  });
  return [...groups.values()].sort((a, b) => a.order - b.order);
};

export const serializePublicQuotation = (quotation) => {
  if (!quotation || !['ACTIVA', 'APROBADA'].includes(quotation.status)) return null;
  return serializeQuotationForClient(quotation);
};

/**
 * Lo que ve el cliente en su enlace. La vista previa del borrador usa esto mismo con lo que hay en el formulario, así
 * se ve exactamente igual antes de emitir (Francisco, 28 de noviembre de 2026: «quiero ver la propuesta antes de
 * emitirla»).
 */
export const serializeQuotationForClient = (quotation) => {
  if (!quotation) return null;
  const normalizedQuotation = normalizeQuotationTaxForCurrency(quotation);

  const publicFields = [
    'uuid_slug',
    'emisor_type',
    'status',
    'client_name',
    'client_company',
    'client_email',
    'client_phone',
    'is_tax_exempt',
    'duration_months',
    'discount_type',
    'discount_value',
    'discount_label',
    'discount_amount',
    'currency',
    'exchange_rate',
    'exchange_rate_source',
    'exchange_rate_date',
    'subtotal',
    'tax_amount',
    'total_amount',
    'terms_and_conditions',
    'created_at',
    'updated_at',
    'issued_at',
    'reactivated_at',
    'accepted_at',
    'expires_at'
  ];
  const serialized = Object.fromEntries(
    publicFields
      .filter((field) => normalizedQuotation[field] !== undefined)
      .map((field) => [field, normalizedQuotation[field]])
  );

  return {
    ...serialized,
    ...(normalizedQuotation.proposal_details ? { proposal_details: normalizeProposalDetails(normalizedQuotation.proposal_details) } : {}),
    items: Array.isArray(normalizedQuotation.items) ? normalizedQuotation.items.map(serializePublicItem) : []
  };
};

export const quotationProposalTotals = (items, isTaxExempt, options = {}) => {
  const scenarios = groupQuotationScenarios(items);
  return scenarios.length ? scenarios.map(scenario => ({
    id: scenario.id, name: scenario.name,
    totals: calculateQuotationTotals(scenario.items, isTaxExempt, { ...options, discountType: scenario.discountType, discountValue: scenario.discountValue })
  })) : [{ id: null, name: 'Propuesta completa', totals: calculateQuotationTotals(items, isTaxExempt, options) }];
};
