import type { FastifyInstance } from 'fastify';
import { eq } from 'drizzle-orm';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { Db } from '../src/db/client.js';
import { eventExceptions } from '../src/db/schema.js';
import { createClient, createTestApp, type Client } from './helpers.js';

interface Listed {
  id: string;
  title: string;
  allDay: boolean;
  startsAt: string;
  endsAt: string;
  startDate: string;
  endDate: string;
  occurrenceStart: string;
  rrule: string | null;
}

let app: FastifyInstance;
let db: Db;
let client: Client;

beforeEach(async () => {
  ({ app, db } = await createTestApp());
  client = await createClient(app);
});
afterEach(() => app.close());

const post = (payload: object) =>
  client.request('POST', '/events', { calendarId: client.calendarId, title: 'Serie', ...payload });

async function create(payload: object): Promise<Listed> {
  const response = await post(payload);
  expect(response.json()).toHaveProperty('event');
  return response.json().event;
}

/** Cada lunes de 9:00 a 10:00 en El Salvador, desde el 5 de enero de 2026. */
const mondays = (rrule = 'FREQ=WEEKLY;BYDAY=MO', extra: object = {}) =>
  create({
    allDay: false,
    startsAt: '2026-01-05T09:00:00-06:00',
    endsAt: '2026-01-05T10:00:00-06:00',
    rrule,
    ...extra,
  });
const daily = (startDate: string, endDate: string, rrule: string) =>
  create({ allDay: true, startDate, endDate, rrule });

async function list(from = '2026-01-01', to = '2026-02-01', extra: Record<string, string> = {}): Promise<Listed[]> {
  const query = new URLSearchParams({ from: `${from}T00:00:00-06:00`, to: `${to}T00:00:00-06:00`, ...extra });
  const response = await client.request('GET', `/events?${query}`);
  expect(response.statusCode).toBe(200);
  return response.json().events;
}

const starts = (events: Listed[]) => events.map((event) => (event.allDay ? event.startDate : event.startsAt.slice(0, 16)));

function change(method: 'PATCH' | 'DELETE', id: string, query: Record<string, string>, payload?: object) {
  return client.request(method, `/events/${id}?${new URLSearchParams(query)}`, payload);
}

/** Inicio original del lunes indicado. */
const monday = (day: string) => `2026-01-${day}T09:00:00-06:00`;

