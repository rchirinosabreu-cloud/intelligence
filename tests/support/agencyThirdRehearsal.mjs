import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

// Independently transcribed from the definitions in the third rehearsal (2026-11-30).
// All 59 validated, immediate foreign keys have ON UPDATE NO ACTION.
const foreignKeys = [
  ['Client', 'projectManagerId', 'TeamMember', 'SET NULL'],
  ['ImportantNotice', 'userId', 'User', 'CASCADE'],
  ['GeneralChatMessage', 'channelId', 'TeamChatChannel'],
  ['GeneralChatMessage', 'replyToId', 'GeneralChatMessage'],
  ['TeamChatChannel', 'createdById', 'User'],
  ['TeamChatMember', 'channelId', 'TeamChatChannel'],
  ['TeamChatMember', 'userId', 'User'],
  ['TeamChatUpload', 'channelId', 'TeamChatChannel'],
  ['TeamChatUpload', 'ownerId', 'User'],
  ['TeamChatAttachment', 'messageId', 'GeneralChatMessage'],
  ['TeamChatAttachment', 'uploadId', 'TeamChatUpload'],
  ['TeamChatReaction', 'messageId', 'GeneralChatMessage'],
  ['TeamChatReaction', 'userId', 'User'],
  ['TeamChatEvent', 'channelId', 'TeamChatChannel'],
  ['TeamChatEvent', 'messageId', 'GeneralChatMessage'],
  ['TeamChatRequest', 'actorId', 'User'],
  ['TeamChatPushDelivery', 'notificationId', 'Notification'],
  ['ClientContract', 'clientId', 'Client', 'CASCADE'],
  ['ClientMonthlyReport', 'clientId', 'Client', 'CASCADE'],
  ['ClientWorkAuthorization', 'clientId', 'Client', 'CASCADE'],
  ['ProductionDay', 'clientId', 'Client', 'CASCADE'],
  ['ProductionDay', 'eventId', 'OperationalEvent', 'SET NULL'],
  ['ProductionDay', 'taskId', 'Task', 'SET NULL'],
  ['ClientSuspension', 'clientId', 'Client', 'CASCADE'],
  ['ExternalPlanSnapshot', 'clientId', 'Client', 'CASCADE'],
  ['ClientMonthlyClose', 'clientId', 'Client', 'CASCADE'],
  ['ClientObservation', 'clientId', 'Client', 'CASCADE'],
  ['ContentItemDeliveryUpload', 'contentItemId', 'ContentItem', 'CASCADE'],
  ['ClientSocialAccount', 'clientId', 'Client', 'CASCADE'],
  ['ClientAdAccount', 'clientId', 'Client', 'CASCADE'],
  ['SocialPublication', 'contentItemId', 'ContentItem', 'CASCADE'],
  ['SocialPublication', 'socialAccountId', 'ClientSocialAccount', 'CASCADE'],
  ['TaskDeliverable', 'taskId', 'Task', 'CASCADE'],
  ['TaskCollaborator', 'memberId', 'TeamMember', 'CASCADE'],
  ['TaskCollaborator', 'taskId', 'Task', 'CASCADE'],
  ['TaskViewer', 'taskId', 'Task', 'CASCADE'],
  ['TaskViewer', 'userId', 'User', 'CASCADE'],
  ['AnnouncementDelivery', 'announcementId', 'GlobalAnnouncement', 'RESTRICT'],
  ['AnnouncementDelivery', 'userId', 'User', 'RESTRICT'],
  ['AnnouncementEvent', 'actorId', 'User', 'SET NULL'],
  ['AnnouncementEvent', 'announcementId', 'GlobalAnnouncement', 'RESTRICT'],
  ['FinancialRecordAllocation', 'recordId', 'FinancialRecord', 'CASCADE'],
  ['FinancialRecordDocument', 'recordId', 'FinancialRecord'],
  ['ThirdParty', 'mergedIntoId', 'ThirdParty', 'RESTRICT'],
  ['FinancialCollaborator', 'thirdPartyId', 'ThirdParty', 'RESTRICT'],
  ['AccountsReceivable', 'thirdPartyId', 'ThirdParty', 'RESTRICT'],
  ['ReceivableItem', 'receivableId', 'AccountsReceivable', 'CASCADE'],
  ['CrmLead', 'clientId', 'Client'],
  ['CrmLead', 'createdById', 'User'],
  ['CrmLead', 'ownerId', 'TeamMember'],
  ['CrmLead', 'quotationId', 'Quotation'],
  ['Quotation', 'lead_id', 'CrmLead'],
  ['CrmFollowUpAlert', 'leadId', 'CrmLead'],
  ['CrmActivity', 'authorId', 'User'],
  ['CrmActivity', 'leadId', 'CrmLead'],
  ['CrmWhatsAppContact', 'leadId', 'CrmLead'],
  ['CrmWhatsAppMessage', 'contactId', 'CrmWhatsAppContact'],
  ['CrmWhatsAppMessage', 'leadId', 'CrmLead'],
  ['CrmRequest', 'leadId', 'CrmLead']
];

