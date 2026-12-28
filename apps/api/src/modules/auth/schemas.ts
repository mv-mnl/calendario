import { z } from 'zod';
import { timezoneSchema } from '../../schemas.js';

const email = z.string().trim().toLowerCase().pipe(z.email({ error: 'El correo no es válido.' }).max(254));

const tokenMode = z.enum(['cookie', 'bearer']).default('cookie').describe('"bearer" devuelve el token en el cuerpo y no crea cookie.');

export const registerBodySchema = z.object({
  email,
  password: z
    .string()
    .min(10, { error: 'La contraseña debe tener al menos 10 caracteres.' })
    .max(128, { error: 'La contraseña admite hasta 128 caracteres.' }),
  tokenMode,
});

export const loginBodySchema = z.object({ email, password: z.string().min(1).max(128), tokenMode });

export const updateMeBodySchema = z.object({
  timezone: timezoneSchema,
});

export const userSchema = z.object({ id: z.uuid(), email: z.string(), timezone: z.string() });
export const meResponseSchema = z.object({ user: userSchema });
export const sessionResponseSchema = z.object({
  user: userSchema,
  token: z.string().optional().describe('Solo con tokenMode "bearer".'),
});

export type User = z.infer<typeof userSchema>;
