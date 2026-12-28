import { randomUUID } from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import { siblingDatabaseUrl } from '../scripts/test-database.js';
import { buildApp } from '../src/app.js';
import type { Config } from '../src/config.js';
import { createDatabase } from '../src/db/client.js';

export const ORIGIN = 'http://localhost:5173';
export const COOKIE = 'calendario_test';
export const PASSWORD = 'una clave segura';

/** Aplicación real sobre la base de pruebas. Los archivos corren en paralelo: usa correos únicos. */
export async function createTestApp(overrides: Partial<Config> = {}, ping?: () => Promise<void>) {
  const database = createDatabase(siblingDatabaseUrl('vitest'), () => {});
  const app = await buildApp({
    config: {
      DATABASE_URL: siblingDatabaseUrl('vitest'),
      ALLOWED_ORIGINS: [ORIGIN],
      ALLOW_REGISTRATION: true,
      DEFAULT_TIMEZONE: 'America/El_Salvador',
      SESSION_COOKIE_NAME: COOKIE,
      ...overrides,
    },
    database: ping ? { db: database.db, ping } : database,
  });
  app.addHook('onClose', () => database.close());
  return { app, db: database.db };
}

export const uniqueEmail = () => `${randomUUID()}@example.com`;

/** Registra un usuario y devuelve un cliente autenticado con su calendario inicial. */
export async function createClient(app: FastifyInstance) {
  const register = await app.inject({
    method: 'POST',
    url: '/api/v1/auth/register',
    payload: { email: uniqueEmail(), password: PASSWORD, tokenMode: 'bearer' },
  });
  const headers = { authorization: `Bearer ${register.json().token}` };
  const request = (method: 'GET' | 'POST' | 'PATCH' | 'DELETE', path: string, payload?: object) =>
    app.inject({ method, url: `/api/v1${path}`, headers, ...(payload && { payload }) });
  const calendarId: string = (await request('GET', '/calendars')).json().calendars[0].id;
  return { request, calendarId };
}

export type Client = Awaited<ReturnType<typeof createClient>>;
