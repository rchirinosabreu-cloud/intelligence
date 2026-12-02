import DOMPurify from 'isomorphic-dompurify';

export class ProposalValidationError extends Error {
  constructor(message) { super(message); this.name = 'ProposalValidationError'; this.statusCode = 400; }
}
const fail = message => { throw new ProposalValidationError(message); };
// Rodny, 27 de noviembre de 2026: «no necesito tantos frenos». Los topes solo protegen al servidor de un texto absurdo.
const text = (value, max = 5000) => {
  const result = String(value ?? '').trim();
  if (result.length > max) fail(`El texto supera el límite de ${max} caracteres`);
  return result;
};
const list = (value, max) => {
  if (value === undefined) return [];
  if (!Array.isArray(value) || value.length > max || value.some(row => !row || typeof row !== 'object' || Array.isArray(row))) fail(`Lista inválida; límite de ${max} elementos`);
  return value;
};
const unique = rows => { if (new Set(rows.map(row => row.id)).size !== rows.length) fail('Hay identificadores duplicados'); };
export const safeProposalLink = value => {
  try { const url = new URL(String(value)); return ['https:', 'http:'].includes(url.protocol) ? url.href : null; } catch { return null; }
};
export const sanitizeProposalHtml = value => {
  const html = text(value, 500000);
  const fragment = DOMPurify.sanitize(html, {
    // `mark` es el resaltado de la barra del editor y `start` deja que una lista numerada siga en «2.» después de
    // un párrafo: sin ellos el formato se perdía al guardar (Rodny, 23 de noviembre de 2026: «el resaltado no sirve»).
    ALLOWED_TAGS: ['p', 'h1', 'h2', 'h3', 'strong', 'b', 'em', 'i', 'u', 'mark', 'ul', 'ol', 'li', 'br', 'a'],
    ALLOWED_ATTR: ['href', 'start'], RETURN_DOM: true
  });
  fragment.querySelectorAll('[start]').forEach(node => {
    const start = Number(node.getAttribute('start'));
    if (node.nodeName === 'OL' && Number.isInteger(start) && start > 1 && start < 10000) node.setAttribute('start', String(start)); else node.removeAttribute('start');
  });
  fragment.querySelectorAll('a').forEach(link => {
    const href = safeProposalLink(link.getAttribute('href'));
    if (href) link.setAttribute('href', href); else link.removeAttribute('href');
  });
  return fragment.innerHTML;
};
export const proposalRichTextBlocks = value => {
  const root = DOMPurify.sanitize(sanitizeProposalHtml(value), { RETURN_DOM: true });
  const blocks = [];
  let current = null;
  const walk = (node, marks = {}, context = {}) => {
    if (node.nodeType === 3) {
      if (!current) {
        if (!node.textContent.trim()) return;
        // Un segundo párrafo dentro de la misma viñeta sigue sangrado, sin repetir la viñeta ni el número.
        const { item, ...rest } = context;
        current = { ...rest, ...(item?.used ? { continuation: true } : {}), runs: [] };
        if (item) item.used = true;
        blocks.push(current);
      }
      current.runs.push({ text: node.textContent, ...marks }); return;
    }
    const tag = node.nodeName.toLowerCase();
    const block = ['p', 'h1', 'h2', 'h3', 'li'].includes(tag);
    const next = { ...marks };
    if (['strong', 'b'].includes(tag)) next.bold = true;
    if (['em', 'i'].includes(tag)) next.italic = true;
    if (tag === 'u') next.underline = true;
    if (tag === 'mark') next.highlight = true;
    if (tag === 'a' && safeProposalLink(node.getAttribute('href'))) next.href = safeProposalLink(node.getAttribute('href'));
    const ctx = { ...context, ...(/^h[123]$/.test(tag) ? { heading: Number(tag[1]) } : {}) };
    if (tag === 'li') {
      // Cada viñeta sabe a qué nivel está (lista dentro de lista) y, si es numerada, con qué número sigue.
      const level = context.bullet ? (context.level || 0) + 1 : 0;
      Object.assign(ctx, { bullet: true, item: { used: false } });
      if (level) ctx.level = level; else delete ctx.level;
      delete ctx.ordinal;
      if (node.parentNode?.nodeName === 'OL') ctx.ordinal = (Number(node.parentNode.getAttribute('start')) || 1) + [...node.parentNode.children].filter(child => child.nodeName === 'LI').indexOf(node);
    }
    if (block) current = null;
    if (tag === 'br') walk({ nodeType: 3, textContent: '\n' }, next, ctx);
    else node.childNodes.forEach(child => walk(child, next, ctx));
    if (block) current = null;
  };
  root.childNodes.forEach(node => walk(node));
  return blocks.filter(block => block.runs.some(run => run.text.trim()));
};
export const proposalPlainText = html => proposalRichTextBlocks(html).map(block => block.runs.map(run => run.text).join('')).join('\n');
export const plainTextToProposalHtml = value => String(value || '').split('\n').map(line => `<p>${line.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')}</p>`).join('');

