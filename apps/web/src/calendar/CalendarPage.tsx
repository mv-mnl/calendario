import type { Calendar, CalendarEvent, EventChanges, User } from '@calendario/api-client';
import FullCalendar, { useCalendarController, type EventChangeInfo } from '@fullcalendar/react';
import dayGridPlugin from '@fullcalendar/react/daygrid';
import interactionPlugin from '@fullcalendar/react/interaction';
import listPlugin from '@fullcalendar/react/list';
import esLocale from '@fullcalendar/react/locales/es';
import classicThemePlugin from '@fullcalendar/react/themes/classic';
import timeGridPlugin from '@fullcalendar/react/timegrid';
import { useMemo, useState } from 'react';
import { SettingsDialog } from '../auth/SettingsDialog';
import { SearchDialog } from '../search/SearchDialog';
import { ErrorMessage } from '../ui/ErrorMessage';
import { useMediaQuery } from '../ui/use-media-query';
import { CalendarDialog } from './CalendarDialog';
import { textColorOn } from './colors';
import { allDayTimes, dragChanges, eventTimes, morningOf, nextHour, timedTimes, type FormTimes } from './event-times';
import { EventDialog } from './EventDialog';
import { eventKey, useCalendars, useEvents, useUpdateEvent, type Range } from './queries';
import { ScopeDialog } from './ScopeDialog';
import { Sidebar } from './Sidebar';
import { Toolbar } from './Toolbar';
import '@fullcalendar/react/skeleton.css';
import '@fullcalendar/react/themes/classic/theme.css';
import '@fullcalendar/react/themes/classic/palette.css';

const PLUGINS = [dayGridPlugin, timeGridPlugin, listPlugin, interactionPlugin, classicThemePlugin];
const TIME_FORMAT = { hour: '2-digit', minute: '2-digit', hour12: false } as const;

type OpenDialog =
  | { type: 'event'; times: FormTimes; event?: CalendarEvent }
  | { type: 'move'; event: CalendarEvent; changes: EventChanges; revert: () => void }
  | { type: 'calendar'; calendar?: Calendar }
  | { type: 'search' }
  | { type: 'settings' };

const NO_CALENDARS: Calendar[] = [];

/** En pantallas estrechas FullCalendar deja solo la inicial del día, sin el número. */
function WeekdayAndNumber({ weekdayText, dayNumberText }: { weekdayText: string; dayNumberText: string }) {
  return `${weekdayText} ${dayNumberText}`;
}

