import { randomUUID } from 'node:crypto';
import { normalizeCompanyKey } from '../../src/services/crmService.js';
import { createFinancialRecord } from '../../src/services/financialRecordService.js';
import { buildLeadDraft } from '../../src/lib/commercialRequestForm.js';
import { buildNewQuotationValidity, calculateQuotationTotals, prepareQuotationItems } from '../../src/services/quotationDomainService.js';
import { createPayrollContract } from '../../src/services/financialPayrollContractService.js';
import { approvePayrollTransaction, generatePayrollPeriod } from '../../src/services/financialPayrollService.js';
import { createPayable, payPayable } from '../../src/services/accountsPayableService.js';

const catalog = [
    { key: 'redes', category: 'MARKETING', name: 'Marketing Básico – 8 contenidos', description: 'Ocho publicaciones al mes con calendario editorial, textos y diseño.', price: 1350000, cost: 720000 },
    { key: 'estrategia', category: 'MARKETING', name: 'Estrategia de contenidos', description: 'Definición de audiencias, mensajes y objetivos para el lanzamiento.', price: 650000, cost: 280000 },
    { key: 'foto', category: 'PRODUCCION_AUDIOVISUAL', name: 'Sesión de fotografía editorial', description: 'Una sesión de dos horas con selección y edición de quince imágenes.', price: 480000, cost: 240000 },
    { key: 'pauta', category: 'ADS', name: 'Gestión de campaña digital', description: 'Segmentación, seguimiento y reporte de resultados. La inversión en medios se acuerda aparte.', price: 380000, cost: 180000 }
];

// Las etapas ya tienen una historia en agenciaFicticia. La propuesta usa su contacto y sus fechas.
const offers = [
    { stage: 'CITA_SOLICITADA', status: 'BORRADOR', lines: ['estrategia', 'pauta'] },
    { stage: 'PROPUESTA_ENVIADA', status: 'ACTIVA', lines: ['redes', 'foto'] },
    { stage: 'GANADO', status: 'APROBADA', lines: ['redes', 'estrategia'] }
];

export function buildDemoRequest(lead) {
    const answers = {
        contactName: lead.contactName, company: lead.company, email: lead.email, phone: lead.phone,
        location: 'Bogotá, Colombia', need: lead.serviceInterest, hasKeyDate: 'NO', startWhen: 'ASAP',
        services: ['MARKETING'], 'mkt.needs': ['ESTRATEGIA'], 'mkt.mode': 'CAMPANA',
        'event.related': 'NO', 'amc.interest': 'NO', 'budget.has': 'NO', stage: 'PRONTO',
        'decision.others': 'NO', 'proposal.when': 'ASAP', source: 'OTRO', workedBefore: 'NO'
    };
    const { request } = buildLeadDraft(answers, { receivedAt: lead.enteredAt });
    return { version: request.version, answers, services: request.services, suggestedItems: request.suggestedItems,
        receivedAt: lead.enteredAt, meta: { source: 'demo', synthetic: true } };
}

function buildQuotation(offer, lead, services) {
    const selected = offer.lines.map(key => services.get(key));
    const rawItems = selected.map(({ key, row }) => ({ serviceId: row.id, name: row.name, description: row.description,
        price: Number(row.valor_neto), quantity: 1, billingType: key === 'redes' ? 'MONTHLY' : 'ONE_TIME' }));
    const items = prepareQuotationItems(rawItems, selected.map(({ row }) => row));
    const { subtotal, taxAmount, totalAmount } = calculateQuotationTotals(items, false);
    const date = lead.proposalSentAt || lead.enteredAt;
    return {
        uuid_slug: randomUUID(), emisor_type: 'BRAIN_STUDIO', currency: 'COP', status: offer.status,
        client_name: lead.contactName, client_company: lead.company, client_email: lead.email, client_phone: lead.phone,
        lead_id: lead.id, items, subtotal, tax_amount: taxAmount, total_amount: totalAmount,
        terms_and_conditions: 'Los valores están expresados en pesos colombianos. El servicio incluye una ronda de ajustes por entrega.',
        created_at: date, ...buildNewQuotationValidity(offer.status === 'BORRADOR' ? 'BORRADOR' : 'ACTIVA', date),
        accepted_at: offer.status === 'APROBADA' ? lead.closedAt : null
    };
}

