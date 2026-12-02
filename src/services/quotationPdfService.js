import { readFileSync } from 'node:fs';
import { agencyTimeZone } from '../lib/agencyTime.js';
import { agencyAccentForeground, readAgencyBranding } from '../lib/agencyBranding.js';
import { jsPDF } from 'jspdf';
import { parseContractTermsText } from './quotationContractTerms.js';
import { calculateQuotationTotals, groupQuotationScenarios } from './quotationDomainService.js';
import { proposalRichTextBlocks, plainTextToProposalHtml, formatExecution, formatHoursLimit, paymentPlanForScenario, calculateProposalPayments, paymentPlanBase, formatInstallmentDue } from './quotationProposalDetails.js';

const PAGE = { width: 210, height: 297, left: 18, right: 18, top: 18, bottom: 20 };
const CONTENT_WIDTH = PAGE.width - PAGE.left - PAGE.right;
// «Antes / ahora por mes» (Francisco, 28 de noviembre de 2026): con descuento, la mensualidad sale tachada y debajo la
// que paga el cliente; sin descuento, una sola línea como siempre.
const monthlyInvestmentLines = (amounts) => {
  if (!(amounts.monthlySubtotal > 0)) return [];
  if (amounts.discountAmount > 0 && amounts.monthlyAfterDiscount < amounts.monthlySubtotal) return [
    { label: 'Mensualidad antes del descuento', amount: amounts.monthlySubtotal, isOriginal: true },
    { label: 'Mensualidad con descuento', amount: amounts.monthlyAfterDiscount }
  ];
  return [{ label: 'Inversión mensual', amount: amounts.monthlySubtotal }];
};

export const PDF_LAYOUT = {
  serviceDescriptionWidth: 112,
  serviceTitleWidth: 94,
  rightEdge: PAGE.width - PAGE.right
};
const COLORS = {
  ink: [24, 24, 27],
  muted: [82, 82, 91],
  subtle: [161, 161, 170],
  border: [228, 228, 231],
  surface: [250, 250, 250],
  brand: [0, 133, 156],
  brandSoft: [232, 247, 249],
  brandInk: [0, 133, 156],
  discount: [4, 120, 87],
  discountSoft: [220, 252, 231],
  white: [255, 255, 255],
  highlight: [253, 230, 138]
};

// Helpers that draw additional pages reuse the palette of this particular PDF.
const documentPalettes = new WeakMap();
const paletteFor = doc => documentPalettes.get(doc) || COLORS;
const rgb = hex => hex.slice(1).match(/../g).map(pair => parseInt(pair, 16));
const prepareAgencyPalette = (doc, accent) => {
  if (!accent) return COLORS;
  const brand = rgb(accent);
  const onBrand = rgb(agencyAccentForeground(accent));
  const colors = {
    ...COLORS, brand, onBrand,
    brandInk: onBrand[0] === 0 ? brand.map(channel => Math.round(channel * 0.42)) : brand,
    brandSoft: brand.map(channel => Math.round(245 + channel * 10 / 255))
  };
  documentPalettes.set(doc, colors);
  return colors;
};

let cachedFonts;
let cachedBrainstudioWordmark;

const getFonts = () => {
  if (!cachedFonts) {
    cachedFonts = {
      regular: readFileSync(new URL('../assets/fonts/WorkSans-Regular.ttf', import.meta.url)).toString('base64'),
      bold: readFileSync(new URL('../assets/fonts/WorkSans-Bold.ttf', import.meta.url)).toString('base64')
    };
  }
  return cachedFonts;
};

const registerFonts = (doc) => {
  const fonts = getFonts();
  doc.addFileToVFS('WorkSans-Regular.ttf', fonts.regular);
  doc.addFont('WorkSans-Regular.ttf', 'WorkSans', 'normal');
  doc.addFileToVFS('WorkSans-Bold.ttf', fonts.bold);
  doc.addFont('WorkSans-Bold.ttf', 'WorkSans', 'bold');
  doc.setFont('WorkSans', 'normal');
};

const getBrainstudioWordmark = () => {
  if (!cachedBrainstudioWordmark) {
    cachedBrainstudioWordmark = `data:image/png;base64,${readFileSync(
      new URL('../../public/brainstudio-wordmark-white.png', import.meta.url)
    ).toString('base64')}`;
  }
  return cachedBrainstudioWordmark;
};

const moneyFormatter = (currency) => new Intl.NumberFormat('es-CO', {
  style: 'currency',
  currency,
  minimumFractionDigits: currency === 'USD' ? 2 : 0,
  maximumFractionDigits: currency === 'USD' ? 2 : 0
});

const formatDate = (value) => value
  ? new Intl.DateTimeFormat('es-CO', { day: '2-digit', month: 'long', year: 'numeric', timeZone: agencyTimeZone() }).format(new Date(value))
  : 'No definida';

const addPage = (doc) => {
  doc.addPage();
  doc.setFillColor(...paletteFor(doc).brand);
  doc.rect(0, 0, PAGE.width, 2, 'F');
  return PAGE.top;
};

const ensureSpace = (doc, y, needed) => (
  y + needed > PAGE.height - PAGE.bottom ? addPage(doc) : y
);

const setText = (doc, { size = 10, style = 'normal', color = COLORS.ink } = {}) => {
  doc.setFont('WorkSans', style);
  doc.setFontSize(size);
  doc.setTextColor(...color);
};

const splitTerms = parseContractTermsText;

export const splitTermColumns = (terms = []) => {
  const firstColumnCount = Math.floor(terms.length / 2);
  return [terms.slice(0, firstColumnCount), terms.slice(firstColumnCount)];
};

