import { configuredAgencyModules, agencyModuleDenied } from '../config/agencyModules.js';
import { installationHasModule } from '../lib/agencyModules.js';
import jwt from 'jsonwebtoken';
import prisma from '../lib/prisma.js';
import { isActiveTeamUser } from '../services/teamRosterService.js';
import { getJwtSecret, hasModulePermission, isManagerRole, sanitizeUrlForLogs } from '../config/security.js';
import { hasFinancialPermission } from '../utils/financialPermissions.js';
import { mfaEnrollmentBlock } from '../lib/mfaPolicy.js';
import { isMediaTicketPayload, mediaTicketFromRequest, verifyMediaTicket } from '../lib/mediaTicket.js';

export { hasFinancialPermission };

const JWT_SECRET = getJwtSecret();

export const authenticateToken = async (req, res, next) => {
  // Bypass authentication for OPTIONS requests (CORS pre-flight)
  if (req.method === 'OPTIONS') {
    return next();
  }

  // Public media paths resolve their storage object from database records.
  const pathname = req.originalUrl.split('?', 1)[0];
  if (['GET', 'HEAD'].includes(req.method) && (
    /^\/api\/talent-radar\/member\/[^/]+\/avatar-image\/?$/i.test(pathname) ||
    /^\/api\/clients\/[^/]+\/logo-image\/?$/i.test(pathname)
  )) {
    return next();
  }

  const authHeader = req.headers['authorization'];
  const headerToken = authHeader && authHeader.split(' ')[1]; // Bearer TOKEN
  // El pase de reproducción solo se mira en la lectura de piezas finales y solo si no vino la sesión.
  const mediaTicket = headerToken ? null : mediaTicketFromRequest(req);
  const token = headerToken || mediaTicket;

  if (!token) {
    console.warn(`[Auth] No token provided for ${req.method} ${req.originalUrl}`);
    return res.status(401).json({
      error: "Unauthorized",
      message: "Authentication token missing",
      path: req.originalUrl
    });
  }

  let user;
  try {
    user = mediaTicket ? verifyMediaTicket(mediaTicket, JWT_SECRET) : jwt.verify(token, JWT_SECRET);
    if (!mediaTicket && isMediaTicketPayload(user)) throw Object.assign(new Error('media ticket used as session'), { name: 'JsonWebTokenError' });
  } catch (err) {
    console.error(`[Auth] JWT Verification failed for ${req.method} ${sanitizeUrlForLogs(req.originalUrl)}:`, {
      message: err.message,
      name: err.name,
      expiredAt: err.expiredAt
    });

    return res.status(401).json({
      error: "Unauthorized",
      message: "Invalid or expired token",
      code: err.name === 'TokenExpiredError' ? 'TokenExpiredError' : 'TOKEN_INVALID'
    });
  }

  try {
    const dbUser = await prisma.user.findUnique({
      where: { id: user.userId || user.id },
      select: {
        id: true,
        email: true,
        role: true,
        isActive: true,
        teamMember: { select: { isActive: true } },
        sessionVersion: true,
        mustChangePassword: true,
        modulePermissions: true,
        hasFinancialAccess: true,
        financialRole: true,
        mfaEnabledAt: true
      }
    });

    if (!isActiveTeamUser(dbUser)) {
      return res.status(401).json({
        error: "Unauthorized",
        message: "User session is no longer active",
        code: "USER_INACTIVE"
      });
    }

    if ((user.sessionVersion ?? 0) !== dbUser.sessionVersion) {
      return res.status(401).json({
        error: "Unauthorized",
        message: "Session has been revoked",
        code: "TOKEN_REVOKED"
      });
    }

    const isPasswordChangeRoute = req.method === 'PUT' && req.originalUrl.includes('/api/user/password');
    if (dbUser.mustChangePassword && !isPasswordChangeRoute) {
      return res.status(428).json({
        error: "Password change required",
        message: "Debes actualizar tu contraseña para continuar",
        code: "PASSWORD_CHANGE_REQUIRED"
      });
    }

    // Rol con verificación en dos pasos obligatoria (MFA_REQUIRED_ROLES) y aún sin activar.
    const mfaBlock = mfaEnrollmentBlock(dbUser, req);
    if (mfaBlock) {
      return res.status(428).json(mfaBlock);
    }

    req.user = {
      ...user,
      role: dbUser.role,
      modulePermissions: dbUser.modulePermissions,
      hasFinancialAccess: dbUser.hasFinancialAccess,
      financialRole: dbUser.financialRole,
      mustChangePassword: dbUser.mustChangePassword,
      sessionVersion: dbUser.sessionVersion
    };
    return next();
  } catch (error) {
    console.error("[Auth] Error validating server-side session:", error);
    return res.status(500).json({ error: "Failed to validate session" });
  }
};
export const requireRole = (role) => {
  const middleware = (req, res, next) => {
    if (!req.user) {
      return res.status(401).json({ error: "Unauthorized", message: "Usuario no autenticado" });
    }

    const userRole = String(req.user.role || '').toUpperCase();
    const targetRole = String(role || '').toUpperCase();

    if (userRole !== targetRole) {
      console.warn(`[Auth] Access denied for user ${req.user.email || req.user.id}: Role ${userRole} does not match required ${targetRole}`);
      return res.status(403).json({
        error: `Acceso denegado. Se requiere rol ${targetRole}`
      });
    }

    next();
  };
  // Etiqueta que lee el mapa de la plataforma de Bria (10 de octubre de 2026): la ruta nace con su permiso descrito.
  middleware.permission = { role: String(role || '').toUpperCase() };
  return middleware;
};
export const requireManagerRole = (req, res, next) => {
  if (!req.user) {
    return res.status(401).json({ error: 'Unauthorized', message: 'Usuario no autenticado' });
  }
  if (!isManagerRole(req.user.role)) {
    return res.status(403).json({ error: 'Acceso denegado. Se requiere rol ADMIN o PROJECT_MANAGER' });
  }
  return next();
};
requireManagerRole.permission = { role: 'MANAGER' };

