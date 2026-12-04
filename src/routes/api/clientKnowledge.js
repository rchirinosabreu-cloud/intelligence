import express from 'express';
import { clientKnowledgeService } from '../../services/clientKnowledgeService.js';
import { clientKnowledgeDraftService } from '../../services/clientKnowledgeDraftService.js';
import { canEditKnowledge, knowledgeCompleteness, sectionVisibleTo } from '../../lib/clientKnowledge.js';
import { isManagerRole } from '../../config/security.js';

// Conocimiento del cliente (4 de diciembre de 2026): el widget «Conocimiento» del espacio del cliente. Ver es de
// quien tiene Clientes (la ruta se monta con `requireModulePermission('clientes')`); escribir pide además
// `canEditKnowledge`, las mismas personas que editan la marca. Los errores salen en español.

export const requireKnowledgeEdit = (req, res, next) => (canEditKnowledge(req.user)
    ? next()
    : res.status(403).json({ error: 'Para editar el conocimiento del cliente necesitas el módulo de Clientes. Pídeselo a un administrador en Equipo.' }));
requireKnowledgeEdit.permission = { module: 'clientes' };

// Qué ve cada persona: la regla está en `sectionVisibleTo` (src/lib/clientKnowledge.js).
export const visibleTo = (user, payload) => {
    if (!payload?.knowledge) return payload;
    const isManager = isManagerRole(user?.role);
    const sections = Object.fromEntries(Object.entries(payload.knowledge.sections || {})
        .filter(([, entry]) => sectionVisibleTo(entry, user, { isManager }))
        .map(([key, { restrictedTo, ...entry }]) => [key, restrictedTo ? { ...entry, private: true } : entry]));
    return { ...payload, knowledge: { ...payload.knowledge, sections }, completeness: knowledgeCompleteness(sections, payload.products || []) };
};

export const createClientKnowledgeRouter = ({ service = null, drafts = null } = {}) => {
    const router = express.Router();
    const knowledge = () => service || clientKnowledgeService();
    const drafter = () => drafts || clientKnowledgeDraftService();
    const handle = (work, status = 200) => async (req, res) => {
        try {
            return res.status(status).json({ ...visibleTo(req.user, await work(req)), canEdit: canEditKnowledge(req.user) });
        } catch (error) {
            if (error.statusCode) return res.status(error.statusCode).json({ error: error.message });
            if (error?.code === 'PM_SESSION_INCOMPLETE' || error?.name === 'TimeoutError') return res.status(504).json({ error: 'Bria no alcanzó a terminar el borrador. Inténtalo de nuevo en un momento.' });
            console.error('[Conocimiento API] No se pudo completar:', error);
            return res.status(500).json({ error: 'No se pudo completar la operación. Inténtalo de nuevo.' });
        }
    };

    router.get('/:clientId', handle((req) => knowledge().get(req.params.clientId)));
    // Quien no ve los borradores tampoco los borra al guardar: se conservan tal como estaban.
    router.put('/:clientId', requireKnowledgeEdit, handle(async (req) => {
        const input = req.body || {};
        const current = await knowledge().get(req.params.clientId);
        const isManager = isManagerRole(req.user?.role);
        // Lo que no ve se conserva siempre, aunque mande texto en esa sección: no puede pisar lo que no ve.
        const hidden = Object.entries(current.knowledge?.sections || {}).filter(([, entry]) => entry?.text && !sectionVisibleTo(entry, req.user, { isManager }));
        if (hidden.length) input.sections = { ...(input.sections || {}), ...Object.fromEntries(hidden) };
        return knowledge().save(req.params.clientId, input, req.user);
    }));
    // Bria arma un borrador desde reuniones, parrillas, documentos y la ficha de marca. Puede tardar hasta dos minutos.
    router.post('/:clientId/draft', requireKnowledgeEdit, handle(async (req) => {
        const result = await drafter().draft(req.params.clientId, req.user);
        return { ...(await knowledge().get(req.params.clientId)), draft: result };
    }));
    router.post('/:clientId/sections/:key/approve', requireKnowledgeEdit, handle((req) => knowledge().approveSection(req.params.clientId, req.params.key, req.user)));
    router.post('/:clientId/products', requireKnowledgeEdit, handle((req) => knowledge().saveProduct(req.params.clientId, null, req.body || {}, req.user), 201));
    router.put('/:clientId/products/:productId', requireKnowledgeEdit, handle((req) => knowledge().saveProduct(req.params.clientId, req.params.productId, req.body || {}, req.user)));
    router.delete('/:clientId/products/:productId', requireKnowledgeEdit, handle((req) => knowledge().removeProduct(req.params.clientId, req.params.productId)));
    return router;
};
