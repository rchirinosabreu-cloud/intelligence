import { personReviewHandler, personLinkHandler, personReverseHandler, personCreateHandler } from '../../controllers/financialPersonController.js';
import { barterOptionsHandler, readBarterHandler, assignBarterHandler, reverseBarterHandler } from '../../controllers/financialBarterController.js';
import express from 'express';
import { adoptApprovedQuotation, listAdoptableQuotations } from '../../services/formalizationAdoptionService.js';
import { payrollPeriodHandler } from '../../controllers/payrollPeriodController.js';
import { reviewPartyMergeHandler, mergePartiesHandler, readPartyMergeHandler, reversePartyMergeHandler, offsetOptionsHandler, readOffsetHandler, reverseOffsetHandler, legacyOffsetOptionsHandler, linkLegacyOffsetHandler } from '../../controllers/financialOffsetController.js';
import { accountStatementHandler, paymentCorrectionContextHandler, paymentCorrectionHandler } from '../../controllers/financialCorrectionController.js';
import multer from 'multer';
import { receivesFiles } from '../../lib/uploadMarker.js';
import { getClientFinancialStatementHandler, streamClientStatementPdfHandler } from '../../controllers/financialClientStatementController.js';
import {
    getFinancialDashboard,
    createFinancialPayrollContract,
    getFinancialClientReconciliation,
    getFinancialPayrollLedger,
    getFinancialReceivablesLedger,
    linkFinancialClient,
    updateFinancialPayrollContract,
    updateFinancialReceivable,
    archiveFinancialReceivable
} from '../../controllers/financialController.js';
import {
    requireFinancialAccess,
    requireFinancialAdmin,
    requireFinancialApproval,
    requireFinancialWrite
} from '../../middlewares/authMiddleware.js';
import {
    closeFinancialPeriodHandler,
    approvePayrollTransactionHandler,
    createFinancialAccountHandler,
    updateFinancialAccountHandler,
    createReceivableHandler,
    createReceivablePaymentHandler,
    createLoanHandler,
    correctLoanHandler,
    deleteReceivableHandler,
    generatePayrollPeriodHandler,
    issueReceivableDocumentHandler,
    correctReceivableDocumentHandler,
    recordExternalReceivableDocumentHandler,
    getFinancialExchangeRateHandler,
    createFinancialRecordHandler,
    listFinancialAccountsHandler,
    listFinancialPeriodsHandler,
    listFinancialRecordsHandler,
    payPayrollTransactionHandler,
    listPayrollPaymentCandidatesHandler,
    reversePayrollPaymentHandler,
    splitPayrollPaymentHandler,
    updatePayrollPaymentHandler,
    reopenFinancialPeriodHandler,
    replaceFinancialRecordAllocationsHandler,
    reverseReceivablePaymentHandler,
    updateReceivablePaymentHandler,
    settleReceivableHandler,
    streamReceivablePaymentDocumentHandler,
    uploadReceivablePaymentDocumentHandler,
    listReceivableAdjustmentsHandler,
    streamFinancialRecordDocumentHandler,
    streamReceivablePdfHandler,
    updateFinancialRecordHandler,
    uploadFinancialRecordDocumentHandler,
    voidFinancialRecordDocumentHandler,
    voidFinancialRecordHandler
} from '../../controllers/financialRecordController.js';
import { FINANCIAL_DOCUMENT_MAX_BYTES, financialEvidenceStorage } from '../../services/financialRecordDocumentService.js';
import { uploadMemoryStorage } from '../../lib/uploadStorage.js';
import prisma from '../../lib/prisma.js';
import { readCollectionSettings, saveCollectionSettings } from '../../services/collectionState.js';
import { listCollectionActivities, recordCollectionActivity } from '../../services/collectionActivityService.js';
import { contentDisposition } from '../../controllers/financialRecordController.js';
import {
    attachFormalizationDocument, canManageFormalizations, extendContractFromDocument, linkFormalizationAdvance, listFormalizations, openFormalizationDocument,
    registerFormalizationException, requireFormalizationAccess, setFormalizationRequirements, voidFormalizationDocument
} from '../../services/projectFormalizationService.js';

