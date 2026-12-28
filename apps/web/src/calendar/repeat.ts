import { Temporal } from 'temporal-polyfill';

export const WEEKDAYS = [
  { code: 'MO', short: 'L', name: 'lunes' },
  { code: 'TU', short: 'M', name: 'martes' },
  { code: 'WE', short: 'X', name: 'miércoles' },
  { code: 'TH', short: 'J', name: 'jueves' },
  { code: 'FR', short: 'V', name: 'viernes' },
  { code: 'SA', short: 'S', name: 'sábado' },
  { code: 'SU', short: 'D', name: 'domingo' },
] as const;

type Frequency = 'DAILY' | 'WEEKLY' | 'MONTHLY' | 'YEARLY';
export type MonthlyMode = 'date' | 'lastDay' | 'nthWeekday' | 'lastWeekday';

/** Repetición tal como se edita en el formulario. Los días concretos dependen de la fecha de inicio. */
export interface Repeat {
  /** CUSTOM: una regla válida que este formulario no sabe mostrar. Se conserva intacta. */
  frequency: Frequency | 'NONE' | 'CUSTOM';
  interval: string;
  weekdays: string[];
  monthlyMode: MonthlyMode;
  end: 'never' | 'until' | 'count';
  until: string;
  count: string;
  customRule: string;
}

const ORDINALS = ['primer', 'segundo', 'tercer', 'cuarto', 'quinto'];

function weekdayOf(date: Temporal.PlainDate) {
  const weekday = WEEKDAYS[date.dayOfWeek - 1];
  if (!weekday) throw new RangeError('Día de la semana no válido');
  return weekday;
}

export const weekdayCode = (startDate: string): string => weekdayOf(Temporal.PlainDate.from(startDate)).code;

/** Formas de repetir cada mes que tienen sentido para esa fecha. */
export function monthlyOptions(startDate: string): { mode: MonthlyMode; label: string; rule: string }[] {
  const date = Temporal.PlainDate.from(startDate);
  const { code, name } = weekdayOf(date);
  const nth = Math.ceil(date.day / 7);
  const options: { mode: MonthlyMode; label: string; rule: string }[] = [
    { mode: 'date', label: `El día ${date.day}`, rule: `BYMONTHDAY=${date.day}` },
  ];
  if (date.day === date.daysInMonth) {
    options.push({ mode: 'lastDay', label: 'El último día del mes', rule: 'BYMONTHDAY=-1' });
  }
  if (nth < 5) options.push({ mode: 'nthWeekday', label: `El ${ORDINALS[nth - 1]} ${name}`, rule: `BYDAY=${nth}${code}` });
  if (date.day > date.daysInMonth - 7) {
    options.push({ mode: 'lastWeekday', label: `El último ${name}`, rule: `BYDAY=-1${code}` });
  }
  return options;
}

export function noRepeat(startDate: string): Repeat {
  return {
    frequency: 'NONE',
    interval: '1',
    weekdays: [weekdayCode(startDate)],
    monthlyMode: 'date',
    end: 'never',
    until: Temporal.PlainDate.from(startDate).add({ months: 1 }).toString(),
    count: '10',
    customRule: '',
  };
}

function parseUntil(until: string, timezone: string): string {
  const [, year, month, day, time] = /^(\d{4})(\d{2})(\d{2})(?:T(\d{6})Z)?$/.exec(until) ?? [];
  const date = `${year}-${month}-${day}`;
  if (!time) return date;
  const clock = `${time.slice(0, 2)}:${time.slice(2, 4)}:${time.slice(4)}`;
  return Temporal.Instant.from(`${date}T${clock}Z`).toZonedDateTimeISO(timezone).toPlainDate().toString();
}

/** Lee la regla de la API. Lo que el formulario no representa exactamente queda como CUSTOM. */
export function parseRepeat(rrule: string | null, startDate: string, timezone: string): Repeat {
  const base = noRepeat(startDate);
  if (rrule === null) return base;
  const custom: Repeat = { ...base, frequency: 'CUSTOM', customRule: rrule };

  const { FREQ, INTERVAL, COUNT, UNTIL, WKST: _wkst, ...conditions } = Object.fromEntries(
    rrule.split(';').map((part) => part.split('=') as [string, string]),
  );
  const repeat: Repeat = {
    ...base,
    frequency: FREQ as Frequency,
    interval: INTERVAL ?? '1',
    ...(COUNT && { end: 'count', count: COUNT }),
    ...(UNTIL && { end: 'until', until: parseUntil(UNTIL, timezone) }),
  };
  const text = Object.entries(conditions)
    .map((entry) => entry.join('='))
    .join(';');

  switch (repeat.frequency) {
    case 'DAILY':
      return text === '' ? repeat : custom;
    case 'WEEKLY':
      if (text === '') return repeat;
      return /^BYDAY=[A-Z,]+$/.test(text) ? { ...repeat, weekdays: text.slice(6).split(',') } : custom;
    case 'MONTHLY': {
      if (text === '') return repeat;
      const option = monthlyOptions(startDate).find(({ rule }) => rule === text);
      return option ? { ...repeat, monthlyMode: option.mode } : custom;
    }
    case 'YEARLY':
      return text === '' || text === yearlyRule(startDate) ? repeat : custom;
    default:
      return custom;
  }
}

function yearlyRule(startDate: string): string {
  const { month, day } = Temporal.PlainDate.from(startDate);
  return `BYMONTH=${month};BYMONTHDAY=${day}`;
}

/** El modo mensual elegido, o "el día N" si ya no aplica a la nueva fecha. */
export function monthlyOption(repeat: Repeat, startDate: string) {
  const options = monthlyOptions(startDate);
  return options.find(({ mode }) => mode === repeat.monthlyMode) ?? options[0];
}

/** El día en que empieza el evento siempre forma parte de la repetición. */
export function selectedWeekdays(repeat: Repeat, startDate: string): string[] {
  const start = weekdayCode(startDate);
  return WEEKDAYS.map(({ code }) => code).filter((code) => code === start || repeat.weekdays.includes(code));
}

export function buildRule(repeat: Repeat, startDate: string): string | null {
  const { frequency, interval, end, until, count } = repeat;
  if (frequency === 'NONE') return null;
  if (frequency === 'CUSTOM') return repeat.customRule;
  const parts = [`FREQ=${frequency}`];
  if (interval !== '1') parts.push(`INTERVAL=${interval}`);
  if (frequency === 'WEEKLY') parts.push(`BYDAY=${selectedWeekdays(repeat, startDate).join(',')}`);
  if (frequency === 'MONTHLY') parts.push(monthlyOption(repeat, startDate)?.rule ?? '');
  if (frequency === 'YEARLY') parts.push(yearlyRule(startDate));
  // La API completa el final del día en la zona del evento.
  if (end === 'until') parts.push(`UNTIL=${until.replaceAll('-', '')}`);
  if (end === 'count') parts.push(`COUNT=${count}`);
  return parts.join(';');
}

/** Al mover el inicio, los días elegidos se mueven igual, como hace la API con la serie. */
export function shiftWeekdays(repeat: Repeat, from: string, to: string): Repeat {
  if (!from || !to) return repeat;
  const days = Temporal.PlainDate.from(from).until(to).days;
  const codes = WEEKDAYS.map(({ code }) => code as string);
  const weekdays = repeat.weekdays.map((code) => codes.at((codes.indexOf(code) + days) % 7) ?? code);
  return { ...repeat, weekdays };
}