async function seedOffers(prisma, dataset) {
    const services = new Map();
    for (const { key, price, cost, ...fields } of catalog) {
        const row = await prisma.serviceCatalog.create({ data: { ...fields, valor_neto: price, valor_neto_actual: price,
            precio_comercial_sugerido: price, costo_real_estimado: cost } });
        services.set(key, { key, row });
    }
    const demoEmails = dataset.leads.map(lead => lead.email).filter(Boolean);
    const leads = await prisma.crmLead.findMany({ where: { email: { in: demoEmails }, archivedAt: null } });
    let approved;
    for (const offer of offers) {
        const lead = leads.find(row => row.stage === offer.stage);
        if (!lead) throw new Error(`Falta la oportunidad ficticia de la etapa ${offer.stage}.`);
        const quote = await prisma.quotation.create({ data: buildQuotation(offer, lead, services) });
        if (offer.status === 'BORRADOR') await prisma.crmRequest.create({ data: { ...buildDemoRequest(lead), leadId: lead.id } });
        else await prisma.crmLead.update({ where: { id: lead.id }, data: { quotationId: quote.id, quotedValue: quote.total_amount } });
        if (offer.status === 'APROBADA') approved = quote;
    }
    return approved;
}

async function seedPayroll({ prisma, dataset, users, members, admin }) {
    const date = `${dataset.current.year}-${String(dataset.current.month).padStart(2, '0')}-01`;
    for (const [key, baseSalary, socialSecurity] of [['mateo', 3100000, 320000], ['laura', 2450000, 250000]]) {
        await createPayrollContract(prisma, { name: members[key].name, position: members[key].role, userId: users[key].id,
            partySelection: `team:${members[key].id}`, startDate: date, baseSalary, socialSecurity }, admin);
    }
    const { transactions } = await generatePayrollPeriod(prisma, dataset.current, admin);
    const managerPayment = transactions.find(row => row.userId === users.mateo.id);
    if (!managerPayment) throw new Error('La liquidación ficticia del mes no se generó.');
    await approvePayrollTransaction(prisma, managerPayment.id, admin);
}

export async function seedDemoCommercial(context) {
    const { prisma, dataset, accounts, admin, accountant, thirdParties } = context;
    const newLead = { company: 'Vivero Nube Clara', contactName: 'Alicia Montes', email: 'alicia@nubeclara.test',
        phone: '+57 300 000 0120', serviceInterest: 'Presentar las nuevas colecciones del vivero en redes.', enteredAt: dataset.now };
    const request = buildDemoRequest(newLead);
    const { lead } = buildLeadDraft(request.answers, { receivedAt: dataset.now });
    await prisma.crmLead.create({ data: {
        ...lead, companyKey: normalizeCompanyKey(lead.company), stage: 'POR_GESTIONAR', enteredAt: dataset.now,
        ownerId: context.members.daniel.id, nextFollowUpAt: new Date(`${lead.nextFollowUpAt}T00:00:00Z`),
        request: { create: request }, activities: { create: { type: 'NOTA', occurredAt: dataset.now, note: 'Solicitud ficticia para practicar el primer contacto comercial.' } }
    } });
    await prisma.teamMember.updateMany({ where: { id: context.members.natalia.id, areas: { isEmpty: true } }, data: { areas: ['ADMINISTRATIVA'] } });
    await prisma.teamMember.updateMany({ where: { id: context.members.valentina.id, areas: { isEmpty: true } }, data: { areas: ['DIRECCION'] } });
    const approved = await seedOffers(prisma, dataset);
    const { startFormalization } = await import('../../src/services/projectFormalizationService.js');
    // La aceptación convierte al prospecto ficticio en cliente y abre la ficha financiera de su proyecto.
    await startFormalization(prisma, approved.id, admin, { now: approved.accepted_at, notify: async () => {} });
    await seedPayroll(context);
    const { year, month, day } = dataset.today;
    const today = `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    await createFinancialRecord(prisma, { scenario: 'BUDGET', type: 'EXPENSE', category: 'OPERATIVO', amount: 180000,
        description: 'Presupuesto de muestras editoriales', date: today }, accountant);
    await createFinancialRecord(prisma, { scenario: 'FORECAST', type: 'INCOME', category: 'SERVICIO', amount: 950000,
        description: 'Proyección de la campaña de matrículas', date: today }, accountant);
    const purchase = await createPayable(prisma, { thirdPartyId: thirdParties.imprenta.id, documentNumber: `FARO-IMP-${year}-${month}`,
        concept: 'Impresión de muestras para la presentación editorial', category: 'OPERATIVO', amount: 180000, receivedAt: today }, accountant);
    await payPayable(prisma, purchase.id, { accountId: accounts.banco.id, amount: 60000, paidAt: today, reference: 'ANTICIPO-MUESTRAS' }, accountant);
}