export const normalizeExecution = value => {
  if (!value) return null;
  const min = Number(value.min), max = Number(value.max ?? value.min);
  if (!Number.isInteger(min) || min < 1 || !Number.isInteger(max) || max < min || max > 3650 || !['DAYS', 'WEEKS', 'MONTHS'].includes(value.unit)) fail('La duración de ejecución no es válida');
  return { min, max, unit: value.unit, startNote: text(value.startNote, 5000) };
};
export const formatExecution = value => value ? `${value.min}${value.max !== value.min ? `–${value.max}` : ''} ${{ DAYS: 'días', WEEKS: 'semanas', MONTHS: 'meses' }[value.unit]}${value.startNote ? ` · ${value.startNote}` : ''}` : '';
export const normalizeProposalItemFields = item => ({
  ...(item.descriptionHtml !== undefined ? { descriptionHtml: sanitizeProposalHtml(item.descriptionHtml), description: proposalPlainText(item.descriptionHtml) } : {}),
  ...(item.group !== undefined ? { group: text(item.group) } : {}),
  ...(item.execution !== undefined ? { execution: normalizeExecution(item.execution) } : {}),
  ...(item.hoursLimit !== undefined ? { hoursLimit: normalizeHoursLimit(item.hoursLimit) } : {})
});
// Un tope de horas al mes para un servicio abierto (Francisco, 28 de noviembre de 2026: «actualizar todas las
// presentaciones, pero delimitado a 8 horas al mes», para que no se desborde). Vacío o 0 = sin tope.
export function normalizeHoursLimit(value) {
  if (value === null || value === '' || value === undefined) return null;
  const hours = Number(value);
  if (!Number.isFinite(hours) || hours < 0 || hours > 744) fail('Las horas al mes deben estar entre 0 y 744');
  return hours ? Math.round(hours * 10) / 10 : null;
}
export const formatHoursLimit = hours => (hours ? `Hasta ${String(hours).replace('.', ',')} ${hours === 1 ? 'hora' : 'horas'} al mes` : '');
const cents = value => {
  const number = Number(value);
  const result = Math.round(number * 100);
  if (!Number.isFinite(number) || number < 0 || !Number.isSafeInteger(result)) fail('Importe fuera del rango permitido');
  return result;
};
// Largest remainder in integer cents: no money is created by installment rounding.
const allocate = (amount, weights) => {
  const sum = weights.reduce((a, b) => a + BigInt(b), 0n);
  if (!sum) return weights.map(() => 0);
  const products = weights.map(w => BigInt(amount) * BigInt(w));
  const values = products.map(product => Number(product / sum));
  const order = products.map((product, index) => ({ index, rest: product % sum })).sort((a, b) => a.rest === b.rest ? a.index - b.index : a.rest > b.rest ? -1 : 1);
  const remaining = amount - values.reduce((a, b) => a + b, 0);
  for (let i = 0; i < remaining; i++) values[order[i].index]++;
  return values;
};
// Cuotas iguales en centavos: la última se lleva el resto, así siempre suman exacto (640 entre 3 = 213,33 + 213,33 + 213,34).
export const equalInstallmentValues = (total, count) => {
  const totalCents = Math.round((Number(total) || 0) * 100), base = Math.floor(totalCents / count);
  return Array.from({ length: count }, (_, i) => (i === count - 1 ? totalCents - base * (count - 1) : base) / 100);
};
// Qué reparte el plan (Rodny, 2 de diciembre de 2026, tras la reunión de Francisco con Francys: con 5.000.000 de pago
// único y 200.000 al mes por 13 meses, el 50 % de anticipo salía en 3.800.000). Con `base: 'ONE_TIME'` y una
// propuesta que mezcla pagos únicos y mensualidades, el plan reparte solo los pagos únicos, con su parte del
// descuento y del impuesto; la mensualidad se cobra aparte. Un plan sin `base` reparte todo, como siempre.
export const paymentPlanBase = (plan, totals) => {
  const total = cents(totals.totalAmount), tax = cents(totals.taxAmount);
  const oneTime = Number(totals.oneTimeSubtotal) || 0, monthly = Number(totals.monthlySubtotal) || 0, gross = Number(totals.grossSubtotal) || 0;
  const mixed = oneTime > 0 && monthly > 0 && gross > 0;
  if (plan?.base !== 'ONE_TIME' || !mixed) return { amount: total, tax, total, mixed, split: false, monthly: 0 };
  const amount = Math.round(total * oneTime / gross), months = Math.max(1, Number(totals.durationMonths) || 1);
  return { amount, tax: Math.round(tax * oneTime / gross), total, mixed, split: true, monthly: Math.round((total - amount) / months) / 100, months };
};
export const calculateProposalPayments = (plan, totals) => {
  const { amount, tax } = paymentPlanBase(plan, totals);
  if (tax > amount) fail('El impuesto supera el total');
  // Una cuota en cero no cuenta: al emitir se descarta (ver normalizeProposalDetails).
  const installments = plan.installments.filter(row => cents(row.value) > 0);
  const weights = installments.map(row => cents(row.value));
  if (!weights.length) fail('Escribe el valor de al menos una cuota');
  const sum = weights.reduce((a, b) => a + b, 0);
  if (plan.mode === 'PERCENTAGE' && sum !== 10000) fail(`Los porcentajes suman ${(sum / 100).toLocaleString('es-CO')}% y deben sumar 100%`);
  if (plan.mode === 'FIXED' && sum !== amount) fail(`Las cuotas suman ${(sum / 100).toLocaleString('es-CO')} y el total es ${(amount / 100).toLocaleString('es-CO')}`);
  if (!['FIXED', 'PERCENTAGE'].includes(plan.mode)) fail('Modalidad de cuotas inválida');
  const amounts = plan.mode === 'FIXED' ? weights : allocate(amount, weights);
  const taxes = allocate(tax, amounts);
  return installments.map((row, i) => ({ ...row, amount: amounts[i] / 100, taxAmount: taxes[i] / 100, baseAmount: (amounts[i] - taxes[i]) / 100 }));
};
export const paymentPlanForScenario = (details, scenarioId = null) => details?.paymentPlans?.find(plan => plan.scenarioId === scenarioId) || details?.paymentPlans?.find(plan => plan.scenarioId === null) || null;
export const formatInstallmentDue = row => row.dueType === 'DATE' ? row.date?.split('-').reverse().join('/') : row.dueType === 'AFTER_START' ? `${row.days} días después del inicio` : row.milestone;

