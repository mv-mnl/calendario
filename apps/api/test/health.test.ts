import type { FastifyInstance } from 'fastify';
import { afterEach, describe, expect, it } from 'vitest';
import { createTestApp } from './helpers.js';

let app: FastifyInstance;
afterEach(() => app.close());

describe('GET /api/v1/health', () => {
  it('responde ok cuando la base de datos responde', async () => {
    ({ app } = await createTestApp());
    const response = await app.inject('/api/v1/health');
    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({ status: 'ok', database: 'up' });
  });

  it('responde 503 sin filtrar el error interno cuando la base de datos falla', async () => {
    ({ app } = await createTestApp({}, () => Promise.reject(new Error('detalle interno'))));
    const response = await app.inject('/api/v1/health');
    expect(response.statusCode).toBe(503);
    expect(response.json()).toEqual({
      error: { code: 'DATABASE_UNAVAILABLE', message: 'La base de datos no responde.', details: [] },
    });
  });
});

describe('aplicación', () => {
  it('usa el formato único de error en rutas inexistentes', async () => {
    ({ app } = await createTestApp());
    const response = await app.inject('/api/v1/nada');
    expect(response.statusCode).toBe(404);
    expect(response.json()).toMatchObject({ error: { code: 'ROUTE_NOT_FOUND', details: [] } });
  });

  it('publica OpenAPI con la ruta de salud', async () => {
    ({ app } = await createTestApp());
    const response = await app.inject('/api/v1/openapi.json');
    expect(response.json().paths).toHaveProperty('/api/v1/health');
  });

  it('acepta X-Forwarded-Proto solo desde rangos privados', async () => {
    ({ app } = await createTestApp());
    app.get('/protocol', (request) => ({ protocol: request.protocol }));
    const headers = { 'x-forwarded-proto': 'https' };
    const fromProxy = await app.inject({ url: '/protocol', headers, remoteAddress: '172.18.0.5' });
    const fromOutside = await app.inject({ url: '/protocol', headers, remoteAddress: '203.0.113.9' });
    expect(fromProxy.json()).toEqual({ protocol: 'https' });
    expect(fromOutside.json()).toEqual({ protocol: 'http' });
  });
});
