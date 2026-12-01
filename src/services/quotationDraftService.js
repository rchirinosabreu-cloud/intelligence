import crypto from 'node:crypto';
import {
  prepareQuotationItems, calculateQuotationTotals, buildNewQuotationValidity, resolveQuotationTaxExemption,
  normalizeQuotationDuration, normalizeQuotationDiscount, normalizeQuotationExchangeRate, isScenarioQuotation, quotationProposalTotals
} from './quotationDomainService.js';
import { buildContractTermsText, resolveSuggestedContractTermIds, termsWithProposalPayments } from './quotationContractTerms.js';
import { normalizeProposalDetails, plainTextToProposalHtml } from './quotationProposalDetails.js';
import { catalogServiceHtml } from './serviceCatalogDescription.js';
import { answerLabel, selectedServices, SERVICE_CATEGORIES } from '../lib/commercialRequestForm.js';
import { stageOrder, stageGroup } from '../lib/crmRules.js';
import { changeStage } from './crmService.js';
import { isProviderUnavailable } from '../lib/aiAvailability.js';
import { buildQuotationDraftRequest, applyModelDraft, generateQuotationDraft, leadContextForModel } from './quotationDraftAi.js';
import { fetchOfficialUsdCopRate } from './exchangeRateService.js';

// A quotation draft born from a CRM opportunity. The lines come from the model reading the whole request
// (quotationDraftAi.js) and, when the model cannot answer, from the catalog names the public form suggested.
// Either way the prices come from the catalog and the prospect's budget is a ceiling the code enforces.

const RECURRING_NAME = /mensual|marketing (inicial|b[aá]sico|est[aá]ndar|producci[oó]n ampliada|pro)\b|community management|administraci[oó]n|gesti[oó]n (de )?(meta|google|seo|linkedin|boost)|plan (reactivaci|presencia|impulso)|mantenimiento|soporte t[eé]cnico|apoyo mensual/i;

const fold = value => String(value || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/\s+/g, ' ').trim();

export const guessBillingType = name => (RECURRING_NAME.test(fold(name)) ? 'MONTHLY' : 'ONE_TIME');

export const formatQuotationCode = consecutive => `COT-${String(consecutive ?? 0).padStart(4, '0')}`;

// Item notes are printed for the client, so nothing internal goes there: the review hints live in the bitácora.
export const catalogItem = (service, quantity = 1) => ({
  serviceId: service.id,
  name: service.name,
  description: service.description || '',
  descriptionHtml: catalogServiceHtml(service),
  category: service.category,
  price: Number(service.valor_neto ?? service.precio_comercial_sugerido ?? 0),
  quantity: Math.max(1, Number(quantity) || 1),
  note: '',
  estimatedCost: service.costo_real_estimado ?? null,
  catalogFinalPrice: service.valor_neto ?? null,
  billingType: guessBillingType(service.name)
});

const catalogIndex = catalog => new Map(catalog.filter(service => service.activo !== false).map(service => [fold(service.name), service]));

/** A line the catalog does not have: price 0, for Francys to complete before issuing. */
export const customItem = ({ name, detail, category = null, quantity = 1 }) => {
  const description = detail && !/^Sin equivalente/i.test(detail) ? String(detail).slice(0, 600) : 'Alcance por definir con el cliente.';
  return {
    name,
    description,
    descriptionHtml: plainTextToProposalHtml(description),
    category,
    price: 0,
    quantity: Math.max(1, Number(quantity) || 1),
    note: '',
    estimatedCost: null,
    billingType: 'ONE_TIME'
  };
};

/** Fallback lines without the model: catalog items by exact (accent-insensitive) name, custom lines for the rest. */
export const draftItemsFromRequest = (request, catalog = []) => {
  const byName = catalogIndex(catalog);
  const items = [];
  const seen = new Set();
  for (const suggestion of request?.suggestedItems || []) {
    const service = suggestion.custom ? null : byName.get(fold(suggestion.name));
    const key = service ? `catalog:${service.id}` : `custom:${fold(suggestion.name)}`;
    if (seen.has(key)) continue;
    seen.add(key);
    items.push(service ? catalogItem(service, suggestion.quantity) : customItem({ name: suggestion.name, detail: suggestion.detail, category: suggestion.category, quantity: suggestion.quantity }));
  }
  return items;
};

