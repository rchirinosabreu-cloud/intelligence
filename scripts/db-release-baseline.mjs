import { readFile } from 'node:fs/promises';
import { isDeepStrictEqual } from 'node:util';

export const baselineFiles = ['prisma/releases/0001-public-baseline.sql', 'scripts/db-release-baseline.mjs'];
const baselineUrl = new URL('../prisma/releases/0001-public-baseline.sql', import.meta.url);

// Both inventories are read on the same PostgreSQL server. Its deparser resolves
// enum names, default expressions, FK actions and partial-index predicates alike.
async function inventory(client, namespace) {
  const params = [namespace];
  const columns = await client.query(`
    SELECT c.relname AS tab, a.attname AS col, format_type(a.atttypid, a.atttypmod) AS type,
           a.attnotnull AS required, pg_get_expr(d.adbin, d.adrelid) AS fallback,
           a.attidentity AS identity, a.attgenerated AS generated,
           CASE WHEN a.attidentity <> '' THEN EXISTS (
             SELECT 1 FROM pg_depend dep JOIN pg_sequence s ON s.seqrelid = dep.objid
             WHERE dep.classid = 'pg_class'::regclass AND dep.refclassid = 'pg_class'::regclass
               AND dep.refobjid = a.attrelid AND dep.refobjsubid = a.attnum AND dep.deptype = 'i'
               AND s.seqtypid = a.atttypid AND s.seqincrement = 1 AND NOT s.seqcycle
           ) ELSE false END AS "ownedIdentitySequence",
           CASE WHEN a.attcollation = 0 THEN NULL ELSE a.attcollation::regcollation::text END AS collation
    FROM pg_class c JOIN pg_attribute a ON a.attrelid = c.oid
    LEFT JOIN pg_attrdef d ON d.adrelid = c.oid AND d.adnum = a.attnum
    WHERE c.relnamespace = $1::regnamespace AND c.relkind IN ('r','p')
      AND a.attnum > 0 AND NOT a.attisdropped ORDER BY c.relname, a.attnum`, params);
  const enums = await client.query(`
    SELECT t.typname, array_agg(e.enumlabel::text ORDER BY e.enumsortorder) AS labels
    FROM pg_type t JOIN pg_enum e ON e.enumtypid = t.oid
    WHERE t.typnamespace = $1::regnamespace GROUP BY t.typname`, params);
  const constraints = await client.query(`
    SELECT c.relname AS tab, k.conname AS name, pg_get_constraintdef(k.oid) AS definition,
      k.confupdtype AS "onUpdate", k.confdeltype AS "onDelete",
      CASE WHEN k.contype='f' AND target.relnamespace=c.relnamespace AND k.confmatchtype='s'
             AND NOT k.condeferrable AND NOT k.condeferred AND k.confdelsetcols IS NULL
        THEN jsonb_build_array(target.relname,
          ARRAY(SELECT a.attname FROM unnest(k.conkey) WITH ORDINALITY col(num, pos)
            JOIN pg_attribute a ON a.attrelid=k.conrelid AND a.attnum=col.num ORDER BY col.pos),
          ARRAY(SELECT a.attname FROM unnest(k.confkey) WITH ORDINALITY col(num, pos)
            JOIN pg_attribute a ON a.attrelid=k.confrelid AND a.attnum=col.num ORDER BY col.pos))::text
      END AS "localForeignKey"
    FROM pg_constraint k JOIN pg_class c ON c.oid = k.conrelid
    LEFT JOIN pg_class target ON target.oid=k.confrelid
    WHERE c.relnamespace = $1::regnamespace AND k.contype IN ('p','u','f') AND k.convalidated`, params);
  const indexes = await client.query(`
    SELECT c.relname AS tab, i.relname AS name, x.indisunique::text ||
           substring(pg_get_indexdef(i.oid) FROM ' USING .*') AS definition
    FROM pg_index x JOIN pg_class i ON i.oid = x.indexrelid JOIN pg_class c ON c.oid = x.indrelid
    WHERE c.relnamespace = $1::regnamespace AND x.indisvalid AND x.indisready`, params);
  return {
    columns: new Map(columns.rows.map(row => [row.tab + '.' + row.col, row])),
    enums: new Map(enums.rows.map(row => [row.typname, row.labels])),
    constraints: constraints.rows,
    indexes: indexes.rows
  };
}

