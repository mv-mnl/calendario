import type { CalendarEvent, EventChanges, UpdateScope } from '@calendario/api-client';
import { useState } from 'react';
import { ApiError } from '../api-error';
import { Dialog } from '../ui/Dialog';
import { ErrorMessage } from '../ui/ErrorMessage';
import { useDeleteEvent, useUpdateEvent } from './queries';

interface ScopeDialogProps {
  event: CalendarEvent;
  /** Cambios que se van a guardar. Sin ellos, se elimina. */
  changes?: EventChanges;
  onCancel: () => void;
  onDone: () => void;
}

const SCOPES: { value: UpdateScope; label: string }[] = [
  { value: 'this', label: 'Solo este evento' },
  { value: 'following', label: 'Este y los siguientes' },
  { value: 'all', label: 'Todos los eventos' },
];

/** Pregunta a qué parte de la serie se aplica un cambio, y lo aplica. */
export function ScopeDialog({ event, changes, onCancel, onDone }: ScopeDialogProps) {
  // La regla y el calendario son de la serie, no de una ocurrencia.
  const allowsThis = changes?.rrule === undefined && changes?.calendarId === undefined;
  const scopes = SCOPES.filter(({ value }) => value !== 'this' || allowsThis);
  const [scope, setScope] = useState<UpdateScope>(allowsThis ? 'this' : 'following');
  const update = useUpdateEvent();
  const remove = useDeleteEvent();
  const { error, isPending } = changes ? update : remove;
  const losesExceptions = error instanceof ApiError && error.code === 'EXCEPTIONS_WOULD_BE_LOST';

  function apply(): void {
    if (changes) update.mutate({ event, changes, scope, discardExceptions: losesExceptions }, { onSuccess: onDone });
    else remove.mutate({ event, scope }, { onSuccess: onDone });
  }

  return (
    <Dialog title={changes ? 'Guardar evento que se repite' : 'Eliminar evento que se repite'} onClose={onCancel}>
      <form
        className="form"
        onSubmit={(submitEvent) => {
          submitEvent.preventDefault();
          apply();
        }}
      >
        <fieldset className="options">
          <legend>¿A cuáles se aplica?</legend>
          {scopes.map(({ value, label }) => (
            <label key={value} className="checkbox">
              <input
                type="radio"
                name="scope"
                autoFocus={value === scope}
                checked={value === scope}
                onChange={() => {
                  update.reset();
                  setScope(value);
                }}
              />
              {label}
            </label>
          ))}
        </fieldset>
        <ErrorMessage error={error} />
        <footer className="form-actions">
          <button type="button" disabled={isPending} onClick={onCancel}>
            Cancelar
          </button>
          <button type="submit" className={changes && !losesExceptions ? 'primary' : 'danger'} disabled={isPending}>
            {!changes ? 'Eliminar' : losesExceptions ? 'Descartar y guardar' : 'Guardar'}
          </button>
        </footer>
      </form>
    </Dialog>
  );
}
