# Calendario: API + Web

Calendario personal con dos piezas: una **API REST** y una **página web** que la consume.
Más adelante habrá una aplicación de escritorio en **otro proyecto**, que usará esta misma API.

## Reglas obligatorias

1. **No ejecutes ningún comando `git` ni `gh`**, ni siquiera de lectura (`status`, `diff`, `log`). El usuario maneja el control de versiones. Tampoco instales hooks de git ni herramientas que ejecuten git (husky, lint-staged).
2. **No crees nada de la app de escritorio** (Electron, Tauri, carpetas `desktop/`). Solo API y web.
3. **Todo corre en Docker.** No instales dependencias ni ejecutes Node o Postgres en el host; usa `docker compose exec` o `docker compose run --rm`.
4. **No borres datos.** Nunca uses `docker compose down -v`, `docker volume rm` ni `docker system prune` sin que el usuario lo pida.
5. **No levantes ni modifiques producción, ni cambies Tailscale en el host**, sin que el usuario lo pida. Dale los comandos. En la fase 7, pide permiso antes de levantar producción para verificarla; si no lo da, entrega los comandos para que el usuario la pruebe y di qué quedó sin verificar.
6. No escribas secretos en el código ni en archivos de compose. Van en `.env`; `.env.example` lleva solo valores de ejemplo.
7. Si falta una decisión importante, pregunta. Si es un detalle menor, elige lo más simple y dilo.

## Stack

| Parte | Tecnología |
|---|---|
| Lenguaje | TypeScript en modo `strict` |
| Monorepo | pnpm workspaces |
| API | Node.js LTS, Fastify, Zod, OpenAPI |
| Base de datos | PostgreSQL, Drizzle ORM y sus migraciones |
| Web | React, Vite, TanStack Query, FullCalendar (solo plugins gratuitos) |
| Servidor web en prod | Caddy: archivos estáticos + proxy de `/api` |
| Pruebas | Vitest (API y web), Playwright (flujos principales) |

Usa versiones estables actuales y fíjalas en el lockfile y en las imágenes. Nunca uses `latest`. No agregues Redis, colas ni otros servicios sin una necesidad real.

## Estructura

```
.
├── apps/
│   ├── api/
│   │   ├── src/
│   │   │   ├── modules/      # auth, calendars, events: rutas, servicio y esquemas
│   │   │   ├── db/           # esquema y migraciones
│   │   │   └── server.ts
│   │   ├── test/
│   │   └── Dockerfile        # etapas: dev, build, prod
│   └── web/
│       ├── src/
│       ├── Caddyfile
│       └── Dockerfile        # etapas: dev, build, prod
├── packages/
│   └── api-client/           # cliente tipado generado desde OpenAPI
├── scripts/                  # respaldo y restauración de la base de datos
├── docker-compose.yml        # desarrollo
├── docker-compose.prod.yml   # override de producción
├── .dockerignore
├── .gitignore
├── .env.example
└── README.md
```

## Alcance de la v1

- Iniciar y cerrar sesión. El registro se controla con `ALLOW_REGISTRATION`.
- Varios calendarios por usuario, con nombre, color y visibilidad.
- Crear, ver, editar y eliminar eventos: título, descripción, ubicación, inicio, fin, todo el día.
- Eventos recurrentes: editar o eliminar **solo este**, **este y los siguientes** o **todos**.
- Vistas de mes, semana, día y agenda; arrastrar y redimensionar eventos.
- Búsqueda por texto.
- Interfaz en español, adaptable a celular, con tema claro y oscuro.

**Fuera de la v1:** compartir calendarios, invitados, notificaciones, sincronización con Google u Outlook, importar o exportar `.ics`.

## API

- Prefijo `/api/v1`. JSON en `camelCase`. Identificadores UUID.
- La API no debe depender de la web: toda la lógica de negocio vive en la API, porque la app de escritorio también la usará.
- Valida toda entrada con Zod. OpenAPI se genera desde esos esquemas, en `/api/v1/openapi.json`, con documentación en `/api/v1/docs`.
- Errores con un formato único: `{ "error": { "code": "EVENT_NOT_FOUND", "message": "...", "details": [] } }`.
- Cambios incompatibles requieren `/api/v2`.

