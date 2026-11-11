FROM node:26.13.0-bookworm-slim AS toolchain
WORKDIR /app
# npm only bootstraps the pinned pnpm executable. Application installs use pnpm.
RUN npm install --global pnpm@12.15.0

FROM toolchain AS build
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY patches ./patches
RUN pnpm install --frozen-lockfile
COPY tsconfig*.json vite.config.ts vite.extension.config.ts vitest.config.ts vitest.browser.config.ts index.html ./
COPY src ./src
COPY shared ./shared
COPY server ./server
COPY public ./public
COPY tests ./tests
COPY extensions ./extensions
RUN pnpm typecheck && pnpm test && pnpm build

FROM toolchain AS production-dependencies
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY patches ./patches
RUN pnpm install --prod --frozen-lockfile

FROM node:26.13.0-bookworm-slim AS runtime
RUN apt-get update \
    && apt-get install -y --no-install-recommends curl \
    && rm -rf /var/lib/apt/lists/*
ENV NODE_ENV=production HOST=0.0.0.0 PORT=3000 DATA_DIR=/data PUBLIC_ORIGIN=http://localhost:3000
WORKDIR /app
COPY --from=production-dependencies --chown=node:node /app/node_modules ./node_modules
COPY --from=build --chown=node:node /app/dist ./dist
COPY --chown=node:node package.json ./
RUN mkdir /data && chown node:node /data
USER node
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
    CMD curl --fail --silent --show-error --max-time 3 \
        --header "Host: ${PUBLIC_ORIGIN#*://}" "http://127.0.0.1:${PORT}/api/health" || exit 1
CMD ["node", "dist/server/index.js"]
