-- Quién está editando una cotización: una fila por cotización abierta en el formulario, que se renueva mientras la
-- persona sigue ahí y se borra al salir. Tabla nueva; ninguna fila existente cambia.
CREATE TABLE IF NOT EXISTS public."QuotationEditLock" (
  "quotationId" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "userName" TEXT NOT NULL,
  "heartbeatAt" TIMESTAMPTZ(6) NOT NULL,
  CONSTRAINT "QuotationEditLock_pkey" PRIMARY KEY ("quotationId")
);
