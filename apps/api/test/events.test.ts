import { eq } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { Db } from '../src/db/client.js';
import { events } from '../src/db/schema.js';
import { createClient, createTestApp, type Client } from './helpers.js';

let app: FastifyInstance;
let db: Db;
let client: Client;

beforeEach(async () => {
  ({ app, db } = await createTestApp());
  client = await createClient(app);
});
afterEach(() => app.close());

const timed = (startsAt: string, endsAt: string, extra: object = {}) => ({
  calendarId: client.calendarId,
  title: 'Con hora',
  allDay: false,
  startsAt,
  endsAt,
  ...extra,
});
const allDay = (startDate: string, endDate: string, extra: object = {}) => ({
  calendarId: client.calendarId,
  title: 'Todo el día',
  allDay: true,
  startDate,
  endDate,
  ...extra,
});

async function create(payload: object) {
  const response = await client.request('POST', '/events', payload);
  expect(response.json()).toHaveProperty('event');
  expect(response.statusCode).toBe(201);
  return response.json().event;
}

function list(from: string, to: string, extra: Record<string, string> = {}, as = client) {
  return as.request('GET', `/events?${new URLSearchParams({ from, to, ...extra })}`);
}

async function titles(...args: Parameters<typeof list>): Promise<string[]> {
  const response = await list(...args);
  expect(response.statusCode).toBe(200);
  return response.json().events.map((event: { title: string }) => event.title);
}

describe('eventos con hora', () => {
  it('se guardan como instante y se devuelven con el offset de su zona', async () => {
    const event = await create(timed('2026-01-10T15:00:00Z', '2026-01-10T16:30:00Z'));
    expect(event).toEqual({
      id: expect.any(String),
      calendarId: client.calendarId,
      title: 'Con hora',
      description: '',
      location: '',
      allDay: false,
      startsAt: '2026-01-10T09:00:00-06:00',
      endsAt: '2026-01-10T10:30:00-06:00',
      timezone: 'America/El_Salvador',
      rrule: null,
      occurrenceStart: null,
    });
    expect((await client.request('GET', `/events/${event.id}`)).json().event).toEqual(event);
  });

  it('respetan el cambio de horario de verano', async () => {
    // Madrid adelanta el reloj de 02:00 a 03:00 el 29 de marzo de 2026.
    const event = await create(
      timed('2026-03-29T01:30:00+01:00', '2026-03-29T03:30:00+02:00', { timezone: 'Europe/Madrid' }),
    );
    expect(event.startsAt).toBe('2026-03-29T01:30:00+01:00');
    expect(event.endsAt).toBe('2026-03-29T03:30:00+02:00');
    expect(Date.parse(event.endsAt) - Date.parse(event.startsAt)).toBe(60 * 60 * 1000);
  });

  it('que cruzan la medianoche y el fin de mes aparecen en ambos días', async () => {
    await create(timed('2026-01-31T23:00:00-06:00', '2026-02-01T01:00:00-06:00'));
    expect(await titles('2026-01-31T00:00:00-06:00', '2026-02-01T00:00:00-06:00')).toHaveLength(1);
    expect(await titles('2026-02-01T00:00:00-06:00', '2026-02-02T00:00:00-06:00')).toHaveLength(1);
    expect(await titles('2026-02-02T00:00:00-06:00', '2026-02-03T00:00:00-06:00')).toHaveLength(0);
  });

  it('no aparecen si solo tocan el borde del rango', async () => {
    await create(timed('2026-01-10T09:00:00-06:00', '2026-01-10T10:00:00-06:00'));
    expect(await titles('2026-01-10T10:00:00-06:00', '2026-01-10T11:00:00-06:00')).toEqual([]);
    expect(await titles('2026-01-10T08:00:00-06:00', '2026-01-10T09:00:00-06:00')).toEqual([]);
  });
});