const oldPermissions = {
  radar: false, equipo: false, gestion: false, manager: false, minutas: false, clientes: false,
  reportes: false, actividad: false, dashboard: true, parrillas: false, financiero: false,
  crecimiento: false, inspiracion: false, cotizaciones: false
};

const columns = [
  ['ClientCriterionDiscovery', 'seenKeys', true, 'ARRAY[]::text[]'],
  ['ContentItem', 'mediaUrl', false, "'{}'::text[]"],
  ['ContentItem', 'assetsLinks', false, "'{}'::text[]"],
  ['ContentItem', 'socialPageIds', true, 'ARRAY[]::text[]'],
  ['ContentPlanReviewFinding', 'evidenceIds', true, 'ARRAY[]::text[]'],
  ['CrmSetting', 'followUpReminderDays', true, 'ARRAY[5,10,15,20]'],
  ['OperationalEvent', 'googleRecurrence', true, 'ARRAY[]::text[]'],
  ['RecognitionDebtState', 'taskIds', true, "'{}'::text[]"],
  ['RecognitionPlanState', 'approvedIds', true, "'{}'::text[]"],
  ['TeamMember', 'areas', true, "'{}'::text[]"],
  ['ThirdParty', 'roles', true, 'ARRAY[]::text[]'],
  ['User', 'modulePermissions', false, `'${JSON.stringify(oldPermissions)}'::jsonb`]
];

export async function createThirdRehearsal(db) {
  await db.query(await readFile(new URL('../../prisma/releases/0001-public-baseline.sql', import.meta.url), 'utf8'));
  for (const [table, column, required, fallback] of columns) {
    await db.query(`ALTER TABLE "${table}" ALTER COLUMN "${column}" ${required ? 'SET' : 'DROP'} NOT NULL,
      ALTER COLUMN "${column}" SET DEFAULT ${fallback}`);
  }
  for (const [table, column, target, onDelete = 'NO ACTION'] of foreignKeys) {
    const name = table + '_' + column + '_fkey';
    await db.query(`ALTER TABLE "${table}" DROP CONSTRAINT "${name}",
      ADD CONSTRAINT "${name}" FOREIGN KEY ("${column}") REFERENCES "${target}"(id) ON DELETE ${onDelete}`);
  }
  await db.query(`
    DROP INDEX "AccountsReceivable_number_idx";
    INSERT INTO "User"(id,name,email,password,"updatedAt","modulePermissions")
      VALUES ('existing','Antes','antes@example.test','fixture',now(),'{"financiero":true}');
    INSERT INTO "TeamMember"(id,name,role,areas,"updatedAt") VALUES ('lead','Piloto','PM',ARRAY['A','B'],now());
    INSERT INTO "Client"(id,name,slug,"projectManagerId") VALUES ('agency','Agencia','agencia','lead');
    INSERT INTO "TeamChatChannel"(id,name) VALUES ('agency','Agencia');
    INSERT INTO "TeamChatMember"("channelId","userId") VALUES ('agency','existing');
    INSERT INTO "ClientCriterionDiscovery"("clientId","sourceHash",state,"seenKeys")
      VALUES ('agency','fixture','READY',ARRAY['uno','dos']);
    INSERT INTO "CrmSetting"(id) VALUES ('agency');
    INSERT INTO "AccountsReceivable"(id,"clientId",number,amount,period,"updatedAt")
      VALUES ('invoice','agency',7001,520.25,'2026-11-01',now())
  `);
}

export function thirdRehearsalDefinitions(schema) {
  const fkNames = new Set(foreignKeys.map(([table, column]) => table + '_' + column + '_fkey'));
  const columnNames = new Set(columns.map(([table, column]) => table + '.' + column));
  const selected = schema.filter(row => row.ns === 'public' && (
    (row.kind === 'constraint' && fkNames.has(row.name))
    || (row.kind === 'column' && columnNames.has(row.parent + '.' + row.name))
    || (row.kind === 'index' && ['AccountsReceivable_number_idx', 'AccountsReceivable_number_key'].includes(row.name))
  ));
  assert.equal(selected.filter(row => row.kind === 'constraint').length, 59);
  assert.equal(selected.filter(row => row.kind === 'column').length, 12);
  assert.deepEqual(selected.filter(row => row.kind === 'index').map(row => row.name), ['AccountsReceivable_number_key']);
  return selected;
}

