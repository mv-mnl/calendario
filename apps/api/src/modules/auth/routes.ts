import type { FastifyReply, FastifyRequest } from 'fastify';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { AppError, errorSchema } from '../../errors.js';
import {
  loginBodySchema,
  meResponseSchema,
  registerBodySchema,
  sessionResponseSchema,
  updateMeBodySchema,
} from './schemas.js';
import type { AuthService } from './service.js';
import { requireSession, security, type SessionHttp } from './session.js';

const tags = ['auth'];

export const authRoutes: FastifyPluginAsyncZod<{ service: AuthService; http: SessionHttp }> = async (
  app,
  { service, http },
) => {
  // Dos límites: por IP, y por cuenta para quien cambie de IP.
  const limitByIp = app.createRateLimit({ max: 20, timeWindow: '1 minute', keyGenerator: (request) => `ip:${request.ip}` });
  const limitByEmail = app.createRateLimit({
    max: 10,
    timeWindow: '5 minutes',
    keyGenerator: (request) => `email:${(request.body as { email: string }).email}`,
  });

  async function limitAttempts(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    for (const limit of [limitByIp, limitByEmail]) {
      const result = await limit(request);
      if (!result.isAllowed && result.isExceeded) {
        reply.header('Retry-After', result.ttlInSeconds);
        throw new AppError(429, 'TOO_MANY_ATTEMPTS', 'Demasiados intentos. Espera unos minutos.');
      }
    }
  }

  function startSession(
    request: FastifyRequest,
    reply: FastifyReply,
    tokenMode: 'cookie' | 'bearer',
    { user, token }: Awaited<ReturnType<AuthService['login']>>,
  ) {
    if (tokenMode === 'bearer') return { user, token };
    http.setCookie(request, reply, token);
    return { user };
  }

  app.post(
    '/register',
    {
      schema: {
        operationId: 'register',
        summary: 'Crear una cuenta e iniciar sesión',
        tags,
        body: registerBodySchema,
        response: {
          201: sessionResponseSchema,
          400: errorSchema,
          403: errorSchema,
          409: errorSchema,
          429: errorSchema,
        },
      },
    },
    async (request, reply) => {
      const { email, password, tokenMode } = request.body;
      if (tokenMode === 'cookie') http.assertAllowedOrigin(request);
      await limitAttempts(request, reply);
      const result = await service.register(email, password);
      return reply.code(201).send(startSession(request, reply, tokenMode, result));
    },
  );

  app.post(
    '/login',
    {
      schema: {
        operationId: 'login',
        summary: 'Iniciar sesión',
        tags,
        body: loginBodySchema,
        response: { 200: sessionResponseSchema, 400: errorSchema, 401: errorSchema, 403: errorSchema, 429: errorSchema },
      },
    },
    async (request, reply) => {
      const { email, password, tokenMode } = request.body;
      if (tokenMode === 'cookie') http.assertAllowedOrigin(request);
      await limitAttempts(request, reply);
      return startSession(request, reply, tokenMode, await service.login(email, password));
    },
  );

  app.post(
    '/logout',
    {
      onRequest: http.loadSession,
      schema: {
        operationId: 'logout',
        summary: 'Cerrar la sesión actual',
        tags,
        security,
        response: { 204: z.null(), 403: errorSchema },
      },
    },
    async (request, reply) => {
      if (request.session) await service.deleteSession(request.session.id);
      http.clearCookie(request, reply);
      return reply.code(204).send(null);
    },
  );

  app.get(
    '/me',
    {
      onRequest: http.loadSession,
      schema: {
        operationId: 'getMe',
        summary: 'Usuario actual',
        tags,
        security,
        response: { 200: meResponseSchema, 401: errorSchema },
      },
    },
    async (request) => ({ user: requireSession(request).user }),
  );

  app.patch(
    '/me',
    {
      onRequest: http.loadSession,
      schema: {
        operationId: 'updateMe',
        summary: 'Cambiar la zona horaria del usuario',
        tags,
        security,
        body: updateMeBodySchema,
        response: { 200: meResponseSchema, 400: errorSchema, 401: errorSchema, 403: errorSchema },
      },
    },
    async (request) => ({ user: await service.updateUser(requireSession(request).user.id, request.body) }),
  );
};
