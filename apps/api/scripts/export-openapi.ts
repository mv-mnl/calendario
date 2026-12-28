import { writeFile } from 'node:fs/promises';
import { buildApp } from '../src/app.js';
import { createDatabase } from '../src/db/client.js';

// Solo describe las rutas: no se conecta a la base de datos ni depende del .env.
const app = await buildApp({
  config: {
    DATABASE_URL: 'postgres://unused',
    ALLOWED_ORIGINS: [],
    ALLOW_REGISTRATION: true,
    DEFAULT_TIMEZONE: 'UTC',
    SESSION_COOKIE_NAME: 'calendario_session',
  },
  database: createDatabase('postgres://unused', () => {}),
});
await app.ready();
await writeFile(
  new URL('../../../packages/api-client/openapi.json', import.meta.url),
  `${JSON.stringify(app.swagger(), null, 2)}\n`,
);
await app.close();