export const requireFinancialPermission = (permission = 'read') => {
  const middleware = async (req, res, next) => {
    if (!req.user) {
      return res.status(401).json({ error: "Unauthorized", message: "Usuario no autenticado" });
    }

    if (!installationHasModule(configuredAgencyModules(), 'financiero')) return agencyModuleDenied(res, 'financiero');
    try {
      const userId = req.user.userId || req.user.id;
      const dbUser = await prisma.user.findUnique({
        where: { id: userId },
        select: { role: true, isActive: true, modulePermissions: true, hasFinancialAccess: true, financialRole: true }
      });

      if (!dbUser || !hasFinancialPermission(dbUser, permission)) {
        console.warn(`[Auth] Financial ${permission} access denied for user ${req.user.email || req.user.id || userId}`);
        return res.status(403).json({
          error: "Acceso denegado. No tienes el nivel de permiso financiero requerido"
        });
      }

      req.user.financialRole = dbUser.financialRole;
      req.user.hasFinancialAccess = dbUser.hasFinancialAccess;
      req.user.role = dbUser.role;
      req.user.modulePermissions = dbUser.modulePermissions;
      return next();
    } catch (error) {
      console.error("[Auth] Error validating financial access:", error);
      return res.status(500).json({ error: "Failed to validate financial access permissions" });
    }
  };
  middleware.permission = { financial: permission };
  return middleware;
};

export const requireFinancialAccess = requireFinancialPermission('read');
export const requireFinancialWrite = requireFinancialPermission('write');
export const requireFinancialApproval = requireFinancialPermission('approve');
export const requireFinancialAdmin = requireFinancialPermission('admin');

export const requireModulePermission = (moduleName) => {
  const middleware = (req, res, next) => {
    if (!req.user) {
      return res.status(401).json({ error: "Unauthorized", message: "Usuario no autenticado" });
    }
    if (!installationHasModule(configuredAgencyModules(), moduleName)) return agencyModuleDenied(res, moduleName);
    if (!hasModulePermission(req.user, moduleName)) {
      console.warn(`[Auth] Access denied for user ${req.user.userId || req.user.id}: Module ${moduleName} is not permitted.`);
      return res.status(403).json({
        error: `No tienes permisos para acceder al módulo: ${moduleName}`
      });
    }
    return next();
  };
  middleware.permission = { module: moduleName };
  return middleware;
};
