#!/usr/bin/env bash
# Ensayo de db:release sobre una copia restaurada. Lee el origen UNA vez con pg_dump (solo lectura)
# y a partir de ahí trabaja únicamente contra el PostgreSQL local de este contenedor.
# Solo imprime nombres de tablas, conteos y tiempos: ningún dato de clientes ni credencial.
set -uo pipefail
say() { echo "[ensayo] $*"; }
finish() { say "FIN (código $1)"; if [ "${ENSAYO_NO_SLEEP:-}" = 1 ]; then exit "$1"; fi; sleep infinity; }
[ -n "${SRC_URL:-}" ] || { say "Falta SRC_URL"; finish 2; }

export PGDATA=/tmp/pgdata
install -d -o postgres -g postgres "$PGDATA" /tmp/work
gosu postgres initdb -D "$PGDATA" --auth=trust -U postgres >/dev/null || finish 3
gosu postgres pg_ctl -D "$PGDATA" -o "-c listen_addresses=127.0.0.1 -c fsync=off -c max_wal_size=4GB" -w start >/dev/null || finish 3
LOCAL="postgresql://postgres@127.0.0.1:5432/ensayo"

say "Versión del origen: $(psql "$SRC_URL" -Atc 'show server_version' 2>/dev/null)"
say "Fecha del respaldo (UTC): $(date -u +%Y-%m-%dT%H:%M:%SZ)"
t0=$(date +%s)
pg_dump "$SRC_URL" -Fc --no-owner --no-acl -f /tmp/work/copia.dump 2>/tmp/work/dump.err || { say "pg_dump falló: $(sed -E 's#postgres(ql)?://[^ ]+#<url>#g' /tmp/work/dump.err | tail -3)"; finish 4; }
# A partir de aquí el origen queda fuera de alcance.
unset SRC_URL
say "Respaldo tomado en $(( $(date +%s) - t0 )) s, tamaño $(du -h /tmp/work/copia.dump | cut -f1)"

t0=$(date +%s)
createdb -h 127.0.0.1 -U postgres ensayo
pg_restore -d "$LOCAL" --no-owner --no-acl /tmp/work/copia.dump 2>/tmp/work/restore.err
say "Restauración: código $?, $(grep -c 'error:' /tmp/work/restore.err) errores, $(( $(date +%s) - t0 )) s"
grep 'error:' /tmp/work/restore.err | head -10
say "Tamaño de la base restaurada: $(psql "$LOCAL" -Atc "select pg_size_pretty(pg_database_size('ensayo'))")"

export DATABASE_URL="$LOCAL"
cd /app
say "Commit bajo prueba: ${ENSAYO_COMMIT:-desconocido}"
pg_dump "$LOCAL" --schema-only --no-owner --no-acl > /tmp/work/esquema-antes.sql
node ensayo/snapshot.mjs /tmp/work/antes.json || finish 5

say "== Comprobación previa (se espera que pida aplicar pasos) =="
npm run -s db:release -- --check; say "check previo: código $?"

say "== Primera corrida de db:release =="
t0=$(date +%s%3N)
npm run -s db:release; rc=$?
say "Primera corrida: código $rc, duración $(( $(date +%s%3N) - t0 )) ms"

say "== db:release -- --check =="
npm run -s db:release -- --check; say "check: código $?"

say "== Segunda corrida de db:release (se esperan 0 pasos aplicados) =="
t0=$(date +%s%3N)
npm run -s db:release; say "Segunda corrida: código $?, duración $(( $(date +%s%3N) - t0 )) ms"
npm run -s db:release -- --check; say "check final: código $?"
say "Recibos en el historial: $(psql "$LOCAL" -Atc 'select count(*) from public."_IntelligenceRelease"' 2>&1)"

node ensayo/snapshot.mjs /tmp/work/despues.json /tmp/work/antes.json || finish 6
pg_dump "$LOCAL" --schema-only --no-owner --no-acl > /tmp/work/esquema-despues.sql
say "== Cambios de estructura (diff del esquema, sin datos) =="
diff <(grep -v '^\\\(un\)\?restrict' /tmp/work/esquema-antes.sql) <(grep -v '^\\\(un\)\?restrict' /tmp/work/esquema-despues.sql) | grep '^[<>]' | head -150
say "Líneas de estructura distintas: $(diff <(grep -v '^\\\(un\)\?restrict' /tmp/work/esquema-antes.sql) <(grep -v '^\\\(un\)\?restrict' /tmp/work/esquema-despues.sql) | grep -c '^[<>]')"
say "== Diagnóstico: parrillas activas repetidas por cliente y período =="
psql "$LOCAL" -At -F ' | ' <<'SQL'
SELECT c.name, p.month, p.year, count(*) AS parrillas,
       string_agg(p.status::text || ' creada ' || p."createdAt"::date || ' piezas ' ||
         (SELECT count(*) FROM "ContentItem" i WHERE i."planId" = p.id) ||
         CASE WHEN p."autoCreatedForTransfer" THEN ' (automática por traslado)' ELSE '' END, ' ; ' ORDER BY p."createdAt")
FROM "ContentPlan" p JOIN "Client" c ON c.id = p."clientId"
WHERE p."deletedAt" IS NULL GROUP BY c.name, p.month, p.year HAVING count(*) > 1 ORDER BY p.year, p.month;
SQL
say "== Arranque de la API frente a la copia (sin llaves de la plataforma) =="
npx prisma generate >/tmp/work/prisma.log 2>&1; say "prisma generate: código $?"
( PORT=3999 NODE_ENV=production JWT_SECRET=$(head -c 32 /dev/urandom | base64) ENCRYPTION_KEY=$(head -c 32 /dev/urandom | od -An -tx1 | tr -d ' \n') npm start >/tmp/work/app.log 2>&1 & echo $! >/tmp/work/app.pid )
salud=""
for i in $(seq 1 45); do
  salud=$(node -e "fetch('http://127.0.0.1:3999/api/health').then(async r=>{const j=await r.json();console.log(r.status, j.status)}).catch(()=>process.exit(1))" 2>/dev/null) && break
  sleep 2
done
say "/api/health: ${salud:-sin respuesta en 90 s}"
say "Líneas de arranque (sin datos): $(grep -cE 'Esquema al día|Conexión a PostgreSQL exitosa' /tmp/work/app.log)"
grep -E 'Esquema al día|Conexión a PostgreSQL exitosa|CRITICAL|catastrófico|JWT_SECRET|must contain' /tmp/work/app.log | head -8
kill "$(cat /tmp/work/app.pid)" 2>/dev/null; pkill -f 'node server.js' 2>/dev/null
finish "$rc"
