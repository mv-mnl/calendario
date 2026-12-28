import type { CalendarEvent, EventChanges } from '@calendario/api-client';
import type { FormTimes } from './event-times';
import { noRepeat, parseRepeat, type Repeat } from './repeat';

type EventText = Pick<CalendarEvent, 'title' | 'calendarId' | 'location' | 'description'>;

/** Solo lo que cambió: en una serie, enviar un valor lo aplica a todas las ocurrencias elegidas. */
export function textChanges(event: CalendarEvent, fields: EventText): EventChanges {
  const keys = ['title', 'calendarId', 'location', 'description'] as const;
  return Object.fromEntries(keys.filter((key) => fields[key] !== event[key]).map((key) => [key, fields[key]]));
}

export function eventRepeat(event: CalendarEvent | undefined, times: FormTimes): Repeat {
  return event ? parseRepeat(event.rrule, times.startDate, times.timezone) : noRepeat(times.startDate);
}
