import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { AppError, errorSchema } from '../../errors.js';

const healthSchema = z.object({ status: z.literal('ok'), database: z.literal('up') });

export const healthRoutes: FastifyPluginAsyncZod<{ ping: () => Promise<void> }> = async (
  app,
  { ping },
) => {
  app.get(
    '/health',
    {
      // Los healthchecks llaman cada pocos segundos: registra solo los fallos.
      logLevel: 'warn',
      schema: {
        operationId: 'getHealth',
        summary: 'Estado de la API y la base de datos',
        tags: ['health'],
        response: { 200: healthSchema, 503: errorSchema },
      },
    },
    async (request) => {
      try {
        await ping();
      } catch (error) {
        request.log.error({ err: error }, 'La base de datos no responde');
        throw new AppError(503, 'DATABASE_UNAVAILABLE', 'La base de datos no responde.');
      }
      return { status: 'ok' as const, database: 'up' as const };
    },
  );
};
