-- Conocimiento del cliente: lo que es, a quién le habla, qué comunica, su estrategia vigente y su catálogo de
-- productos, para que el equipo y Bria respondan rápido y bien. Dos tablas nuevas; ninguna fila existente cambia.
CREATE TABLE IF NOT EXISTS public."ClientKnowledge" (
  id TEXT PRIMARY KEY,
  "clientId" TEXT NOT NULL REFERENCES public."Client"(id) ON DELETE CASCADE ON UPDATE CASCADE,
  sections JSONB NOT NULL DEFAULT '{}'::jsonb,
  "strategyFrom" TEXT,
  "strategyUntil" TEXT,
  revision INTEGER NOT NULL DEFAULT 1,
  "createdById" TEXT,
  "updatedById" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE UNIQUE INDEX IF NOT EXISTS "ClientKnowledge_clientId_key" ON public."ClientKnowledge"("clientId");

CREATE TABLE IF NOT EXISTS public."ClientProduct" (
  id TEXT PRIMARY KEY,
  "clientId" TEXT NOT NULL REFERENCES public."Client"(id) ON DELETE CASCADE ON UPDATE CASCADE,
  name TEXT NOT NULL,
  description TEXT,
  price TEXT,
  category TEXT,
  url TEXT,
  active BOOLEAN NOT NULL DEFAULT true,
  "createdById" TEXT,
  "updatedById" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS "ClientProduct_clientId_active_idx" ON public."ClientProduct"("clientId", active);
