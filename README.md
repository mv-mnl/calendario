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

La web queda en http://localhost:8091 y vuelve a encenderse sola al reiniciar el equipo, si Docker arranca con él.
Producción y desarrollo usan bases de datos separadas: la cuenta se crea en cada una.

1. Entra y crea tu cuenta.
2. Pon `ALLOW_REGISTRATION=false` en `.env` para que nadie más se registre. También afecta a desarrollo.
3. Repite el comando de arriba para aplicarlo.

Ese mismo comando sirve para actualizar tras cambiar el código; haz antes un respaldo. Para ver el estado o detenerla:

```bash
docker compose -f docker-compose.yml -f docker-compose.prod.yml ps
docker compose -f docker-compose.yml -f docker-compose.prod.yml logs -f api web
docker compose -f docker-compose.yml -f docker-compose.prod.yml down    # conserva los datos
```

Para usar otro puerto, cambia `WEB_PORT`, el origen en `ALLOWED_ORIGINS` y el comando de Tailscale.

## Acceso desde otros dispositivos con Tailscale

Tailscale corre en el equipo, no en Docker. Solo pueden entrar los dispositivos de tu red privada.

1. Averigua el nombre de tu equipo, `<equipo>.<tailnet>.ts.net`, con `tailscale status --json | grep -m1 DNSName`.
2. Agrega `https://<equipo>.<tailnet>.ts.net` a `ALLOWED_ORIGINS` en `.env`, separado por coma. Sin eso no podrás iniciar sesión.
3. Aplica el cambio con el comando de producción.
4. Publica la web en tu red privada:

```bash
tailscale serve --bg 8091                  # producción: https://<equipo>.<tailnet>.ts.net
tailscale serve --bg --https=8443 5173     # desarrollo, opcional: la misma dirección con :8443
tailscale serve status
tailscale serve --https=443 off            # deja de publicar producción
```

Si pide activar HTTPS, sigue el enlace que muestra. No uses `tailscale funnel`: publica la web en Internet.

## Respaldo y restauración

```bash
scripts/backup.sh prod                           # crea backups/calendario-prod-<fecha>.dump
scripts/restore.sh prod backups/<archivo>.dump   # reemplaza los datos; pide confirmación
```

Con `dev` en lugar de `prod` funcionan sobre desarrollo. El entorno debe estar encendido.

La restauración guarda antes un respaldo de los datos actuales y, si falla, los deja como estaban.
Los respaldos contienen tus eventos sin cifrar y no se borran solos. Copia alguno fuera de este equipo.
