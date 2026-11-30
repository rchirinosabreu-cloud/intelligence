import { chatError } from "./teamChatContent.js";

export async function channelAccess(tx, user, id, write = false) {
  const row = (
    await tx.query(
      `SELECT c.*,EXISTS(SELECT 1 FROM "TeamChatMember" m WHERE m."channelId"=c.id AND m."userId"=$2) AS member FROM "TeamChatChannel" c WHERE c.id=$1`,
      [id, user.id],
    )
  ).rows[0];
  if (!row) throw chatError("Canal no encontrado.", 404);
  if (row.isPrivate && !row.member)
    throw chatError("No tienes acceso a este canal.", 403);
  if (write && row.isArchived)
    throw chatError("Este canal está archivado.", 409);
  return row;
}

export async function listChannelsIn(tx, user) {
  const rows = (
    await tx.query(
      `SELECT c.*,COALESCE(cm.muted,false) AS muted,
    (SELECT count(*)::int FROM "GeneralChatMessage" msg WHERE msg."channelId"=c.id AND msg."deletedAt" IS NULL AND msg."authorId"<>$1 AND msg."sentSeq">COALESCE(cm."readSeq",0)) AS unread
    FROM "TeamChatChannel" c LEFT JOIN "TeamChatMember" cm ON cm."channelId"=c.id AND cm."userId"=$1
    WHERE c."isPrivate"=false OR cm."userId" IS NOT NULL ORDER BY (c.id='general') DESC,c.name,c.id`,
      [user.id],
    )
  ).rows;
  return rows;
}

export async function setMembers(tx, id, ids) {
  if (!Array.isArray(ids) || ids.length > 500)
    throw chatError("Lista de miembros inválida.");
  const active = (
    await tx.query(
      'SELECT u.id FROM "User" u JOIN "TeamMember" t ON t."userId"=u.id WHERE u.id=ANY($1::text[]) AND u."isActive"=true AND t."isActive"=true',
      [ids],
    )
  ).rows;
  if (active.length !== ids.length)
    throw chatError("Selecciona únicamente personas activas del equipo.");
  await tx.query(
    'DELETE FROM "TeamChatMember" WHERE "channelId"=$1 AND NOT("userId"=ANY($2::text[]))',
    [id, ids],
  );
  for (const uid of ids)
    await tx.query(
      'INSERT INTO "TeamChatMember"("channelId","userId") VALUES($1,$2) ON CONFLICT DO NOTHING',
      [id, uid],
    );
}