import {
    createDirectoryClientHandler,
    removeDuplicateClientHandler,
    listClientDirectoryHandler,
    updateDirectoryClientHandler
} from '../../controllers/clientDirectoryController.js';
import {
    createPayableHandler,
    createThirdPartyHandler,
    linkProspectClientHandler,
    listPartyCommercialHandler,
    listPartyTeamHandler,
    listPayablesLedgerHandler,
    listThirdPartiesHandler,
    payPayableHandler,
    reversePayablePaymentHandler,
    streamPayableDocumentHandler,
    updatePayableHandler,
    updateThirdPartyHandler,
    uploadPayableDocumentHandler,
    voidPayableHandler
} from '../../controllers/accountsPayableController.js';

const router = express.Router();
// Supporting documents: one PDF/JPG/PNG per request, kept in memory only until it reaches the evidence bucket.
const documentUpload = multer({ storage: uploadMemoryStorage(), limits: { fileSize: FINANCIAL_DOCUMENT_MAX_BYTES, files: 1 } });
// Marcado con su campo: Bria lo manda desde el chat o WhatsApp con el archivo que llegó (22 de octubre de 2026).
const receiveFinancialDocument = receivesFiles((req, res, next) => documentUpload.single('file')(req, res, (error) => {
    if (!error) return next();
    if (error.code === 'LIMIT_FILE_SIZE') {
        return res.status(413).json({ error: 'FINANCIAL_DOCUMENT_TOO_LARGE', message: 'El documento supera el máximo de 25 MB.' });
    }
    console.error('[Financial documents API] Upload rejected:', error.message);
    return res.status(400).json({ error: 'FINANCIAL_DOCUMENT_INVALID', message: 'No fue posible leer el documento enviado.' });
}), { field: 'file' });