// The caller supplies a transaction. pg_temp allows an independent copy of
// all baseline objects, including enums and vector columns. ROLLBACK TO drops
// that copy and restores search_path. No user rows are read.
async function expectedInventory(client, sql) {
  await client.query('SAVEPOINT expected_public_contract');
  try {
    await client.query('SET LOCAL search_path TO pg_temp, public');
    await client.query(sql);
    const { rows } = await client.query('SELECT pg_my_temp_schema()::regnamespace::text AS name');
    return await inventory(client, rows[0].name);
  } finally {
    await client.query('ROLLBACK TO SAVEPOINT expected_public_contract');
    await client.query('RELEASE SAVEPOINT expected_public_contract');
  }
}

function fail(issues) {
  throw new Error(`Esquema público incompatible con la versión 0001 (${issues.length} diferencias).\n`
    + issues.map(issue => '  - ' + issue).join('\n')
    + '\nRevise la base de destino y prepare una migración versionada para las diferencias pendientes.');
}

function normalizedDefault(expr) {
  return expr === 'now()' ? 'CURRENT_TIMESTAMP' : expr;
}

// Physical declarations found on the restored agency database. Creating a new database
// still uses the exact baseline SQL. Adoption only reads these columns and their catalogs.
const timestamptz = 'timestamp with time zone';
const historicalTypes = [
  ['timestamp(6) with time zone', timestamptz, [
    'AiGovernanceAuthorization.createdAt', 'AiGovernanceAuthorization.updatedAt',
    'AiGovernanceClientPolicy.updatedAt', 'AiGovernanceEvent.createdAt',
    'AiGovernanceIncident.notificationDueAt', 'AiGovernanceIncident.createdAt', 'AiGovernanceIncident.updatedAt',
    'AiGovernanceRisk.createdAt', 'AiGovernanceRisk.updatedAt',
    'AiGovernanceSystem.createdAt', 'AiGovernanceSystem.updatedAt', 'DriveFolderUnlock.expiresAt'
  ]],
  ['timestamp(3) with time zone', timestamptz, [
    'BriaObserverDetectorState.activatedAt', 'BriaObserverDetectorState.baselineArchivedAt',
    'BriaObserverDetectorState.lastScannedAt', 'BriaObserverDetectorState.createdAt',
    'BriaObserverDetectorState.updatedAt', 'BriaObserverSignal.archivedAt'
  ]],
  [timestamptz, 'timestamp(3) with time zone', [
    'SocialPublication.scheduledAt', 'SocialPublication.nextAttemptAt',
    'SocialPublication.leaseAt', 'SocialPublication.publishRequestedAt'
  ]],
  ['timestamp(3) without time zone', timestamptz, ['TaskAttachment.purgedAt']],
  ['numeric(65,30)', 'numeric', ['ServiceCatalog.precio_comercial_sugerido']],
  ['vector(3072)', 'vector(768)', ['AgencyContext.vectorEmbeddings']]
];

const historicalIdentities = new Map([
  ['CrmLead.consecutive', 'd'], // GENERATED BY DEFAULT AS IDENTITY
  ['TeamChatEvent.seq', 'a']    // GENERATED ALWAYS AS IDENTITY
]);

// The 59 historical foreign keys use NO ACTION on update. Only the listed delete
// action is admitted. The names are from the baseline; live names may differ.
const historicalForeignKeysByDelete = {
  n: new Set([
    'Client_projectManagerId_fkey', 'ProductionDay_eventId_fkey', 'ProductionDay_taskId_fkey',
    'AnnouncementEvent_actorId_fkey'
  ]),
  c: new Set([
    'ImportantNotice_userId_fkey', 'ClientContract_clientId_fkey', 'ClientMonthlyReport_clientId_fkey',
    'ClientWorkAuthorization_clientId_fkey', 'ProductionDay_clientId_fkey', 'ClientSuspension_clientId_fkey',
    'ExternalPlanSnapshot_clientId_fkey', 'ClientMonthlyClose_clientId_fkey', 'ClientObservation_clientId_fkey',
    'ContentItemDeliveryUpload_contentItemId_fkey', 'ClientSocialAccount_clientId_fkey',
    'ClientAdAccount_clientId_fkey', 'SocialPublication_contentItemId_fkey',
    'SocialPublication_socialAccountId_fkey', 'TaskDeliverable_taskId_fkey', 'TaskCollaborator_memberId_fkey',
    'TaskCollaborator_taskId_fkey', 'TaskViewer_taskId_fkey', 'TaskViewer_userId_fkey',
    'FinancialRecordAllocation_recordId_fkey', 'ReceivableItem_receivableId_fkey'
  ]),
  a: new Set([
    'GeneralChatMessage_channelId_fkey', 'GeneralChatMessage_replyToId_fkey', 'TeamChatChannel_createdById_fkey',
    'TeamChatMember_channelId_fkey', 'TeamChatMember_userId_fkey', 'TeamChatUpload_channelId_fkey',
    'TeamChatUpload_ownerId_fkey', 'TeamChatAttachment_messageId_fkey', 'TeamChatAttachment_uploadId_fkey',
    'TeamChatReaction_messageId_fkey', 'TeamChatReaction_userId_fkey', 'TeamChatEvent_channelId_fkey',
    'TeamChatEvent_messageId_fkey', 'TeamChatRequest_actorId_fkey', 'TeamChatPushDelivery_notificationId_fkey',
    'FinancialRecordDocument_recordId_fkey', 'CrmLead_clientId_fkey', 'CrmLead_createdById_fkey',
    'CrmLead_ownerId_fkey', 'CrmLead_quotationId_fkey', 'Quotation_lead_id_fkey', 'CrmFollowUpAlert_leadId_fkey',
    'CrmActivity_authorId_fkey', 'CrmActivity_leadId_fkey', 'CrmWhatsAppContact_leadId_fkey',
    'CrmWhatsAppMessage_contactId_fkey', 'CrmWhatsAppMessage_leadId_fkey', 'CrmRequest_leadId_fkey'
  ]),
  r: new Set([
    'AnnouncementDelivery_announcementId_fkey', 'AnnouncementDelivery_userId_fkey',
    'AnnouncementEvent_announcementId_fkey', 'ThirdParty_mergedIntoId_fkey',
    'FinancialCollaborator_thirdPartyId_fkey', 'AccountsReceivable_thirdPartyId_fkey'
  ])
};

