import type { Calendar, CalendarEvent, EventChanges } from '@calendario/api-client';
import { useState } from 'react';
import { DeleteButton } from '../ui/DeleteButton';
import { Dialog } from '../ui/Dialog';
import { ErrorMessage } from '../ui/ErrorMessage';
import { TimezoneSelect } from '../ui/TimezoneSelect';
import { isEndAfterStart, moveStart, toTiming, type FormTimes } from './event-times';
import { eventRepeat, textChanges } from './event-changes';
import { useCreateEvent, useDeleteEvent, useUpdateEvent } from './queries';
import { buildRule, shiftWeekdays } from './repeat';
import { RepeatFields } from './RepeatFields';
import { ScopeDialog } from './ScopeDialog';

interface EventDialogProps {
  /** Sin evento, crea uno nuevo. */
  event?: CalendarEvent;
  initialTimes: FormTimes;
  calendars: Calendar[];
  defaultCalendarId: string;
  onClose: () => void;
}

type OpenScope = { changes?: EventChanges };

function sameTimes(a: FormTimes, b: FormTimes): boolean {
  return (Object.keys(a) as (keyof FormTimes)[]).every((key) => a[key] === b[key]);
}

export function EventDialog({ event, initialTimes, calendars, defaultCalendarId, onClose }: EventDialogProps) {
  const [fields, setFields] = useState({
    title: event?.title ?? '',
    calendarId: event?.calendarId ?? defaultCalendarId,
    location: event?.location ?? '',
    description: event?.description ?? '',
  });
  const [times, setTimes] = useState(initialTimes);
  const [repeat, setRepeat] = useState(() => eventRepeat(event, initialTimes));
  const [repeatChanged, setRepeatChanged] = useState(false);
  const [invalidEnd, setInvalidEnd] = useState(false);
  const [scopeFor, setScopeFor] = useState<OpenScope | null>(null);
  const create = useCreateEvent();
  const update = useUpdateEvent();
  const remove = useDeleteEvent();
  const isPending = create.isPending || update.isPending || remove.isPending;

  function changeTimes(next: FormTimes): void {
    setInvalidEnd(false);
    if (next.startDate !== times.startDate) setRepeat(shiftWeekdays(repeat, times.startDate, next.startDate));
    setTimes(next);
  }

  function save(): void {
    if (!isEndAfterStart(times)) {
      setInvalidEnd(true);
      return;
    }
    if (!event) {
      const rrule = buildRule(repeat, times.startDate);
      create.mutate({ ...fields, ...toTiming(times), rrule }, { onSuccess: onClose });
      return;
    }
    // Las fechas se envían solo si cambiaron: una hora repetida por el cambio de
    // horario es ambigua, y reconstruirla podría mover el evento.
    const changes: EventChanges = {
      ...textChanges(event, fields),
      ...(!sameTimes(times, initialTimes) && toTiming(times)),
      ...(repeatChanged && { rrule: buildRule(repeat, times.startDate) }),
    };
    if (Object.keys(changes).length === 0) onClose();
    else if (event.rrule !== null) setScopeFor({ changes });
    else update.mutate({ event, changes }, { onSuccess: onClose });
  }

  return (
    <Dialog title={event ? 'Editar evento' : 'Nuevo evento'} onClose={onClose}>
      <form
        className="form"
        onSubmit={(submitEvent) => {
          submitEvent.preventDefault();
          save();
        }}
      >
        <label>
          Título
          <input
            required
            maxLength={200}
            autoFocus
            value={fields.title}
            onChange={(e) => setFields({ ...fields, title: e.target.value })}
          />
        </label>
        <label className="checkbox">
          <input
            type="checkbox"
            checked={times.allDay}
            onChange={(e) => changeTimes({ ...times, allDay: e.target.checked })}
          />
          Todo el día
        </label>
        <fieldset>
          <legend>Inicio</legend>
          <div className="date-time">
            <input
              type="date"
              aria-label="Fecha de inicio"
              required
              min="1900-01-01"
              max="2200-12-30"
              value={times.startDate}
              onChange={(e) => changeTimes(moveStart(times, e.target.value, times.startTime))}
            />
            {!times.allDay && (
              <input
                type="time"
                aria-label="Hora de inicio"
                required
                value={times.startTime}
                onChange={(e) => changeTimes(moveStart(times, times.startDate, e.target.value))}
              />
            )}
          </div>
        </fieldset>
        <fieldset>
          <legend>Fin</legend>
          <div className="date-time">
            <input
              type="date"
              aria-label="Fecha de fin"
              required
              min="1900-01-01"
              max="2200-12-30"
              value={times.endDate}
              onChange={(e) => changeTimes({ ...times, endDate: e.target.value })}
            />
            {!times.allDay && (
              <input
                type="time"
                aria-label="Hora de fin"
                required
                value={times.endTime}
                onChange={(e) => changeTimes({ ...times, endTime: e.target.value })}
              />
            )}
          </div>
        </fieldset>
        {invalidEnd && (
          <p role="alert" className="error">
            El fin debe ser posterior al inicio.
          </p>
        )}
        {!times.allDay && (
          <TimezoneSelect value={times.timezone} onChange={(timezone) => changeTimes({ ...times, timezone })} />
        )}
        <RepeatFields
          repeat={repeat}
          startDate={times.startDate}
          onChange={(next) => {
            setRepeat(next);
            setRepeatChanged(true);
          }}
        />
        <label>
          Calendario
          <select value={fields.calendarId} onChange={(e) => setFields({ ...fields, calendarId: e.target.value })}>
            {calendars.map((calendar) => (
              <option key={calendar.id} value={calendar.id}>
                {calendar.name}
              </option>
            ))}
          </select>
        </label>
        <label>
          Ubicación
          <input
            maxLength={500}
            value={fields.location}
            onChange={(e) => setFields({ ...fields, location: e.target.value })}
          />
        </label>
        <label>
          Descripción
          <textarea
            rows={3}
            maxLength={10000}
            value={fields.description}
            onChange={(e) => setFields({ ...fields, description: e.target.value })}
          />
        </label>
        <ErrorMessage error={create.error ?? update.error ?? remove.error} />
        <footer className="form-actions">
          {event?.rrule === null && (
            <DeleteButton
              question="¿Eliminar este evento?"
              disabled={isPending}
              onDelete={() => remove.mutate({ event }, { onSuccess: onClose })}
            />
          )}
          {event && event.rrule !== null && (
            <button type="button" className="danger-text" onClick={() => setScopeFor({})}>
              Eliminar…
            </button>
          )}
          <button type="submit" className="primary" disabled={isPending}>
            Guardar
          </button>
        </footer>
      </form>
      {event && scopeFor && (
        <ScopeDialog event={event} changes={scopeFor.changes} onCancel={() => setScopeFor(null)} onDone={onClose} />
      )}
    </Dialog>
  );
}
