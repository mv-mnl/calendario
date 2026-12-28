import { RRuleTemporal } from 'rrule-temporal';
import type { Event } from './schemas.js';

/**
 * Las reglas se expanden solo como fechas (en UTC, sin horas) con rrule-temporal, y
 * después Temporal coloca la hora en la zona del evento. Así "9:00 cada lunes" no se
 * mueve con el horario de verano, y una hora que no existe ese día pasa a la siguiente
 * válida en vez de perder la ocurrencia.
 */

type DistributivePick<T, K extends PropertyKey> = T extends unknown ? Pick<T, Extract<K, keyof T>> : never;
export type Timing = DistributivePick<
  Event,
  'allDay' | 'startsAt' | 'endsAt' | 'timezone' | 'startDate' | 'endDate'
>;

const FREQUENCIES = ['DAILY', 'WEEKLY', 'MONTHLY', 'YEARLY'] as const;
const WEEKDAYS = ['MO', 'TU', 'WE', 'TH', 'FR', 'SA', 'SU'] as const;
type Weekday = (typeof WEEKDAYS)[number];

const MAX_COUNT = 1000;
const MAX_INTERVAL = 999;
const MAX_DURATION_DAYS = 366;

export interface Rule {
  freq: (typeof FREQUENCIES)[number];
  interval: number;
  count?: number;
  /** Último día incluido, en la zona del evento. */
  until?: string;
  byDay?: string[];
  byMonthDay?: number[];
  byMonth?: number[];
  bySetPos?: number[];
  wkst?: Weekday;
}

export interface Series {
  /** Primera ocurrencia. */
  timing: Timing;
  rule: Rule;
}

/** Regla rechazada, con un mensaje para el usuario. */
export class RuleError extends Error {}

const plainDate = (value: string) => Temporal.PlainDate.from(value);

export function addDays(date: string, days: number): string {
  return plainDate(date).add({ days }).toString();
}

export function daysBetween(from: string, to: string): number {
  return plainDate(from).until(plainDate(to), { largestUnit: 'day' }).days;
}

/** Fecha local en que empieza, en la zona del evento. */
export function startDateOf(timing: Timing): string {
  return timing.allDay ? timing.startDate : localStart(timing).toPlainDate().toString();
}

function localStart(timing: Extract<Timing, { allDay: false }>): Temporal.PlainDateTime {
  return Temporal.Instant.from(timing.startsAt).toZonedDateTimeISO(timing.timezone).toPlainDateTime();
}

/** El mismo horario y duración, empezando en otra fecha local. */
export function timingOn(timing: Timing, date: string): Timing {
  if (timing.allDay) {
    return { allDay: true, startDate: date, endDate: addDays(date, daysBetween(timing.startDate, timing.endDate)) };
  }
  const start = plainDate(date)
    .toPlainDateTime(localStart(timing).toPlainTime())
    .toZonedDateTime(timing.timezone);
  const end = start.add(Temporal.Instant.from(timing.startsAt).until(timing.endsAt));
  return {
    allDay: false,
    startsAt: start.toString({ timeZoneName: 'never' }),
    endsAt: end.toString({ timeZoneName: 'never' }),
    timezone: timing.timezone,
  };
}

/** Identifica una ocurrencia por su inicio, sin depender de cómo se escriba el offset. */
export function occurrenceKey(timing: Timing): string {
  return timing.allDay ? timing.startDate : new Date(timing.startsAt).toISOString();
}

export function sameTiming(a: Timing, b: Timing): boolean {
  if (a.allDay || b.allDay) return a.allDay && b.allDay && a.startDate === b.startDate && a.endDate === b.endDate;
  return (
    Date.parse(a.startsAt) === Date.parse(b.startsAt) &&
    Date.parse(a.endsAt) === Date.parse(b.endsAt) &&
    a.timezone === b.timezone
  );
}

// --- Texto de la regla

function parseInteger(name: string, text: string, min: number, max: number): number {
  const value = Number(text);
  if (!/^[+-]?\d+$/.test(text) || value === 0 || value < min || value > max) {
    throw new RuleError(`${name} tiene un valor no válido: ${text}`);
  }
  return value;
}

function parseList<T>(text: string, parse: (item: string) => T): T[] {
  return text.split(',').map(parse);
}

function parseUntil(text: string, timing: Timing): string {
  const match = /^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})(\d{2})Z)?$/.exec(text);
  const [, year, month, day, hour, minute, second] = match ?? [];
  const date = `${year}-${month}-${day}`;
  try {
    if (!match) throw new RangeError();
    if (hour === undefined) return plainDate(date).toString();
    if (timing.allDay) throw new RangeError();
    const until = Temporal.Instant.from(`${date}T${hour}:${minute}:${second}Z`)
      .toZonedDateTimeISO(timing.timezone)
      .toPlainDateTime();
    // Si termina antes de la hora del evento, ese día ya no tiene ocurrencia.
    const beforeStart = Temporal.PlainTime.compare(until.toPlainTime(), localStart(timing).toPlainTime()) < 0;
    return until.toPlainDate().subtract({ days: beforeStart ? 1 : 0 }).toString();
  } catch (error) {
    if (!(error instanceof RangeError)) throw error;
    throw new RuleError(`UNTIL tiene un valor no válido: ${text}`);
  }
}