function hasHistoricalForeignKey(want, constraints) {
  return want.localForeignKey && want.onUpdate === 'c' && constraints.some(got =>
    got.tab === want.tab && got.localForeignKey === want.localForeignKey && got.onUpdate === 'a'
    && historicalForeignKeysByDelete[got.onDelete]?.has(want.name));
}

const historicalRequiredLists = new Set([
  'ClientCriterionDiscovery.seenKeys', 'ContentItem.socialPageIds', 'ContentPlanReviewFinding.evidenceIds',
  'CrmSetting.followUpReminderDays', 'OperationalEvent.googleRecurrence', 'RecognitionDebtState.taskIds',
  'RecognitionPlanState.approvedIds', 'TeamMember.areas', 'ThirdParty.roles'
]);
const historicalEmptyDefaults = new Set([
  'ContentItem.mediaUrl', 'ContentItem.assetsLinks', 'RecognitionDebtState.taskIds',
  'RecognitionPlanState.approvedIds', 'TeamMember.areas'
]);

// Parse only a JSONB string literal emitted by PostgreSQL. Never evaluate a default expression.
function jsonbLiteral(expression) {
  const literal = /^'([^']*)'::jsonb$/.exec(expression);
  return literal ? JSON.parse(literal[1]) : null;
}

function sameDefault(key, want, got) {
  if (normalizedDefault(want) === normalizedDefault(got)) return true;
  if (historicalEmptyDefaults.has(key)) return want === 'ARRAY[]::text[]' && got === "'{}'::text[]";
  if (key !== 'User.modulePermissions') return false;
  const permissions = jsonbLiteral(want);
  if (permissions?.crm !== false || Object.hasOwn(permissions, 'crecimiento')) return false;
  const historical = { ...permissions, crecimiento: false };
  delete historical.crm;
  return isDeepStrictEqual(jsonbLiteral(got), historical);
}

