import { Temporal } from 'temporal-polyfill';
import { describe, expect, it } from 'vitest';
import {
  allDayTimes,
  dragChanges,
  eventTimes,
  isEndAfterStart,
  morningOf,
  moveStart,
  nextHour,
  timedTimes,
  toTiming,
} from '../src/calendar/event-times';

const SV = 'America/El_Salvador';
const base = { id: '1', calendarId: '2', title: '', description: '', location: '', rrule: null, occurrenceStart: null };

describe('todo el día', () => {
  it('muestra el último día incluido y envía el final exclusivo, también a fin de mes', () => {
    const event = { ...base, allDay: true as const, startDate: '2026-02-27', endDate: '2026-03-01' };
    const times = eventTimes(event, SV);
    expect(times).toMatchObject({ startDate: '2026-02-27', endDate: '2026-02-28' });
    expect(toTiming(times)).toEqual({ allDay: true, startDate: '2026-02-27', endDate: '2026-03-01' });
  });

  it('acepta un solo día, pero no un final anterior', () => {
    const oneDay = allDayTimes('2026-02-28', '2026-03-01', SV);
    expect(isEndAfterStart(oneDay)).toBe(true);
    expect(isEndAfterStart({ ...oneDay, endDate: '2026-02-27' })).toBe(false);
  });
});

describe('con hora', () => {
  it('usa la zona del evento, no la del usuario', () => {
    const event = {
      ...base,
      allDay: false as const,
      startsAt: '2026-07-01T23:30:00+02:00',
      endsAt: '2026-07-02T00:30:00+02:00',
      timezone: 'Europe/Madrid',
    };
    const times = eventTimes(event, SV);
    expect(times).toMatchObject({ startDate: '2026-07-01', startTime: '23:30', endDate: '2026-07-02', endTime: '00:30' });
    expect(toTiming(times)).toEqual({
      allDay: false as const,
      startsAt: event.startsAt,
      endsAt: event.endsAt,
      timezone: 'Europe/Madrid',
    });
  });

  it('calcula el offset de cada extremo al cambiar el horario de verano', () => {
    const times = { ...morningOf('2026-03-29', 'Europe/Madrid'), startTime: '01:30', endTime: '03:30' };
    expect(toTiming(times)).toMatchObject({
      startsAt: '2026-03-29T01:30:00+01:00',
      endsAt: '2026-03-29T03:30:00+02:00',
    });
  });

  it('avanza una hora local que no existe', () => {
    const times = { ...morningOf('2026-03-29', 'Europe/Madrid'), startTime: '02:30' };
    expect(toTiming(times)).toMatchObject({ startsAt: '2026-03-29T03:30:00+02:00' });
  });

  it('propone la próxima hora en punto, aunque cruce la medianoche', () => {
    const now = Temporal.Instant.from('2026-12-31T22:15:00-06:00');
    expect(nextHour(SV, now)).toMatchObject({
      startDate: '2026-12-31',
      startTime: '23:00',
      endDate: '2027-01-01',
      endTime: '00:00',
    });
  });
});

describe('moveStart', () => {
  const times = timedTimes('2026-01-31T22:00:00-06:00', '2026-01-31T23:30:00-06:00', SV);

  it('conserva la duración', () => {
    expect(moveStart(times, '2026-01-31', '23:00')).toMatchObject({ endDate: '2026-02-01', endTime: '00:30' });
  });

  it('no toca el final mientras un campo está vacío', () => {
    expect(moveStart(times, '', '22:00')).toMatchObject({ startDate: '', endDate: '2026-01-31', endTime: '23:30' });
  });
});

describe('dragChanges', () => {
  it('conserva las fechas del arrastre', () => {
    const moved = { allDay: false, startStr: '2026-01-10T09:00:00-06:00', endStr: '2026-01-10T10:30:00-06:00' };
    expect(dragChanges(moved)).toEqual({ allDay: false, startsAt: moved.startStr, endsAt: moved.endStr });
  });

  it('da una duración al cambiar entre todo el día y con hora', () => {
    expect(dragChanges({ allDay: true, startStr: '2026-01-31', endStr: '' })).toEqual({
      allDay: true,
      startDate: '2026-01-31',
      endDate: '2026-02-01',
    });
    expect(dragChanges({ allDay: false, startStr: '2026-01-10T09:00:00-06:00', endStr: '' })).toEqual({
      allDay: false as const,
      startsAt: '2026-01-10T09:00:00-06:00',
      endsAt: '2026-01-10T16:00:00Z',
    });
  });
});