export function parseRule(text: string, timing: Timing): Rule {
  const parts = new Map<string, string>();
  for (const part of text.toUpperCase().split(';')) {
    const match = /^([A-Z]+)=(\S+)$/.exec(part);
    if (!match?.[1] || !match[2] || parts.has(match[1])) throw new RuleError('La regla de repetición no es válida.');
    parts.set(match[1], match[2]);
  }

  const freq = FREQUENCIES.find((value) => value === parts.get('FREQ'));
  if (!freq) throw new RuleError('FREQ debe ser DAILY, WEEKLY, MONTHLY o YEARLY.');
  parts.delete('FREQ');
  const rule: Rule = { freq, interval: 1 };

  for (const [name, value] of parts) {
    switch (name) {
      case 'INTERVAL':
        rule.interval = parseInteger(name, value, 1, MAX_INTERVAL);
        break;
      case 'COUNT':
        rule.count = parseInteger(name, value, 1, MAX_COUNT);
        break;
      case 'UNTIL':
        rule.until = parseUntil(value, timing);
        break;
      case 'BYDAY':
        rule.byDay = parseList(value, (item) => {
          const match = /^([+-]?[1-5])?(MO|TU|WE|TH|FR|SA|SU)$/.exec(item);
          const allowsOrdinal = freq === 'MONTHLY' || freq === 'YEARLY';
          if (!match || (match[1] && !allowsOrdinal)) throw new RuleError(`BYDAY tiene un valor no válido: ${item}`);
          return item.replace('+', '');
        });
        break;
      case 'BYMONTHDAY':
        if (freq === 'WEEKLY') throw new RuleError('BYMONTHDAY no se puede usar con FREQ=WEEKLY.');
        rule.byMonthDay = parseList(value, (item) => parseInteger(name, item, -31, 31));
        break;
      case 'BYMONTH':
        rule.byMonth = parseList(value, (item) => parseInteger(name, item, 1, 12));
        break;
      case 'BYSETPOS':
        rule.bySetPos = parseList(value, (item) => parseInteger(name, item, -366, 366));
        break;
      case 'WKST':
        rule.wkst = WEEKDAYS.find((day) => day === value);
        if (!rule.wkst) throw new RuleError(`WKST tiene un valor no válido: ${value}`);
        break;
      default:
        throw new RuleError(`${name} no está admitido.`);
    }
  }

  if (rule.count !== undefined && rule.until !== undefined) throw new RuleError('Usa COUNT o UNTIL, no ambos.');
  if (rule.bySetPos && !rule.byDay && !rule.byMonthDay && !rule.byMonth) {
    throw new RuleError('BYSETPOS necesita otra condición, como BYDAY.');
  }
  return rule;
}

/** UNTIL se escribe como pide el RFC: fecha en eventos de todo el día y UTC en eventos con hora. */
function formatUntil(until: string, timing: Timing): string {
  if (timing.allDay) return until.replaceAll('-', '');
  const endOfDay = plainDate(until).toPlainDateTime('23:59:59').toZonedDateTime(timing.timezone);
  return endOfDay.toInstant().toString().replace(/[-:]/g, '');
}

export function formatRule(rule: Rule, timing: Timing): string {
  const parts: [string, string | number | undefined][] = [
    ['FREQ', rule.freq],
    ['INTERVAL', rule.interval > 1 ? rule.interval : undefined],
    ['BYMONTH', rule.byMonth?.join(',')],
    ['BYMONTHDAY', rule.byMonthDay?.join(',')],
    ['BYDAY', rule.byDay?.join(',')],
    ['BYSETPOS', rule.bySetPos?.join(',')],
    ['WKST', rule.wkst],
    ['COUNT', rule.count],
    ['UNTIL', rule.until && formatUntil(rule.until, timing)],
  ];
  return parts
    .filter(([, value]) => value !== undefined)
    .map(([name, value]) => `${name}=${value}`)
    .join(';');
}

// --- Ocurrencias

/** Fechas locales en que empieza una ocurrencia, entre dos fechas incluidas. */
function expandDates({ timing, rule }: Series, from: string, to: string): string[] {
  const atMidnight = (date: string) => plainDate(date).toZonedDateTime('UTC');
  if (from > to) return [];
  const { until, ...parts } = rule;
  const expander = new RRuleTemporal({
    ...parts,
    ...(until && { until: atMidnight(until) }),
    dtstart: atMidnight(startDateOf(timing)),
  });
  return expander.between(atMidnight(from), atMidnight(to), true).map((date) => date.toPlainDate().toString());
}