| Método | Ruta | Uso |
|---|---|---|
| POST | `/auth/register`, `/auth/login`, `/auth/logout` | Sesión |
| GET | `/auth/me` | Usuario actual |
| PATCH | `/auth/me` | Cambiar la zona horaria del usuario |
| GET, POST | `/calendars` | Listar y crear |
| PATCH, DELETE | `/calendars/:id` | Editar y eliminar |
| GET | `/events?from=&to=&calendarIds=&q=` | Ocurrencias en un rango |
| POST | `/events` | Crear |
| GET, PATCH, DELETE | `/events/:id` | Ver, editar y eliminar |
| GET | `/health` | Estado de la API y la base de datos |

En eventos recurrentes, `PATCH` y `DELETE` reciben en la URL `scope=this|following|all` y `occurrenceStart`. `from` y `to` son obligatorios y el rango tiene un máximo de 1 año.

- `occurrenceStart` es el inicio **original** de la ocurrencia: ISO 8601 con offset en eventos con hora, `YYYY-MM-DD` en los de todo el día.
- Al registrarse, el usuario recibe un calendario inicial.
- Eliminar un calendario aplica borrado lógico también a sus eventos.
- La búsqueda usa `/events` con `q`. La web busca por defecto 6 meses atrás y 6 adelante, y permite moverse a otros periodos.

### Autenticación

- Tokens de sesión opacos y aleatorios; en la base de datos se guarda solo su hash. Contraseñas con Argon2id.
- La sesión dura 30 días y se renueva con el uso.
- El nombre de la cookie es distinto en desarrollo y producción (`SESSION_COOKIE_NAME`, fijado en cada archivo de compose). Las cookies no distinguen puertos: con el mismo nombre, iniciar sesión en un entorno cerraría la del otro.
- **Web:** el token va en una cookie `HttpOnly`, `SameSite=Lax`. Nunca en `localStorage`.
- **Clientes externos (futuro escritorio):** el mismo token por `Authorization: Bearer`. `/auth/login` lo devuelve en el cuerpo solo si el cliente lo solicita con `tokenMode: "bearer"`.
- La cookie lleva `Secure` cuando la petición original llegó por HTTPS (Tailscale), y no lo lleva por HTTP local.
- Verifica `Origin` en las peticiones con cookie que modifican datos. Limita los intentos de inicio de sesión.
- La API confía en las cabeceras del proxy solo desde rangos privados, en desarrollo y en producción, para conocer la IP real y el protocolo.
- Cada consulta filtra por el usuario autenticado. Un recurso ajeno responde 404.

## Fechas y recurrencia

Es la parte más delicada del proyecto. No la simplifiques.

- **Eventos con hora:** guarda `starts_at` y `ends_at` como `timestamptz`, más la zona IANA (`timezone`). La API usa ISO 8601 con offset.
- **Eventos de todo el día:** guarda `start_date` y `end_date` como `date`, sin hora ni zona. `end_date` es **exclusivo**. Nunca los conviertas a UTC.
- La zona predeterminada es `DEFAULT_TIMEZONE` (`America/El_Salvador`); cada usuario puede cambiarla.
- La recurrencia se guarda como `RRULE` (RFC 5545). No guardes cada ocurrencia como fila.
- Las ocurrencias se expanden **en la API**, dentro del rango pedido y en la zona del evento: "9:00 cada lunes" sigue siendo 9:00 aunque cambie el horario de verano.
- Las excepciones se guardan aparte, con la serie y el inicio original de la ocurrencia.
- "Este y los siguientes" termina la serie original y crea una nueva. Las excepciones posteriores al corte pasan a la serie nueva.
- Al editar "todos" o "este y los siguientes", conserva las excepciones. Si cambia la hora o la regla, descarta las que ya no correspondan a ninguna ocurrencia: la API responde 409 (`EXCEPTIONS_WOULD_BE_LOST`) y la web pide confirmación antes de repetir con `discardExceptions=true`.
- Usa una librería probada para RRULE y zonas horarias; no lo implementes a mano. Para fechas y zonas, `Temporal` (incluido en Node 26); para RRULE, `rrule-temporal`, que expande solo fechas; la hora la pone `Temporal` en la zona del evento. Así una hora que no existe por el horario de verano se corre a la siguiente válida y no se pierde la ocurrencia.
- Todas las tablas llevan `created_at` y `updated_at`. Calendarios y eventos usan `deleted_at` (borrado lógico), para permitir sincronización futura.