describe('eventos de todo el día', () => {
  it('conservan sus fechas en cualquier zona', async () => {
    const event = await create(allDay('2026-02-28', '2026-03-01'));
    expect(event).toMatchObject({ allDay: true, startDate: '2026-02-28', endDate: '2026-03-01' });
    expect(event).not.toHaveProperty('startsAt');
    for (const timezone of ['Pacific/Kiritimati', 'Pacific/Pago_Pago']) {
      await client.request('PATCH', '/auth/me', { timezone });
      expect((await client.request('GET', `/events/${event.id}`)).json().event).toEqual(event);
    }
  });

  it('usan el final exclusivo y los días en la zona del usuario', async () => {
    await create(allDay('2026-02-27', '2026-03-01'));
    // Días en El Salvador, pedidos en UTC.
    const day = (date: string, next: string) => titles(`${date}T06:00:00Z`, `${next}T06:00:00Z`);
    expect(await day('2026-02-26', '2026-02-27')).toEqual([]);
    expect(await day('2026-02-27', '2026-02-28')).toHaveLength(1);
    expect(await day('2026-02-28', '2026-03-01')).toHaveLength(1);
    expect(await day('2026-03-01', '2026-03-02')).toEqual([]);
  });
});

describe('edición', () => {
  it('cambia solo lo enviado', async () => {
    const event = await create(timed('2026-01-10T09:00:00-06:00', '2026-01-10T10:00:00-06:00', { location: 'Casa' }));
    const response = await client.request('PATCH', `/events/${event.id}`, { title: 'Nuevo' });
    expect(response.json().event).toEqual({ ...event, title: 'Nuevo' });
  });

  it('convierte entre evento con hora y de todo el día', async () => {
    const event = await create(timed('2026-01-10T09:00:00-06:00', '2026-01-10T10:00:00-06:00'));
    const path = `/events/${event.id}`;
    const toAllDay = await client.request('PATCH', path, {
      allDay: true,
      startDate: '2026-01-10',
      endDate: '2026-01-11',
    });
    expect(toAllDay.json().event).toMatchObject({ allDay: true, startDate: '2026-01-10', title: 'Con hora' });
    const { startsAt, endsAt } = event;
    const toTimed = await client.request('PATCH', path, { allDay: false, startsAt, endsAt });
    expect(toTimed.json().event).toEqual(event);
  });

  it.each([
    [{ startsAt: '2026-01-10T11:00:00-06:00' }, 'endsAt'],
    [{ allDay: true }, 'startDate'],
    [{ startDate: '2026-01-10' }, ''],
    [{}, ''],
  ])('rechaza un resultado incoherente: %j', async (changes, path) => {
    const event = await create(timed('2026-01-10T09:00:00-06:00', '2026-01-10T10:00:00-06:00'));
    const response = await client.request('PATCH', `/events/${event.id}`, changes);
    expect(response.statusCode).toBe(400);
    expect(response.json().error).toMatchObject({ code: 'VALIDATION_ERROR' });
    expect(response.json().error.details[0].path).toBe(path);
    expect((await client.request('GET', `/events/${event.id}`)).json().event).toEqual(event);
  });
});

describe('validación', () => {
  it.each([
    ['sin offset', () => timed('2026-01-10T09:00:00', '2026-01-10T10:00:00-06:00')],
    ['fin anterior al inicio', () => timed('2026-01-10T09:00:00-06:00', '2026-01-10T08:00:00-06:00')],
    ['zona inexistente', () => timed('2026-01-10T09:00:00Z', '2026-01-10T10:00:00Z', { timezone: 'Marte/Base' })],
    ['mezcla de tipos', () => timed('2026-01-10T09:00:00Z', '2026-01-10T10:00:00Z', { startDate: '2026-01-10' })],
    ['fecha inexistente', () => allDay('2026-02-30', '2026-03-02')],
    ['final igual al inicio', () => allDay('2026-02-01', '2026-02-01')],
    ['año fuera de rango', () => allDay('0001-01-01', '0001-01-02')],
    ['título vacío', () => allDay('2026-02-01', '2026-02-02', { title: '   ' })],
  ])('rechaza %s', async (_name, payload) => {
    const response = await client.request('POST', '/events', payload());
    expect(response.statusCode).toBe(400);
    expect(response.json().error.details).not.toHaveLength(0);
  });

  it('exige un rango de hasta 1 año', async () => {
    const from = '2026-01-01T00:00:00-06:00';
    expect((await list(from, '2027-01-01T00:00:00-06:00')).statusCode).toBe(200);
    expect((await list(from, '2027-01-01T00:00:01-06:00')).statusCode).toBe(400);
    expect((await list(from, from)).statusCode).toBe(400);
    expect((await client.request('GET', '/events')).statusCode).toBe(400);
  });
});

