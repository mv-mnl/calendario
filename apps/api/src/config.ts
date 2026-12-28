import { z } from 'zod';
import { isTimeZone } from './timezone.js';

function isOrigin(value: string): boolean {
  return URL.canParse(value) && /^https?:$/.test(new URL(value).protocol) && new URL(value).origin === value;
}

const configSchema = z.object({
  DATABASE_URL: z.url({ protocol: /^postgres(ql)?$/, error: 'debe ser una URL postgres://' }),
  ALLOWED_ORIGINS: z
    .string()
    .transform((value) => value.split(',').map((origin) => origin.trim()).filter(Boolean))
    .refine((origins) => origins.length > 0 && origins.every(isOrigin), {
      error: 'debe ser una lista de orígenes separados por comas, como http://localhost:5173 (sin * ni / final)',
    }),
  ALLOW_REGISTRATION: z.enum(['true', 'false'], { error: 'debe ser true o false' }).transform((value) => value === 'true'),
  DEFAULT_TIMEZONE: z.string().refine(isTimeZone, { error: 'debe ser una zona IANA, como America/El_Salvador' }),
  SESSION_COOKIE_NAME: z.string().regex(/^[\w-]+$/, { error: 'solo admite letras, números, guiones y guiones bajos' }),
});

export type Config = z.infer<typeof configSchema>;

export class ConfigError extends Error {}

export function loadConfig(env: NodeJS.ProcessEnv): Config {
  // Compose pasa las variables ausentes como cadena vacía.
  const present = Object.fromEntries(Object.entries(env).filter(([, value]) => value !== ''));
  const result = configSchema.safeParse(present);
  if (result.success) return result.data;

  const lines = result.error.issues.map((issue) => {
    const name = String(issue.path[0]);
    return `  - ${name}: ${name in present ? issue.message : 'falta'}`;
  });
  throw new ConfigError(`Configuración inválida. Revisa tu archivo .env:\n${lines.join('\n')}`);
}
