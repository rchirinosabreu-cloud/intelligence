import express from 'express';
import { specialProjectService } from '../../services/specialProjectService.js';

// Proyectos Especiales (4 de diciembre de 2026). Se monta con `requireModulePermission('proyectos')`; quién ve y
// quién cambia cada proyecto lo decide el servicio. Los errores salen en español.

export const createSpecialProjectRouter = ({ service = null } = {}) => {
  const router = express.Router();
  const projects = () => service || specialProjectService();
  const handle = (work, status = 200) => async (req, res) => {
    try {
      return res.status(status).json(await work(req, projects()));
    } catch (error) {
      if (error.statusCode) return res.status(error.statusCode).json({ error: error.message });
      console.error('[Proyectos Especiales API] No se pudo completar:', error);
      return res.status(500).json({ error: 'No se pudo completar la operación. Inténtalo de nuevo.' });
    }
  };
  const body = (req) => req.body || {};

  router.get('/', handle((req, api) => api.list(req.user, { includeFinished: req.query.terminados === '1' })));
  router.get('/options', handle((req, api) => api.options(req.user)));
  router.post('/', handle((req, api) => api.create(body(req), req.user), 201));
  router.get('/:projectId', handle((req, api) => api.get(req.params.projectId, req.user)));
  router.put('/:projectId', handle((req, api) => api.update(req.params.projectId, body(req), req.user)));
  router.delete('/:projectId', handle((req, api) => api.remove(req.params.projectId, req.user)));

  router.post('/:projectId/milestones', handle((req, api) => api.addMilestone(req.params.projectId, body(req), req.user), 201));
  router.put('/:projectId/milestones/:milestoneId', handle((req, api) => api.updateMilestone(req.params.projectId, req.params.milestoneId, body(req), req.user)));
  router.post('/:projectId/milestones/:milestoneId/done', handle((req, api) => api.setMilestoneDone(req.params.projectId, req.params.milestoneId, body(req).done, req.user)));
  router.delete('/:projectId/milestones/:milestoneId', handle((req, api) => api.removeMilestone(req.params.projectId, req.params.milestoneId, req.user)));

  router.post('/:projectId/blockers', handle((req, api) => api.addBlocker(req.params.projectId, body(req), req.user), 201));
  router.post('/:projectId/blockers/:blockerId/resolved', handle((req, api) => api.setBlockerResolved(req.params.projectId, req.params.blockerId, body(req).resolved, req.user)));
  router.delete('/:projectId/blockers/:blockerId', handle((req, api) => api.removeBlocker(req.params.projectId, req.params.blockerId, req.user)));

  router.get('/:projectId/task-search', handle((req, api) => api.searchTasks(req.params.projectId, req.query.q, req.user)));
  router.post('/:projectId/tasks', handle((req, api) => api.linkTask(req.params.projectId, body(req).taskId, req.user), 201));
  router.delete('/:projectId/tasks/:taskId', handle((req, api) => api.unlinkTask(req.params.projectId, req.params.taskId, req.user)));
  return router;
};