// ---- the prospect's budget is a ceiling ----------------------------------------------------------------------
// Rodny, 2 de octubre de 2026: «si el cliente dijo que el presupuesto es de hasta 3 millones, la cotización no se
// puede salir de ahí». The draft compares what the client would pay (IVA included) with the figure they wrote.

const TAX_FACTOR = 1.19;

/** Families where a cheaper tier is the same service with less volume; ordered from cheapest to priciest. */
export const TIER_LADDERS = [
  ['Marketing Inicial – 6 contenidos', 'Marketing Básico – 8 contenidos', 'Marketing Estándar – 12 contenidos', 'Marketing Producción Ampliada – 12 contenidos', 'Marketing Pro – 20 contenidos'],
  ['Marca Plan Básico', 'Marca Plan Estándar', 'Marca Plan Pro'],
  ['Plan Reactivación Básica', 'Plan Presencia Activa', 'Plan Impulso Digital'],
  ['Administración básica Meta Ads', 'Administración de Meta Ads', 'Administración Meta Ads + Google Ads']
];

const parseMoney = value => {
  if (!value || value.undefined) return null;
  const number = Number(String(value.amount ?? value).replace(/[^0-9]/g, ''));
  return Number.isFinite(number) && number > 0 ? number : null;
};

/**
 * What the form said about money, as a ceiling the draft must respect.
 * MENSUAL caps what the client pays in any single month; the other scopes cap the whole proposal.
 */
export const budgetCeiling = (request, { usdRate = null } = {}) => {
  const answers = request?.answers || {};
  if (answers['budget.has'] !== 'SI') return null;
  const amount = parseMoney(answers['budget.amount']);
  if (!amount) return null;
  const currency = answers['budget.currency'] || 'COP';
  const scope = answers['budget.scope'];
  const base = { amount, currency, scope, scopeLabel: answerLabel('budget.scope', scope) || 'Presupuesto' };
  // En dólares la cotización sale en dólares (Francisco, 28 de noviembre de 2026: «20 contenidos, 200 mil pesos» en
  // una propuesta en dólares). Sin TRM, o en otra moneda, el tope no se aplica y se avisa.
  if (currency === 'USD' && Number(usdRate) > 0) return { ...base, unsupported: false, usdRate: Number(usdRate), taxFactor: 1, mode: scope === 'MENSUAL' ? 'MONTHLY' : 'TOTAL' };
  if (currency !== 'COP') return { ...base, unsupported: true };
  return { ...base, unsupported: false, mode: scope === 'MENSUAL' ? 'MONTHLY' : 'TOTAL' };
};

const itemCharge = (item, mode, durationMonths, taxFactor = TAX_FACTOR) => {
  const months = mode === 'TOTAL' && item.billingType === 'MONTHLY' ? durationMonths : 1;
  return Number(item.price || 0) * Number(item.quantity || 1) * months * taxFactor;
};

/** El catálogo con sus precios en dólares, a la TRM del día; costos y precio de lista siguen en pesos. */
export const catalogInUsd = (catalog, usdRate) => catalog.map(service => ({
  ...service,
  valor_neto: service.valor_neto == null ? service.valor_neto : Math.round((Number(service.valor_neto) / usdRate) * 100) / 100,
  precio_comercial_sugerido: service.precio_comercial_sugerido == null ? service.precio_comercial_sugerido : Math.round((Number(service.precio_comercial_sugerido) / usdRate) * 100) / 100
}));

/**
 * Keeps the draft under the ceiling, line by line and in the order of priority: a line that does not fit drops to
 * the priciest cheaper tier of its family that does; without one, it stays out. Every change is reported.
 * A monthly ceiling is about the fee: a one-time line (a landing page) does not consume it, but it is reported
 * apart so the team confirms it with the client instead of discovering it on the total.
 */
