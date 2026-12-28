import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { errorSchema } from '../../errors.js';
import { idParamsSchema } from '../../schemas.js';
import { requireSession, security } from '../auth/session.js';
import {
  deleteEventQuerySchema,
  eventInputSchema,
  eventListResponseSchema,
  eventResponseSchema,
  listEventsQuerySchema,
  updateEventBodySchema,
  updateEventQuerySchema,
} from './schemas.js';
import type { EventService } from './service.js';

const common = { tags: ['events'], security };

export const eventRoutes: FastifyPluginAsyncZod<{ service: EventService }> = async (app, { service }) => {
  app.get(
    '',
    {
      schema: {
        ...common,
        operationId: 'listEvents',
        summary: 'Ocurrencias en un rango',
        description: 'Los eventos recurrentes aparecen una vez por ocurrencia, con el mismo id y distinto occurrenceStart.',
        querystring: listEventsQuerySchema,
        response: { 200: eventListResponseSchema, 400: errorSchema, 401: errorSchema },
      },
    },
    async (request) => ({ events: await service.list(requireSession(request).user, request.query) }),
  );

  app.post(
    '',
    {
      schema: {
        ...common,
        operationId: 'createEvent',
        summary: 'Crear un evento',
        body: eventInputSchema,
        response: {
          201: eventResponseSchema,
          400: errorSchema,
          401: errorSchema,
          403: errorSchema,
          404: errorSchema,
        },
      },
    },
    async (request, reply) =>
      reply.code(201).send({ event: await service.create(requireSession(request).user, request.body) }),
  );

  app.get(
    '/:id',
    {
      schema: {
        ...common,
        operationId: 'getEvent',
        summary: 'Ver un evento',
        params: idParamsSchema,
        response: { 200: eventResponseSchema, 400: errorSchema, 401: errorSchema, 404: errorSchema },
      },
    },
    async (request) => ({ event: await service.get(requireSession(request).user, request.params.id) }),
  );

  app.patch(
    '/:id',
    {
      schema: {
        ...common,
        operationId: 'updateEvent',
        summary: 'Editar un evento',
        description:
          'Envía solo lo que cambia. Para pasar de evento con hora a todo el día o al revés, envía allDay con sus ' +
          'nuevas fechas. Las fechas describen siempre la ocurrencia indicada en occurrenceStart; con scope=all, la ' +
          'serie completa se desplaza igual. Con scope=following se crea una serie nueva y se devuelve.',
        params: idParamsSchema,
        querystring: updateEventQuerySchema,
        body: updateEventBodySchema,
        response: {
          200: eventResponseSchema,
          400: errorSchema,
          401: errorSchema,
          403: errorSchema,
          404: errorSchema,
          409: errorSchema,
        },
      },
    },
    async (request) => ({
      event: await service.update(requireSession(request).user, request.params.id, request.body, request.query),
    }),
  );

  app.delete(
    '/:id',
    {
      schema: {
        ...common,
        operationId: 'deleteEvent',
        summary: 'Eliminar un evento',
        params: idParamsSchema,
        querystring: deleteEventQuerySchema,
        response: { 204: z.null(), 400: errorSchema, 401: errorSchema, 403: errorSchema, 404: errorSchema },
      },
    },
    async (request, reply) => {
      await service.remove(requireSession(request).user, request.params.id, request.query);
      return reply.code(204).send(null);
    },
  );
};