router.get('/dashboard', requireFinancialAccess, getFinancialDashboard);
router.get('/accounts', requireFinancialAccess, listFinancialAccountsHandler);
router.get('/accounts/:accountId/statement', requireFinancialAccess, accountStatementHandler);
router.get('/payment-corrections/:kind/:paymentId', requireFinancialAccess, paymentCorrectionContextHandler);
router.post('/payment-corrections/:kind/:paymentId', requireFinancialWrite, paymentCorrectionHandler);
router.post('/accounts', requireFinancialApproval, createFinancialAccountHandler);
router.patch('/accounts/:accountId', requireFinancialApproval, updateFinancialAccountHandler);
router.get('/records', requireFinancialAccess, listFinancialRecordsHandler);
router.post('/records', requireFinancialWrite, createFinancialRecordHandler);
router.patch('/records/:id', requireFinancialWrite, updateFinancialRecordHandler);
router.post('/records/:id/void', requireFinancialWrite, voidFinancialRecordHandler);
router.put('/records/:id/allocations', requireFinancialWrite, replaceFinancialRecordAllocationsHandler);
router.post('/records/:id/documents', requireFinancialWrite, receiveFinancialDocument, uploadFinancialRecordDocumentHandler);
router.get('/records/:id/documents/:documentId/file', requireFinancialAccess, streamFinancialRecordDocumentHandler);
router.post('/records/:id/documents/:documentId/void', requireFinancialWrite, voidFinancialRecordDocumentHandler);
router.get('/periods', requireFinancialAccess, listFinancialPeriodsHandler);
router.post('/periods/close', requireFinancialApproval, closeFinancialPeriodHandler);
router.post('/periods/reopen', requireFinancialAdmin, reopenFinancialPeriodHandler);
router.get('/client-reconciliation', requireFinancialAccess, getFinancialClientReconciliation);
router.get('/clients/:clientId/statement', requireFinancialAccess, getClientFinancialStatementHandler);
// El estado de cuenta en PDF, a una fecha de corte (Rodny, 20 de octubre de 2026). Solo por la
// API autenticada, como el resto de los documentos financieros.
router.get('/clients/:clientId/statement/document', requireFinancialAccess, streamClientStatementPdfHandler);
// El directorio de clientes (30 de septiembre de 2026): la ficha completa de cada cliente,
// que mantiene quien lleva el financiero con su propio permiso, con auditoría.
router.get('/clients', requireFinancialAccess, listClientDirectoryHandler);
router.post('/clients', requireFinancialWrite, createDirectoryClientHandler);
router.patch('/clients/:id', requireFinancialWrite, updateDirectoryClientHandler);
router.patch('/client-links/:sourceClientId', requireFinancialWrite, linkFinancialClient);
router.delete('/clients/:id', requireFinancialWrite, removeDuplicateClientHandler);
router.get('/receivables-ledger', requireFinancialAccess, getFinancialReceivablesLedger);
router.patch('/receivables/:id', requireFinancialWrite, updateFinancialReceivable);
// Archivar del cobro (11 de noviembre de 2026): sigue en Cartera, sin avisos ni suspensión.
router.post('/receivables/:id/collection-archive', requireFinancialWrite, archiveFinancialReceivable);
router.post('/receivables', requireFinancialWrite, createReceivableHandler);
// Eliminar una obligación tecleada por error o de prueba es trabajo de quien lleva el
// financiero: mismo permiso que crearla. La auditoría conserva la fila entera.
router.delete('/receivables/:id', requireFinancialWrite, deleteReceivableHandler);
// Emitir la cuenta de cobro: le pone número, congela sus conceptos y deja la
// obligación con el mismo total que se le manda al cliente.
router.post('/receivables/:id/issue', requireFinancialWrite, issueReceivableDocumentHandler);
// El PDF que se le manda al cliente. Solo por la API autenticada, nunca por una URL
// pública del bucket, como el resto de los documentos financieros.
router.get('/receivables/:id/document', requireFinancialAccess, streamReceivablePdfHandler);
// Corregir una cuenta ya emitida (Rodny, 30 de septiembre de 2026): conserva su número,
// ajusta conceptos y valor, y rehace el PDF sin borrar el que se había mandado.
router.put('/receivables/:id/document', requireFinancialWrite, correctReceivableDocumentHandler);
// Una cuenta de cobro que ya se mandó desde Word (Elisa, 13 de noviembre de 2026): se anotan su número y su
// fecha para que el estado de cuenta la nombre; no se genera PDF ni se congelan conceptos.
router.post('/receivables/:id/external-document', requireFinancialWrite, recordExternalReceivableDocumentHandler);
// TRM oficial para las cuentas de cobro en dólares; la misma fuente que Cotizaciones.
router.get('/exchange-rate', requireFinancialAccess, getFinancialExchangeRateHandler);
router.post('/receivables/:id/payments', requireFinancialWrite, createReceivablePaymentHandler);
// Saldar sin dinero (Rodny, 20 de octubre de 2026): acuerdo por menor valor, canje,
// compensación o condonación. Mismo permiso que registrar un pago; nunca crea un ingreso.
router.post('/receivables/:id/settlements', requireFinancialWrite, settleReceivableHandler);
router.get('/receivables/:id/barter-options', requireFinancialAccess, barterOptionsHandler);
router.get('/barters/:paymentId', requireFinancialAccess, readBarterHandler);
router.post('/barters/:paymentId/destination', requireFinancialWrite, assignBarterHandler);
router.post('/barters/:paymentId/reverse', requireFinancialWrite, reverseBarterHandler);
router.get('/receivables/:id/offset-options', requireFinancialAccess, offsetOptionsHandler);
router.get('/offsets/:paymentId/legacy-options', requireFinancialAccess, legacyOffsetOptionsHandler);
router.post('/offsets/:paymentId/link', requireFinancialWrite, linkLegacyOffsetHandler);
router.get('/offsets/:paymentId', requireFinancialAccess, readOffsetHandler);
router.post('/offsets/:paymentId/reverse', requireFinancialWrite, reverseOffsetHandler);
// Resumen de ajustes de cartera (Rodny, 20 de octubre de 2026): cierres sin dinero y
// diferencia en cambio del periodo. Solo lee.
router.get('/receivable-adjustments', requireFinancialAccess, listReceivableAdjustmentsHandler);
// Los plazos de los avisos de cartera (punto 7 de la solicitud de Elisa, 28 de octubre de 2026): los ve quien entra a
// Financiero y los cambia solo un administrador (lo comprueba el servicio).
router.get('/collection-alerts', requireFinancialAccess, async (_req, res) => {
    try {
        res.json(await readCollectionSettings(prisma));
    } catch (error) {
        console.error('[Cartera] Plazos no leídos:', error?.message || error);
        res.status(500).json({ error: 'No pudimos cargar los plazos de los avisos de cartera.' });
    }
});
// Gestiones de cobro (28 de octubre de 2026): las ve quien entra a Financiero; las registra quien puede escribir.
router.get('/collection-activities', requireFinancialAccess, async (_req, res) => {
    try {
        res.json(await listCollectionActivities(prisma));
    } catch (error) {
        console.error('[Cartera] Gestiones no leídas:', error?.message || error);
        res.status(500).json({ error: 'No pudimos cargar las gestiones de cobro.' });
    }
});
router.post('/collection-activities', requireFinancialWrite, async (req, res) => {
    try {
        res.status(201).json(await recordCollectionActivity(prisma, { clientId: req.body?.clientId, receivableId: req.body?.receivableId ?? null, channel: req.body?.channel }, req.user));
    } catch (error) {
        if (!error.statusCode) console.error('[Cartera] Gestión no guardada:', error?.message || error);
        res.status(error.statusCode || 500).json({ error: error.statusCode ? error.message : 'No pudimos guardar la gestión de cobro.' });
    }
});
router.put('/collection-alerts', requireFinancialAccess, async (req, res) => {
    try {
        res.json(await saveCollectionSettings(prisma, req.body, req.user));
    } catch (error) {
        if (!error.statusCode) console.error('[Cartera] Plazos no guardados:', error?.message || error);
        res.status(error.statusCode || 500).json({ error: error.statusCode ? error.message : 'No pudimos guardar los plazos de los avisos de cartera.' });
    }
});
// Formalización de proyectos (punto 3 de la solicitud de Elisa, 29 de octubre de 2026): solo Dirección y Administrativa
// y contable ven el contrato y las condiciones económicas, y solo ellas autorizan empezar sin el anticipo.
const formalizationAccess = requireFormalizationAccess(prisma);
const formalizationError = (res, error, fallback) => {
    if (!error.statusCode) console.error('[Formalización]', fallback, error?.message || error);
    const message = error.statusCode ? error.message : fallback;
    return res.status(error.statusCode || 500).json({ error: message, message });
};
router.get('/formalizations/access', requireFinancialAccess, async (req, res) => {
    try {
        res.json({ canManage: await canManageFormalizations(prisma, req.user) });
    } catch (error) {
        formalizationError(res, error, 'No pudimos comprobar tu acceso.');
    }
});
router.get('/formalizations', requireFinancialAccess, formalizationAccess, async (_req, res) => {
    try {
        res.json(await listFormalizations(prisma));
    } catch (error) {
        formalizationError(res, error, 'No pudimos cargar las formalizaciones.');
    }
});
// Traer una propuesta aprobada que nunca tuvo tarjeta (FoobeSpain COT-0022, 2 de diciembre de 2026): nace habilitada,
// sin cuentas por cobrar ni avisos, bajo la ficha del cliente desde la que se trae.
router.get('/formalizations/adoptable', requireFinancialAccess, formalizationAccess, async (req, res) => {
    try {
        res.json(await listAdoptableQuotations(prisma, req.query.clientId));
    } catch (error) {
        formalizationError(res, error, 'No pudimos cargar las propuestas aprobadas.');
    }
});
router.post('/formalizations/adopt', requireFinancialAccess, formalizationAccess, async (req, res) => {
    try {
        res.status(201).json(await adoptApprovedQuotation(prisma, { quotationId: req.body?.quotationId, clientId: req.body?.clientId }, req.user));
    } catch (error) {
        formalizationError(res, error, 'No pudimos traer la propuesta a Formalización.');
    }
});
// El contrato, un otrosí o un anexo: el tipo y la nota viajan como campos del formulario junto al archivo.
router.post('/formalizations/:id/documents', requireFinancialAccess, formalizationAccess, receiveFinancialDocument, async (req, res) => {
    try {
        if (!req.file) return res.status(400).json({ error: 'Selecciona el documento: PDF, JPG o PNG.', message: 'Selecciona el documento: PDF, JPG o PNG.' });
        const details = { kind: req.body?.kind, note: req.body?.note, extendsContractUntil: req.body?.extendsContractUntil };
        res.status(201).json(await attachFormalizationDocument(prisma, financialEvidenceStorage(), req.params.id, req.file, details, req.user));
    } catch (error) {
        formalizationError(res, error, 'No pudimos guardar el documento.');
    }
});
// Un otrosí ya subido extiende el contrato del cliente hasta una fecha (27 de noviembre de 2026).
router.post('/formalizations/:id/documents/:documentId/extend-contract', requireFinancialAccess, formalizationAccess, async (req, res) => {
    try {
        res.json(await extendContractFromDocument(prisma, req.params.id, req.params.documentId, req.body?.until, req.user));
    } catch (error) {
        formalizationError(res, error, 'No pudimos extender el contrato.');
    }
});
router.post('/formalizations/:id/documents/:documentId/void', requireFinancialAccess, formalizationAccess, async (req, res) => {
    try {
        res.json(await voidFormalizationDocument(prisma, req.params.id, req.params.documentId, req.body?.reason, req.user));
    } catch (error) {
        formalizationError(res, error, 'No pudimos anular el documento.');
    }
});
router.get('/formalizations/:id/documents/:documentId/file', requireFinancialAccess, formalizationAccess, async (req, res) => {
    try {
        const { document, object } = await openFormalizationDocument(prisma, financialEvidenceStorage(), req.params.id, req.params.documentId);
        res.setHeader('Access-Control-Expose-Headers', 'Content-Disposition');
        res.setHeader('Content-Type', document.mimeType);
        res.setHeader('Content-Disposition', contentDisposition(req.query?.download === '1' ? 'attachment' : 'inline', document.name));
        res.setHeader('Cache-Control', 'private, no-store');
        res.setHeader('X-Content-Type-Options', 'nosniff');
        if (object.ContentLength) res.setHeader('Content-Length', String(object.ContentLength));
        object.Body.on('error', (error) => {
            console.error('[Formalización] Contrato no enviado:', error?.message || error);
            if (!res.headersSent) res.status(500).json({ error: 'No se pudo cargar el contrato.' });
            else res.destroy(error);
        });
        return object.Body.pipe(res);
    } catch (error) {
        if (error?.name === 'NoSuchKey') return res.status(404).json({ error: 'El archivo no está disponible en el almacenamiento.' });
        return formalizationError(res, error, 'No pudimos abrir el contrato.');
    }
});
router.post('/formalizations/:id/exception', requireFinancialAccess, formalizationAccess, async (req, res) => {
    try {
        res.json(await registerFormalizationException(prisma, req.params.id, req.body || {}, req.user));
    } catch (error) {
        formalizationError(res, error, 'No pudimos guardar la autorización.');
    }
});
router.put('/formalizations/:id/requirements', requireFinancialAccess, formalizationAccess, async (req, res) => {
    try {
        const body = req.body || {};
        res.json(await setFormalizationRequirements(prisma, req.params.id, { requiresContract: body.requiresContract, requiresAdvance: body.requiresAdvance, note: body.note }, req.user));
    } catch (error) {
        formalizationError(res, error, 'No pudimos guardar lo que se pide.');
    }
});
router.put('/formalizations/:id/advance', requireFinancialAccess, formalizationAccess, async (req, res) => {
    try {
        res.json(await linkFormalizationAdvance(prisma, req.params.id, req.body?.receivableId, req.user));
    } catch (error) {
        formalizationError(res, error, 'No pudimos ligar la cuenta del anticipo.');
    }
});
// Préstamos a terceros (Rodny, 20 de octubre de 2026): el egreso y la cuenta por cobrar de
// una vez; la devolución entra como reintegro por «Registrar pago» de siempre.
router.post('/loans', requireFinancialWrite, createLoanHandler);
router.post('/loans/:receivableId/correction', requireFinancialWrite, correctLoanHandler);
// Corregir un abono mal registrado es parte del trabajo diario de quien lo registra:
// mismo permiso que crearlo, con motivo obligatorio y auditoría.
router.post('/receivable-payments/:paymentId/reverse', requireFinancialWrite, reverseReceivablePaymentHandler);
// El soporte de un ajuste de cartera: el certificado de una retención (22 de octubre de 2026).
router.post('/receivable-payments/:paymentId/documents', requireFinancialWrite, receiveFinancialDocument, uploadReceivablePaymentDocumentHandler);
router.get('/receivable-payments/:paymentId/documents/:documentId/file', requireFinancialAccess, streamReceivablePaymentDocumentHandler);
// Corregir un abono sin revertirlo (Rodny, 20 de octubre de 2026): valor, fecha, cuenta,
// referencia y notas, con motivo cuando cambia el dinero; su ingreso cambia con él.
router.patch('/receivable-payments/:paymentId', requireFinancialWrite, updateReceivablePaymentHandler);
// Terceros y cuentas por pagar (Rodny, 20 de octubre de 2026): el espejo de Cartera. Pagar crea el
// egreso en Movimientos ligado al pago; el soporte del tercero se guarda como evidencia.
router.get('/third-parties/:id/merge-review', requireFinancialAccess, reviewPartyMergeHandler);
router.post('/third-parties/:id/merge', requireFinancialWrite, mergePartiesHandler);
router.get('/party-merges/:id', requireFinancialAccess, readPartyMergeHandler);
router.post('/party-merges/:id/reverse', requireFinancialWrite, reversePartyMergeHandler);
router.get('/third-parties/:id/person', requireFinancialAccess, personReviewHandler);
router.post('/third-parties/:id/person', requireFinancialWrite, personLinkHandler);
router.post('/person-links/:id/reverse', requireFinancialWrite, personReverseHandler);
router.post('/parties/profile', requireFinancialWrite, personCreateHandler);
router.get('/third-parties', requireFinancialAccess, listThirdPartiesHandler);
router.get('/parties/commercial', requireFinancialAccess, listPartyCommercialHandler);
router.get('/parties/team', requireFinancialAccess, listPartyTeamHandler);
router.post('/parties/prospects/:leadId/client', requireFinancialWrite, linkProspectClientHandler);
router.post('/third-parties', requireFinancialWrite, createThirdPartyHandler);
router.patch('/third-parties/:id', requireFinancialWrite, updateThirdPartyHandler);
router.get('/payables-ledger', requireFinancialAccess, listPayablesLedgerHandler);
router.post('/payables', requireFinancialWrite, createPayableHandler);
router.patch('/payables/:id', requireFinancialWrite, updatePayableHandler);
router.post('/payables/:id/void', requireFinancialWrite, voidPayableHandler);
router.post('/payables/:id/payments', requireFinancialWrite, payPayableHandler);
router.post('/payables/:id/documents', requireFinancialWrite, receiveFinancialDocument, uploadPayableDocumentHandler);
router.get('/payables/:id/documents/:documentId/file', requireFinancialAccess, streamPayableDocumentHandler);
router.post('/payable-payments/:paymentId/reverse', requireFinancialWrite, reversePayablePaymentHandler);
router.get('/payroll-ledger', requireFinancialAccess, getFinancialPayrollLedger);
router.get('/payroll-contracts/:id/periods', requireFinancialAccess, payrollPeriodHandler('periods'));
router.post('/payroll-contracts/:id/periods', requireFinancialWrite, payrollPeriodHandler('create'));
router.patch('/payroll-transactions/:id/service-period', requireFinancialApproval, payrollPeriodHandler('identify'));
router.post('/payroll-transactions/:id/sync-contract', requireFinancialWrite, payrollPeriodHandler('sync'));
router.post('/payroll-transactions/:id/reprice', requireFinancialWrite, payrollPeriodHandler('reprice'));
router.post('/payroll-transactions/:id/reverse-period', requireFinancialApproval, payrollPeriodHandler('reverse'));
router.get('/payroll-transactions/:id/loan-deductions', requireFinancialAccess, payrollPeriodHandler('deductions'));
router.post('/payroll-transactions/:id/loan-deductions', requireFinancialApproval, payrollPeriodHandler('deduct'));
router.post('/payroll-adjustments/:id/reverse', requireFinancialApproval, payrollPeriodHandler('undoDeduction'));
// Bonos, comisiones y otros adicionales: los registra quien escribe en Financiero (Rodny, 19 de noviembre de 2026).
router.get('/payroll-transactions/:id/additions', requireFinancialAccess, payrollPeriodHandler('additions'));
router.post('/payroll-transactions/:id/additions', requireFinancialWrite, payrollPeriodHandler('add'));
router.post('/payroll-adjustments/:id/reverse-addition', requireFinancialWrite, payrollPeriodHandler('undoAddition'));
router.post('/payroll-contracts', requireFinancialWrite, createFinancialPayrollContract);
router.patch('/payroll-contracts/:id', requireFinancialWrite, updateFinancialPayrollContract);
router.post('/payroll/periods', requireFinancialWrite, generatePayrollPeriodHandler);
router.post('/payroll-transactions/:id/approve', requireFinancialApproval, approvePayrollTransactionHandler);
router.post('/payroll-transactions/:id/pay', requireFinancialApproval, payPayrollTransactionHandler);
router.get('/payroll-transactions/:id/payment-candidates', requireFinancialAccess, listPayrollPaymentCandidatesHandler);
router.post('/payroll-payments/:paymentId/split', requireFinancialApproval, splitPayrollPaymentHandler);
router.post('/payroll-payments/:paymentId/reverse', requireFinancialApproval, reversePayrollPaymentHandler);
router.patch('/payroll-payments/:paymentId', requireFinancialWrite, updatePayrollPaymentHandler);

export default router;