export const fitItemsToBudget = (items, ceiling, catalog = [], durationMonths = 1) => {
  if (!ceiling || ceiling.unsupported) return { items, changes: [] };
  const tax = ceiling.taxFactor ?? TAX_FACTOR;
  const byName = catalogIndex(catalog);
  const kept = [];
  const changes = [];
  let spent = 0;
  for (const item of items) {
    if (ceiling.mode === 'MONTHLY' && item.billingType === 'ONE_TIME') {
      kept.push(item);
      if (Number(item.price) > 0) changes.push({ kind: 'ONE_TIME_APART', name: item.name, charge: Math.round(itemCharge(item, 'MONTHLY', 1, tax)) });
      continue;
    }
    const charge = itemCharge(item, ceiling.mode, durationMonths, tax);
    if (spent + charge <= ceiling.amount) {
      kept.push(item);
      spent += charge;
      continue;
    }
    const ladder = TIER_LADDERS.find(names => names.some(name => fold(name) === fold(item.name)));
    const cheaper = ladder
      ? ladder.slice(0, ladder.findIndex(name => fold(name) === fold(item.name))).reverse()
        .map(name => byName.get(fold(name))).filter(Boolean).map(service => catalogItem(service, item.quantity))
        .find(candidate => candidate.price < item.price && spent + itemCharge(candidate, ceiling.mode, durationMonths, tax) <= ceiling.amount)
      : null;
    if (cheaper) {
      kept.push(cheaper);
      spent += itemCharge(cheaper, ceiling.mode, durationMonths, tax);
      changes.push({ kind: 'DOWNGRADED', from: item.name, to: cheaper.name });
    } else {
      changes.push({ kind: 'EXCLUDED', name: item.name });
    }
  }
  return { items: kept, changes };
};

const formatCop = value => `$${Math.round(value).toLocaleString('es-CO')}`;
const formatAmount = (value, currency) => (currency === 'USD' ? `US$${(Math.round(value * 100) / 100).toLocaleString('es-CO')}` : formatCop(value));

/** One sentence for the bitácora explaining what the ceiling did to the draft. */
export const describeBudgetFit = (ceiling, changes = []) => {
  if (!ceiling) return null;
  const figure = `${formatAmount(ceiling.amount, ceiling.currency)} ${ceiling.currency} (${ceiling.scopeLabel.toLowerCase()})`;
  if (ceiling.unsupported) return `Presupuesto indicado en ${ceiling.currency}: no se ajustó automáticamente, revisar contra ${figure}.`;
  const apart = changes.filter(change => change.kind === 'ONE_TIME_APART');
  const cuts = changes.filter(change => change.kind !== 'ONE_TIME_APART');
  const apartNote = apart.length ? ` Se cobra una sola vez, fuera del tope mensual: ${apart.map(change => `«${change.name}» (${formatAmount(change.charge, ceiling.currency)}${ceiling.currency === 'USD' ? '' : ' con IVA'})`).join(', ')}.` : '';
  if (!cuts.length) return `Dentro del presupuesto indicado: ${figure}.${apartNote}`;
  const parts = cuts.map(change => (change.kind === 'DOWNGRADED' ? `«${change.from}» bajó a «${change.to}»` : `«${change.name}» quedó fuera`));
  return `Ajustado al presupuesto de ${figure}: ${parts.join('; ')}.${apartNote}`;
};

const line = (label, value) => (value ? `${label}: ${value}` : null);

