import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { errorSchema } from '../../errors.js';
import { idParamsSchema } from '../../schemas.js';
import { requireSession, security } from '../auth/session.js';
import {
  calendarListResponseSchema,
  calendarResponseSchema,
  createCalendarBodySchema,
  updateCalendarBodySchema,
} from './schemas.js';
import type { CalendarService } from './service.js';

const common = { tags: ['calendars'], security };

export const calendarRoutes: FastifyPluginAsyncZod<{ service: CalendarService }> = async (app, { service }) => {
  app.get(
    '',
    {
      schema: {
        ...common,
        operationId: 'listCalendars',
        summary: 'Listar los calendarios',
        response: { 200: calendarListResponseSchema, 401: errorSchema },
      },
    },
    async (request) => ({ calendars: await service.list(requireSession(request).user.id) }),
  );

  app.post(
    '',
    {
      schema: {
        ...common,
        operationId: 'createCalendar',
        summary: 'Crear un calendario',
        body: createCalendarBodySchema,
        response: { 201: calendarResponseSchema, 400: errorSchema, 401: errorSchema, 403: errorSchema },
      },
    },
    async (request, reply) =>
      reply.code(201).send({ calendar: await service.create(requireSession(request).user.id, request.body) }),
  );

  app.patch(
    '/:id',
    {
      schema: {
        ...common,
        operationId: 'updateCalendar',
        summary: 'Editar un calendario',
        params: idParamsSchema,
        body: updateCalendarBodySchema,
        response: {
          200: calendarResponseSchema,
          400: errorSchema,
          401: errorSchema,
          403: errorSchema,
          404: errorSchema,
        },
      },
    },
    async (request) => ({
      calendar: await service.update(requireSession(request).user.id, request.params.id, request.body),
    }),
  );

  app.delete(
    '/:id',
    {
      schema: {
        ...common,
        operationId: 'deleteCalendar',
        summary: 'Eliminar un calendario y sus eventos',
        params: idParamsSchema,
        response: { 204: z.null(), 400: errorSchema, 401: errorSchema, 403: errorSchema, 404: errorSchema },
      },
    },
    async (request, reply) => {
      await service.remove(requireSession(request).user.id, request.params.id);
      return reply.code(204).send(null);
    },
  );
};