## Docker

- `docker-compose.yml` es **desarrollo** y funciona solo.
- `docker-compose.prod.yml` es el **override de producción** y se pasa explícitamente. No lo llames `docker-compose.override.yml`: Compose lo cargaría automáticamente en desarrollo.

| Servicio | Desarrollo | Producción |
|---|---|---|
| `db` | Postgres, puerto en `127.0.0.1:5432` | Sin puerto publicado |
| `deps` | Instala dependencias en el código montado y termina | No existe |
| `migrate` | Aplica migraciones y termina | Igual |
| `api` | Recarga automática, `127.0.0.1:3000` | Compilada, sin puerto publicado |
| `web` | Vite con HMR, `127.0.0.1:5173` | Caddy, `${BIND_ADDRESS:-127.0.0.1}:${WEB_PORT:-8091}` |

Detalles que importan:

- Compose **suma** las listas de `ports` y `volumes` entre archivos. En el override usa `!override` o `!reset` (Compose 2.24.4 o superior) para que producción no herede puertos ni código montado de desarrollo. Compruébalo con `config`.
- Producción define `name: calendario-prod` y desarrollo `name: calendario-dev`, para que **no compartan la base de datos**.
- `api` espera a que `db` esté sana y a que `migrate` termine bien. Todos los servicios permanentes tienen healthcheck.
- Producción: etapa `prod`, usuario sin privilegios en la API, `restart: unless-stopped` y ninguna carpeta de código montada.
- Datos de Postgres en un volumen con nombre. Desde Postgres 18 se monta en `/var/lib/postgresql`, no en `/var/lib/postgresql/data`.
- En desarrollo, `api` monta el monorepo completo, porque `lint`, `typecheck` y `test` cubren también la web.
- Los archivos generados desde un contenedor (migraciones, cliente, lockfile) deben quedar a nombre del usuario del host, no de `root`.
- Playwright corre en un servicio `e2e` propio, con su imagen oficial y el perfil `e2e`, para que no arranque con `up`. Usa su propia API, su propio Vite (`e2e-api`, `e2e-web`) y la base `<POSTGRES_DB>_e2e`, para no tocar los datos de desarrollo.

### Comandos

```bash
# Primera vez
cp .env.example .env   # y ajusta la contraseña, HOST_UID y HOST_GID

# Desarrollo
docker compose up -d --build
docker compose logs -f api web
docker compose down

# Dependencias (tras editar un package.json)
docker compose run --rm --no-deps deps pnpm install --no-frozen-lockfile

# Calidad (los scripts deben existir en el package.json raíz)
docker compose exec api pnpm lint
docker compose exec api pnpm typecheck
docker compose exec api pnpm test
docker compose run --rm e2e
docker compose stop e2e-web e2e-api   # e2e los deja encendidos

# Cliente de la API (tras cambiar rutas o esquemas)
docker compose exec api pnpm client:generate

# Migraciones
docker compose exec api pnpm db:generate
docker compose run --rm migrate

# Producción
docker compose -f docker-compose.yml -f docker-compose.prod.yml config
docker compose -f docker-compose.yml -f docker-compose.prod.yml up -d --build

# Respaldo y restauración (prod o dev)
scripts/backup.sh prod
scripts/restore.sh prod backups/<archivo>.dump
```

