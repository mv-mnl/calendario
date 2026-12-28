import type { Calendar } from '@calendario/api-client';
import { useState } from 'react';
import { DeleteButton } from '../ui/DeleteButton';
import { Dialog } from '../ui/Dialog';
import { ErrorMessage } from '../ui/ErrorMessage';
import { CALENDAR_COLORS } from './colors';
import { useDeleteCalendar, useSaveCalendar } from './queries';

interface CalendarDialogProps {
  /** Sin calendario, crea uno nuevo. */
  calendar?: Calendar;
  onClose: () => void;
}

export function CalendarDialog({ calendar, onClose }: CalendarDialogProps) {
  const [name, setName] = useState(calendar?.name ?? '');
  const [color, setColor] = useState(calendar?.color ?? '#0f766e');
  const save = useSaveCalendar();
  const remove = useDeleteCalendar();
  const isPending = save.isPending || remove.isPending;
  const isPreset = CALENDAR_COLORS.some(({ value }) => value === calendar?.color);
  const colors =
    calendar && !isPreset ? [{ value: calendar.color, name: 'Color actual' }, ...CALENDAR_COLORS] : CALENDAR_COLORS;

  return (
    <Dialog title={calendar ? 'Editar calendario' : 'Nuevo calendario'} onClose={onClose}>
      <form
        className="form"
        onSubmit={(event) => {
          event.preventDefault();
          save.mutate({ id: calendar?.id, name, color }, { onSuccess: onClose });
        }}
      >
        <label>
          Nombre
          <input required maxLength={100} autoFocus value={name} onChange={(event) => setName(event.target.value)} />
        </label>
        <fieldset className="swatches">
          <legend>Color</legend>
          {colors.map((option) => (
            <input
              key={option.value}
              type="radio"
              name="color"
              aria-label={option.name}
              title={option.name}
              style={{ backgroundColor: option.value }}
              checked={color === option.value}
              onChange={() => setColor(option.value)}
            />
          ))}
        </fieldset>
        <ErrorMessage error={save.error ?? remove.error} />
        <footer className="form-actions">
          {calendar && (
            <DeleteButton
              question="¿Eliminar el calendario y todos sus eventos?"
              disabled={isPending}
              onDelete={() => remove.mutate(calendar.id, { onSuccess: onClose })}
            />
          )}
          <button type="submit" className="primary" disabled={isPending}>
            Guardar
          </button>
        </footer>
      </form>
    </Dialog>
  );
}
