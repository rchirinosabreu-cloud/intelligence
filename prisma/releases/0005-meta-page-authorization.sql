CREATE TABLE "MetaPageAuthorization" (
  id TEXT PRIMARY KEY,
  "clientId" TEXT NOT NULL REFERENCES "Client"(id) ON DELETE CASCADE ON UPDATE CASCADE,
  "actorId" TEXT NOT NULL REFERENCES "User"(id) ON DELETE CASCADE ON UPDATE CASCADE,
  "sealedGrant" TEXT NOT NULL,
  "expiresAt" TIMESTAMPTZ(3) NOT NULL
);
CREATE INDEX "MetaPageAuthorization_expiresAt_idx" ON "MetaPageAuthorization" ("expiresAt");
