FROM node:26.15.1-alpine3.24 AS base
RUN npm install -g pnpm@12.31.0
ENV pnpm_config_store_dir=/pnpm-store
WORKDIR /app

# Desarrollo: el código y node_modules llegan montados desde el proyecto.
FROM base AS dev
ENV HOME=/tmp
# Escribible por cualquier UID: el contenedor usa el del usuario del host.
RUN mkdir -p /pnpm-store && chmod 1777 /pnpm-store
CMD ["pnpm", "--filter", "@calendario/web", "dev"]

FROM base AS build
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml tsconfig.base.json ./
COPY apps/api/package.json apps/api/
COPY apps/web/package.json apps/web/
COPY packages/api-client/package.json packages/api-client/
RUN pnpm install --frozen-lockfile --filter @calendario/web...
COPY packages/api-client packages/api-client
COPY apps/web apps/web
RUN pnpm --filter @calendario/web build

FROM caddy:2.11.9-alpine AS prod
COPY apps/web/Caddyfile /etc/caddy/Caddyfile
COPY --from=build /app/apps/web/dist /srv
EXPOSE 8080
