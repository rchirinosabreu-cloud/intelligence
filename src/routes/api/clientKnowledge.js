import express from 'express';
import { clientKnowledgeService } from '../../services/clientKnowledgeService.js';
import { clientKnowledgeDraftService } from '../../services/clientKnowledgeDraftService.js';
import { canEditKnowledge } from '../../lib/clientKnowledge.js';

// Conocimiento del cliente (4 de diciembre de 2026): el widget «Conocimiento» del espacio del cliente. Ver es de
// quien tiene Clientes (la ruta se monta con `requireModulePermission('clientes')`); escribir pide además
// `canEditKnowledge`, las mismas personas que editan la marca. Los errores salen en español.

export const requireKnowledgeEdit = (req, res, next) => (canEditKnowledge(req.user)
    ? next()
    : res.status(403).json({ error: 'Para editar el conocimiento del cliente necesitas el módulo de Clientes. Pídeselo a un administrador en Equipo.' }));
requireKnowledgeEdit.permission = { module: 'clientes' };

export const createClientKnowledgeRouter = ({ service = null, drafts = null } = {}) => {
    const router = express.Router();
    const knowledge = () => service || clientKnowledgeService();
    const drafter = () => drafts || clientKnowledgeDraftService();
    const handle = (work, status = 200) => async (req, res) => {
        try {
            return res.status(status).json({ ...(await work(req)), canEdit: canEditKnowledge(req.user) });
        } catch (error) {
            if (error.statusCode) return res.status(error.statusCode).json({ error: error.message });
            if (error?.code === 'PM_SESSION_INCOMPLETE' || error?.name === 'TimeoutError') return res.status(504).json({ error: 'Bria no alcanzó a terminar el borrador. Inténtalo de nuevo en un momento.' });
            console.error('[Conocimiento API] No se pudo completar:', error);
            return res.status(500).json({ error: 'No se pudo completar la operación. Inténtalo de nuevo.' });
        }
    };

    router.get('/:clientId', handle((req) => knowledge().get(req.params.clientId)));
    router.put('/:clientId', requireKnowledgeEdit, handle((req) => knowledge().save(req.params.clientId, req.body || {}, req.user)));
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
