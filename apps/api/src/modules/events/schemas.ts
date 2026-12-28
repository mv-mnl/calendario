import { z } from 'zod';
import { textSchema, timezoneSchema } from '../../schemas.js';

const YEAR_ERROR = { error: 'El año debe estar entre 1900 y 2200.' };

function hasSupportedYear(value: string): boolean {
  const year = Number(value.slice(0, 4));
  return year >= 1900 && year <= 2200;
}

const instantSchema = z.iso
  .datetime({ offset: true, error: 'Debe ser una fecha ISO 8601 con offset, como 2026-01-31T09:00:00-06:00.' })
  .refine(hasSupportedYear, YEAR_ERROR);
const dateSchema = z.iso.date({ error: 'Debe ser una fecha YYYY-MM-DD.' }).refine(hasSupportedYear, YEAR_ERROR);

const title = textSchema(200).min(1, { error: 'El título es obligatorio.' });
const description = textSchema(10_000);
const location = textSchema(500);

const rrule = z
  .string()
  .max(500)
  .nullable()
  .optional()
  .describe(
    'Regla RFC 5545 sin DTSTART, como FREQ=WEEKLY;BYDAY=MO,WE. El inicio debe ser su primera ocurrencia. ' +
      'UNTIL admite también YYYYMMDD en eventos con hora: incluye ese día en la zona del evento.',
  );

const details = {
  calendarId: z.uuid(),
  title,
  description: description.optional(),
  location: location.optional(),
  rrule,
};

const timedEventInputSchema = z
  .strictObject({
    ...details,
    allDay: z.literal(false),
    startsAt: instantSchema,
    endsAt: instantSchema,
    timezone: timezoneSchema.optional().describe('Zona IANA del evento. Por defecto, la del usuario.'),
  })
  .refine((event) => Date.parse(event.endsAt) > Date.parse(event.startsAt), {
    path: ['endsAt'],
    error: 'El fin debe ser posterior al inicio.',
  });

const allDayEventInputSchema = z
  .strictObject({
    ...details,
    allDay: z.literal(true),
    startDate: dateSchema,
    endDate: dateSchema.describe('Exclusiva: un evento de un solo día termina al día siguiente.'),
  })
  .refine((event) => event.endDate > event.startDate, {
    path: ['endDate'],
    error: 'La fecha final es exclusiva y debe ser posterior a la inicial.',
  });

export const eventInputSchema = z.discriminatedUnion('allDay', [timedEventInputSchema, allDayEventInputSchema]);

/** Cambios parciales. El resultado de combinarlos con el evento se valida con `eventInputSchema`. */
export const updateEventBodySchema = z
  .strictObject({
    calendarId: z.uuid(),
    title,
    description,
    location,
    allDay: z.boolean(),
    startsAt: instantSchema,
    endsAt: instantSchema,
    timezone: timezoneSchema,
    startDate: dateSchema,
    endDate: dateSchema,
    rrule,
  })
  .partial()
  .refine((body) => Object.keys(body).length > 0, { error: 'Envía al menos un campo.' });

const occurrenceStart = z
  .union([instantSchema, dateSchema])
  .optional()
  .describe('Valor de occurrenceStart de la ocurrencia. Obligatorio con this y following.');
const scope = z
  .enum(['this', 'following', 'all'])
  .optional()
  .describe('Obligatorio en eventos recurrentes: solo esta ocurrencia, esta y las siguientes, o todas.');

export const deleteEventQuerySchema = z.object({ scope, occurrenceStart });
export const updateEventQuerySchema = z.object({
  scope,
  occurrenceStart,
  discardExceptions: z
    .enum(['true', 'false'])
    .default('false')
    .transform((value) => value === 'true')
    .describe('Acepta perder los cambios de ocurrencias que dejan de existir. Sin esto, la API responde 409.'),
});

export const listEventsQuerySchema = z.object({
  from: instantSchema.describe('Inicio del rango, incluido.'),
  to: instantSchema.describe('Fin del rango, excluido. Máximo 1 año después de from.'),
  calendarIds: z
    .string()
    .transform((value) => value.split(','))
    .pipe(z.array(z.uuid()).max(100))
    .optional()
    .describe('UUID separados por comas. Por defecto, todos los calendarios.'),
  q: textSchema(200).optional().describe('Texto en título, descripción o ubicación. Ignora mayúsculas y tildes.'),
});

const baseEventSchema = z.object({
  id: z.uuid(),
  calendarId: z.uuid(),
  title: z.string(),
  description: z.string(),
  location: z.string(),
  rrule: z.string().nullable().describe('Regla de la serie, o null si no se repite.'),
  occurrenceStart: z
    .string()
    .nullable()
    .describe('Inicio original de la ocurrencia, aunque se haya movido. Junto con id la identifica. Null si no se repite.'),
});

export const eventSchema = z.discriminatedUnion('allDay', [
  baseEventSchema.extend({
    allDay: z.literal(false),
    startsAt: z.string().describe('ISO 8601 con el offset de la zona del evento.'),
    endsAt: z.string(),
    timezone: z.string(),
  }),
  baseEventSchema.extend({
    allDay: z.literal(true),
    startDate: z.string(),
    endDate: z.string().describe('Exclusiva.'),
  }),
]);
export const eventResponseSchema = z.object({ event: eventSchema });
export const eventListResponseSchema = z.object({ events: z.array(eventSchema) });

export type Event = z.infer<typeof eventSchema>;
export type EventInput = z.infer<typeof eventInputSchema>;
export type UpdateEvent = z.infer<typeof updateEventBodySchema>;
export type ListEventsQuery = z.infer<typeof listEventsQuerySchema>;
export type UpdateEventQuery = z.infer<typeof updateEventQuerySchema>;
export type DeleteEventQuery = z.infer<typeof deleteEventQuerySchema>;