describe('expansión', () => {
  it('devuelve cada ocurrencia con el id de la serie y su inicio original', async () => {
    const event = await mondays();
    expect(event).toMatchObject({ rrule: 'FREQ=WEEKLY;BYDAY=MO', occurrenceStart: monday('05') });
    const events = await list();
    expect(starts(events)).toEqual(['2026-01-05T09:00', '2026-01-12T09:00', '2026-01-19T09:00', '2026-01-26T09:00']);
    expect(events[1]).toMatchObject({ id: event.id, startsAt: monday('12'), occurrenceStart: monday('12') });
  });

  it('mantiene la hora local cuando cambia el horario de verano', async () => {
    await create({
      allDay: false,
      startsAt: '2026-03-23T09:00:00+01:00',
      endsAt: '2026-03-23T10:00:00+01:00',
      timezone: 'Europe/Madrid',
      rrule: 'FREQ=WEEKLY;COUNT=2',
    });
    const events = await list('2026-03-01', '2026-04-15');
    expect(events.map(({ startsAt }) => startsAt)).toEqual(['2026-03-23T09:00:00+01:00', '2026-03-30T09:00:00+02:00']);
  });

  it('no pierde la ocurrencia cuando su hora no existe ese día, y se puede editar', async () => {
    const { id } = await create({
      allDay: false,
      startsAt: '2026-03-28T02:30:00+01:00',
      endsAt: '2026-03-28T02:45:00+01:00',
      timezone: 'Europe/Madrid',
      rrule: 'FREQ=DAILY;COUNT=3',
    });
    const events = await list('2026-03-01', '2026-04-15');
    expect(events.map(({ startsAt }) => startsAt)).toEqual([
      '2026-03-28T02:30:00+01:00',
      '2026-03-29T03:30:00+02:00',
      '2026-03-30T02:30:00+02:00',
    ]);
    const occurrenceStart = events[1]?.occurrenceStart ?? '';
    const edited = await change('PATCH', id, { scope: 'this', occurrenceStart }, { title: 'Movida' });
    expect(edited.json().event).toMatchObject({ title: 'Movida', startsAt: '2026-03-29T03:30:00+02:00' });
  });

  it('cruza la medianoche y aparece en los dos días', async () => {
    await create({
      allDay: false,
      startsAt: '2026-01-05T23:00:00-06:00',
      endsAt: '2026-01-06T02:00:00-06:00',
      rrule: 'FREQ=DAILY',
    });
    expect(starts(await list('2026-01-10', '2026-01-11'))).toEqual(['2026-01-09T23:00', '2026-01-10T23:00']);
  });

  it('expande todo el día por fechas, con varios días de duración', async () => {
    await daily('2026-01-30', '2026-02-02', 'FREQ=WEEKLY;COUNT=3');
    expect(starts(await list('2026-02-01', '2026-02-07'))).toEqual(['2026-01-30', '2026-02-06']);
    expect(starts(await list('2026-02-02', '2026-02-06'))).toEqual([]);
  });

  it('a fin de mes, salta los meses sin día 31 o usa el último día', async () => {
    await daily('2026-01-31', '2026-02-01', 'FREQ=MONTHLY;BYMONTHDAY=31');
    expect(starts(await list('2026-01-01', '2026-06-01'))).toEqual(['2026-01-31', '2026-03-31', '2026-05-31']);
    await change('DELETE', (await list())[0]?.id ?? '', { scope: 'all' });
    await daily('2026-01-31', '2026-02-01', 'FREQ=MONTHLY;BYMONTHDAY=-1');
    expect(starts(await list('2026-01-01', '2026-05-01'))).toEqual([
      '2026-01-31',
      '2026-02-28',
      '2026-03-31',
      '2026-04-30',
    ]);
  });

  it('UNTIL con fecha incluye ese día en la zona del evento y se guarda en UTC', async () => {
    const { rrule } = await mondays('FREQ=WEEKLY;BYDAY=MO;UNTIL=20260119');
    expect(rrule).toBe('FREQ=WEEKLY;BYDAY=MO;UNTIL=20260120T055959Z');
    expect(await list()).toHaveLength(3);
  });

  it('UNTIL en UTC anterior a la hora del evento excluye ese día', async () => {
    await mondays('FREQ=WEEKLY;BYDAY=MO;UNTIL=20260119T145959Z');
    expect(await list()).toHaveLength(2);
  });

  it('GET por id devuelve la serie desde su primera ocurrencia', async () => {
    const event = await mondays();
    expect((await client.request('GET', `/events/${event.id}`)).json().event).toEqual(event);
  });
});

describe('validación de la regla', () => {
  it.each([
    'FREQ=HOURLY',
    'BYDAY=MO',
    'FREQ=WEEKLY;BYDAY=XX',
    'FREQ=WEEKLY;BYDAY=2MO',
    'FREQ=WEEKLY;INTERVAL=0',
    'FREQ=WEEKLY;COUNT=2;UNTIL=20260201',
    'FREQ=WEEKLY;UNTIL=20260231',
    'FREQ=WEEKLY;UNTIL=20250101',
    'FREQ=WEEKLY;BYHOUR=9',
    'FREQ=WEEKLY;FREQ=DAILY',
    'FREQ=WEEKLY;BYDAY=TU',
    'FREQ=YEARLY;BYMONTH=2;BYMONTHDAY=30',
    'cualquier cosa',
    '',
  ])('rechaza "%s"', async (rrule) => {
    const response = await post({
      allDay: false,
      startsAt: monday('05'),
      endsAt: '2026-01-05T10:00:00-06:00',
      rrule,
    });
    if (rrule === '') {
      // Vacía equivale a no repetir.
      expect(response.json().event.rrule).toBeNull();
      return;
    }
    expect(response.statusCode).toBe(400);
    expect(response.json().error.details[0].path).toBe('rrule');
  });

  it('exige scope y una ocurrencia que exista', async () => {
    const { id } = await mondays();
    const attempts: [Record<string, string>, number][] = [
      [{}, 400],
      [{ scope: 'this' }, 400],
      [{ scope: 'following' }, 400],
      [{ scope: 'this', occurrenceStart: '2026-01-06T09:00:00-06:00' }, 404],
      [{ scope: 'this', occurrenceStart: '2026-01-12T10:00:00-06:00' }, 404],
      [{ scope: 'this', occurrenceStart: '2026-01-12' }, 404],
    ];
    for (const [query, status] of attempts) {
      expect((await change('PATCH', id, query, { title: 'X' })).statusCode).toBe(status);
      expect((await change('DELETE', id, query)).statusCode).toBe(status);
    }
    expect(await list()).toHaveLength(4);
  });

  it('rechaza this y following en un evento que no se repite', async () => {
    const { id } = await daily('2026-01-05', '2026-01-06', '');
    const query = { scope: 'this', occurrenceStart: '2026-01-05' };
    expect((await change('DELETE', id, query)).statusCode).toBe(400);
    expect(await list()).toHaveLength(1);
  });
});

