import { describe, expect, it } from 'vitest';
import { buildRule, monthlyOptions, noRepeat, parseRepeat, shiftWeekdays } from '../src/calendar/repeat';

const SV = 'America/El_Salvador';
const MONDAY = '2026-01-05';

describe('parseRepeat y buildRule', () => {
  it.each([
    [MONDAY, 'FREQ=DAILY;INTERVAL=3'],
    [MONDAY, 'FREQ=WEEKLY;BYDAY=MO,WE,FR;COUNT=12'],
    ['2026-01-15', 'FREQ=MONTHLY;BYMONTHDAY=15'],
    ['2026-01-31', 'FREQ=MONTHLY;BYMONTHDAY=-1'],
    ['2026-01-13', 'FREQ=MONTHLY;BYDAY=2TU'],
    ['2026-01-27', 'FREQ=MONTHLY;BYDAY=-1TU'],
    ['2026-02-28', 'FREQ=YEARLY;BYMONTH=2;BYMONTHDAY=28;UNTIL=20300228'],
  ])('desde %s conserva %s', (startDate, rule) => {
    expect(buildRule(parseRepeat(rule, startDate, SV), startDate)).toBe(rule);
  });

  it('conserva intacta una regla que el formulario no sabe mostrar', () => {
    const rule = 'FREQ=MONTHLY;BYDAY=MO,TU;BYSETPOS=1';
    const repeat = parseRepeat(rule, MONDAY, SV);
    expect(repeat.frequency).toBe('CUSTOM');
    expect(buildRule(repeat, MONDAY)).toBe(rule);
  });

  it('muestra UNTIL como el último día en la zona del evento', () => {
    expect(parseRepeat('FREQ=DAILY;UNTIL=20260120T055959Z', MONDAY, SV)).toMatchObject({
      end: 'until',
      until: '2026-01-19',
    });
  });

  it('sin repetición devuelve null', () => {
    expect(buildRule(parseRepeat(null, MONDAY, SV), MONDAY)).toBeNull();
  });
});

describe('dependencia de la fecha de inicio', () => {
  it('ofrece solo las opciones mensuales que aplican', () => {
    const labels = (date: string) => monthlyOptions(date).map(({ label }) => label);
    expect(labels('2026-01-13')).toEqual(['El día 13', 'El segundo martes']);
    expect(labels('2026-01-31')).toEqual(['El día 31', 'El último día del mes', 'El último sábado']);
  });

  it('usa "el día N" si el modo mensual deja de aplicar', () => {
    const repeat = parseRepeat('FREQ=MONTHLY;BYMONTHDAY=-1', '2026-01-31', SV);
    expect(buildRule(repeat, '2026-01-30')).toBe('FREQ=MONTHLY;BYMONTHDAY=30');
  });

  it('mueve los días de la semana con el inicio, también hacia atrás', () => {
    const repeat = { ...noRepeat(MONDAY), frequency: 'WEEKLY' as const, weekdays: ['MO', 'SA'] };
    expect(shiftWeekdays(repeat, MONDAY, '2026-01-07').weekdays).toEqual(['WE', 'MO']);
    expect(shiftWeekdays(repeat, MONDAY, '2026-01-04').weekdays).toEqual(['SU', 'FR']);
  });
});