export const splitServiceTime = (description = '') => {
  const normalized = String(description).replace(/\s+/g, ' ').trim();
  const match = normalized.match(/^(.*?)(?:\s*)Tiempo de servicio\s*:\s*(.+)$/i);
  if (!match) return { body: normalized, serviceTime: '' };
  return { body: match[1].trim(), serviceTime: match[2].trim() };
};

export const limitServiceTitleLines = (lines = [], maxLines = 2) => {
  const normalized = lines.map((line) => String(line));
  if (normalized.length <= maxLines) return normalized;
  const visible = normalized.slice(0, maxLines);
  visible[maxLines - 1] = `${visible[maxLines - 1].replace(/[.…]+$/u, '').trimEnd()}…`;
  return visible;
};

export const getServiceTextLayout = (y, titleLineCount = 1) => {
  const extraTitleHeight = Math.max(0, titleLineCount - 1) * 5;
  return {
    descriptionY: y + 17.5 + extraTitleHeight,
    extraTitleHeight
  };
};

export const calculateServiceCardHeight = ({
  titleLineCount = 1,
  descriptionLineCount = 0
} = {}) => {
  const extraTitleHeight = Math.max(0, titleLineCount - 1) * 5;
  const renderedDescriptionHeight = descriptionLineCount > 0
    ? 22 + (descriptionLineCount - 1) * 3.5
    : 0;
  return Math.max(25 + extraTitleHeight, renderedDescriptionHeight + extraTitleHeight);
};

const drawSectionHeading = (doc, y, eyebrow, title) => {
  setText(doc, { size: 8, style: 'bold', color: paletteFor(doc).brandInk });
  doc.text(eyebrow.toUpperCase(), PAGE.left, y);
  setText(doc, { size: 17, style: 'bold' });
  doc.text(title, PAGE.left, y + 8);
  return y + 17;
};

const drawService = (doc, item, index, y, formatMoney, { hidePrices = false, discountRatio = 1 } = {}) => {
  if (hidePrices || item.descriptionHtml !== undefined || item.execution || item.group || item.hoursLimit > 0) return drawRichService(doc, item, index, y, formatMoney, { hidePrices, discountRatio });
  const { body: description, serviceTime } = splitServiceTime(item.description);
  const note = String(item.note || '').trim();
  setText(doc, { size: 11, style: 'bold' });
  const fullTitleLines = doc.splitTextToSize(String(item.name || 'Servicio'), PDF_LAYOUT.serviceTitleWidth).length;
  const titleLines = limitServiceTitleLines(
    doc.splitTextToSize(String(item.name || 'Servicio'), PDF_LAYOUT.serviceTitleWidth)
  );
  setText(doc, { size: 8.1, color: COLORS.muted });
  const descriptionLines = description ? doc.splitTextToSize(description, PDF_LAYOUT.serviceDescriptionWidth) : [];
  const serviceTimeLabel = 'Tiempo de servicio:';
  setText(doc, { size: 8.1, style: 'bold', color: COLORS.muted });
  const serviceTimeLabelWidth = doc.getTextWidth(serviceTimeLabel);
  setText(doc, { size: 8.1, color: COLORS.muted });
  const serviceTimeLines = serviceTime
    ? doc.splitTextToSize(serviceTime, PDF_LAYOUT.serviceDescriptionWidth - serviceTimeLabelWidth - 1.5)
    : [];
  setText(doc, { size: 8.5, color: COLORS.muted });
  const noteLines = note ? doc.splitTextToSize(note, CONTENT_WIDTH - 12) : [];
  const descriptionLineCount = descriptionLines.length + serviceTimeLines.length;
  const cardHeight = calculateServiceCardHeight({
    titleLineCount: titleLines.length,
    descriptionLineCount
  });
  const noteHeight = note ? 12 + noteLines.length * 4.8 : 0;
  // Sin límite de caracteres (27 de noviembre de 2026): un nombre de más de dos líneas o una tarjeta más
  // alta que la hoja van en el formato de propuesta, que sigue en la página siguiente sin cortar nada.
  if (fullTitleLines > titleLines.length || cardHeight + noteHeight + 7 > PAGE.height - PAGE.bottom - PAGE.top - 4) return drawRichService(doc, item, index, y, formatMoney, { discountRatio });
  y = ensureSpace(doc, y, cardHeight + noteHeight + 7);
  const { descriptionY } = getServiceTextLayout(y, titleLines.length);

  doc.setFillColor(...COLORS.white);
  doc.setDrawColor(...COLORS.border);
  doc.roundedRect(PAGE.left, y, CONTENT_WIDTH, cardHeight, 2, 2, 'FD');
  doc.setFillColor(...COLORS.surface);
  doc.roundedRect(PAGE.left + 5, y + 6, 9, 9, 1.5, 1.5, 'F');
  setText(doc, { size: 8, style: 'bold', color: COLORS.muted });
  doc.text(String(index + 1), PAGE.left + 9.5, y + 12.2, { align: 'center' });

  setText(doc, { size: 11, style: 'bold' });
  doc.text(titleLines, PAGE.left + 19, y + 11, { lineHeightFactor: 1.12 });
  if (descriptionLines.length) {
    setText(doc, { size: 8.1, color: COLORS.muted });
    doc.text(descriptionLines, PAGE.left + 19, descriptionY, { lineHeightFactor: 1.22 });
  }
  if (serviceTimeLines.length) {
    const serviceTimeY = descriptionY + descriptionLines.length * 3.5;
    setText(doc, { size: 8.1, style: 'bold', color: COLORS.muted });
    doc.text(serviceTimeLabel, PAGE.left + 19, serviceTimeY);
    setText(doc, { size: 8.1, color: COLORS.muted });
    doc.text(serviceTimeLines, PAGE.left + 20.5 + serviceTimeLabelWidth, serviceTimeY, { lineHeightFactor: 1.22 });
  }

  const quantity = Number(item.quantity || 0);
  setText(doc, { size: 7.5, style: 'bold', color: COLORS.subtle });
  const billingLabel = item.billingType === 'ONE_TIME' ? 'PAGO ÚNICO' : 'MENSUAL';
  doc.text(`${quantity} ${quantity === 1 ? 'UNIDAD' : 'UNIDADES'} · ${billingLabel}`, PAGE.width - PAGE.right - 5, y + 9, { align: 'right' });
  setText(doc, { size: 12, style: 'bold' });
  const full = Number(item.price || 0) * quantity;
  // Con descuento, el valor descontado y debajo, tachado, el de antes (Rodny, 1 de diciembre de 2026).
  const discounted = discountRatio < 1 && full > 0;
  doc.text(formatMoney.format(discounted ? Math.round(full * discountRatio * 100) / 100 : full), PAGE.width - PAGE.right - 5, y + 17, { align: 'right' });
  if (discounted) {
    setText(doc, { size: 7.5, color: COLORS.subtle });
    const before = `Antes ${formatMoney.format(full)}`;
    doc.text(before, PAGE.width - PAGE.right - 5, y + 21.5, { align: 'right' });
    const end = PAGE.width - PAGE.right - 5;
    doc.setDrawColor(...COLORS.subtle); doc.setLineWidth(0.2);
    doc.line(end - doc.getTextWidth(before) + doc.getTextWidth('Antes '), y + 20.6, end, y + 20.6);
  }

  y += cardHeight;
  if (note) {
    doc.setDrawColor(...paletteFor(doc).brand);
    doc.setLineWidth(0.7);
    doc.line(PAGE.left + 5, y + 4, PAGE.left + 5, y + noteHeight - 2);
    setText(doc, { size: 7.5, style: 'bold', color: paletteFor(doc).brandInk });
    doc.text('NOTA ADICIONAL', PAGE.left + 10, y + 7);
    setText(doc, { size: 8.5, color: COLORS.muted });
    doc.text(noteLines, PAGE.left + 10, y + 13, { lineHeightFactor: 1.35 });
    y += noteHeight;
  }
  return y + 6;
};

