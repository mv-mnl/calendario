import cookie from '@fastify/cookie';
import rateLimit from '@fastify/rate-limit';
import swagger from '@fastify/swagger';
import swaggerUi from '@fastify/swagger-ui';
import Fastify, { type FastifyInstance, type FastifyServerOptions } from 'fastify';
import { jsonSchemaTransform, serializerCompiler, validatorCompiler } from 'fastify-type-provider-zod';
import { z } from 'zod';
import type { Config } from './config.js';
import type { Database } from './db/client.js';
import { registerErrorHandlers } from './errors.js';
import { authRoutes } from './modules/auth/routes.js';
import { createAuthService } from './modules/auth/service.js';
import { createSessionHttp, requireSession } from './modules/auth/session.js';
import { calendarRoutes } from './modules/calendars/routes.js';
import { createCalendarService } from './modules/calendars/service.js';
import { eventRoutes } from './modules/events/routes.js';
import { createEventService } from './modules/events/service.js';
import { healthRoutes } from './modules/health/routes.js';

// Mensajes de validación en español.
z.config(z.locales.es());

export interface AppDependencies {
  config: Config;
  database: Pick<Database, 'db' | 'ping'>;
  logger?: FastifyServerOptions['logger'];
}

export async function buildApp({ config, database, logger = false }: AppDependencies): Promise<FastifyInstance> {
  const app = Fastify({
    logger,
    // Vite y Caddy llegan por la red privada de Docker; de otro origen se ignoran X-Forwarded-*.
    trustProxy: ['loopback', 'linklocal', 'uniquelocal'],
  });
  app.setValidatorCompiler(validatorCompiler);
  app.setSerializerCompiler(serializerCompiler);
  registerErrorHandlers(app);
  app.decorateRequest('session', null);
  await app.register(cookie);
  await app.register(rateLimit, { global: false });

  await app.register(swagger, {
    openapi: {
      openapi: '3.1.0',
      info: { title: 'Calendario API', version: '1.0.0' },
      components: {
        securitySchemes: {
          cookie: { type: 'apiKey', in: 'cookie', name: config.SESSION_COOKIE_NAME },
          bearer: { type: 'http', scheme: 'bearer' },
        },
      },
    },
    transform: jsonSchemaTransform,
  });

  await app.register(
    async (v1) => {
      await v1.register(swaggerUi, { routePrefix: '/docs' });
      v1.get('/openapi.json', { schema: { hide: true } }, () => app.swagger());
      await v1.register(healthRoutes, { ping: database.ping });

      const auth = createAuthService(database.db, config);
      const http = createSessionHttp(auth, config);
      await v1.register(authRoutes, { prefix: '/auth', service: auth, http });

      await v1.register(async (authenticated) => {
        authenticated.addHook('onRequest', async (request, reply) => {
          await http.loadSession(request, reply);
          requireSession(request);
        });
        await authenticated.register(calendarRoutes, {
          prefix: '/calendars',
          service: createCalendarService(database.db),
        });
        await authenticated.register(eventRoutes, { prefix: '/events', service: createEventService(database.db) });
      });
    },
    { prefix: '/api/v1' },
  );

  return app;
}
