import { eq } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { Db } from '../src/db/client.js';
import { calendars, events } from '../src/db/schema.js';
import { createClient, createTestApp, type Client } from './helpers.js';

let app: FastifyInstance;
let db: Db;
let client: Client;

beforeEach(async () => {
  ({ app, db } = await createTestApp());
  client = await createClient(app);
});
afterEach(() => app.close());

describe('calendarios', () => {
  it('se crean, listan y editan', async () => {
    const created = await client.request('POST', '/calendars', { name: ' Trabajo ', color: '#FF0000' });
    expect(created.statusCode).toBe(201);
    const { calendar } = created.json();
    expect(calendar).toEqual({ id: expect.any(String), name: 'Trabajo', color: '#ff0000', isVisible: true });

    const updated = await client.request('PATCH', `/calendars/${calendar.id}`, { isVisible: false });
    expect(updated.json().calendar).toEqual({ ...calendar, isVisible: false });
    const list = await client.request('GET', '/calendars');
    expect(list.json().calendars).toMatchObject([{ name: 'Personal' }, { name: 'Trabajo', isVisible: false }]);
  });

  it.each([
    { name: '', color: '#ff0000' },
    { name: 'x'.repeat(101), color: '#ff0000' },
    { name: 'nulo\0', color: '#ff0000' },
    { name: 'Trabajo', color: 'rojo' },
    { name: 'Trabajo', color: '#ff0000', userId: 'otro' },
  ])('rechaza datos inválidos: %j', async (payload) => {
    expect((await client.request('POST', '/calendars', payload)).statusCode).toBe(400);
  });

  it('rechaza una edición vacía', async () => {
    expect((await client.request('PATCH', `/calendars/${client.calendarId}`, {})).statusCode).toBe(400);
  });

  it('al eliminarse, aplica borrado lógico también a sus eventos', async () => {
    const event = await client.request('POST', '/events', {
      calendarId: client.calendarId,
      title: 'Evento',
      allDay: true,
      startDate: '2026-01-01',
      endDate: '2026-01-02',
    });
    const { id } = event.json().event;
    expect((await client.request('DELETE', `/calendars/${client.calendarId}`)).statusCode).toBe(204);

    expect((await client.request('GET', '/calendars')).json().calendars).toEqual([]);
    expect((await client.request('GET', `/events/${id}`)).statusCode).toBe(404);
    expect((await client.request('DELETE', `/calendars/${client.calendarId}`)).statusCode).toBe(404);
    const [calendarRow] = await db.select().from(calendars).where(eq(calendars.id, client.calendarId));
    const [eventRow] = await db.select().from(events).where(eq(events.id, id));
    expect(calendarRow?.deletedAt).toBeInstanceOf(Date);
    expect(eventRow?.deletedAt).toEqual(calendarRow?.deletedAt);
  });

  it('de otro usuario responden 404 y no aparecen', async () => {
    const other = await createClient(app);
    const path = `/calendars/${other.calendarId}`;
    for (const response of [
      await client.request('PATCH', path, { name: 'Ajeno' }),
      await client.request('DELETE', path),
    ]) {
      expect(response.statusCode).toBe(404);
      expect(response.json().error.code).toBe('CALENDAR_NOT_FOUND');
    }
    expect((await other.request('GET', '/calendars')).json().calendars).toMatchObject([{ name: 'Personal' }]);
  });

  it('exigen sesión', async () => {
    for (const url of ['/api/v1/calendars', '/api/v1/events']) {
      expect((await app.inject(url)).statusCode).toBe(401);
    }
  });
});
