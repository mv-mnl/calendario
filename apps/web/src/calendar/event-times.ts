import type { CalendarEvent, EventChanges, EventInput } from '@calendario/api-client';
import { Temporal } from 'temporal-polyfill';

/**
 * Fechas como las escribe el usuario. En eventos de todo el día, `endDate` es el
 * último día incluido; la API usa un final exclusivo y aquí se convierte.
 */
export interface FormTimes {
  allDay: boolean;
  startDate: string;
  startTime: string;
  endDate: string;
  endTime: string;
  timezone: string;
}

type Timing =
  | Pick<Extract<EventInput, { allDay: true }>, 'allDay' | 'startDate' | 'endDate'>
  | Required<Pick<Extract<EventInput, { allDay: false }>, 'allDay' | 'startsAt' | 'endsAt' | 'timezone'>>;

const DEFAULT_START = '09:00';
const DEFAULT_END = '10:00';

function addDays(date: string, days: number): string {
  return Temporal.PlainDate.from(date).add({ days }).toString();
}

function toLocal(instant: string, timezone: string): { date: string; time: string } {
  const local = Temporal.Instant.from(instant).toZonedDateTimeISO(timezone);
  return { date: local.toPlainDate().toString(), time: local.toPlainTime().toString({ smallestUnit: 'minute' }) };
}

/** Hora local a ISO 8601 con offset. Si la hora no existe por el cambio de horario, usa la siguiente válida. */
function toInstant(date: string, time: string, timezone: string): string {
  return Temporal.PlainDateTime.from(`${date}T${time}`)
    .toZonedDateTime(timezone)
    .toString({ timeZoneName: 'never' });
}

export function allDayTimes(startDate: string, exclusiveEnd: string, timezone: string): FormTimes {
  return {
    allDay: true,
    startDate,
    startTime: DEFAULT_START,
    endDate: addDays(exclusiveEnd, -1),
    endTime: DEFAULT_END,
    timezone,
  };
}

export function timedTimes(startsAt: string, endsAt: string, timezone: string): FormTimes {
  const start = toLocal(startsAt, timezone);
  const end = toLocal(endsAt, timezone);
  return {
    allDay: false,
    startDate: start.date,
    startTime: start.time,
    endDate: end.date,
    endTime: end.time,
    timezone,
  };
}

/** Evento de una hora a las 9:00 del día indicado. */
export function morningOf(date: string, timezone: string): FormTimes {
  return { ...allDayTimes(date, addDays(date, 1), timezone), allDay: false };
}

/** Evento de una hora que empieza en la próxima hora en punto. */
export function nextHour(timezone: string, now = Temporal.Now.instant()): FormTimes {
  const start = now.toZonedDateTimeISO(timezone).round({ smallestUnit: 'hour', roundingMode: 'floor' }).add({ hours: 1 });
  return timedTimes(start.toInstant().toString(), start.add({ hours: 1 }).toInstant().toString(), timezone);
}

export function eventTimes(event: CalendarEvent, userTimezone: string): FormTimes {
  return event.allDay
    ? allDayTimes(event.startDate, event.endDate, userTimezone)
    : timedTimes(event.startsAt, event.endsAt, event.timezone);
}

/** Cambia el inicio y mueve el final para conservar la duración. */
export function moveStart(times: FormTimes, startDate: string, startTime: string): FormTimes {
  const moved = { ...times, startDate, startTime };
  // Un campo a medio escribir llega vacío.
  if (!times.startDate || !times.startTime || !times.endDate || !times.endTime || !startDate || !startTime) return moved;
  const duration = Temporal.PlainDateTime.from(`${times.startDate}T${times.startTime}`).until(
    `${times.endDate}T${times.endTime}`,
  );
  const end = Temporal.PlainDateTime.from(`${startDate}T${startTime}`).add(duration);
  return {
    ...moved,
    endDate: end.toPlainDate().toString(),
    endTime: end.toPlainTime().toString({ smallestUnit: 'minute' }),
  };
}

export function toTiming(times: FormTimes): Timing {
  return times.allDay
    ? { allDay: true, startDate: times.startDate, endDate: addDays(times.endDate, 1) }
    : {
        allDay: false,
        startsAt: toInstant(times.startDate, times.startTime, times.timezone),
        endsAt: toInstant(times.endDate, times.endTime, times.timezone),
        timezone: times.timezone,
      };
}

export function isEndAfterStart(times: FormTimes): boolean {
  const timing = toTiming(times);
  return timing.allDay ? timing.endDate > timing.startDate : Date.parse(timing.endsAt) > Date.parse(timing.startsAt);
}

/** Traduce un arrastre o cambio de tamaño. Al pasar de todo el día a con hora no hay final: dura una hora. */
export function dragChanges(moved: { allDay: boolean; startStr: string; endStr: string }): EventChanges {
  const { allDay, startStr, endStr } = moved;
  if (allDay) return { allDay, startDate: startStr, endDate: endStr || addDays(startStr, 1) };
  const endsAt = endStr || Temporal.Instant.from(startStr).add({ hours: 1 }).toString();
  return { allDay, startsAt: startStr, endsAt };
}
