import { z } from 'zod';
import { isTimeZone } from './timezone.js';

/** Texto que PostgreSQL puede guardar: no admite el carácter nulo. */
export function textSchema(max: number) {
  return z
    .string()
    .trim()
    .max(max)
    .refine((value) => !value.includes('\0'), { error: 'Contiene caracteres no permitidos.' });
}

export const timezoneSchema = z
  .string()
  .refine(isTimeZone, { error: 'Debe ser una zona IANA, como America/El_Salvador.' });

export const idParamsSchema = z.object({ id: z.uuid() });