/** Primera fecha que cumple la regla desde el inicio indicado, o ese mismo inicio si no hay ninguna cercana. */
export function firstMatchingDate(series: Series): string {
  const start = startDateOf(series.timing);
  // Ocho años bastan para un 29 de febrero, incluso alrededor de 1900.
  return expandDates(series, start, addDays(start, 8 * 366))[0] ?? start;
}

/** Comprueba que la serie sea coherente antes de guardarla. */
export function assertValidSeries(series: Series): void {
  const { timing, rule } = series;
  const start = startDateOf(timing);
  if (rule.until && rule.until < start) throw new RuleError('La repetición termina antes de empezar.');
  if (expandDates(series, start, start).length === 0) {
    throw new RuleError('El inicio del evento no coincide con la regla de repetición.');
  }
  const days = timing.allDay
    ? daysBetween(timing.startDate, timing.endDate)
    : (Date.parse(timing.endsAt) - Date.parse(timing.startsAt)) / 86_400_000;
  if (days > MAX_DURATION_DAYS) throw new RuleError('Un evento que se repite puede durar hasta 1 año.');
}

/** Fechas de las ocurrencias que pueden tocar el rango. Quien llama comprueba los bordes exactos. */
export function datesNear(series: Series, from: string, to: string): string[] {
  const { timing } = series;
  const duration = timing.allDay
    ? daysBetween(timing.startDate, timing.endDate)
    : Math.ceil((Date.parse(timing.endsAt) - Date.parse(timing.startsAt)) / 86_400_000);
  // Un día de margen a cada lado cubre la diferencia entre la zona del evento y la del usuario.
  return expandDates(series, addDays(from, -duration - 1), addDays(to, 1));
}

/** Fecha local de la ocurrencia con ese inicio original, o null si la serie no la tiene. */
export function findOccurrenceDate(series: Series, original: string): string | null {
  const isDate = /^\d{4}-\d{2}-\d{2}$/.test(original);
  if (isDate !== series.timing.allDay) return null;
  const { timing } = series;
  const date = timing.allDay
    ? original
    : Temporal.Instant.from(original).toZonedDateTimeISO(timing.timezone).toPlainDate().toString();
  if (expandDates(series, date, date).length === 0) return null;
  const key = isDate ? original : new Date(original).toISOString();
  return occurrenceKey(timingOn(timing, date)) === key ? date : null;
}

// --- Cambios de la serie

/** La serie original, terminada el día anterior a la fecha. */
export function endBefore({ count: _count, ...rule }: Rule, date: string): Rule {
  return { ...rule, until: addDays(date, -1) };
}

/** La regla que continúa desde una ocurrencia: con COUNT, solo quedan las restantes. */
export function continueFrom({ timing, rule }: Series, date: string): Rule {
  if (rule.count === undefined) return rule;
  const consumed = expandDates({ timing, rule }, startDateOf(timing), addDays(date, -1)).length;
  return { ...rule, count: rule.count - consumed };
}

function weekdayOf(date: Temporal.PlainDate): Weekday {
  return WEEKDAYS[date.dayOfWeek - 1] as Weekday;
}

function shiftWeekday(day: string, days: number): Weekday {
  const index = WEEKDAYS.indexOf(day as Weekday) + days;
  return WEEKDAYS[((index % 7) + 7) % 7] as Weekday;
}

/**
 * Adapta la regla cuando la serie se mueve a otra fecha: "cada lunes" arrastrado al
 * martes pasa a "cada martes". Las reglas que no se pueden trasladar quedan igual y
 * `assertValidSeries` las rechaza si ya no coinciden.
 */
export function shiftRule(rule: Rule, from: string, to: string): Rule {
  const days = daysBetween(from, to);
  if (days === 0) return rule;
  const oldDate = plainDate(from);
  const newDate = plainDate(to);
  const isLastDay = newDate.day === newDate.daysInMonth;
  const shifted: Rule = { ...rule };

  if (rule.until) shifted.until = addDays(rule.until, days);
  if (rule.byMonth?.length === 1 && rule.byMonth[0] === oldDate.month) shifted.byMonth = [newDate.month];
  if (rule.byMonthDay?.length === 1) {
    shifted.byMonthDay = [rule.byMonthDay[0] === -1 && isLastDay ? -1 : newDate.day];
  }
  if (rule.byDay && rule.freq === 'WEEKLY') {
    shifted.byDay = rule.byDay.map((day) => shiftWeekday(day, days));
    // Con varias semanas de intervalo, el inicio de semana decide qué días van juntos.
    if (rule.interval > 1 && rule.byDay.length > 1) shifted.wkst = shiftWeekday(rule.wkst ?? 'MO', days);
  } else if (rule.byDay?.length === 1 && /\d/.test(rule.byDay[0] ?? '')) {
    const isLastWeek = newDate.day > newDate.daysInMonth - 7;
    const ordinal = Math.ceil(newDate.day / 7);
    const useLast = isLastWeek && (rule.byDay[0]?.startsWith('-1') || ordinal === 5);
    shifted.byDay = [`${useLast ? -1 : ordinal}${weekdayOf(newDate)}`];
  }
  return shifted;
}