export async function verifyThirdRehearsalData(db) {
  const { rows: [row] } = await db.query(`
    SELECT (SELECT "modulePermissions" FROM "User" WHERE id='existing') AS permissions,
      (SELECT areas FROM "TeamMember" WHERE id='lead') AS areas,
      (SELECT "projectManagerId" FROM "Client" WHERE id='agency') AS manager,
      (SELECT "seenKeys" FROM "ClientCriterionDiscovery" WHERE "clientId"='agency') AS seen,
      (SELECT "followUpReminderDays" FROM "CrmSetting" WHERE id='agency') AS reminders,
      (SELECT amount = 520.25 AND number = 7001 FROM "AccountsReceivable" WHERE id='invoice') AS invoice,
      EXISTS (SELECT 1 FROM "TeamChatMember" WHERE "channelId"='agency' AND "userId"='existing') AS member
  `);
  assert.deepEqual(row, {
    permissions: { financiero: true }, areas: ['A', 'B'], manager: 'lead', seen: ['uno', 'dos'],
    reminders: [5, 10, 15, 20], invoice: true, member: true
  });
}

export async function verifyThirdRehearsalRules(db) {
  await db.query('BEGIN');
  try {
    const added = await db.query(`INSERT INTO "User"(id,name,email,password,"updatedAt")
      VALUES ('new','Nuevo','nuevo@example.test','fixture',now()) RETURNING "modulePermissions"`);
    assert.deepEqual(added.rows[0].modulePermissions, oldPermissions);
    await db.query('DELETE FROM "TeamMember" WHERE id=$1', ['lead']);
    assert.equal((await db.query('SELECT "projectManagerId" FROM "Client" WHERE id=$1', ['agency'])).rows[0].projectManagerId, null);
    await assert.rejects(db.query('DELETE FROM "TeamChatChannel" WHERE id=$1', ['agency']),
      error => error.code === '23503' && error.constraint === 'TeamChatMember_channelId_fkey');
  } finally {
    await db.query('ROLLBACK');
  }
}

// Each replacement is made only on an isolated rehearsal database. Run one incompatible definition
// at a time so a rejection for one field cannot hide a false acceptance on another.
export const thirdRehearsalRejections = [
  ...[
    ['wrong referenced table', 'REFERENCES "User"(id)'],
    ['same table name outside public', 'REFERENCES rehearsal_other."GeneralChatMessage"(id)'],
    ['unapproved delete action', 'REFERENCES "GeneralChatMessage"(id) ON DELETE CASCADE'],
    ['unapproved update action', 'REFERENCES "GeneralChatMessage"(id) ON UPDATE SET NULL'],
    ['unvalidated foreign key', 'REFERENCES "GeneralChatMessage"(id) NOT VALID'],
    ['deferred foreign key', 'REFERENCES "GeneralChatMessage"(id) DEFERRABLE INITIALLY DEFERRED']
  ].map(([label, reference]) => {
    const replace = action => `ALTER TABLE "GeneralChatMessage" DROP CONSTRAINT "GeneralChatMessage_replyToId_fkey",
      ADD CONSTRAINT "GeneralChatMessage_replyToId_fkey" FOREIGN KEY ("replyToId") ${action}`;
    return {
      label, diagnostic: /GeneralChatMessage[_.]replyToId/,
      change: replace(reference), restore: replace('REFERENCES "GeneralChatMessage"(id)')
    };
  }),
  {
    label: 'unknown privileged default', diagnostic: /User\.modulePermissions/,
    change: `ALTER TABLE "User" ALTER COLUMN "modulePermissions" SET DEFAULT '${JSON.stringify({ ...oldPermissions, financiero: true })}'::jsonb`,
    restore: `ALTER TABLE "User" ALTER COLUMN "modulePermissions" SET DEFAULT '${JSON.stringify(oldPermissions)}'::jsonb`
  },
  {
    label: 'partial unique index cannot cover every number', diagnostic: /AccountsReceivable_number_(key|idx)|AccountsReceivable\.number/,
    change: `DROP INDEX "AccountsReceivable_number_key"; CREATE UNIQUE INDEX "AccountsReceivable_number_key"
      ON "AccountsReceivable"(number) WHERE number > 1000`,
    restore: `DROP INDEX "AccountsReceivable_number_key"; CREATE UNIQUE INDEX "AccountsReceivable_number_key"
      ON "AccountsReceivable"(number)`
  },
  {
    label: 'non-empty array default', diagnostic: /TeamMember\.areas/,
    change: `ALTER TABLE "TeamMember" ALTER COLUMN areas SET DEFAULT ARRAY['otro']::text[]`,
    restore: `ALTER TABLE "TeamMember" ALTER COLUMN areas SET DEFAULT '{}'::text[]`
  }
];
