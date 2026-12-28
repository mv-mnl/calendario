import type { CalendarEvent } from '@calendario/api-client';
import { Temporal } from 'temporal-polyfill';
import { describe, expect, it } from 'vitest';
import { formatWhen, searchPeriod, splitByNow } from '../src/search/period';

const SV = 'America/El_Salvador';
const now = Temporal.Instant.from('2026-08-31T12:00:00-06:00');
const base = { id: '1', calendarId: '2', title: '', description: '', location: '', rrule: null, occurrenceStart: null };
const day = (startDate: string, endDate: string): CalendarEvent => ({ ...base, allDay: true, startDate, endDate });

describe('searchPeriod', () => {
  it('cubre 6 meses a cada lado sin pasar de 1 año, también a fin de mes', () => {
    expect(searchPeriod(0, SV, now)).toMatchObject({
      from: '2026-02-28T00:00:00-06:00',
      to: '2027-02-28T00:00:00-06:00',
    });
  });

  it('los periodos vecinos no dejan días sin cubrir', () => {
    expect(searchPeriod(1, SV, now).from <= searchPeriod(0, SV, now).to).toBe(true);
    expect(searchPeriod(-1, SV, now).to >= searchPeriod(0, SV, now).from).toBe(true);
  });
});

describe('resultados', () => {
  it('un evento que termina hoy sigue siendo próximo; los anteriores van del más reciente al más antiguo', () => {
    const [old, recent, today] = [
      day('2026-08-01', '2026-08-02'),
      day('2026-08-30', '2026-08-31'),
      day('2026-08-31', '2026-09-01'),
    ];
    expect(splitByNow([old, recent, today], SV, now)).toEqual({ upcoming: [today], past: [recent, old] });
  });

  it('la fecha de un evento de todo el día no depende de la zona', () => {
    expect(formatWhen(day('2026-08-01', '2026-08-02'), SV)).toContain('1 ago 2026');
  });
});
