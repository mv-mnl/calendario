import type { Calendar } from '@calendario/api-client';
import { useToggleCalendar } from './queries';

interface SidebarProps {
  calendars: Calendar[];
  onCreate: () => void;
  onEdit: (calendar: Calendar) => void;
}

export function Sidebar({ calendars, onCreate, onEdit }: SidebarProps) {
  const toggle = useToggleCalendar();
  return (
    <section className="calendar-list" aria-labelledby="calendars-title">
      <header>
        <h2 id="calendars-title">Calendarios</h2>
        <button type="button" className="icon-button" aria-label="Nuevo calendario" onClick={onCreate}>
          +
        </button>
      </header>
      {calendars.length === 0 && <p className="hint">Crea un calendario para empezar a agregar eventos.</p>}
      <ul>
        {calendars.map((calendar) => (
          <li key={calendar.id}>
            <label className="checkbox">
              <input
                type="checkbox"
                style={{ accentColor: calendar.color }}
                checked={calendar.isVisible}
                onChange={(event) => toggle.mutate({ id: calendar.id, isVisible: event.target.checked })}
              />
              <span className="calendar-name">{calendar.name}</span>
            </label>
            <button
              type="button"
              className="link"
              aria-label={`Editar ${calendar.name}`}
              onClick={() => onEdit(calendar)}
            >
              Editar
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
