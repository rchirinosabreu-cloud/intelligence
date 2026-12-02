-- Copia de trabajo de una cotización: lo que se va escribiendo en el formulario, guardado solo, que el cliente no ve
-- hasta que alguien guarda o emite. Y quién está mirando una cotización que otra persona edita.
-- Tabla y columna nuevas; ninguna fila existente cambia.
CREATE TABLE IF NOT EXISTS public."QuotationWorkingCopy" (
  "quotationId" TEXT NOT NULL,
  "form" JSONB NOT NULL,
  "revision" INTEGER NOT NULL DEFAULT 1,
  "updatedById" TEXT NOT NULL,
  "updatedByName" TEXT NOT NULL,
  "updatedAt" TIMESTAMPTZ(6) NOT NULL,
  CONSTRAINT "QuotationWorkingCopy_pkey" PRIMARY KEY ("quotationId")
);
ALTER TABLE public."QuotationEditLock" ADD COLUMN IF NOT EXISTS "watchers" JSONB;