const drawTerms = (doc, terms, y, compact = false) => {
  if (PAGE.height - PAGE.bottom - y < (compact ? 50 : 120)) y = addPage(doc);
  else y = ensureSpace(doc, y, 34);
  y = drawSectionHeading(doc, y, 'Información contractual', 'Términos y condiciones');
  const columnGap = 6;
  const columnWidth = (CONTENT_WIDTH - columnGap) / 2;
  const columnStarts = [PAGE.left, PAGE.left + columnWidth + columnGap];
  const preparedTerms = terms.map((term, index) => {
    setText(doc, { size: 7.2, color: COLORS.muted });
    const lines = doc.splitTextToSize(term, columnWidth - 10);
    const blockHeight = Math.max(8, lines.length * 3.75 + 3.5);
    return { lines, blockHeight, number: index + 1 };
  });
  const firstPageCapacity = PAGE.height - PAGE.bottom - y;
  const continuedPageCapacity = PAGE.height - PAGE.bottom - PAGE.top;
  const pages = [];
  let offset = 0;
  while (offset < preparedTerms.length) {
    const capacity = pages.length === 0 ? firstPageCapacity : continuedPageCapacity;
    let bestCount = 1;
    for (let count = 1; offset + count <= preparedTerms.length; count += 1) {
      const candidate = preparedTerms.slice(offset, offset + count);
      const [left, right] = splitTermColumns(candidate);
      const fits = [left, right].every((column) => (
        column.reduce((height, entry) => height + entry.blockHeight, 0) <= capacity
      ));
      if (!fits) break;
      bestCount = count;
    }
    pages.push(splitTermColumns(preparedTerms.slice(offset, offset + bestCount)));
    offset += bestCount;
  }
  if (pages.length > 1) {
    const lastIndex = pages.length - 1;
    const previousEntries = pages[lastIndex - 1].flat();
    const lastEntries = pages[lastIndex].flat();
    const columnHeight = (column) => column.reduce((height, entry) => height + entry.blockHeight, 0);
    for (let moveCount = 1; lastEntries.length + moveCount <= 4 && moveCount < previousEntries.length; moveCount += 1) {
      const previousCandidate = splitTermColumns(previousEntries.slice(0, -moveCount));
      const lastCandidate = splitTermColumns([...previousEntries.slice(-moveCount), ...lastEntries]);
      const previousCapacity = lastIndex - 1 === 0 ? firstPageCapacity : continuedPageCapacity;
      const previousFits = previousCandidate.every((column) => columnHeight(column) <= previousCapacity);
      const lastFits = lastCandidate.every((column) => columnHeight(column) <= continuedPageCapacity);
      if (lastEntries.length + moveCount === 4 && previousFits && lastFits) {
        pages[lastIndex - 1] = previousCandidate;
        pages[lastIndex] = lastCandidate;
        break;
      }
    }
  }

  pages.forEach((pageColumns, pageIndex) => {
    if (pageIndex > 0) addPage(doc);
    const pageY = pageIndex === 0 ? y : PAGE.top;
    pageColumns.forEach((entries, column) => {
      let columnY = pageY;
      const x = columnStarts[column];
      entries.forEach(({ lines, blockHeight, number }) => {
        doc.setFillColor(...paletteFor(doc).brandSoft);
        doc.roundedRect(x, columnY, 6.5, 6.5, 1.3, 1.3, 'F');
        setText(doc, { size: 6.5, style: 'bold', color: paletteFor(doc).brandInk });
        doc.text(String(number), x + 3.25, columnY + 4.45, { align: 'center' });
        setText(doc, { size: 7.2, color: COLORS.muted });
        doc.text(lines, x + 9, columnY + 3.4, { lineHeightFactor: 1.22 });
        columnY += blockHeight;
      });
    });
  });
};

