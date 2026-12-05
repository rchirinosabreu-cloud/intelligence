-- Proyectos Especiales: proyectos de mayor impacto con seguimiento propio (hitos con fecha, bloqueos y tareas de
-- Gestión vinculadas). Cuatro tablas nuevas; ninguna fila existente cambia y la tabla "Task" no se toca.
CREATE TABLE IF NOT EXISTS public."SpecialProject" (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  "clientId" TEXT REFERENCES public."Client"(id) ON DELETE SET NULL ON UPDATE CASCADE,
  "clientLabel" TEXT,
  "ownerId" TEXT REFERENCES public."TeamMember"(id) ON DELETE SET NULL ON UPDATE CASCADE,
  "startDate" TEXT NOT NULL,
  "dueDate" TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'ACTIVO',
  description TEXT,
  "finishedAt" TIMESTAMP(3),
  "createdById" TEXT,
  "updatedById" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS "SpecialProject_status_dueDate_idx" ON public."SpecialProject"(status, "dueDate");
CREATE INDEX IF NOT EXISTS "SpecialProject_clientId_idx" ON public."SpecialProject"("clientId");
CREATE INDEX IF NOT EXISTS "SpecialProject_ownerId_idx" ON public."SpecialProject"("ownerId");

CREATE TABLE IF NOT EXISTS public."SpecialProjectMilestone" (
  id TEXT PRIMARY KEY,
  "projectId" TEXT NOT NULL REFERENCES public."SpecialProject"(id) ON DELETE CASCADE ON UPDATE CASCADE,
  title TEXT NOT NULL,
  stage TEXT,
  "dueDate" TEXT NOT NULL,
  deliverable BOOLEAN NOT NULL DEFAULT false,
  "doneAt" TIMESTAMP(3),
  "doneById" TEXT,
  "sortOrder" INTEGER NOT NULL DEFAULT 0,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS "SpecialProjectMilestone_projectId_dueDate_idx" ON public."SpecialProjectMilestone"("projectId", "dueDate");

CREATE TABLE IF NOT EXISTS public."SpecialProjectBlocker" (
  id TEXT PRIMARY KEY,
  "projectId" TEXT NOT NULL REFERENCES public."SpecialProject"(id) ON DELETE CASCADE ON UPDATE CASCADE,
  text TEXT NOT NULL,
  "waitingOn" TEXT,
  "createdById" TEXT,
  "createdByName" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "resolvedAt" TIMESTAMP(3),
  "resolvedById" TEXT
);
CREATE INDEX IF NOT EXISTS "SpecialProjectBlocker_projectId_resolvedAt_idx" ON public."SpecialProjectBlocker"("projectId", "resolvedAt");

-- Una tarea pertenece como mucho a un proyecto: la tarea es la llave.
CREATE TABLE IF NOT EXISTS public."SpecialProjectTask" (
  "taskId" TEXT PRIMARY KEY REFERENCES public."Task"(id) ON DELETE CASCADE ON UPDATE CASCADE,
  "projectId" TEXT NOT NULL REFERENCES public."SpecialProject"(id) ON DELETE CASCADE ON UPDATE CASCADE,
  "addedById" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS "SpecialProjectTask_projectId_idx" ON public."SpecialProjectTask"("projectId");
