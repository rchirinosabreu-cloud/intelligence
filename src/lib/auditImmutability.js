// Los releases antiguos siguen usando su versión del contrato de auditoría al crear una base nueva.
export {
  AUDIT_PURGE_SETTING, AUDIT_PURGE_SQL, AUDIT_TABLES, ensureAuditImmutability,
  purgeAuditRows, purgeAuditRowsWithPrisma
} from './auditImmutabilityV1.js';
