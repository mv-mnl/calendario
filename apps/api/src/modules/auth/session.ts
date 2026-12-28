import type { FastifyReply, FastifyRequest } from 'fastify';
import type { Config } from '../../config.js';
import { AppError } from '../../errors.js';
import { SESSION_DURATION_MS, type ActiveSession, type AuthService } from './service.js';

/** Formas de autenticarse, para OpenAPI. */
export const security: Record<string, string[]>[] = [{ cookie: [] }, { bearer: [] }];

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

declare module 'fastify' {
  interface FastifyRequest {
    session: ActiveSession | null;
  }
}

/** Une la sesión con HTTP: cookie de la web o `Authorization: Bearer` de otros clientes. */
export function createSessionHttp(
  service: Pick<AuthService, 'findSession'>,
  config: Pick<Config, 'ALLOWED_ORIGINS' | 'SESSION_COOKIE_NAME'>,
) {
  function cookieOptions(request: FastifyRequest) {
    return {
      path: '/api',
      httpOnly: true,
      sameSite: 'lax',
      // Por Tailscale la petición original es HTTPS; en local es HTTP.
      secure: request.protocol === 'https',
    } as const;
  }

  function setCookie(request: FastifyRequest, reply: FastifyReply, token: string): void {
    reply.setCookie(config.SESSION_COOKIE_NAME, token, {
      ...cookieOptions(request),
      maxAge: SESSION_DURATION_MS / 1000,
    });
  }

  function assertAllowedOrigin(request: FastifyRequest): void {
    const { origin } = request.headers;
    if (!origin || !config.ALLOWED_ORIGINS.includes(origin)) {
      throw new AppError(403, 'ORIGIN_NOT_ALLOWED', 'El origen de la petición no está permitido.');
    }
  }

  /** Carga la sesión si existe. No exige que la haya. */
  async function loadSession(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const { authorization } = request.headers;
    if (authorization !== undefined) {
      const token = /^Bearer (\S+)$/i.exec(authorization)?.[1];
      request.session = token ? await service.findSession(token) : null;
      return;
    }

    const token = request.cookies[config.SESSION_COOKIE_NAME];
    if (!token) return;
    if (!SAFE_METHODS.has(request.method)) assertAllowedOrigin(request);
    request.session = await service.findSession(token);
    if (request.session?.renewed) setCookie(request, reply, token);
  }

  return {
    loadSession,
    assertAllowedOrigin,
    setCookie,
    clearCookie(request: FastifyRequest, reply: FastifyReply): void {
      reply.clearCookie(config.SESSION_COOKIE_NAME, cookieOptions(request));
    },
  };
}

export type SessionHttp = ReturnType<typeof createSessionHttp>;

export function requireSession(request: FastifyRequest): ActiveSession {
  if (!request.session) throw new AppError(401, 'UNAUTHENTICATED', 'Inicia sesión para continuar.');
  return request.session;
}
