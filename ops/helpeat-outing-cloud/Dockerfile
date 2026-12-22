FROM node:24-bookworm-slim

WORKDIR /app
RUN npm install --prefix /opt/helpeat-pg --no-audit --no-fund --omit=dev pg@8.16.3
ENV HELPEAT_OUTING_BENCH_PG_MODULE=/opt/helpeat-pg/node_modules/pg/lib/index.js

COPY --chown=node:node supabase/functions/_shared ./supabase/functions/_shared
COPY --chown=node:node scripts/helpeat-outing-national.mjs scripts/helpeat-outing-national-source.mjs scripts/helpeat-outing-storage.mjs scripts/helpeat-outing-regional-v2-build.ts scripts/run-helpeat-outing-cloud.mjs ./scripts/

USER node
ENTRYPOINT ["node", "scripts/run-helpeat-outing-cloud.mjs"]
CMD ["nightly-storage", "--dry-run"]
