import { createHash } from 'node:crypto';
import { eq } from 'drizzle-orm';
import type { FastifyInstance, InjectOptions } from 'fastify';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { Db } from '../src/db/client.js';
import { calendars, sessions, users } from '../src/db/schema.js';
import { COOKIE, createTestApp, ORIGIN, PASSWORD, uniqueEmail } from './helpers.js';

const DAY_MS = 24 * 60 * 60 * 1000;
let app: FastifyInstance;
let db: Db;

beforeEach(async () => {
  ({ app, db } = await createTestApp());
});
afterEach(() => app.close());

function post(path: string, payload: object, options: InjectOptions = {}) {
  return app.inject({ method: 'POST', url: `/api/v1/auth/${path}`, payload, headers: { origin: ORIGIN }, ...options });
}

function getMe(options: InjectOptions) {
  return app.inject({ url: '/api/v1/auth/me', ...options });
}

async function registerWithCookie(email = uniqueEmail()) {
  const response = await post('register', { email, password: PASSWORD });
  expect(response.statusCode).toBe(201);
  const cookie = response.cookies.find(({ name }) => name === COOKIE);
  if (!cookie) throw new Error('No se creó la cookie');
  return { email, response, cookie, cookies: { [COOKIE]: cookie.value } };
}

async function registerWithBearer(email = uniqueEmail()) {
  const response = await post('register', { email, password: PASSWORD, tokenMode: 'bearer' }, { headers: {} });
  return { email, response, headers: { authorization: `Bearer ${response.json().token}` } };
}

const hashOf = (token: string) => createHash('sha256').update(token).digest('hex');

async function setExpiry(token: string, expiresAt: Date) {
  await db.update(sessions).set({ expiresAt }).where(eq(sessions.tokenHash, hashOf(token)));
}

describe('registro', () => {
  it('crea la cuenta con la zona predeterminada, un calendario inicial y la sesión', async () => {
    const { email, response, cookies } = await registerWithCookie();
    const { user, token } = response.json();
    expect(user).toEqual({ id: expect.any(String), email, timezone: 'America/El_Salvador' });
    expect(token).toBeUndefined();
    expect((await getMe({ cookies })).json()).toEqual({ user });
    const owned = await db.select().from(calendars).where(eq(calendars.userId, user.id));
    expect(owned).toMatchObject([{ name: 'Personal', isVisible: true, deletedAt: null }]);
  });

  it('guarda la contraseña con Argon2id y solo el hash del token', async () => {
    const { response, cookie } = await registerWithCookie();
    const { id } = response.json().user;
    const [user] = await db.select().from(users).where(eq(users.id, id));
    const [session] = await db.select().from(sessions).where(eq(sessions.userId, id));
    expect(user?.passwordHash).toMatch(/^\$argon2id\$/);
    expect(session?.tokenHash).toBe(hashOf(cookie.value));
  });

  it('no permite repetir el correo aunque cambien las mayúsculas', async () => {
    const { email } = await registerWithCookie();
    const response = await post('register', { email: ` ${email.toUpperCase()} `, password: PASSWORD });
    expect(response.statusCode).toBe(409);
    expect(response.json().error.code).toBe('EMAIL_TAKEN');
  });

  it('valida los datos e indica el campo', async () => {
    const response = await post('register', { email: 'no-es-correo', password: 'corta' });
    expect(response.statusCode).toBe(400);
    expect(response.json().error).toMatchObject({
      code: 'VALIDATION_ERROR',
      details: [{ path: 'email' }, { path: 'password' }],
    });
  });

  it('se puede desactivar', async () => {
    await app.close();
    ({ app, db } = await createTestApp({ ALLOW_REGISTRATION: false }));
    const response = await post('register', { email: uniqueEmail(), password: PASSWORD });
    expect(response.statusCode).toBe(403);
    expect(response.json().error.code).toBe('REGISTRATION_DISABLED');
  });
});

describe('inicio de sesión', () => {
  it('responde igual con contraseña incorrecta y con correo inexistente', async () => {
    const { email } = await registerWithCookie();
    const wrongPassword = await post('login', { email, password: 'incorrecta' });
    const unknownEmail = await post('login', { email: uniqueEmail(), password: 'incorrecta' });
    expect(wrongPassword.statusCode).toBe(401);
    expect(wrongPassword.json().error.code).toBe('INVALID_CREDENTIALS');
    expect(unknownEmail.statusCode).toBe(401);
    expect(unknownEmail.json()).toEqual(wrongPassword.json());
  });

  it('entrega el token en el cuerpo, sin cookie, solo en modo bearer', async () => {
    const { email } = await registerWithCookie();
    const cookieMode = await post('login', { email, password: PASSWORD });
    expect(cookieMode.json()).not.toHaveProperty('token');
    expect(cookieMode.cookies).toHaveLength(1);

    const bearerMode = await post('login', { email, password: PASSWORD, tokenMode: 'bearer' }, { headers: {} });
    expect(bearerMode.cookies).toHaveLength(0);
    const authorization = `Bearer ${bearerMode.json().token}`;
    expect((await getMe({ headers: { authorization } })).json().user.email).toBe(email);
  });

  it('limita los intentos por cuenta aunque cambie la IP, sin afectar a otras cuentas', async () => {
    const email = uniqueEmail();
    const attempt = (target: string, i: number) =>
      post('login', { email: target, password: 'incorrecta' }, { remoteAddress: `203.0.113.${i}` });
    for (let i = 1; i <= 10; i++) expect((await attempt(email, i)).statusCode).toBe(401);
    const blocked = await attempt(email, 11);
    expect(blocked.statusCode).toBe(429);
    expect(blocked.json().error.code).toBe('TOO_MANY_ATTEMPTS');
    expect(Number(blocked.headers['retry-after'])).toBeGreaterThan(0);
    expect((await attempt(uniqueEmail(), 12)).statusCode).toBe(401);
  });

  it('limita los intentos por IP aunque cambie la cuenta', async () => {
    const attempt = () => post('login', { email: uniqueEmail(), password: 'incorrecta' });
    for (let i = 1; i <= 20; i++) expect((await attempt()).statusCode).toBe(401);
    expect((await attempt()).statusCode).toBe(429);
  });
});

