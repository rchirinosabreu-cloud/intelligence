# Ensayo de migración (temporal). Restaura una copia de solo lectura y corre db:release sobre ella.
# No es parte de la aplicación: no arranca el servidor ni usa ninguna llave de la plataforma.
FROM node:22-slim AS node
FROM pgvector/pgvector:pg17
COPY --from=node /usr/local/bin/node /usr/local/bin/node
COPY --from=node /usr/local/lib/node_modules /usr/local/lib/node_modules
RUN ln -s ../lib/node_modules/npm/bin/npm-cli.js /usr/local/bin/npm \
 && ln -s ../lib/node_modules/npm/bin/npx-cli.js /usr/local/bin/npx
WORKDIR /app
COPY package*.json ./
RUN npm ci --ignore-scripts --no-audit --no-fund
COPY . .
ENTRYPOINT []
CMD ["bash", "ensayo/run.sh"]
