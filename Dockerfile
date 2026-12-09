# Built with Antigravity IDE
FROM node:22-bookworm-slim AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY tsconfig.json tsconfig.server.json vite.config.ts ./
COPY src ./src
RUN npm run build && npm prune --omit=dev --ignore-scripts

FROM node:22-bookworm-slim AS runtime
RUN apt-get update && apt-get install -y --no-install-recommends tini && rm -rf /var/lib/apt/lists/*
WORKDIR /app
# Direct container runs default TRUST_PROXY_HOPS=0; override to 1 on Cloud Run (.run.app) or 2 behind External ALB.
ENV NODE_ENV=production PORT=8080 TRUST_PROXY_HOPS=0
COPY --from=build /app/package*.json ./
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/dist ./dist
COPY .trustgateignore ./
USER node
EXPOSE 8080
ENTRYPOINT ["/usr/bin/tini", "-g", "--"]
CMD ["node", "--env-file-if-exists=.env", "dist/node/server/index.js"]
