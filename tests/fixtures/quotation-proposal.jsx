import React from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter, Routes, Route, Link } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { Toaster } from 'react-hot-toast';
import { ConfirmDialogProvider } from '../../src/components/ui/ConfirmDialog';
import QuotationForm from '../../src/components/modules/Quotations/QuotationForm';
import QuotationList from '../../src/components/modules/Quotations/QuotationList';
import PublicQuotation from '../../src/components/public/Quotations/PublicQuotation';
import { prepareQuotationItems, calculateQuotationTotals, serializePublicQuotation, quotationProposalTotals } from '../../src/services/quotationDomainService';
import { normalizeProposalDetails } from '../../src/services/quotationProposalDetails';
import { proposalDemo } from './quotation-proposal-data';
import { termsWithProposalPayments } from '../../src/services/quotationContractTerms';
import '../../src/index.css';
// No real API or credentials: fixture state is confined to this tab's sessionStorage.
let saved = JSON.parse(sessionStorage.getItem('quotation-proposal-demo') || 'null') || structuredClone(proposalDemo);
const nativeFetch = window.fetch.bind(window);
async function downloadPdf() {
  try {
    const response = await nativeFetch('/__quotation_demo_pdf', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(saved) });
    if (!response.ok) throw new Error((await response.json()).error || 'No fue posible generar el PDF');
    const url = URL.createObjectURL(await response.blob()), link = document.createElement('a');
    link.href = url; link.download = 'SunPartners-muestra-local.pdf'; link.click(); setTimeout(() => URL.revokeObjectURL(url), 30000);
  } catch (error) { console.error('[Demo PDF]', error); const { toast } = await import('react-hot-toast'); toast.error(error.message); }
}
window.__quotationDemo = () => structuredClone(saved);
// Cada guardado queda anotado: «Nueva propuesta» debe crear una vez y después actualizar la misma.
const saveCalls = [], workingCopyCalls = [];
const listRow = (over) => ({ emisor_type: 'BRAIN_STUDIO', currency: 'COP', status: 'ACTIVA', isExpired: false, created_at: '2026-10-20T15:00:00Z', updated_at: '2026-10-20T15:00:00Z', items: [{ name: 'Servicio' }], ...over });
const listRows = [
  listRow({ id: 'q-42', uuid_slug: 'cafe-42', consecutive_formatted: 'COT-0042', client_name: 'Laura Gómez', client_company: 'Café Altura', total_amount: 4000000 }),
  listRow({ id: 'q-43', uuid_slug: 'norte-43', consecutive_formatted: 'COT-0043', client_name: 'Andrés Pardo', client_company: 'Estudio Norte', total_amount: 0,
    items: [{ name: 'Landing', scenarioId: 's-a', scenarioName: 'Landing básica' }, { name: 'Landing + blog', scenarioId: 's-b', scenarioName: 'Landing con blog' }] }),
  listRow({ id: 'q-35', uuid_slug: 'bahia-35', consecutive_formatted: 'COT-0035', client_name: 'Marta Ruiz', client_company: 'Hotel Bahía', total_amount: 6000000, status: 'APROBADA', accepted_at: '2026-10-24T15:00:00Z' })
];
const seededReview = { responder: { status: 'PEDIDA', requestedByName: 'Francys Caballero', reviewerName: 'Francisco Rivas', reviewerId: 'u-francisco', note: 'Mira el precio del mantenimiento, creo que quedó bajo.', canAnswer: true },
  pedida: { status: 'PEDIDA', requestedByName: 'Francys Caballero', reviewerName: 'Francisco Rivas', reviewerId: 'u-francisco', note: 'Mira el precio del mantenimiento, creo que quedó bajo.', mine: true },
  aprobada: { status: 'APROBADA', requestedByName: 'Francys Caballero', reviewerName: 'Francisco Rivas', reviewerId: 'u-francisco', answer: 'Va bien, envíala.', answeredAt: '2026-12-03T15:00:00Z' },
  cambios: { status: 'CAMBIOS', requestedByName: 'Francys Caballero', reviewerName: 'Francisco Rivas', reviewerId: 'u-francisco', answer: 'Sube la administración mensual a 250.000 y quita el soporte ilimitado.', answeredAt: '2026-12-03T15:00:00Z' }
}[new URLSearchParams(location.search).get('internalReview')];
const internalReviews = new Map();
const reviewSeed = seededReview ? { requestedAt: '2026-12-03T14:00:00Z', ...seededReview } : null;
if (reviewSeed) Object.assign(listRows[0], { review_status: reviewSeed.status, review_reviewer_name: reviewSeed.reviewerName, review_edited_after: false });
window.__quotationDemoCalls = () => saveCalls.slice();
window.__quotationWorkingCopyCalls = () => workingCopyCalls.slice();
// Adjuntos (27 de noviembre de 2026): la subida devuelve el archivo con su peso real; nada sale de la pestaña.
const uploadedFiles = new Map((saved.attachments || []).map(file => [file.id, file]));
window.fetch = async (input, config = {}) => {
  const path = new URL(String(input), location.origin).pathname;
  if (['POST', 'PUT'].includes(config.method) && path.includes('/quotations') && !/\/(lock|working-copy|review|internal-review|answer)$/.test(path)) saveCalls.push(`${config.method} ${path.replace(/^.*\/api/, '/api')}`);
  // `?catalog=1`: el primer servicio viene del catálogo sin sus costos, como una cotización real; la pantalla los completa sola.
  const withCatalog = new URLSearchParams(location.search).has('catalog');
  let data = withCatalog ? { ...saved, items: saved.items.map((item, index) => index ? item : { ...item, serviceId: 'svc-muestra' }) } : saved, status = 200;
  try {
    if (path.endsWith('/api/quotations/files') && config.method === 'POST') {
      const file = config.body.get('file');
      const row = { id: `adj-${uploadedFiles.size + 1}`, name: file.name, size: file.size, mimeType: file.type || 'application/octet-stream', url: `/api/quotations/local/files/adj-${uploadedFiles.size + 1}` };
      uploadedFiles.set(row.id, row); data = row; status = 201;
    }
    // «Revisar con Bria»: una lectura de muestra; con `?review=lista` no encuentra nada que corregir.
    else if (path.endsWith('/quotations/review')) {
      const body = JSON.parse(config.body), clean = new URLSearchParams(location.search).get('review') === 'lista';
      window.__quotationReviewCalls = [...(window.__quotationReviewCalls || []), { items: body.quotation.items.length, notes: body.notes.length }];
      data = clean ? { verdict: 'LISTA', summary: 'La propuesta cubre lo que se habló y no compromete de más.', missing: [], overpromises: [], priceNotes: [], questions: [], usedNotes: Boolean(body.notes.trim()), previous: [] }
        : { verdict: 'REVISAR', summary: 'La propuesta cubre el desarrollo, pero deja por fuera la capacitación que pidió el cliente y promete soporte sin tope.',
          missing: [{ point: 'No incluye la capacitación al equipo del cliente.', evidence: 'pidió dos sesiones de capacitación después de la entrega' }],
          overpromises: [{ quote: 'Soporte ilimitado durante todo el contrato', why: 'No tiene tope de horas ni de solicitudes: puede crecer sin cobro adicional.' }],
          priceNotes: [{ item: 'Arquitectura y descubrimiento', note: 'En la COT-0035 este mismo servicio se propuso por $ 3.000.000 y aquí va por un valor distinto.' }],
          questions: ['Confirmar si la capacitación se cobra aparte o se incluye.', 'Definir cuántas horas de soporte al mes cubre la mensualidad.'],
          usedNotes: Boolean(body.notes.trim()), previous: [{ id: 'q-35', consecutive: 'COT-0035', status: 'APROBADA', date: '2026-09-04T15:00:00Z' }] };
    }
    else if (path.endsWith('/catalog')) data = withCatalog ? [{ id: 'svc-muestra', name: 'Servicio de muestra', category: 'Web', valor_neto: 1000000, costo_real_estimado: 400000 }] : [];
    // Turno de edición: `?lockedBy=Nombre` simula que otra persona tiene abierta la cotización hasta «Tomar el control»;
    // `?watchers=Ana,Luis` simula quién mira. La copia de trabajo vive en sessionStorage (`quotation-wc`).
    else if (path.endsWith('/lock')) {
      const params = new URLSearchParams(location.search), other = params.get('lockedBy');
      if (config.method === 'POST' && JSON.parse(config.body || '{}').takeover) sessionStorage.setItem('quotation-lock-taken', '1');
      const copy = JSON.parse(sessionStorage.getItem('quotation-wc') || 'null');
      data = other && !sessionStorage.getItem('quotation-lock-taken') ? { locked: true, by: { name: other }, live: `${copy?.revision || 0}:${saved.updated_at || ''}` }
        : { locked: false, watchers: (params.get('watchers') || '').split(',').filter(Boolean) };
    }
    else if (path.endsWith('/working-copy')) {
      const copy = JSON.parse(sessionStorage.getItem('quotation-wc') || 'null');
      if (config.method === 'PUT') { const next = { form: JSON.parse(config.body).form, revision: (copy?.revision || 0) + 1, byId: 'muestra', byName: 'Tú', updatedAt: new Date().toISOString() }; sessionStorage.setItem('quotation-wc', JSON.stringify(next)); workingCopyCalls.push('PUT'); data = { revision: next.revision }; }
      else if (config.method === 'DELETE') { sessionStorage.removeItem('quotation-wc'); workingCopyCalls.push('DELETE'); data = { cleared: true }; }
      else data = { copy };
    }
    // `?view=list` (29 de octubre de 2026): el historial con «Registrar aprobación».
    else if (path.endsWith('/api/quotations') && !config.method) data = listRows;
    // Papelera (2 de diciembre de 2026): eliminar y restaurar, como el servidor.
    else if (path.endsWith('/api/quotations/trash-access')) data = { allowed: !new URLSearchParams(location.search).has('noTrash') };
    else if (/\/api\/quotations\/q-\d+$/.test(path) && config.method === 'DELETE') {
      const row = listRows.find((item) => path.endsWith(`/${item.id}`));
      Object.assign(row, { deleted_status: row.status, status: 'ELIMINADA', deleted_by_name: 'Elisa Mestra' });
      data = { id: row.id, status: row.status };
    }
    else if (/\/api\/quotations\/q-\d+\/restore$/.test(path)) {
      const row = listRows.find((item) => path.includes(`/${item.id}/`));
      Object.assign(row, { status: row.deleted_status, deleted_status: null });
      data = { id: row.id, status: row.status };
    }
    // Rechazada (2 de diciembre de 2026): el cliente dijo que no; se puede reabrir.
    else if (/\/api\/quotations\/q-\d+\/reject$/.test(path)) {
      const row = listRows.find((item) => path.includes(`/${item.id}/`));
      Object.assign(row, { rejected_status: row.status, status: 'RECHAZADA', rejected_reason: JSON.parse(config.body || '{}').reason || null, rejected_by_name: 'Francys Caballero' });
      data = { id: row.id, status: row.status };
    }
    else if (/\/api\/quotations\/q-\d+\/reopen$/.test(path)) {
      const row = listRows.find((item) => path.includes(`/${item.id}/`));
      Object.assign(row, { status: row.rejected_status, rejected_status: null, rejected_reason: null });
      data = { id: row.id, status: row.status };
    }
    // Revisión interna (3 de diciembre de 2026). `?internalReview=responder|pedida|aprobada|cambios` arranca con ese estado.
    else if (path.endsWith('/api/quotations/reviewers')) data = { reviewers: [{ id: 'u-francisco', name: 'Francisco Rivas', direction: true }, { id: 'u-elisa', name: 'Elisa Mestra', direction: false }] };
    else if (/\/internal-review(\/answer)?$/.test(path)) {
      const id = path.split('/quotations/')[1].split('/')[0], row = listRows.find((item) => item.id === id), body = JSON.parse(config.body || '{}');
      let review = internalReviews.has(id) ? internalReviews.get(id) : reviewSeed;
      if (path.endsWith('/answer')) review = { ...review, status: body.approved ? 'APROBADA' : 'CAMBIOS', answer: body.note || null, answeredAt: new Date().toISOString(), editedAfter: false, mine: false, canAnswer: false };
      else if (config.method === 'POST') review = { status: 'PEDIDA', requestedAt: new Date().toISOString(), requestedByName: 'Francys Caballero', reviewerId: body.reviewerId, reviewerName: body.reviewerId === 'u-elisa' ? 'Elisa Mestra' : 'Francisco Rivas', note: body.note || null, mine: true, canAnswer: false };
      else if (config.method === 'DELETE') review = null;
      internalReviews.set(id, review);
      if (row) Object.assign(row, { review_status: review?.status || null, review_reviewer_name: review?.reviewerName || null, review_edited_after: Boolean(review?.editedAfter) });
      const { mine = false, canAnswer = false, ...shown } = review || {};
      data = { id, code: row?.consecutive_formatted || 'COT-0042', reviewable: true, review: review ? shown : null, mine: review?.status === 'PEDIDA' && mine, canAnswer: review?.status === 'PEDIDA' && canAnswer };
    }
    // Emitir no envía (2 de diciembre de 2026): el correo se revisa y se manda aparte.
    else if (path.endsWith('/email-draft')) data = { to: 'laura@cafealtura.test', subject: 'Propuesta COT-0042 de Brain Studio para Café Altura', message: 'Hola Laura,\n\nTe compartimos nuestra propuesta. Puedes revisarla con calma y, si estás de acuerdo, aceptarla desde el mismo enlace.' };
    else if (path.endsWith('/send')) {
      const body = JSON.parse(config.body || '{}');
      window.__sendCalls = [...(window.__sendCalls || []), body];
      data = body.channel === 'CORREO' ? { sent: true, to: body.to, message: `Propuesta enviada por correo a ${body.to}.` } : { recorded: true };
    }
    else if (/\/api\/quotations\/q-\d+\/accept$/.test(path)) {
      const row = listRows.find((item) => path.includes(`/${item.id}/`));
      const body = JSON.parse(config.body || '{}');
      if (row.items.some((item) => item.scenarioId) && !body.scenarioId) throw new Error('Debes seleccionar uno de los escenarios disponibles');
      Object.assign(row, { status: 'APROBADA', accepted_at: '2026-10-29T15:00:00Z', items: row.items.map((item) => ({ ...item, selectedScenario: item.scenarioId === body.scenarioId })) });
      window.__acceptCalls = [...(window.__acceptCalls || []), { id: row.id, ...body }];
      data = { id: row.id, status: row.status };
    }
    else if (path.endsWith('/accept')) { saved.status = 'APROBADA'; saved.accepted_at = new Date().toISOString(); data = serializePublicQuotation(saved); }
    else if (['POST', 'PUT'].includes(config.method)) {
      sessionStorage.removeItem('quotation-wc'); // guardar deja la copia de trabajo sin objeto, como el servidor
      if (new URLSearchParams(location.search).has('saveError')) throw new Error('Error de guardado simulado');
      if (saved.status === 'APROBADA') throw new Error('La propuesta aprobada no se puede modificar');
      const body = JSON.parse(config.body), items = prepareQuotationItems(body.items);
      const options = { durationMonths: body.duration_months, discountType: body.discount_type, discountValue: body.discount_value };
      const details = normalizeProposalDetails(body.proposal_details, { issue: body.status === 'ACTIVA', totalsByScenario: quotationProposalTotals(items, body.is_tax_exempt, options) });
      const totals = calculateQuotationTotals(items, body.is_tax_exempt, options);
      saved = { ...saved, ...body, attachments: (body.file_ids || []).map(id => uploadedFiles.get(id)).filter(Boolean), items, proposal_details: details, terms_and_conditions: termsWithProposalPayments(body.terms_and_conditions, Boolean(details?.paymentPlans?.length)), subtotal: totals.subtotal, tax_amount: totals.taxAmount, total_amount: totals.totalAmount };
      // Como el servidor (23 de octubre de 2026): al guardar, la cotización queda ligada a su tercero; aquí, un cliente potencial nuevo.
      const partyName = body.client_type === 'EMPRESA' ? body.client_company || body.client_name : body.client_name;
      if (!saved.party && partyName) saved.party = { kind: 'CLIENTE_POTENCIAL', label: 'Cliente potencial', name: partyName, clientId: null, leadId: 'lead-local', leadCode: 'CRM-0187' };
      sessionStorage.setItem('quotation-proposal-demo', JSON.stringify(saved)); data = saved;
    } else if (path.includes('/public/')) data = { ...serializePublicQuotation({ ...saved, status: saved.status === 'APROBADA' ? 'APROBADA' : 'ACTIVA' }), attachments: (saved.attachments || []).map(file => ({ ...file, url: `/api/quotations/public/local/files/${file.id}` })), consecutive_formatted: saved.consecutive_formatted, emisor_data: { razonSocial: 'Brainstudio · muestra', nit: 'DEMO' } };
    else if (!path.includes('/quotations/')) throw new Error('Conexión externa bloqueada en esta muestra');
  } catch (error) { status = 400; data = { error: error.message }; }
  return new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json' } });
};
const query = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: 0 } } });
createRoot(document.getElementById('root')).render(<QueryClientProvider client={query}><ConfirmDialogProvider><MemoryRouter initialEntries={[{ public: '/p/local-sunpartners', new: '/cotizaciones/nueva', list: '/cotizaciones' }[new URLSearchParams(location.search).get('view')] || '/cotizaciones/local-sunpartners']}>
  <div className="border-b border-zinc-200 bg-white px-6 py-3 text-sm text-zinc-700 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-200">
    <p className="font-semibold">Laboratorio local · datos de muestra, sin conexión productiva</p>
    <nav className="mt-2 flex flex-wrap items-center gap-5"><Link to="/cotizaciones/local-sunpartners">Editar propuesta</Link><Link to="/p/local-sunpartners" onClick={() => query.invalidateQueries()}>Vista del cliente</Link><button onClick={downloadPdf}>PDF guardado</button><button onClick={() => document.documentElement.classList.toggle('dark')}>Cambiar tema</button><button onClick={() => { sessionStorage.removeItem('quotation-proposal-demo'); location.reload(); }}>Restablecer ejemplo</button></nav>
    <p className="mt-2 text-xs text-zinc-500 dark:text-zinc-400">Guarda el borrador para actualizar la vista del cliente y el PDF. Los cambios duran solo en esta pestaña.</p>
  </div>
  <Routes><Route path="/cotizaciones" element={<div className="mx-auto max-w-7xl px-5 py-8"><QuotationList /></div>} /><Route path="/cotizaciones/nueva" element={<div className="mx-auto max-w-7xl px-5 py-8"><QuotationForm /></div>} /><Route path="/cotizaciones/editar/:id" element={<div className="mx-auto max-w-7xl px-5 py-8"><QuotationForm /></div>} /><Route path="/cotizaciones/:id" element={<div className="mx-auto max-w-7xl px-5 py-8"><QuotationForm /></div>} /><Route path="/p/:slug" element={<PublicQuotation />} /><Route path="*" element={<Link to="/cotizaciones/local-sunpartners">Volver al ejemplo</Link>} /></Routes>
  <Toaster />
</MemoryRouter></ConfirmDialogProvider></QueryClientProvider>);