describe('listado', () => {
  const RANGE = ['2026-01-01T00:00:00-06:00', '2026-02-01T00:00:00-06:00'] as const;

  it('ordena por inicio, con los de todo el día primero', async () => {
    await create(timed('2026-01-10T09:00:00-06:00', '2026-01-10T10:00:00-06:00', { title: 'B' }));
    await create(timed('2026-01-10T00:00:00-06:00', '2026-01-10T01:00:00-06:00', { title: 'A' }));
    await create(allDay('2026-01-10', '2026-01-11', { title: 'Z' }));
    expect(await titles(...RANGE)).toEqual(['Z', 'A', 'B']);
  });

  it('filtra por calendario', async () => {
    const other = (await client.request('POST', '/calendars', { name: 'Otro', color: '#00ff00' })).json().calendar;
    await create(allDay('2026-01-10', '2026-01-11', { title: 'Personal' }));
    await create(allDay('2026-01-11', '2026-01-12', { title: 'Otro', calendarId: other.id }));
    expect(await titles(...RANGE, { calendarIds: other.id })).toEqual(['Otro']);
    expect(await titles(...RANGE, { calendarIds: `${client.calendarId},${other.id}` })).toEqual(['Personal', 'Otro']);
    expect((await list(...RANGE, { calendarIds: 'no-es-uuid' })).statusCode).toBe(400);
  });

  it('busca sin distinguir mayúsculas ni tildes, y trata los comodines como texto', async () => {
    await create(allDay('2026-01-10', '2026-01-11', { title: 'Reunión' }));
    await create(allDay('2026-01-11', '2026-01-12', { title: 'Cena', location: 'Café Ñandú' }));
    await create(allDay('2026-01-12', '2026-01-13', { title: 'Oferta', description: 'al 100%' }));
    expect(await titles(...RANGE, { q: 'REUNION' })).toEqual(['Reunión']);
    expect(await titles(...RANGE, { q: 'cafe ñandu' })).toEqual(['Cena']);
    expect(await titles(...RANGE, { q: '%' })).toEqual(['Oferta']);
    expect(await titles(...RANGE, { q: '_' })).toEqual([]);
  });
});

describe('eliminación y aislamiento', () => {
  it('aplica borrado lógico', async () => {
    const event = await create(allDay('2026-01-10', '2026-01-11'));
    expect((await client.request('DELETE', `/events/${event.id}`)).statusCode).toBe(204);
    expect((await client.request('DELETE', `/events/${event.id}`)).statusCode).toBe(404);
    expect(await titles('2026-01-01T00:00:00Z', '2026-02-01T00:00:00Z')).toEqual([]);
    const [row] = await db.select().from(events).where(eq(events.id, event.id));
    expect(row?.deletedAt).toBeInstanceOf(Date);
  });

  it('no permite ver ni cambiar eventos ajenos, ni usar calendarios ajenos', async () => {
    const other = await createClient(app);
    const event = await create(allDay('2026-01-10', '2026-01-11'));
    const path = `/events/${event.id}`;
    for (const response of [
      await other.request('GET', path),
      await other.request('PATCH', path, { title: 'Ajeno' }),
      await other.request('DELETE', path),
    ]) {
      expect(response.statusCode).toBe(404);
      expect(response.json().error.code).toBe('EVENT_NOT_FOUND');
    }
    const range = ['2026-01-01T00:00:00Z', '2026-02-01T00:00:00Z'] as const;
    expect(await titles(...range, { calendarIds: client.calendarId }, other)).toEqual([]);

    for (const response of [
      await client.request('POST', '/events', allDay('2026-01-10', '2026-01-11', { calendarId: other.calendarId })),
      await client.request('PATCH', path, { calendarId: other.calendarId }),
    ]) {
      expect(response.statusCode).toBe(404);
      expect(response.json().error.code).toBe('CALENDAR_NOT_FOUND');
    }
    expect((await client.request('GET', path)).json().event).toEqual(event);
  });
});