const drawFooters = (doc, issuer) => {
  const pages = doc.getNumberOfPages();
  for (let page = 1; page <= pages; page += 1) {
    doc.setPage(page);
    doc.setDrawColor(...COLORS.border);
    doc.line(PAGE.left, PAGE.height - 13, PAGE.width - PAGE.right, PAGE.height - 13);
    setText(doc, { size: 7.5, color: COLORS.subtle });
    doc.text([issuer.email, issuer.whatsapp].filter(Boolean).join('  ·  '), PAGE.left, PAGE.height - 7);
    doc.text(`${page} / ${pages}`, PAGE.width - PAGE.right, PAGE.height - 7, { align: 'right' });
  }
};

export const generateQuotationPdfBuffer = (quotation, issuer, branding) => {
  const doc = new jsPDF({ unit: 'mm', format: 'a4', compress: true });
  registerFonts(doc);
  const brand = issuer.agencyIssuer ? branding : null;
  const colors = prepareAgencyPalette(doc, readAgencyBranding(brand)?.accentColor);
  const formatMoney = moneyFormatter(quotation.currency || 'COP');
  const consecutive = `COT-${String(quotation.consecutive).padStart(4, '0')}`;
  const isBrain = quotation.emisor_type === 'BRAIN_STUDIO' && !issuer.agencyIssuer;

  doc.setProperties({
    title: `Propuesta comercial ${consecutive}`,
    author: isBrain ? 'Brainstudio' : issuer.razonSocial || issuer.nombre,
    subject: `Cotización para ${quotation.client_company || quotation.client_name}`
  });
  doc.setFillColor(...paletteFor(doc).brand);
  doc.rect(0, 0, PAGE.width, 36, 'F');

  let y = 16;
  let issuerX = PAGE.left;
  if (brand?.logo) {
    const { width, height } = doc.getImageProperties(brand.logo);
    const ratio = Math.min(24 / width, 16 / height);
    doc.setFillColor(...COLORS.white);
    doc.roundedRect(PAGE.left, 6, 28, 20, 1, 1, 'F');
    doc.addImage(brand.logo, 'PNG', PAGE.left + (28 - width * ratio) / 2,
      6 + (20 - height * ratio) / 2, width * ratio, height * ratio, undefined, 'FAST');
    issuerX += 32;
  }
  if (isBrain) {
    doc.addImage(getBrainstudioWordmark(), 'PNG', PAGE.left, 5.5, 66, 19.8, undefined, 'FAST');
  } else {
    setText(doc, { size: brand?.logo ? 12 : 15, style: 'bold', color: colors.onBrand || COLORS.white });
    doc.text(issuer.razonSocial || issuer.nombre, issuerX, brand?.logo ? 12 : y, { maxWidth: 148 - issuerX });
  }
  setText(doc, { size: 8, color: colors.onBrand || [213, 241, 245] });
  const identity = issuer.agencyIssuer ? `NIT ${issuer.nit}` : isBrain ? `${issuer.razonSocial} · NIT ${issuer.nit}` : issuer.identificacion;
  doc.text(identity || '', issuerX, isBrain || issuer.agencyIssuer ? 31 : y + 5);
  setText(doc, { size: 8, style: 'bold', color: colors.onBrand || [213, 241, 245] });
  doc.text('PROPUESTA', PAGE.width - PAGE.right, y - 1, { align: 'right' });
  setText(doc, { size: 11, style: 'bold', color: colors.onBrand || COLORS.white });
  doc.text(consecutive, PAGE.width - PAGE.right, y + 5, { align: 'right' });

  y = 51;
  doc.setFillColor(...paletteFor(doc).brandSoft);
  doc.roundedRect(PAGE.left, y, 42, 8, 1.5, 1.5, 'F');
  setText(doc, { size: 7.5, style: 'bold', color: paletteFor(doc).brandInk });
  doc.text('PROPUESTA COMERCIAL', PAGE.left + 21, y + 5.3, { align: 'center' });
  y += 18;
  setText(doc, { size: 25, style: 'bold' });
  // El nombre largo baja a otra línea antes de llegar a la columna de fechas (equipo comercial, 23 de noviembre de
  // 2026: «Multik-Multimateriales Propuesta 2027» se imprimía encima de «EMISIÓN»). Las fechas se quedan arriba.
  const datesY = y;
  const clientLines = doc.splitTextToSize(String(quotation.client_company || quotation.client_name), 124);
  doc.text(clientLines, PAGE.left, y, { lineHeightFactor: 1.1 });
  y += (clientLines.length - 1) * 9.7;
  setText(doc, { size: 10, color: COLORS.muted });
  const intro = doc.splitTextToSize('Reunimos los servicios, alcances e inversión necesarios para avanzar con claridad hacia los objetivos acordados.', 118);
  doc.text(intro, PAGE.left, y + 9, { lineHeightFactor: 1.4 });
  setText(doc, { size: 7.5, style: 'bold', color: COLORS.subtle });
  doc.text('EMISIÓN', PDF_LAYOUT.rightEdge, datesY - 2, { align: 'right' });
  doc.text('VIGENCIA', PDF_LAYOUT.rightEdge, datesY + 13, { align: 'right' });
  setText(doc, { size: 8.5, style: 'bold' });
  doc.text(formatDate(quotation.created_at), PDF_LAYOUT.rightEdge, datesY + 4, { align: 'right' });
  doc.text(formatDate(quotation.expires_at), PDF_LAYOUT.rightEdge, datesY + 19, { align: 'right' });

  y += 42;
  const details = quotation.proposal_details;
  if (details?.title) y = drawRichText(doc, plainTextToProposalHtml(details.title), y, { size: 14 });
  if (details?.introductionHtml) y = drawRichText(doc, details.introductionHtml, y);
  if (details?.execution) y = drawRichText(doc, plainTextToProposalHtml(`Ejecución estimada: ${formatExecution(details.execution)}`), y);
  y = ensureSpace(doc, y + (details ? 8 : 0), 50);
  const allScenarios = groupQuotationScenarios(quotation.items || []);
  const selectedScenario = allScenarios.find(({ selected }) => selected);
  const scenarios = selectedScenario ? [selectedScenario] : allScenarios;
  y = drawSectionHeading(doc, y, 'Alcance', scenarios.length ? (selectedScenario ? 'Escenario seleccionado' : 'Escenarios disponibles') : 'Servicios incluidos');
  if (scenarios.length) {
    scenarios.forEach((scenario, scenarioIndex) => {
      y = scenarioIndex > 0 ? addPage(doc) : ensureSpace(doc, y, 30);
      setText(doc, { size: 8, style: 'bold', color: paletteFor(doc).brandInk });
      doc.text(`OPCIÓN ${scenarioIndex + 1}`, PAGE.left, y);
      setText(doc, { size: 15, style: 'bold' });
      doc.text(scenario.name, PAGE.left, y + 7);
      if (scenario.description) {
        setText(doc, { size: 8.2, color: COLORS.muted });
        const lines = doc.splitTextToSize(scenario.description, CONTENT_WIDTH);
        doc.text(lines, PAGE.left, y + 13, { lineHeightFactor: 1.25 });
        y += lines.length * 3.7;
      }
      y += 18;
      y = drawServices(doc, scenario.items, y, formatMoney, quotation.duration_months || 1, { hidePrices: Boolean(quotation.proposal_details?.hideItemPrices), discountRatio: discountRatioOf(scenario.items, quotation.duration_months, scenario.discountType, scenario.discountValue) });
      const amounts = calculateQuotationTotals(scenario.items, quotation.is_tax_exempt || quotation.currency === 'USD', {
        durationMonths: quotation.duration_months || 1,
        discountType: scenario.discountType,
        discountValue: scenario.discountValue
      });
      const commercialLines = [
        ...monthlyInvestmentLines(amounts),
        ...(amounts.monthlySubtotal > 0 && amounts.durationMonths > 1 ? [{ label: `${amounts.durationMonths} meses × mensualidad`, amount: amounts.monthlySubtotal * amounts.durationMonths }] : []),
        ...(amounts.oneTimeSubtotal > 0 ? [{ label: 'Servicios de pago único', amount: amounts.oneTimeSubtotal }] : []),
        ...(amounts.discountAmount > 0 ? [{ label: 'Valor antes del descuento', amount: amounts.grossSubtotal, isOriginal: true }] : []),
        ...(amounts.discountAmount > 0 ? [{ label: scenario.discountLabel || 'Descuento', amount: -amounts.discountAmount, isDiscount: true }] : []),
        ...(quotation.currency !== 'USD' && !quotation.is_tax_exempt ? [{ label: 'IVA (19%)', amount: amounts.taxAmount }] : [])
      ];
      const summaryHeight = 13 + commercialLines.length * 5;
      y = ensureSpace(doc, y, summaryHeight + (scenario.externalBudget !== null && scenario.externalBudget !== undefined ? 18 : 5));
      commercialLines.forEach(({ label, amount, isDiscount, isOriginal }) => {
        if (isDiscount) {
          doc.setFillColor(...COLORS.discountSoft);
          doc.roundedRect(PAGE.left - 2, y - 3.7, CONTENT_WIDTH + 4, 5.2, 1, 1, 'F');
        }
        setText(doc, { size: 7.5, style: isDiscount || isOriginal ? 'bold' : 'normal', color: isDiscount ? COLORS.discount : COLORS.muted });
        doc.text(isDiscount ? `AHORRO · ${label}` : label, PAGE.left, y);
        const formattedAmount = formatMoney.format(amount);
        doc.text(formattedAmount, PDF_LAYOUT.rightEdge, y, { align: 'right' });
        if (isOriginal) {
          const amountWidth = doc.getTextWidth(formattedAmount);
          doc.setDrawColor(...COLORS.subtle);
          doc.setLineWidth(0.25);
          doc.line(PDF_LAYOUT.rightEdge - amountWidth, y - 1, PDF_LAYOUT.rightEdge, y - 1);
        }
        y += 5;
      });
      y += 3;
      setText(doc, { size: 8, style: 'bold', color: paletteFor(doc).brandInk });
      doc.text(amounts.discountAmount > 0 ? 'VALOR FINAL CON DESCUENTO' : 'VALOR DE ESTA OPCIÓN', PAGE.left, y);
      setText(doc, { size: amounts.discountAmount > 0 ? 16 : 14, style: 'bold' });
      doc.text(formatMoney.format(amounts.totalAmount), PDF_LAYOUT.rightEdge, y, { align: 'right' });
      y += 7;
      if (!selectedScenario) y = drawPayments(doc, paymentPlanForScenario(details, scenario.id), amounts, y, formatMoney);
      if (scenario.externalBudget !== null && scenario.externalBudget !== undefined) {
        setText(doc, { size: 8, style: 'bold', color: COLORS.muted });
        doc.text(`Presupuesto externo: ${formatMoney.format(Number(scenario.externalBudget))}`, PAGE.left, y);
        if (scenario.externalBudgetNote) {
          setText(doc, { size: 7.5, color: COLORS.muted });
          doc.text(doc.splitTextToSize(scenario.externalBudgetNote, CONTENT_WIDTH - 45), PAGE.left + 45, y);
        }
        y += 10;
      }
      y += 7;
    });
  } else {
    y = drawServices(doc, quotation.items || [], y, formatMoney, quotation.duration_months || 1, { hidePrices: Boolean(quotation.proposal_details?.hideItemPrices), discountRatio: discountRatioOf(quotation.items || [], quotation.duration_months, quotation.discount_type, quotation.discount_value) });
  }

  const hasPendingScenarioSelection = scenarios.length > 0 && !selectedScenario;
  let summaryBottom = y + 7;
  if (!hasPendingScenarioSelection) {
    const summaryItems = selectedScenario ? selectedScenario.items : (quotation.items || []);
    const amounts = calculateQuotationTotals(summaryItems, quotation.is_tax_exempt || quotation.currency === 'USD', {
      durationMonths: quotation.duration_months || 1,
      discountType: quotation.discount_type,
      discountValue: quotation.discount_value
    });
    const summaryLines = [
      ...monthlyInvestmentLines(amounts),
      ...(amounts.monthlySubtotal > 0 && amounts.durationMonths > 1 ? [{ label: `${amounts.durationMonths} meses × mensualidad`, amount: amounts.monthlySubtotal * amounts.durationMonths }] : []),
      ...(amounts.oneTimeSubtotal > 0 ? [{ label: 'Servicios de pago único', amount: amounts.oneTimeSubtotal }] : []),
      ...(amounts.discountAmount > 0 ? [{ label: 'Valor antes del descuento', amount: amounts.grossSubtotal, isOriginal: true }] : []),
      ...(amounts.discountAmount > 0 ? [{ label: quotation.discount_label || 'Descuento', amount: -amounts.discountAmount, isDiscount: true }] : []),
      ...(quotation.currency !== 'USD' && !quotation.is_tax_exempt ? [{ label: 'IVA (19%)', amount: amounts.taxAmount }] : [])
    ];
    const investmentHeight = 32 + summaryLines.length * 5;
    y = ensureSpace(doc, y, investmentHeight + 12);
    setText(doc, { size: 7.5, style: 'bold', color: COLORS.subtle });
    doc.text('CLIENTE', PAGE.left, y + 4);
    setText(doc, { size: 11, style: 'bold' });
    doc.text(String(quotation.client_company || quotation.client_name), PAGE.left, y + 11);
    if (quotation.client_company) {
      setText(doc, { size: 8.5, color: COLORS.muted });
      doc.text(`Atención: ${quotation.client_name}`, PAGE.left, y + 17);
    }
    setText(doc, { size: 8.5, color: COLORS.muted });
    doc.text(String(quotation.client_email || 'No proporcionado'), PAGE.left, y + 25);
    doc.text(String(quotation.client_phone || 'No proporcionado'), PAGE.left, y + 31);

    doc.setFillColor(...paletteFor(doc).brand);
    doc.roundedRect(105, y, 87, investmentHeight, 2, 2, 'F');
    let summaryY = y + 9;
    setText(doc, { size: 7.5, color: colors.onBrand || [237, 233, 254] });
    summaryLines.forEach(({ label, amount, isDiscount, isOriginal }) => {
      if (isDiscount) {
        doc.setFillColor(...COLORS.discount);
        doc.roundedRect(110, summaryY - 3.6, 77, 5.2, 1, 1, 'F');
        setText(doc, { size: 7.5, style: 'bold', color: COLORS.white });
      } else {
        setText(doc, { size: 7.5, color: colors.onBrand || [237, 233, 254] });
      }
      doc.text(isDiscount ? `AHORRO · ${label}` : label, 112, summaryY);
      const formattedAmount = formatMoney.format(amount);
      doc.text(formattedAmount, 185, summaryY, { align: 'right' });
      if (isOriginal) {
        const amountWidth = doc.getTextWidth(formattedAmount);
        doc.setDrawColor(...(colors.onBrand || [237, 233, 254]));
        doc.setLineWidth(0.25);
        doc.line(185 - amountWidth, summaryY - 1, 185, summaryY - 1);
      }
      summaryY += 5;
    });
    setText(doc, { size: 8, style: 'bold', color: colors.onBrand || [221, 214, 254] });
    doc.text(amounts.discountAmount > 0 ? 'VALOR FINAL CON DESCUENTO' : 'INVERSIÓN TOTAL', 112, summaryY + 7);
    setText(doc, { size: amounts.discountAmount > 0 ? 23 : 21, style: 'bold', color: colors.onBrand || COLORS.white });
    doc.text(formatMoney.format(amounts.totalAmount), 112, summaryY + 19);
    summaryBottom = y + investmentHeight + 14;
    summaryBottom = drawPayments(doc, paymentPlanForScenario(details, selectedScenario?.id), amounts, summaryBottom, formatMoney);
  }

  const normalSummaryHeight = hasPendingScenarioSelection ? 0 : 32 + [
    1,
    Number(quotation.duration_months || 1) > 1 ? 1 : 0,
    (quotation.items || []).some((item) => item.billingType === 'ONE_TIME') ? 1 : 0,
    Number(quotation.discount_amount || 0) > 0 ? 1 : 0,
    Number(quotation.discount_amount || 0) > 0 ? 1 : 0,
    quotation.currency !== 'USD' && !quotation.is_tax_exempt ? 1 : 0
  ].reduce((sum, value) => sum + value, 0) * 5;
  y = details ? summaryBottom : y + (hasPendingScenarioSelection ? 7 : normalSummaryHeight + 14);
  if (details?.phases?.length) {
    y = drawSectionHeading(doc, ensureSpace(doc, y, 45), 'Cronograma', 'Etapas de implementación');
    for (const [index, phase] of details.phases.entries()) {
      y = ensureSpace(doc, y, 30);
      y = drawRichText(doc, plainTextToProposalHtml(`${index + 1}. ${phase.title} · ${formatExecution(phase.execution)}`), y, { size: 10 });
      y = drawRichText(doc, plainTextToProposalHtml({ AT_START: 'Al inicio del proyecto', AFTER_PREVIOUS: 'Después de la etapa anterior', PARALLEL: 'En paralelo' }[phase.starts]), y, { size: 8 });
      y = drawRichText(doc, phase.descriptionHtml, y);
      if (phase.completion) y = drawRichText(doc, plainTextToProposalHtml(`Entregable: ${phase.completion}`), y, { size: 8 });
      y += 5;
    }
  }
  for (const [key, title] of [['bonusHtml', 'Beneficios incluidos'], ['exclusionsHtml', 'Exclusiones'], ['referencesHtml', issuer.agencyIssuer ? 'Referencias y trabajos' : 'Referencias y trabajos de Brainstudio']]) {
    if (!details?.[key]) continue;
    y = drawSectionHeading(doc, ensureSpace(doc, y + 5, 40), 'Información adicional', title);
    y = drawRichText(doc, details[key], y);
  }
  drawTerms(doc, splitTerms(quotation.terms_and_conditions), y + (details ? 6 : 0), Boolean(details));
  drawFooters(doc, issuer);
  return Buffer.from(doc.output('arraybuffer'));
};