/** Human introduction for the proposal, built only from what the prospect wrote. */
export const draftIntroductionText = (lead, request) => {
  if (!request) {
    // Sin formulario (llegó por WhatsApp): lo que Bria averiguó en la conversación.
    const brief = (lead.whatsappContacts || []).map(contact => contact?.brief).find(value => value && typeof value === 'object');
    return [
      `Propuesta preparada a partir de nuestra conversación con ${lead.company || lead.contactName || 'el cliente'}.`,
      line('Lo que nos contó', brief?.summary),
      line('Servicio de interés', brief?.serviceInterest || lead.serviceInterest),
      line('Para cuándo', brief?.timeline)
    ].filter(Boolean).join('\n');
  }
  const answers = request?.answers || {};
  const services = selectedServices(answers).map(value => SERVICE_CATEGORIES.find(item => item.value === value)?.label).filter(Boolean);
  const budget = answers['budget.has'] === 'SI' && answers['budget.amount']?.amount
    ? `${answers['budget.amount'].amount} ${answers['budget.currency'] || 'COP'} (${answerLabel('budget.scope', answers['budget.scope'])})`
    : null;
  return [
    `Propuesta preparada a partir de la solicitud comercial de ${lead.company || lead.contactName || 'el cliente'}${request?.receivedAt ? ` recibida el ${new Date(request.receivedAt).toLocaleDateString('es-CO', { timeZone: 'America/Bogota', day: 'numeric', month: 'long', year: 'numeric' })}` : ''}.`,
    line('Lo que nos contó', answers.need),
    services.length ? line('Servicios de interés', services.join(', ')) : null,
    answers.startWhen ? line('Inicio deseado', answerLabel('startWhen', answers.startWhen)) : null,
    answers.hasKeyDate === 'SI' && answers.keyDate ? line('Fecha importante', `${answers.keyDate}${answers.keyDateNote ? ` · ${answers.keyDateNote}` : ''}`) : null,
    budget ? line('Presupuesto indicado', budget) : null,
    answers['amc.interest'] && answers['amc.interest'] !== 'NO' ? line('Interés en AMC', `${answerLabel('amc.interest', answers['amc.interest'])}${answers['amc.plan'] ? ` · ${answerLabel('amc.plan', answers['amc.plan'])}` : ''}`) : null
  ].filter(Boolean).join('\n');
};

/**
 * Months the proposal covers when nobody said: one. Rodny, 2 de octubre de 2026: the form never asks for how
 * long, so a 3-month default turned a «3 millones al mes» request into a 7.4-million document. Only an annual
 * budget implies a term.
 */
const durationFor = (items, ceiling) => {
  if (!items.some(item => item.billingType === 'MONTHLY')) return 1;
  return ceiling && !ceiling.unsupported && ceiling.scope === 'ANUAL' ? 12 : 1;
};

/**
 * Pure: the request body a human would have sent to POST /api/quotations for this lead, plus what the budget did.
 * `ai` is the model's reading of the request (applyModelDraft); without it the form's suggested lines are used.
 */
export const buildDraftBody = (lead, request, catalog = [], { ai = null, usdRate = null } = {}) => {
  const ceiling = budgetCeiling(request, { usdRate });
  const inUsd = ceiling?.currency === 'USD' && !ceiling.unsupported;
  const priced = inUsd ? catalogInUsd(catalog, ceiling.usdRate) : catalog;
  const suggested = ai ? ai.items : draftItemsFromRequest(request, priced);
  const durationMonths = ai ? ai.durationMonths : durationFor(suggested, ceiling);
  const { items, changes } = fitItemsToBudget(suggested, ceiling, priced, durationMonths);
  return {
    emisor_type: 'BRAIN_STUDIO',
    status: 'BORRADOR',
    client_name: lead.contactName || lead.company || 'Borrador',
    client_company: lead.company || null,
    client_type: lead.company ? 'EMPRESA' : 'PERSONA_NATURAL',
    client_email: lead.email || '',
    client_phone: lead.phone || '',
    currency: inUsd ? 'USD' : 'COP',
    ...(inUsd ? { exchange_rate: ceiling.usdRate, exchange_rate_source: 'SUPERFINANCIERA_TRM', exchange_rate_date: new Date() } : {}),
    duration_months: items.some(item => item.billingType === 'MONTHLY') ? durationMonths : 1,
    items,
    proposal_details: { version: 1, title: `Propuesta para ${lead.company || lead.contactName || 'el cliente'}`, introductionHtml: plainTextToProposalHtml(draftIntroductionText(lead, request)) },
    budget: ceiling ? { amount: ceiling.amount, currency: ceiling.currency, scopeLabel: ceiling.scopeLabel, unsupported: ceiling.unsupported, changes } : null
  };
};

