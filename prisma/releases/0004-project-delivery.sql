-- Una entrega antigua conserva sus datos. Las tres columnas son opcionales hasta que
-- una persona registra la entrega del proyecto desde la plataforma.
ALTER TABLE public."ProjectOperation"
  ADD COLUMN IF NOT EXISTS "deliveredAt" TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS "deliveredById" TEXT,
  ADD COLUMN IF NOT EXISTS "deliveredByName" TEXT;

-- Una instalación procedente del ensure de main ya puede tener estos campos.
-- Comprueba también ese camino antes de confirmar el recibo.
DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM (VALUES ('deliveredAt', 'timestamptz'::regtype),
                 ('deliveredById', 'text'::regtype),
                 ('deliveredByName', 'text'::regtype)) AS expected(name, kind)
    JOIN pg_attribute a ON a.attrelid = 'public."ProjectOperation"'::regclass AND a.attname = expected.name
    WHERE a.atttypid <> expected.kind OR a.atttypmod <> -1 OR a.attnotnull OR a.atthasdef
  ) THEN
    RAISE EXCEPTION 'Las columnas de entrega de ProjectOperation tienen una definición incompatible.';
  END IF;
END $$;
