import type { CalendarEvent } from '@calendario/api-client';
import { Temporal } from 'temporal-polyfill';

export interface Period {
  from: string;
  to: string;
  label: string;
}

/** Periodo de un año. El 0 va de 6 meses atrás a 6 adelante; los demás siguen antes o después. */
export function searchPeriod(index: number, timezone: string, now = Temporal.Now.instant()): Period {
  const from = now
    .toZonedDateTimeISO(timezone)
    .startOfDay()
    .add({ months: 12 * index - 6 });
  const to = from.add({ years: 1 });
  const format = new Intl.DateTimeFormat('es', { month: 'short', year: 'numeric', timeZone: timezone });
  const iso = (date: Temporal.ZonedDateTime) => date.toString({ timeZoneName: 'never' });
  return {
    from: iso(from),
    to: iso(to),
    label: `${format.format(from.epochMilliseconds)} – ${format.format(to.epochMilliseconds)}`,
  };
}

/** Los próximos en orden; los anteriores, del más reciente al más antiguo. */
export function splitByNow(events: CalendarEvent[], timezone: string, now = Temporal.Now.instant()) {
  const today = now.toZonedDateTimeISO(timezone).toPlainDate().toString();
  const isPast = (event: CalendarEvent) =>
    event.allDay ? event.endDate <= today : Date.parse(event.endsAt) <= now.epochMilliseconds;
  return { upcoming: events.filter((event) => !isPast(event)), past: events.filter(isPast).reverse() };
}

export function formatWhen(event: CalendarEvent, timezone: string): string {
  const day = { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' } as const;
  if (event.allDay) {
    return new Intl.DateTimeFormat('es', { ...day, timeZone: 'UTC' }).format(Date.parse(event.startDate));
  }
  const time = { hour: '2-digit', minute: '2-digit', hour12: false } as const;
  return new Intl.DateTimeFormat('es', { ...day, ...time, timeZone: timezone }).format(Date.parse(event.startsAt));
}
