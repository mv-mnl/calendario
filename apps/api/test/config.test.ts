import { describe, expect, it } from 'vitest';
import { loadConfig } from '../src/config.js';

const valid = {
  DATABASE_URL: 'postgres://u:p@db:5432/calendario',
  ALLOWED_ORIGINS: 'http://localhost:5173, https://equipo.red.ts.net:8443',
  ALLOW_REGISTRATION: 'false',
  DEFAULT_TIMEZONE: 'America/El_Salvador',
  SESSION_COOKIE_NAME: 'calendario_test',
};

describe('loadConfig', () => {
  it('convierte los valores', () => {
    expect(loadConfig(valid)).toMatchObject({
      ALLOWED_ORIGINS: ['http://localhost:5173', 'https://equipo.red.ts.net:8443'],
      ALLOW_REGISTRATION: false,
    });
  });

  it.each(Object.keys(valid))('indica que falta %s, ausente o vacía', (name) => {
    expect(() => loadConfig({ ...valid, [name]: undefined })).toThrow(name);
    expect(() => loadConfig({ ...valid, [name]: '' })).toThrow(`${name}: falta`);
  });

  it.each([
    ['ALLOWED_ORIGINS', '*'],
    ['ALLOWED_ORIGINS', 'http://localhost:5173/'],
    ['DEFAULT_TIMEZONE', 'America/Ninguna'],
    ['ALLOW_REGISTRATION', 'quizás'],
    ['DATABASE_URL', 'mysql://db/calendario'],
  ])('rechaza %s=%s', (name, value) => {
    expect(() => loadConfig({ ...valid, [name]: value })).toThrow(name);
  });
});