describe('solo este', () => {
  it('mueve una ocurrencia sin tocar las demás, y se puede volver a editar', async () => {
    const { id } = await mondays();
    const query = { scope: 'this', occurrenceStart: monday('12') };
    const moved = await change('PATCH', id, query, {
      startsAt: '2026-01-14T15:00:00-06:00',
      endsAt: '2026-01-14T16:00:00-06:00',
    });
    expect(moved.json().event).toMatchObject({ occurrenceStart: monday('12'), startsAt: '2026-01-14T15:00:00-06:00' });
    await change('PATCH', id, query, { title: 'Especial' });
    const events = await list();
    expect(starts(events)).toEqual(['2026-01-05T09:00', '2026-01-14T15:00', '2026-01-19T09:00', '2026-01-26T09:00']);
    expect(events.map(({ title }) => title)).toEqual(['Serie', 'Especial', 'Serie', 'Serie']);
  });

  it('aparece en el rango al que se movió, aunque sea anterior al inicio de la serie', async () => {
    const { id } = await mondays();
    await change('PATCH', id, { scope: 'this', occurrenceStart: monday('05') }, {
      startsAt: '2025-12-20T09:00:00-06:00',
      endsAt: '2025-12-20T10:00:00-06:00',
    });
    expect(starts(await list('2025-12-15', '2025-12-31'))).toEqual(['2025-12-20T09:00']);
    expect(await list('2026-01-01', '2026-01-10')).toEqual([]);
  });

  it('puede pasar a todo el día', async () => {
    const { id } = await mondays();
    await change('PATCH', id, { scope: 'this', occurrenceStart: monday('12') }, {
      allDay: true,
      startDate: '2026-01-12',
      endDate: '2026-01-13',
    });
    expect((await list()).map(({ allDay }) => allDay)).toEqual([false, true, false, false]);
  });

  it('al volver a los valores de la serie deja de ser una excepción', async () => {
    const { id } = await mondays();
    const query = { scope: 'this', occurrenceStart: monday('12') };
    await change('PATCH', id, query, { title: 'Otro' });
    await change('PATCH', id, query, { title: 'Serie' });
    expect(await db.select().from(eventExceptions).where(eq(eventExceptions.eventId, id))).toEqual([]);
  });

  it('elimina una sola ocurrencia', async () => {
    const { id } = await mondays();
    const query = { scope: 'this', occurrenceStart: monday('12') };
    expect((await change('DELETE', id, query)).statusCode).toBe(204);
    expect(starts(await list())).toEqual(['2026-01-05T09:00', '2026-01-19T09:00', '2026-01-26T09:00']);
    expect((await change('DELETE', id, query)).statusCode).toBe(404);
  });

  it('no permite cambiar la regla ni el calendario', async () => {
    const { id } = await mondays();
    const other = (await client.request('POST', '/calendars', { name: 'Otro', color: '#00ff00' })).json().calendar;
    const query = { scope: 'this', occurrenceStart: monday('12') };
    expect((await change('PATCH', id, query, { rrule: 'FREQ=DAILY' })).statusCode).toBe(400);
    expect((await change('PATCH', id, query, { calendarId: other.id })).statusCode).toBe(400);
  });
});