/** Same composition the controller does for a manual creation, reduced to what a draft needs. */
export const composeDraftRecord = (body, catalogServices, now = new Date()) => {
  const preparedItems = prepareQuotationItems(body.items, catalogServices);
  const durationMonths = normalizeQuotationDuration(body.duration_months);
  const discount = normalizeQuotationDiscount({});
  const exchangeRateSnapshot = normalizeQuotationExchangeRate({ currency: body.currency, exchangeRate: body.exchange_rate, exchangeRateSource: body.exchange_rate_source, exchangeRateDate: body.exchange_rate_date });
  const isTaxExempt = resolveQuotationTaxExemption({ currency: body.currency, emisorType: body.emisor_type, clientType: body.client_type });
  const scenarioMode = isScenarioQuotation(preparedItems);
  const totals = scenarioMode
    ? { subtotal: 0, discountAmount: 0, taxAmount: 0, totalAmount: 0 }
    : calculateQuotationTotals(preparedItems, isTaxExempt, { durationMonths, discountType: discount.discountType, discountValue: discount.discountValue });
  const terms = buildContractTermsText(resolveSuggestedContractTermIds(catalogServices, { currency: body.currency, isTaxExempt }));
  const proposalDetails = normalizeProposalDetails(body.proposal_details, { issue: false, totalsByScenario: quotationProposalTotals(preparedItems, isTaxExempt, { durationMonths, ...discount }) });
  return {
    uuid_slug: crypto.randomUUID(),
    emisor_type: body.emisor_type,
    status: 'BORRADOR',
    client_name: body.client_name,
    client_company: body.client_type === 'EMPRESA' ? body.client_company : null,
    client_email: body.client_email || '',
    client_phone: body.client_phone || '',
    is_tax_exempt: isTaxExempt,
    items: preparedItems,
    ...(proposalDetails ? { proposal_details: proposalDetails } : {}),
    duration_months: durationMonths,
    discount_type: null,
    discount_value: 0,
    discount_label: null,
    discount_amount: totals.discountAmount,
    currency: body.currency,
    ...exchangeRateSnapshot,
    subtotal: totals.subtotal,
    tax_amount: totals.taxAmount,
    total_amount: totals.totalAmount,
    terms_and_conditions: termsWithProposalPayments(terms, false),
    created_at: now,
    ...buildNewQuotationValidity('BORRADOR', now)
  };
};

const notFound = () => Object.assign(new Error('Oportunidad no encontrada.'), { statusCode: 404 });

/** Why the draft came out without the model, in words the team understands. */
export const humanizeDraftAiFailure = error => {
  if (error?.code === 'AI_SCOPE_REQUIRED' || error?.code === 'AI_GOVERNANCE_BLOCKED') return 'Gobierno de IA bloqueó el envío.';
  if (error?.code === 'OPENAI_NOT_CONFIGURED') return 'la IA no está configurada en este servidor.';
  if (isProviderUnavailable(error)) return 'el proveedor de IA no estaba disponible.';
  if (error instanceof SyntaxError) return 'la respuesta del modelo no se pudo leer.';
  return `${String(error?.message || 'error desconocido').slice(0, 160)}.`;
};

/**
 * Asks the model to read the request and choose lines. Any failure degrades to the form's suggested lines,
 * and the bitácora says so: Francys must know when a draft came out without the brief being read.
 */
const readRequestWithModel = async ({ lead, request, catalog, generate, usdRate = null }) => {
  const context = leadContextForModel(lead);
  if ((!request && !context) || typeof generate !== 'function') return { ai: null, failure: null };
  try {
    const ceiling = budgetCeiling(request, { usdRate });
    const priced = ceiling?.currency === 'USD' && !ceiling.unsupported ? catalogInUsd(catalog, ceiling.usdRate) : catalog;
    const { draft, model } = await generate(buildQuotationDraftRequest({ lead, request, catalog, ceiling, context }));
    return { ai: { ...applyModelDraft(draft, priced, { catalogItem, customItem }), model: model || null }, failure: null };
  } catch (error) {
    console.error('[QuotationDraft] El modelo no pudo armar el borrador:', error?.message || error);
    return { ai: null, failure: humanizeDraftAiFailure(error) };
  }
};