export const normalizeProposalDetails = (value, { issue = false, totalsByScenario } = {}) => {
  if (value === null || value === undefined) return null;
  if (typeof value !== 'object' || Array.isArray(value) || value.version !== 1) fail('Versión de propuesta no compatible');
  if (JSON.stringify(value).length > 3000000) fail('La propuesta supera el límite de contenido');
  const phases = list(value.phases, 20).map(phase => ({
    id: text(phase.id, 100), title: text(phase.title), execution: normalizeExecution(phase.execution),
    starts: ['AT_START', 'AFTER_PREVIOUS', 'PARALLEL'].includes(phase.starts) ? phase.starts : 'AFTER_PREVIOUS',
    descriptionHtml: sanitizeProposalHtml(phase.descriptionHtml), completion: text(phase.completion, 5000)
  }));
  if (phases.some(phase => !phase.id || (issue && !phase.title))) fail('Cada etapa necesita nombre e identificador');
  unique(phases);
  const paymentPlans = list(value.paymentPlans, 10).map(plan => {
    if (!['PERCENTAGE', 'FIXED'].includes(plan.mode)) fail('Modalidad de cuotas inválida');
    // Sin frenos (Francisco, 28 de noviembre de 2026: «eso es un complejo, voy a quitar eso»): al emitir, una cuota en
    // cero se descarta, una sin nombre se llama «Cuota N» y un hito sin describir queda «Por acordar».
    const rows = list(plan.installments, 24).map(row => {
      const parsed = { id: text(row.id, 100), label: text(row.label), value: Number(row.value || 0), dueType: row.dueType, date: text(row.date, 10), days: Number(row.days || 0), milestone: text(row.milestone, 5000) };
      if (!parsed.id || !Number.isFinite(parsed.value) || parsed.value < 0 || Math.abs(parsed.value * 100 - Math.round(parsed.value * 100)) > 0.001) fail('Cuota inválida; usa hasta dos decimales');
      if (!['DATE', 'MILESTONE', 'AFTER_START'].includes(parsed.dueType)) fail('Vencimiento de cuota inválido');
      return parsed;
    });
    const installments = (issue ? rows.filter(row => row.value > 0) : rows).map((parsed, index) => {
      if (issue) {
        if (!parsed.label) parsed.label = `Cuota ${index + 1}`;
        if (parsed.dueType === 'DATE' && (!/^\d{4}-\d{2}-\d{2}$/.test(parsed.date) || Number.isNaN(Date.parse(parsed.date)) || new Date(parsed.date).toISOString().slice(0, 10) !== parsed.date)) fail(`Elige la fecha de la cuota ${index + 1}`);
        if (parsed.dueType === 'MILESTONE' && !parsed.milestone) parsed.milestone = 'Por acordar';
        if (parsed.dueType === 'AFTER_START' && (!Number.isInteger(parsed.days) || parsed.days < 0 || parsed.days > 3650)) fail(`Revisa los días de la cuota ${index + 1}`);
      }
      return parsed;
    });
    unique(installments);
    return { scenarioId: plan.scenarioId ? text(plan.scenarioId, 100) : null, mode: plan.mode, ...(plan.base === 'ONE_TIME' ? { base: 'ONE_TIME' } : {}), installments };
  }).filter(plan => !issue || plan.installments.length);
  if (new Set(paymentPlans.map(plan => plan.scenarioId)).size !== paymentPlans.length) fail('Plan de pagos duplicado');
  if (totalsByScenario) {
    if (paymentPlans.some(plan => plan.scenarioId && !totalsByScenario.some(scenario => scenario.id === plan.scenarioId))) fail('El plan pertenece a un escenario inexistente');
    if (issue && paymentPlans.length) for (const scenario of totalsByScenario) {
      const plan = paymentPlanForScenario({ paymentPlans }, scenario.id);
      if (!plan) fail('Falta un plan de pagos para un escenario');
      calculateProposalPayments(plan, scenario.totals);
    }
  }
  return {
    version: 1, title: text(value.title), execution: normalizeExecution(value.execution), phases,
    ...Object.fromEntries(['introductionHtml', 'referencesHtml', 'bonusHtml', 'exclusionsHtml'].map(key => [key, sanitizeProposalHtml(value[key])])),
    paymentPlans, paymentTermsConfirmed: value.paymentTermsConfirmed === true,
    // «Un valor global … no quiero desgloses» (Francisco, 28 de noviembre de 2026): el cliente ve qué incluye cada
    // servicio y solo el total, para que no pida quitar ítems.
    hideItemPrices: value.hideItemPrices === true
  };
};