describe('este y los siguientes', () => {
  it('divide la serie, y con COUNT conserva el total', async () => {
    const { id } = await mondays('FREQ=WEEKLY;BYDAY=MO;COUNT=5');
    const response = await change('PATCH', id, { scope: 'following', occurrenceStart: monday('19') }, {
      title: 'Nueva',
      startsAt: '2026-01-19T11:00:00-06:00',
      endsAt: '2026-01-19T12:00:00-06:00',
    });
    const { event } = response.json();
    expect(event.id).not.toBe(id);
    expect(event.rrule).toBe('FREQ=WEEKLY;BYDAY=MO;COUNT=3');
    const events = await list('2026-01-01', '2026-06-01');
    expect(starts(events)).toEqual([
      '2026-01-05T09:00',
      '2026-01-12T09:00',
      '2026-01-19T11:00',
      '2026-01-26T11:00',
      '2026-02-02T11:00',
    ]);
    expect(events.map(({ title }) => title)).toEqual(['Serie', 'Serie', 'Nueva', 'Nueva', 'Nueva']);
  });

  it('las excepciones posteriores pasan a la serie nueva', async () => {
    const { id } = await mondays();
    await change('PATCH', id, { scope: 'this', occurrenceStart: monday('05') }, { title: 'Antes' });
    await change('PATCH', id, { scope: 'this', occurrenceStart: monday('26') }, { title: 'Después' });
    await change('PATCH', id, { scope: 'following', occurrenceStart: monday('19') }, { location: 'Sala 2' });
    const events = await list();
    expect(events.map(({ title }) => title)).toEqual(['Antes', 'Serie', 'Serie', 'Después']);
    expect(events[3]).toMatchObject({ id: events[2]?.id, location: 'Sala 2' });
    expect(events[3]?.id).not.toBe(id);
  });

  it('desde la primera ocurrencia equivale a todos', async () => {
    const { id } = await mondays();
    const query = { scope: 'following', occurrenceStart: monday('05') };
    expect((await change('PATCH', id, query, { title: 'Todos' })).json().event.id).toBe(id);
    expect((await change('DELETE', id, query)).statusCode).toBe(204);
    expect(await list()).toEqual([]);
  });

  it('al eliminar conserva las anteriores', async () => {
    const { id } = await daily('2026-01-05', '2026-01-06', 'FREQ=DAILY');
    await change('DELETE', id, { scope: 'following', occurrenceStart: '2026-01-08' });
    expect(starts(await list())).toEqual(['2026-01-05', '2026-01-06', '2026-01-07']);
  });
});

