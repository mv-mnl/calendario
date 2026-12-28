import type { CalendarController } from '@fullcalendar/react';

const VIEWS = [
  { type: 'dayGridMonth', name: 'Mes' },
  { type: 'timeGridWeek', name: 'Semana' },
  { type: 'timeGridDay', name: 'Día' },
  { type: 'listMonth', name: 'Agenda' },
];

interface ToolbarProps {
  controller: CalendarController;
  isLoading: boolean;
}

export function Toolbar({ controller, isLoading }: ToolbarProps) {
  const { view } = controller;
  return (
    <div className="toolbar">
      <div className="toolbar-dates">
        <button type="button" onClick={() => controller.today()}>
          Hoy
        </button>
        <button type="button" className="icon-button" aria-label="Anterior" onClick={() => controller.prev()}>
          ‹
        </button>
        <button type="button" className="icon-button" aria-label="Siguiente" onClick={() => controller.next()}>
          ›
        </button>
        <h2 className="view-title" aria-live="polite">
          {view?.title}
        </h2>
        <span role="status" className="hint">
          {isLoading && 'Cargando…'}
        </span>
      </div>
      <div className="segmented" role="group" aria-label="Vista">
        {VIEWS.map(({ type, name }) => (
          <button
            key={type}
            type="button"
            aria-pressed={view?.type === type}
            onClick={() => controller.changeView(type)}
          >
            {name}
          </button>
        ))}
      </div>
    </div>
  );
}
