import { configuredAgencyModules } from '../config/agencyModules.js';
import { hasFullAgencyCatalog } from '../lib/agencyModules.js';
import { getAgencyDashboard } from '../services/agencyDashboardService.js';
import {
  assignClientOwner,
  createDashboardAnnouncement,
  deleteDashboardAnnouncement,
  getPersonalDashboard,
  updateDashboardAnnouncement
} from '../services/personalDashboardService.js';

export const getPersonalDashboardHandler = async (req, res) => {
  try {
    const modules = configuredAgencyModules();
    const load = hasFullAgencyCatalog(modules) ? getPersonalDashboard : getAgencyDashboard;
    const dashboard = await load({
      modules,
      requester: req.user,
      targetUserId: req.params.userId || req.query.userId || req.user?.userId
    });
    return res.set('Cache-Control', 'private, no-store').json(dashboard);
  } catch (error) {
    const status = error.statusCode || 500;
    if (status >= 500) {
      console.error('[PersonalDashboardController] Error:', error);
    }
    return res.status(status).json({
      error: error.message || 'Error al construir el dashboard personal.'
    });
  }
};

getPersonalDashboardHandler.resourcePolicy = 'cuenta propia o ADMIN (con Equipo en parcial)';

export const createDashboardAnnouncementHandler = async (req, res) => {
  try {
    const announcement = await createDashboardAnnouncement({
      requester: req.user,
      scope: req.body.scope,
      content: req.body.content,
      targetUserId: req.body.targetUserId,
      requestId: req.body.requestId,
      fileIds: req.body.fileIds
    });
    return res.status(201).json(announcement);
  } catch (error) {
    const status = error.statusCode || 500;
    if (status >= 500) {
      console.error('[PersonalDashboardController] Announcement error:', error);
    }
    return res.status(status).json({
      error: error.message || 'Error al crear el anuncio.'
    });
  }
};

export const updateDashboardAnnouncementHandler = async (req, res) => {
  try {
    const announcement = await updateDashboardAnnouncement({
      requester: req.user,
      scope: req.params.scope,
      id: req.params.id,
      content: req.body.content,
      expectedRevision: req.body.expectedRevision,
      fileIds: req.body.fileIds
    });
    return res.json(announcement);
  } catch (error) {
    const status = error.statusCode || 500;
    if (status >= 500) {
      console.error('[PersonalDashboardController] Announcement update error:', error);
    }
    return res.status(status).json({
      error: error.message || 'Error al actualizar el anuncio.'
    });
  }
};

export const deleteDashboardAnnouncementHandler = async (req, res) => {
  try {
    await deleteDashboardAnnouncement({
      requester: req.user,
      scope: req.params.scope,
      id: req.params.id,
      expectedRevision: req.body.expectedRevision
    });
    return res.status(204).send();
  } catch (error) {
    const status = error.statusCode || 500;
    if (status >= 500) {
      console.error('[PersonalDashboardController] Announcement delete error:', error);
    }
    return res.status(status).json({
      error: error.message || 'Error al eliminar el anuncio.'
    });
  }
};

export const assignClientOwnerHandler = async (req, res) => {
  try {
    const client = await assignClientOwner({
      requester: req.user,
      clientId: req.params.clientId,
      memberId: req.body.memberId
    });
    return res.json(client);
  } catch (error) {
    const status = error.statusCode || 500;
    if (status >= 500) {
      console.error('[PersonalDashboardController] Client assignment error:', error);
    }
    return res.status(status).json({
      error: error.message || 'Error al asignar el cliente.'
    });
  }
};