Si cambias un comando, actualiza este archivo y el `README.md`.

## Acceso: URL local y Tailscale

| Entorno | Local | Tailscale |
|---|---|---|
| Desarrollo | `http://localhost:5173` | `https://<equipo>.<tailnet>.ts.net:8443` |
| Producción | `http://localhost:8091` | `https://<equipo>.<tailnet>.ts.net` |

Tailscale corre **en el host**, no en un contenedor. El usuario ejecuta:

```bash
tailscale serve --bg 8091                  # producción
tailscale serve --bg --https=8443 5173     # desarrollo, opcional
tailscale serve status
```

Producción usa el puerto 8091 porque el 8080 y el 8090 del host ya están ocupados. Si cambias `WEB_PORT`, cambia también el comando de `tailscale serve` y `ALLOWED_ORIGINS`.

- Usa `tailscale serve` (solo la red privada). **Nunca `tailscale funnel`**, que publica en Internet.
- La web y la API comparten origen: la web llama siempre a la ruta relativa `/api/v1`. **No escribas `localhost`, IP ni dominios en el código de la web.** El proxy es Vite en desarrollo y Caddy en producción.
- En desarrollo, Vite escucha en `0.0.0.0` dentro del contenedor y permite `.ts.net` en `server.allowedHosts`. HMR debe funcionar por ambas URL.
- En producción, Caddy confía en `X-Forwarded-Proto` solo desde rangos privados (`trusted_proxies`), para que la API detecte HTTPS.
- Los orígenes permitidos se configuran en `ALLOWED_ORIGINS`. No uses `*`.
- Para abrirlo a la red local (LAN), el usuario puede cambiar `BIND_ADDRESS` a `0.0.0.0`. Esa conexión va sin cifrar.

## Variables de entorno

`POSTGRES_USER`, `POSTGRES_PASSWORD`, `POSTGRES_DB`, `DATABASE_URL`, `ALLOWED_ORIGINS`, `ALLOW_REGISTRATION`, `DEFAULT_TIMEZONE`, `BIND_ADDRESS`, `WEB_PORT`, `HOST_UID`, `HOST_GID`. `SESSION_COOKIE_NAME` se fija en los archivos de compose, no en `.env`.

`BIND_ADDRESS`, `WEB_PORT`, `HOST_UID` y `HOST_GID` solo las usa Compose. La API valida las que necesita al arrancar y se detiene con un mensaje claro si falta alguna.

## Convenciones

- Código, tablas y rutas en inglés. Interfaz, documentación y mensajes al usuario en español.
- Rutas delgadas: la lógica va en servicios. Sin `any`.
- La web usa el cliente de `packages/api-client`; no escribas llamadas `fetch` sueltas ni dupliques tipos.
- No edites migraciones ya aplicadas; crea una nueva.
- La web muestra estados de carga, vacío y error, y se puede usar con teclado.

## Orden de trabajo

Termina y verifica cada fase antes de seguir. Al final de cada una, resume lo hecho y espera confirmación.

1. Monorepo, Dockerfiles, ambos compose y `/health` accesible desde la web.
2. Base de datos, migraciones y autenticación.
3. Calendarios y eventos simples en la API, con pruebas.
4. Web: sesión, vistas, y crear, editar y eliminar eventos.
5. Recurrencia en la API y en la web.
6. Búsqueda, tema oscuro, celular y pruebas de Playwright.
7. Producción, `README.md` con acceso por Tailscale, y respaldo y restauración de la base de datos.

## Una tarea está terminada cuando

- Pasan `lint`, `typecheck` y `test`.
- Los contenedores están sanos y los logs no muestran errores.
- El cambio se probó de verdad en ejecución, no solo compilando.
- Hay pruebas para la lógica nueva. En fechas, cubre: cambio de horario de verano, todo el día, cruce de medianoche, fin de mes y excepciones de una serie.
- OpenAPI y `packages/api-client` están actualizados si cambió la API.

Si algo no se pudo verificar, dilo claramente.