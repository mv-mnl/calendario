FROM node:26.15.1-alpine3.24 AS base
RUN npm install -g pnpm@12.31.0
ENV pnpm_config_store_dir=/pnpm-store
WORKDIR /app

# Desarrollo: el código y node_modules llegan montados desde el proyecto.
FROM base AS dev
ENV HOME=/tmp
# Escribible por cualquier UID: el contenedor usa el del usuario del host.
RUN mkdir -p /pnpm-store && chmod 1777 /pnpm-store
CMD ["pnpm", "--filter", "@calendario/api", "dev"]

FROM base AS build
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml tsconfig.base.json ./
COPY apps/api/package.json apps/api/
COPY apps/web/package.json apps/web/
COPY packages/api-client/package.json packages/api-client/
RUN pnpm install --frozen-lockfile --filter @calendario/api
COPY apps/api apps/api
RUN pnpm --filter @calendario/api build \
  && pnpm --filter @calendario/api deploy --prod --legacy /out

FROM node:26.15.1-alpine3.24 AS prod
ENV NODE_ENV=production
WORKDIR /app
COPY --from=build /out/package.json ./
COPY --from=build /out/node_modules ./node_modules
COPY --from=build /app/apps/api/dist ./dist
USER node
EXPOSE 3000
CMD ["node", "dist/server.js"]