export { splitTerms };

// Flow rich text line by line, so long scopes never overflow or disappear at a page break.
const drawRichText = (doc, html, startY, { left = PAGE.left, width = CONTENT_WIDTH, size = 9 } = {}) => {
  let y = startY;
  for (const block of proposalRichTextBlocks(html)) {
    const fontSize = block.heading ? size + 2 : size;
    const lineHeight = fontSize * 0.49;
    y = ensureSpace(doc, y, lineHeight * (block.heading ? 3 : 1));
    const markerLeft = left + (block.level || 0) * 4;
    let x = markerLeft + (block.bullet ? (block.ordinal >= 10 ? 5.5 : 4) : 0);
    const lineLeft = x;
    if (block.bullet && !block.continuation) { setText(doc, { size: fontSize }); doc.text(block.ordinal ? `${block.ordinal}.` : '-', markerLeft, y); }
    for (const run of block.runs) {
      const bold = run.bold || Boolean(block.heading);
      setText(doc, { size: fontSize, style: bold ? 'bold' : 'normal', color: run.href ? paletteFor(doc).brandInk : COLORS.muted });
      if (run.italic) doc.setFont('helvetica', bold ? 'bolditalic' : 'italic');
      for (const token of run.text.split(/(\s+)/)) {
        if (!token) continue;
        if (token.includes('\n')) { y = ensureSpace(doc, y + lineHeight, lineHeight); x = lineLeft; continue; }
        let remaining = token;
        while (remaining) {
          if (x > lineLeft && x + doc.getTextWidth(remaining) > left + width) { y = ensureSpace(doc, y + lineHeight, lineHeight); x = lineLeft; }
          if (x === lineLeft && !remaining.trim()) break;
          let piece = remaining;
          while (piece.length > 1 && doc.getTextWidth(piece) > width - (lineLeft - left)) piece = piece.slice(0, -1);
          const measured = doc.getTextWidth(piece);
          if (run.highlight) { doc.setFillColor(...COLORS.highlight); doc.rect(x, y - fontSize * 0.33, measured, fontSize * 0.45, 'F'); }
          doc.text(piece, x, y);
          if (run.underline || run.href) { doc.setDrawColor(...(run.href ? paletteFor(doc).brandInk : COLORS.muted)); doc.setLineWidth(0.15); doc.line(x, y + 0.7, x + measured, y + 0.7); }
          if (run.href) doc.link(x, y - fontSize * 0.35, measured, lineHeight, { url: run.href });
          x += measured; remaining = remaining.slice(piece.length);
        }
      }
    }
    y += lineHeight + 2;
  }
  return y;
};
const drawRichService = (doc, item, index, y, money, { hidePrices = false, discountRatio = 1 } = {}) => {
  y = ensureSpace(doc, y, 34);
  doc.setDrawColor(...COLORS.border); doc.setLineWidth(0.2); doc.line(PAGE.left, y, PDF_LAYOUT.rightEdge, y);
  y += 7;
  setText(doc, { size: 10, style: 'bold' });
  const title = doc.splitTextToSize(`${index + 1}. ${item.name}`, 122);
  const titleY = y;
  for (const line of title) { y = ensureSpace(doc, y, 6); doc.text(line, PAGE.left, y); y += 5; }
  // Con «solo el valor total» (Francisco, 28 de noviembre de 2026) cada servicio dice qué incluye, sin su precio.
  if (!hidePrices) {
    setText(doc, { size: 10, style: 'bold', color: paletteFor(doc).brandInk });
    const full = Number(item.price) * Number(item.quantity);
    // Con descuento cada servicio dice su valor ya descontado y, tachado al lado de la unidad, el de antes (Rodny,
    // 1 de diciembre de 2026: al expedir la propuesta el descuento solo se veía en el resumen del final).
    const discounted = discountRatio < 1 && full > 0;
    doc.text(money.format(discounted ? Math.round(full * discountRatio * 100) / 100 : full), PDF_LAYOUT.rightEdge, titleY, { align: 'right' });
    setText(doc, { size: 7, color: COLORS.subtle });
    const unit = `${item.quantity} unidad(es) · ${item.billingType === 'ONE_TIME' ? 'Pago único' : 'Mensual'}`;
    const before = discounted ? money.format(full) : '';
    const line = discounted ? `Antes ${before} · ${unit}` : unit;
    doc.text(line, PDF_LAYOUT.rightEdge, titleY + 5, { align: 'right' });
    if (discounted) {
      const start = PDF_LAYOUT.rightEdge - doc.getTextWidth(line) + doc.getTextWidth('Antes ');
      doc.setDrawColor(...COLORS.subtle); doc.setLineWidth(0.2);
      doc.line(start, titleY + 4.1, start + doc.getTextWidth(before), titleY + 4.1);
    }
  }
  y = drawRichText(doc, item.descriptionHtml ?? plainTextToProposalHtml(item.description), y + 4);
  if (item.execution) y = drawRichText(doc, plainTextToProposalHtml(`Ejecución: ${formatExecution(item.execution)}`), y + 1, { size: 8 });
  if (item.hoursLimit > 0) y = drawRichText(doc, plainTextToProposalHtml(formatHoursLimit(item.hoursLimit)), y + 1, { size: 8 });
  if (item.note) y = drawRichText(doc, plainTextToProposalHtml(`Nota: ${item.note}`), y + 1, { size: 8 });
  return y + 5;
};
/** La parte del valor que queda tras el descuento comercial, repartida en proporción como la mensualidad (1 sin descuento). */
const discountRatioOf = (items, durationMonths, discountType, discountValue) => {
  if (!discountType || !items.length) return 1;
  const amounts = calculateQuotationTotals(items, true, { durationMonths: durationMonths || 1, discountType, discountValue });
  return amounts.discountAmount > 0 && amounts.grossSubtotal > 0 ? amounts.subtotal / amounts.grossSubtotal : 1;
};
const drawServices = (doc, items, y, money, durationMonths, { hidePrices = false, discountRatio = 1 } = {}) => {
  for (let i = 0; i < items.length; i++) {
    const item = items[i];
    if (item.group && item.group !== items[i - 1]?.group) {
      y = ensureSpace(doc, y + (i ? 5 : 0), 45);
      y = drawRichText(doc, `<h2>${plainTextToProposalHtml(item.group).replace(/^<p>|<\/p>$/g, '')}</h2>`, y);
    }
    y = drawService(doc, item, i, y, money, { hidePrices, discountRatio });
    if (!hidePrices && item.group && !items.slice(i + 1).some(next => next.group === item.group)) {
      const subtotal = calculateQuotationTotals(items.filter(next => next.group === item.group), true, { durationMonths }).subtotal;
      y = drawRichText(doc, plainTextToProposalHtml(`Subtotal del desarrollo: ${money.format(subtotal)} (antes de descuentos e impuestos)`), y, { size: 8 });
    }
  }
  return y;
};
const drawPayments = (doc, plan, totals, y, money) => {
  if (!plan) return y;
  const rows = calculateProposalPayments(plan, totals);
  y = drawSectionHeading(doc, ensureSpace(doc, y, 42), 'Inversión por partes', 'Plan de pagos');
  const base = paymentPlanBase(plan, totals);
  y = drawRichText(doc, plainTextToProposalHtml(`${base.split ? 'Pagos únicos' : 'Total'} ${money.format(base.amount / 100)} · ${rows.length} pagos${totals.taxAmount ? ' · impuestos incluidos' : ''}`), y);
  for (const row of rows) {
    y = ensureSpace(doc, y, 27);
    y = drawRichText(doc, plainTextToProposalHtml(`${row.label}${plan.mode === 'PERCENTAGE' ? ` · ${row.value}%` : ''}: ${money.format(row.amount)}`), y, { size: 10 });
    y = drawRichText(doc, plainTextToProposalHtml(formatInstallmentDue(row)), y, { size: 8 });
    if (row.taxAmount) y = drawRichText(doc, plainTextToProposalHtml(`Base ${money.format(row.baseAmount)} + IVA ${money.format(row.taxAmount)}`), y, { size: 8 });
    y += 4;
  }
  if (base.split) y = drawRichText(doc, plainTextToProposalHtml(`La mensualidad de ${money.format(base.monthly)} se cobra ${base.months > 1 ? `cada mes durante ${base.months} meses, ` : ''}aparte de este plan.`), ensureSpace(doc, y, 12), { size: 9 });
  return y + 4;
};