export function CalendarPage({ user }: { user: User }) {
  const { timezone } = user;
  const controller = useCalendarController();
  const [range, setRange] = useState<Range | null>(null);
  const [dialog, setDialog] = useState<OpenDialog | null>(null);
  const calendarsQuery = useCalendars();
  const eventsQuery = useEvents(range);
  const move = useUpdateEvent();
  const isNarrow = useMediaQuery('(max-width: 48rem)');
  const [showCalendars, setShowCalendars] = useState(false);

  const calendars = calendarsQuery.data ?? NO_CALENDARS;
  const events = eventsQuery.data;
  const defaultCalendar = calendars.find((calendar) => calendar.isVisible) ?? calendars[0];

  const calendarEvents = useMemo(() => {
    const visible = new Map(calendars.filter((c) => c.isVisible).map((c) => [c.id, c]));
    return (events ?? []).flatMap((event) => {
      const calendar = visible.get(event.calendarId);
      if (!calendar) return [];
      return {
        id: eventKey(event),
        title: event.title,
        allDay: event.allDay,
        start: event.allDay ? event.startDate : event.startsAt,
        end: event.allDay ? event.endDate : event.endsAt,
        color: calendar.color,
        contrastColor: textColorOn(calendar.color),
        extendedProps: { repeats: event.rrule !== null },
      };
    });
  }, [calendars, events]);

  function openNewEvent(times: FormTimes): void {
    if (defaultCalendar) setDialog({ type: 'event', times });
  }

  const findEvent = (key: string) => events?.find((event) => eventKey(event) === key);

  function saveMove({ event: moved, revert }: EventChangeInfo): void {
    const event = findEvent(moved.id);
    if (!event) return revert();
    const changes = dragChanges(moved);
    if (event.rrule === null) move.mutate({ event, changes }, { onError: revert });
    else setDialog({ type: 'move', event, changes, revert });
  }

  const loadError = calendarsQuery.error ?? eventsQuery.error;

  return (
    <div className="page">
      <header className="page-header">
        <h1 className="brand">Calendario</h1>
        <div className="account">
          <button
            type="button"
            className="only-narrow"
            aria-expanded={showCalendars}
            aria-controls="sidebar"
            onClick={() => setShowCalendars(!showCalendars)}
          >
            Calendarios
          </button>
          <button type="button" onClick={() => setDialog({ type: 'search' })}>
            Buscar
          </button>
          <button type="button" onClick={() => setDialog({ type: 'settings' })}>
            Ajustes
          </button>
        </div>
      </header>

      <aside id="sidebar" className={showCalendars ? 'sidebar open' : 'sidebar'}>
        <button
          type="button"
          className="primary new-event"
          disabled={!defaultCalendar}
          onClick={() => openNewEvent(nextHour(timezone))}
        >
          Nuevo evento
        </button>
        {calendarsQuery.isPending ? (
          <p role="status" className="hint">
            Cargando calendarios…
          </p>
        ) : (
          <Sidebar
            calendars={calendars}
            onCreate={() => setDialog({ type: 'calendar' })}
            onEdit={(calendar) => setDialog({ type: 'calendar', calendar })}
          />
        )}
      </aside>

      <main className="calendar">
        <Toolbar controller={controller} isLoading={eventsQuery.isFetching} />
        {loadError && (
          <div className="notice">
            <ErrorMessage error={loadError} />
            <button
              type="button"
              onClick={() => {
                void calendarsQuery.refetch();
                void eventsQuery.refetch();
              }}
            >
              Reintentar
            </button>
          </div>
        )}
        {move.error && (
          <div className="notice">
            <ErrorMessage error={move.error} />
            <button type="button" onClick={() => move.reset()}>
              Entendido
            </button>
          </div>
        )}
        <div className="calendar-view">
          <FullCalendar
            // Al cambiar de zona se vuelve a montar, para recalcular el rango visible.
            key={timezone}
            controller={controller}
            plugins={PLUGINS}
            locale={esLocale}
            timeZone={timezone}
            initialView={isNarrow ? 'listMonth' : 'dayGridMonth'}
            // En las celdas estrechas del mes solo cabe el título.
            views={{
              dayGridMonth: { displayEventTime: !isNarrow },
              timeGridWeek: isNarrow ? { dayHeaderContent: WeekdayAndNumber } : {},
            }}
            eventTitleClass={({ event }) => (event.extendedProps.repeats ? 'repeats' : undefined)}
            longPressDelay={400}
            headerToolbar={false}
            height="100%"
            events={calendarEvents}
            eventTimeFormat={TIME_FORMAT}
            slotHeaderFormat={TIME_FORMAT}
            scrollTime="07:00"
            dayMaxEvents
            nowIndicator
            navLinks
            navLinkDayClick="timeGridDay"
            editable
            selectable
            selectMirror
            // Un clic simple lo atiende dateClick; así no se abren dos diálogos.
            selectMinDistance={5}
            eventInteractive
            datesSet={({ start, end }) => setRange({ from: start.toISOString(), to: end.toISOString() })}
            dateClick={({ allDay, dateStr, date, view }) => {
              if (view.type === 'dayGridMonth') openNewEvent(morningOf(dateStr, timezone));
              else if (allDay) openNewEvent({ ...morningOf(dateStr, timezone), allDay: true });
              else {
                const end = new Date(date.getTime() + 60 * 60 * 1000);
                openNewEvent(timedTimes(date.toISOString(), end.toISOString(), timezone));
              }
            }}
            select={({ allDay, startStr, endStr, start, end }) =>
              openNewEvent(
                allDay
                  ? allDayTimes(startStr, endStr, timezone)
                  : timedTimes(start.toISOString(), end.toISOString(), timezone),
              )
            }
            eventClick={({ event: { id }, jsEvent }) => {
              jsEvent.preventDefault();
              const event = findEvent(id);
              if (event) setDialog({ type: 'event', event, times: eventTimes(event, timezone) });
            }}
            eventDrop={saveMove}
            eventResize={saveMove}
          />
        </div>
      </main>

      <button
        type="button"
        className="primary floating only-narrow"
        aria-label="Nuevo evento"
        disabled={!defaultCalendar}
        onClick={() => openNewEvent(nextHour(timezone))}
      >
        +
      </button>

      {dialog?.type === 'event' && defaultCalendar && (
        <EventDialog
          event={dialog.event}
          initialTimes={dialog.times}
          calendars={calendars}
          defaultCalendarId={defaultCalendar.id}
          onClose={() => setDialog(null)}
        />
      )}
      {dialog?.type === 'move' && (
        <ScopeDialog
          event={dialog.event}
          changes={dialog.changes}
          onCancel={() => {
            dialog.revert();
            setDialog(null);
          }}
          onDone={() => setDialog(null)}
        />
      )}
      {dialog?.type === 'calendar' && <CalendarDialog calendar={dialog.calendar} onClose={() => setDialog(null)} />}
      {dialog?.type === 'search' && (
        <SearchDialog
          calendars={calendars}
          timezone={timezone}
          onSelect={(event) => {
            controller.gotoDate(event.allDay ? event.startDate : event.startsAt);
            setDialog({ type: 'event', event, times: eventTimes(event, timezone) });
          }}
          onClose={() => setDialog(null)}
        />
      )}
      {dialog?.type === 'settings' && <SettingsDialog user={user} onClose={() => setDialog(null)} />}
    </div>
  );
}