describe('todos', () => {
  it('desplaza la serie completa a partir de la ocurrencia editada, y adapta los días', async () => {
    const { id } = await mondays('FREQ=WEEKLY;BYDAY=MO,WE;UNTIL=20260121');
    const response = await change('PATCH', id, { scope: 'all', occurrenceStart: monday('12') }, {
      startsAt: '2026-01-13T11:00:00-06:00',
      endsAt: '2026-01-13T11:30:00-06:00',
    });
    expect(response.json().event).toMatchObject({
      id,
      startsAt: '2026-01-06T11:00:00-06:00',
      rrule: 'FREQ=WEEKLY;BYDAY=TU,TH;UNTIL=20260123T055959Z',
    });
    expect(starts(await list())).toEqual([
      '2026-01-06T11:00',
      '2026-01-08T11:00',
      '2026-01-13T11:00',
      '2026-01-15T11:00',
      '2026-01-20T11:00',
      '2026-01-22T11:00',
    ]);
  });

  it('adapta reglas mensuales por fecha y por día de la semana', async () => {
    const byDate = await daily('2026-01-15', '2026-01-16', 'FREQ=MONTHLY;BYMONTHDAY=15');
    const byWeekday = await daily('2026-01-13', '2026-01-14', 'FREQ=MONTHLY;BYDAY=2TU');
    const query = { scope: 'all' };
    const first = await change('PATCH', byDate.id, query, { startDate: '2026-01-20', endDate: '2026-01-21' });
    const second = await change('PATCH', byWeekday.id, query, { startDate: '2026-01-21', endDate: '2026-01-22' });
    expect(first.json().event.rrule).toBe('FREQ=MONTHLY;BYMONTHDAY=20');
    expect(second.json().event.rrule).toBe('FREQ=MONTHLY;BYDAY=3WE');
  });

  it('conserva las excepciones si sus ocurrencias siguen existiendo', async () => {
    const { id } = await mondays();
    await change('PATCH', id, { scope: 'this', occurrenceStart: monday('12') }, { title: 'Especial' });
    await change('DELETE', id, { scope: 'this', occurrenceStart: monday('19') });
    const response = await change('PATCH', id, { scope: 'all' }, { title: 'General', rrule: 'FREQ=WEEKLY;BYDAY=MO,TU' });
    expect(response.statusCode).toBe(200);
    expect((await list('2026-01-05', '2026-01-22')).map(({ title }) => title)).toEqual([
      'General',
      'General',
      'Especial',
      'General',
      'General',
    ]);
  });

  it('avisa antes de descartar excepciones y no cambia nada hasta confirmarlo', async () => {
    const { id } = await mondays();
    await change('PATCH', id, { scope: 'this', occurrenceStart: monday('12') }, { title: 'Especial' });
    await change('DELETE', id, { scope: 'this', occurrenceStart: monday('19') });
    const before = await list();
    const times = { startsAt: '2026-01-05T08:00:00-06:00', endsAt: '2026-01-05T09:00:00-06:00' };
    const refused = await change('PATCH', id, { scope: 'all' }, times);
    expect(refused.statusCode).toBe(409);
    expect(refused.json().error).toMatchObject({ code: 'EXCEPTIONS_WOULD_BE_LOST' });
    expect(refused.json().error.message).toContain('2 ocurrencias');
    expect(await list()).toEqual(before);

    const accepted = await change('PATCH', id, { scope: 'all', discardExceptions: 'true' }, times);
    expect(accepted.statusCode).toBe(200);
    const events = await list();
    expect(events.map(({ title }) => title)).toEqual(['Serie', 'Serie', 'Serie', 'Serie']);
    expect(await db.select().from(eventExceptions).where(eq(eventExceptions.eventId, id))).toEqual([]);
  });

  it('desde una ocurrencia modificada, aplica el cambio también a ella y no arrastra la serie a su fecha', async () => {
    const { id } = await mondays();
    const query = { scope: 'this', occurrenceStart: monday('12') };
    await change('PATCH', id, query, {
      title: 'Especial',
      startsAt: '2026-01-14T09:00:00-06:00',
      endsAt: '2026-01-14T10:00:00-06:00',
    });
    await change('PATCH', id, { scope: 'all', occurrenceStart: monday('12') }, { title: 'General' });
    expect((await list()).map(({ title }) => title)).toEqual(['General', 'General', 'General', 'General']);

    const response = await change('PATCH', id, { scope: 'all', occurrenceStart: monday('12') }, {
      startsAt: '2026-01-14T11:00:00-06:00',
      endsAt: '2026-01-14T12:00:00-06:00',
    });
    expect(response.json().event).toMatchObject({ startsAt: '2026-01-05T11:00:00-06:00', rrule: 'FREQ=WEEKLY;BYDAY=MO' });
  });

  it('con una regla nueva, empieza en la primera fecha que la cumple', async () => {
    const { id } = await mondays();
    const response = await change('PATCH', id, { scope: 'all', occurrenceStart: monday('19') }, {
      rrule: 'FREQ=MONTHLY;BYMONTHDAY=19',
    });
    expect(response.json().event.startsAt).toBe(monday('19'));
  });

  it('empieza y deja de repetirse', async () => {
    const { id } = await daily('2026-01-05', '2026-01-06', '');
    await client.request('PATCH', `/events/${id}`, { rrule: 'FREQ=DAILY;COUNT=3' });
    expect(await list()).toHaveLength(3);
    const response = await change('PATCH', id, { scope: 'all' }, { rrule: null });
    expect(response.json().event).toMatchObject({ rrule: null, occurrenceStart: null });
    expect(starts(await list())).toEqual(['2026-01-05']);
  });

  it('convierte la serie a todo el día y conserva el último día', async () => {
    const { id } = await mondays('FREQ=WEEKLY;BYDAY=MO;UNTIL=20260119');
    const response = await change('PATCH', id, { scope: 'all', occurrenceStart: monday('12') }, {
      allDay: true,
      startDate: '2026-01-12',
      endDate: '2026-01-13',
    });
    expect(response.json().event.rrule).toBe('FREQ=WEEKLY;BYDAY=MO;UNTIL=20260119');
    expect(starts(await list())).toEqual(['2026-01-05', '2026-01-12', '2026-01-19']);
  });

  it('elimina la serie completa', async () => {
    const { id } = await mondays();
    expect((await change('DELETE', id, { scope: 'all', occurrenceStart: monday('12') })).statusCode).toBe(204);
    expect(await list()).toEqual([]);
  });
});

describe('búsqueda', () => {
  it('distingue el texto de la serie y el de cada ocurrencia', async () => {
    const { id } = await mondays();
    await change('PATCH', id, { scope: 'this', occurrenceStart: monday('12') }, { title: 'Revisión' });
    expect(starts(await list('2026-01-01', '2026-02-01', { q: 'revision' }))).toEqual(['2026-01-12T09:00']);
    expect(await list('2026-01-01', '2026-02-01', { q: 'serie' })).toHaveLength(3);
  });
});