describe('cookie', () => {
  it('es HttpOnly y SameSite=Lax, y lleva Secure solo por HTTPS', async () => {
    const { email, cookie } = await registerWithCookie();
    expect(cookie).toMatchObject({ httpOnly: true, sameSite: 'Lax', path: '/api', maxAge: 30 * 24 * 60 * 60 });
    expect(cookie.secure).toBeUndefined();
    const https = await post(
      'login',
      { email, password: PASSWORD },
      { headers: { origin: ORIGIN, 'x-forwarded-proto': 'https' } },
    );
    expect(https.cookies[0]).toMatchObject({ secure: true });
  });

  it.each([undefined, 'https://otro.example'])('rechaza cambios con cookie y Origin %s', async (origin) => {
    const { email, cookies } = await registerWithCookie();
    const headers = origin ? { origin } : {};
    const change = await app.inject({
      method: 'PATCH',
      url: '/api/v1/auth/me',
      cookies,
      headers,
      payload: { timezone: 'Europe/Madrid' },
    });
    const login = await post('login', { email, password: PASSWORD }, { headers });
    for (const response of [change, login]) {
      expect(response.statusCode).toBe(403);
      expect(response.json().error.code).toBe('ORIGIN_NOT_ALLOWED');
    }
    expect((await getMe({ cookies })).json().user.timezone).toBe('America/El_Salvador');
  });
});

describe('sesión', () => {
  it('exige una sesión válida', async () => {
    for (const options of [{}, { headers: { authorization: 'Bearer falso' } }, { cookies: { [COOKIE]: 'falso' } }]) {
      const response = await getMe(options);
      expect(response.statusCode).toBe(401);
      expect(response.json().error.code).toBe('UNAUTHENTICATED');
    }
  });

  it('caduca', async () => {
    const { cookie, cookies } = await registerWithCookie();
    await setExpiry(cookie.value, new Date(Date.now() - 1000));
    expect((await getMe({ cookies })).statusCode).toBe(401);
  });

  it('se renueva con el uso, como máximo una vez al día', async () => {
    const { cookie, cookies } = await registerWithCookie();
    expect((await getMe({ cookies })).cookies).toHaveLength(0);

    await setExpiry(cookie.value, new Date(Date.now() + 5 * DAY_MS));
    expect((await getMe({ cookies })).cookies).toMatchObject([{ value: cookie.value }]);
    const [session] = await db.select().from(sessions).where(eq(sessions.tokenHash, hashOf(cookie.value)));
    expect(session?.expiresAt.getTime()).toBeGreaterThan(Date.now() + 29 * DAY_MS);
  });

  it('se cierra en el servidor sin afectar a las demás sesiones', async () => {
    const { email, cookies } = await registerWithCookie();
    const other = await post('login', { email, password: PASSWORD });
    const response = await post('logout', {}, { cookies });
    expect(response.statusCode).toBe(204);
    expect(response.cookies).toMatchObject([{ name: COOKIE, value: '' }]);
    expect((await getMe({ cookies })).statusCode).toBe(401);
    expect((await getMe({ cookies: { [COOKIE]: other.cookies[0]?.value ?? '' } })).statusCode).toBe(200);
  });
});

describe('zona horaria', () => {
  it('se cambia solo para el usuario actual', async () => {
    const first = await registerWithBearer();
    const second = await registerWithBearer();
    const response = await app.inject({
      method: 'PATCH',
      url: '/api/v1/auth/me',
      headers: first.headers,
      payload: { timezone: 'Europe/Madrid' },
    });
    expect(response.json().user).toMatchObject({ email: first.email, timezone: 'Europe/Madrid' });
    expect((await getMe({ headers: second.headers })).json().user.timezone).toBe('America/El_Salvador');
  });

  it.each(['America/Ninguna', '-06:00', ''])('rechaza "%s"', async (timezone) => {
    const { headers } = await registerWithBearer();
    const response = await app.inject({ method: 'PATCH', url: '/api/v1/auth/me', headers, payload: { timezone } });
    expect(response.statusCode).toBe(400);
  });
});
