-- Historial de textos de la pieza (Rodny, 5 de diciembre de 2026: «necesitamos manejar un historial de versiones
-- para saber cómo estaba antes»). Cada cambio del objetivo, el guion o el texto de publicación guarda el texto
-- anterior, quién lo cambió y por qué vía. Una tabla nueva; ninguna fila existente cambia.
CREATE TABLE IF NOT EXISTS public."ContentItemTextVersion" (
  id TEXT PRIMARY KEY,
  "itemId" TEXT NOT NULL REFERENCES public."ContentItem"(id) ON DELETE CASCADE ON UPDATE CASCADE,
  field TEXT NOT NULL,
  text TEXT NOT NULL,
  source TEXT NOT NULL DEFAULT 'MANUAL',
  "changedById" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS "ContentItemTextVersion_itemId_createdAt_idx" ON public."ContentItemTextVersion"("itemId", "createdAt");