function compare(expected, actual, { beforeLegacy = false } = {}) {
  const issues = [];
  for (const [key, want] of expected.columns) {
    const got = actual.columns.get(key);
    if (!got) {
      if (!beforeLegacy) issues.push(`falta ${key}`);
      continue;
    }
    const historicalType = want.type !== got.type && historicalTypes.some(([expectedType, actualType, columns]) =>
      want.type === expectedType && got.type === actualType && columns.includes(key));
    const historicalIdentity = want.identity === '' && want.fallback?.startsWith('nextval(')
      && got.identity === historicalIdentities.get(key) && got.ownedIdentitySequence && got.fallback === null;
    if (want.type !== got.type && !historicalType) {
      issues.push(`tipo incompatible en ${key} (esperado ${want.type}, actual ${got.type})`);
    }
    if ((want.identity !== got.identity && !historicalIdentity) || want.generated !== got.generated) {
      issues.push(`identidad o generación incompatible en ${key}`);
    }
    if (want.collation !== got.collation) issues.push(`intercalación incompatible en ${key}`);
    if (beforeLegacy) continue;
    const defaultMatches = sameDefault(key, want.fallback, got.fallback);
    const historicalRequired = !want.required && got.required && historicalRequiredLists.has(key)
      && defaultMatches && want.fallback !== null;
    if (want.required !== got.required && !historicalRequired) issues.push(`nulabilidad incompatible en ${key}`);
    if (!historicalIdentity && want.fallback !== null && !defaultMatches) {
      issues.push(`valor predeterminado incompatible en ${key}`);
    }
  }
  const expectedTables = new Set([...expected.columns.values()].map(column => column.tab));
  for (const [key, column] of actual.columns) {
    if (expectedTables.has(column.tab) && !expected.columns.has(key) && column.required
        && column.fallback === null && !column.identity && !column.generated) {
      issues.push(`columna adicional obligatoria sin valor predeterminado en ${key}`);
    }
  }
  // Legacy releases append enum labels over time. Preserve their order and all
  // existing rows; required labels must be present at the final checkpoint.
  if (beforeLegacy) return issues;
  for (const [name, labels] of expected.enums) {
    if (!labels.every(label => actual.enums.get(name)?.includes(label))) issues.push(`enum incompleto ${name}`);
  }
  for (const [kind, label] of [['constraints', 'restricción'], ['indexes', 'índice']]) {
    const actualDefs = new Set(actual[kind].map(row => row.tab + ':' + row.definition));
    for (const row of expected[kind]) {
      if (actualDefs.has(row.tab + ':' + row.definition)) continue;
      if (kind === 'constraints' && hasHistoricalForeignKey(row, actual.constraints)) continue;
      // The required UNIQUE btree on this same nullable column also serves the plain lookup.
      if (kind === 'indexes' && row.tab === 'AccountsReceivable' && row.name === 'AccountsReceivable_number_idx'
          && row.definition === 'false USING btree (number)' && actualDefs.has('AccountsReceivable:true USING btree (number)')) continue;
      issues.push(`falta ${label} equivalente a ${row.name} en ${row.tab}`);
    }
  }
  return issues;
}

const identityColumns = [
  'User.id', 'User.email', 'User.role', 'Client.id', 'Client.slug',
  'Task.id', 'Task.status', 'Task.clientId', 'ContentPlan.clientId', 'ContentPlan.month', 'ContentPlan.year'
];

export async function prepareBaseline({ client, fresh }) {
  const sql = await readFile(baselineUrl, 'utf8');
  await client.query('SET LOCAL search_path TO public, pg_temp');
  if (fresh) {
    await client.query(sql);
    return;
  }
  const actual = await inventory(client, 'public');
  const missing = identityColumns.filter(key => !actual.columns.has(key));
  if (missing.length) fail(missing.map(key => `falta la columna de identificación ${key}`));

  // Some historical releases added nullable columns, enum values and entire
  // tables. Run the recorded upgrades before requiring those objects. A column
  // already present with the wrong type is incompatible before any backfill.
  await client.query('CREATE EXTENSION IF NOT EXISTS vector WITH SCHEMA public');
  const expected = await expectedInventory(client, sql);
  const issues = compare(expected, actual, { beforeLegacy: true });
  if (issues.length) fail(issues);
}

export async function verifyBaseline({ client }) {
  await client.query('SET LOCAL search_path TO public, pg_temp');
  const sql = await readFile(baselineUrl, 'utf8');
  const expected = await expectedInventory(client, sql);
  const actual = await inventory(client, 'public');

  // This partial uniqueness rule is in the historical SQL migration, outside
  // Prisma's datamodel. A db-push installation may not have applied it.
  const indexName = 'content_plan_active_unique_period';
  const expectedIndex = expected.indexes.find(index => index.name === indexName);
  const hasEquivalent = actual.indexes.some(index =>
    index.tab === expectedIndex.tab && index.definition === expectedIndex.definition);
  if (!hasEquivalent) {
    const result = await client.query("SELECT to_regclass('public.content_plan_active_unique_period') AS name");
    if (!result.rows[0].name && actual.columns.has('ContentPlan.deletedAt')) {
      try {
        await client.query('CREATE UNIQUE INDEX content_plan_active_unique_period ON public."ContentPlan" ("clientId", "month", "year") WHERE "deletedAt" IS NULL');
      } catch (error) {
        if (error.code === '23505') throw new Error('Hay más de una parrilla activa para el mismo cliente y período. Revise los datos antes de adoptar la versión 0001.', { cause: error });
        throw error;
      }
      actual.indexes.push(expectedIndex);
    }
  }
  const issues = compare(expected, actual);
  if (issues.length) fail(issues);
}
