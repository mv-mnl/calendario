import { z } from 'zod';
import { textSchema } from '../../schemas.js';

const name = textSchema(100).min(1, { error: 'El nombre es obligatorio.' });
const color = z
  .string()
  .regex(/^#[0-9a-fA-F]{6}$/, { error: 'Debe ser un color hexadecimal, como #3b82f6.' })
  .toLowerCase();

export const createCalendarBodySchema = z.strictObject({ name, color, isVisible: z.boolean().optional() });

export const updateCalendarBodySchema = createCalendarBodySchema
  .partial()
  .refine((body) => Object.keys(body).length > 0, { error: 'Envía al menos un campo.' });

export const calendarSchema = z.object({
  id: z.uuid(),
  name: z.string(),
  color: z.string(),
  isVisible: z.boolean(),
});
export const calendarResponseSchema = z.object({ calendar: calendarSchema });
export const calendarListResponseSchema = z.object({ calendars: z.array(calendarSchema) });

export type Calendar = z.infer<typeof calendarSchema>;
export type CreateCalendar = z.infer<typeof createCalendarBodySchema>;
export type UpdateCalendar = z.infer<typeof updateCalendarBodySchema>;
