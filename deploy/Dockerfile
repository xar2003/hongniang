# syntax=docker/dockerfile:1

ARG NODE_IMAGE=node:24-slim

# -----------------------------------------------------------------------------
# Stage 1: Build Vue 3 + Vite frontend (web/ -> /app/web/dist)
# -----------------------------------------------------------------------------
FROM ${NODE_IMAGE} AS web-builder
ARG NPM_REGISTRY=https://registry.npmmirror.com

WORKDIR /app/web

ENV NODE_OPTIONS="--max-old-space-size=1024" \
    npm_config_registry=${NPM_REGISTRY}

COPY web/package*.json ./
RUN if [ -f package-lock.json ]; then \
      npm ci --no-audit --no-fund; \
    else \
      npm install --no-audit --no-fund; \
    fi

COPY web/ ./
RUN npm run build

# -----------------------------------------------------------------------------
# Stage 2: Build Node.js v24 + TypeScript Fastify backend (server/ -> /app/server/dist)
# -----------------------------------------------------------------------------
FROM ${NODE_IMAGE} AS server-builder
ARG NPM_REGISTRY=https://registry.npmmirror.com

WORKDIR /app/server

ENV NODE_OPTIONS="--max-old-space-size=1024" \
    npm_config_registry=${NPM_REGISTRY}

COPY server/package*.json ./
RUN if [ -f package-lock.json ]; then \
      npm ci --no-audit --no-fund; \
    else \
      npm install --no-audit --no-fund; \
    fi

COPY server/ ./
RUN npm run build

# -----------------------------------------------------------------------------
# Stage 3: Minimal production runtime (optimized for 2C2G RAM & 40G disk)
# -----------------------------------------------------------------------------
FROM ${NODE_IMAGE} AS runner
ARG NPM_REGISTRY=https://registry.npmmirror.com

WORKDIR /app/server

ENV NODE_ENV=production \
    PORT=3000 \
    DATA_DIR=/app/data \
    WEB_DIST_DIR=/app/web/dist \
    TZ=Asia/Shanghai \
    npm_config_registry=${NPM_REGISTRY}

COPY server/package*.json ./
RUN if [ -f package-lock.json ]; then \
      npm ci --omit=dev --no-audit --no-fund; \
    else \
      npm install --omit=dev --no-audit --no-fund; \
    fi && \
    npm cache clean --force && \
    rm -rf /root/.npm /tmp/*

COPY --from=server-builder /app/server/dist ./dist
COPY --from=web-builder /app/web/dist /app/web/dist
COPY deploy/docker-entrypoint.sh /usr/local/bin/docker-entrypoint.sh

RUN sed -i 's/\r$//' /usr/local/bin/docker-entrypoint.sh && \
    chmod +x /usr/local/bin/docker-entrypoint.sh && \
    mkdir -p /app/data/uploads && \
    chown -R node:node /app/data /app/server /app/web

EXPOSE 3000

HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:' + (process.env.PORT || 3000) + '/api/health').then(r => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))"

ENTRYPOINT ["/usr/local/bin/docker-entrypoint.sh"]
CMD ["node", "dist/index.js"]
