# Calendario

Calendario personal: una API REST (`apps/api`) y una web que la consume (`apps/web`).
Todo corre en Docker; no hace falta instalar Node ni Postgres. Requiere Docker Compose 2.24.4 o superior.

## Desarrollo

```bash
cp .env.example .env   # cambia la contraseña y pon tu HOST_UID (id -u) y HOST_GID (id -g)
docker compose up -d --build
```

| Qué | URL |
|---|---|
| Web | http://localhost:5173 |
| API | http://localhost:3000/api/v1/health |
| Documentación de la API | http://localhost:5173/api/v1/docs |

```bash
docker compose logs -f api web
docker compose down            # detiene todo; conserva los datos

docker compose exec api pnpm lint
docker compose exec api pnpm typecheck
docker compose exec api pnpm test
docker compose run --rm e2e    # flujos principales en un navegador real
docker compose stop e2e-web e2e-api    # detiene lo que e2e deja encendido

# Tras editar un package.json
docker compose run --rm --no-deps deps pnpm install --no-frozen-lockfile

# Tras cambiar rutas o esquemas de la API
docker compose exec api pnpm client:generate

# Tras cambiar apps/api/src/db/schema.ts: crear la migración y aplicarla
docker compose exec api pnpm db:generate
docker compose run --rm migrate
```

Las pruebas usan sus propias bases (`<POSTGRES_DB>_vitest` y `<POSTGRES_DB>_e2e`), que se recrean solas; nunca tocan la de desarrollo.
Si una prueba de `e2e` falla, deja una captura y una traza en `apps/web/test-results`.
Para cerrar el registro después de crear tu cuenta, pon `ALLOW_REGISTRATION=false` en `.env` y ejecuta `docker compose up -d`.

No uses `docker compose down -v`: borra la base de datos.

## Producción

```bash
docker compose -f docker-compose.yml -f docker-compose.prod.yml up -d --build
```

La web queda en http://localhost:8090. Cambia el puerto con `WEB_PORT` y agrega el nuevo origen a `ALLOWED_ORIGINS`.
Producción y desarrollo usan bases de datos separadas.