const bulletList = (title, lines = []) => (lines.length ? [`${title}:`, ...lines.map(line => `- ${line}`)].join('\n') : null);

/**
 * Creates a BORRADOR quotation linked to the lead and logs it in the lead's bitácora.
 * With an open draft already on the lead nothing is created, automatic or manual: the caller opens that one
 * (Elisa, 13 de noviembre de 2026: Party Planner ended up with the automatic COT-0055 and a hand-made COT-0056).
 * A second alternative is created from Cotizaciones. `generate` is the model transport (injected by tests).
 */
export const createQuotationDraftForLead = async (db, leadId, actor = {}, { now = new Date(), auto = false, generate = generateQuotationDraft, fetchRate = fetchOfficialUsdCopRate } = {}) => {
  const lead = await db.crmLead.findUnique({ where: { id: leadId }, include: {
    request: true, quotations: { select: { id: true, status: true, consecutive: true, items: true } },
    whatsappContacts: { select: { brief: true } },
    whatsappMessages: { orderBy: { occurredAt: 'desc' }, take: 60, select: { direction: true, authorName: true, text: true, occurredAt: true } },
    activities: { orderBy: { occurredAt: 'desc' }, take: 20, select: { type: true, note: true, result: true, occurredAt: true } }
  } });
  if (!lead || lead.archivedAt) throw notFound();
  const open = (lead.quotations || []).find(quotation => quotation.status === 'BORRADOR');
  // Un borrador vacío (salió sin nada que leer) se vuelve a armar en el mismo, en vez de quedarse vacío para siempre.
  const refill = open && !auto && Array.isArray(open.items) && open.items.length === 0 ? open : null;
  if (open && !refill) {
    return { created: false, reason: 'already-has-draft', quotation: { id: open.id, code: formatQuotationCode(open.consecutive), status: open.status } };
  }
  const catalog = await db.serviceCatalog.findMany({ where: { activo: true } });
  let usdRate = null, rateFailure = null;
  if (lead.request?.answers?.['budget.has'] === 'SI' && lead.request?.answers?.['budget.currency'] === 'USD') {
    try { usdRate = Number((await fetchRate()).rate) || null; } catch (error) { rateFailure = error?.message || 'sin respuesta'; }
  }
  const { ai, failure } = await readRequestWithModel({ lead, request: lead.request, catalog, generate, usdRate });
  const body = buildDraftBody(lead, lead.request, catalog, { ai, usdRate });
  const used = catalog.filter(service => body.items.some(item => item.serviceId === service.id));
  const data = { ...composeDraftRecord(body, used, now), lead_id: lead.id };
  const customLines = body.items.filter(item => !item.serviceId).length;
  const budgetNote = describeBudgetFit(budgetCeiling(lead.request, { usdRate }), body.budget?.changes);
  const note = [
    `${auto ? 'Borrador de cotización generado automáticamente' : 'Borrador de cotización creado'}: ${formatQuotationCode('{code}')} con ${body.items.length} ${body.items.length === 1 ? 'línea' : 'líneas'}${customLines ? ` (${customLines} personalizada${customLines === 1 ? '' : 's'} por tarifar)` : ''}.`,
    ai?.summary || null,
    bulletList('Por qué cada línea', ai?.reasons),
    bulletList('Pendientes antes de emitir', ai?.pending),
    budgetNote,
    failure ? `Se armó sin leer el brief con IA (${failure}) a partir de las casillas del formulario: revisar con más cuidado.` : null,
    rateFailure ? `El cliente habla en dólares pero no se pudo consultar la TRM (${rateFailure}): el borrador quedó en pesos, cámbialo a USD en Cotizaciones.` : null,
    !lead.request && !ai ? 'La oportunidad no tiene solicitud del formulario ni conversación para leer: el borrador sale con los datos de contacto.' : null,
    !lead.request && ai ? 'Armado a partir de la conversación de WhatsApp y la bitácora (no llenó el formulario).' : null
  ].filter(Boolean).join('\n');
  return db.$transaction(async tx => {
    const { uuid_slug: _slug, created_at: _created, ...refillData } = data;
    const quotation = refill ? await tx.quotation.update({ where: { id: refill.id }, data: refillData }) : await tx.quotation.create({ data });
    const code = formatQuotationCode(quotation.consecutive);
    await tx.crmActivity.create({
      data: {
        leadId: lead.id, type: 'NOTA', occurredAt: now, authorId: actor.userId || actor.id || null,
        note: note.replace(formatQuotationCode('{code}'), code),
        result: 'Pendiente de revisión en Cotizaciones antes de emitir.',
        nextAction: 'Revisar el borrador de cotización y emitirlo.'
      }
    });
    await tx.crmLead.update({ where: { id: lead.id }, data: { updatedAt: now, lastActivityAt: now } });
    return {
      created: true,
      quotation: { id: quotation.id, code, status: quotation.status, total: Number(quotation.total_amount), currency: quotation.currency, itemCount: body.items.length, customLines },
      budget: body.budget,
      ai: { used: Boolean(ai), model: ai?.model || null, pending: ai?.pending || [], failure }
    };
  });
};

/**
 * Al emitir una cotización, los otros borradores de la misma oportunidad quedan reemplazados (Elisa, 13 de noviembre
 * de 2026: «si se hace un primer borrador y luego se edita y se emite, debería quedar solo la que se emite»). No se
 * borran: pasan a `REEMPLAZADA`, salen de la lista y la bitácora dice cuáles y por cuál. Devuelve sus códigos.
 */
export const supersedeSiblingDrafts = async (db, quotation, actor = {}, { now = new Date() } = {}) => {
  if (!quotation?.id || !quotation?.lead_id) return [];
  const drafts = await db.quotation.findMany({ where: { lead_id: quotation.lead_id, status: 'BORRADOR', id: { not: quotation.id } }, select: { id: true, consecutive: true } });
  if (!drafts.length) return [];
  await db.quotation.updateMany({ where: { id: { in: drafts.map(draft => draft.id) }, status: 'BORRADOR' }, data: { status: 'REEMPLAZADA' } });
  const codes = drafts.map(draft => formatQuotationCode(draft.consecutive)).sort();
  const issued = formatQuotationCode(quotation.consecutive);
  await db.crmActivity.create({
    data: {
      leadId: quotation.lead_id, type: 'NOTA', occurredAt: now, authorId: actor.userId || actor.id || null,
      note: codes.length === 1
        ? `Al emitir ${issued} quedó reemplazado el borrador ${codes[0]}. Se conserva con su historial, fuera de la lista.`
        : `Al emitir ${issued} quedaron reemplazados los borradores ${codes.join(', ')}. Se conservan con su historial, fuera de la lista.`
    }
  });
  return codes;
};

/**
 * Keeps the lead in step with its quotation: issued → PROPUESTA_ENVIADA, accepted → APROBADA, project enabled after
 * formalization (contract and advance, or an exception) → GANADO. Never moves it backwards, and never reopens a lead
 * closed as lost or discarded.
 */
const STAGE_FOR_EVENT = { ISSUED: 'PROPUESTA_ENVIADA', ACCEPTED: 'APROBADA', ENABLED: 'GANADO' };
export const syncLeadStageFromQuotation = async (db, quotation, event, { now = new Date() } = {}) => {
  if (!quotation?.lead_id) return null;
  const target = STAGE_FOR_EVENT[event] || null;
  if (!target) return null;
  const lead = await db.crmLead.findUnique({ where: { id: quotation.lead_id }, select: { id: true, stage: true } });
  if (!lead) return null;
  if (stageGroup(lead.stage) === 'GANADO' || stageOrder(lead.stage) >= stageOrder(target)) return null;
  const code = formatQuotationCode(quotation.consecutive);
  const note = {
    ISSUED: `Cotización ${code} emitida al cliente.`,
    ACCEPTED: `El cliente aceptó la cotización ${code}.`,
    ENABLED: `Automático: proyecto de la cotización ${code} formalizado. Ya es cliente.`
  }[event];
  return changeStage(db, lead.id, { stage: target, note }, {}, now);
};

