import type { Calendar, CalendarEvent } from '@calendario/api-client';
import { useEffect, useState } from 'react';
import { eventKey, useSearch } from '../calendar/queries';
import { Dialog } from '../ui/Dialog';
import { ErrorMessage } from '../ui/ErrorMessage';
import { formatWhen, searchPeriod, splitByNow } from './period';

const TYPING_DELAY_MS = 300;
const MIN_LENGTH = 2;
/** Una serie diaria puede coincidir cientos de veces. */
const MAX_RESULTS = 100;

interface SearchDialogProps {
  calendars: Calendar[];
  timezone: string;
  onSelect: (event: CalendarEvent) => void;
  onClose: () => void;
}

export function SearchDialog({ calendars, timezone, onSelect, onClose }: SearchDialogProps) {
  const [text, setText] = useState('');
  const [query, setQuery] = useState('');
  const [periodIndex, setPeriodIndex] = useState(0);

  useEffect(() => {
    const timer = setTimeout(() => setQuery(text.trim()), TYPING_DELAY_MS);
    return () => clearTimeout(timer);
  }, [text]);

  const period = searchPeriod(periodIndex, timezone);
  const isReady = query.length >= MIN_LENGTH;
  const search = useSearch({ from: period.from, to: period.to, q: query }, isReady);
  const { upcoming, past } = splitByNow(isReady ? (search.data ?? []) : [], timezone);
  const total = upcoming.length + past.length;
  const groups = [
    { name: 'Próximos', events: upcoming.slice(0, MAX_RESULTS) },
    { name: 'Anteriores', events: past.slice(0, Math.max(0, MAX_RESULTS - upcoming.length)) },
  ];

  function status(): string {
    if (!isReady) return 'Escribe al menos 2 letras del título, la descripción o la ubicación.';
    if (search.isPending) return 'Buscando…';
    if (total === 0) return search.isError ? '' : 'Sin resultados en este periodo.';
    if (total > MAX_RESULTS) return `${total} resultados. Se muestran los ${MAX_RESULTS} más cercanos.`;
    return total === 1 ? '1 resultado.' : `${total} resultados.`;
  }

  return (
    <Dialog title="Buscar eventos" onClose={onClose}>
      <div className="form">
        <label>
          Texto
          <input type="search" autoFocus maxLength={200} value={text} onChange={(e) => setText(e.target.value)} />
        </label>
        <div className="search-period">
          <button
            type="button"
            className="icon-button"
            aria-label="Periodo anterior"
            onClick={() => setPeriodIndex(periodIndex - 1)}
          >
            ‹
          </button>
          <span aria-live="polite">{period.label}</span>
          <button
            type="button"
            className="icon-button"
            aria-label="Periodo siguiente"
            onClick={() => setPeriodIndex(periodIndex + 1)}
          >
            ›
          </button>
        </div>
        <p role="status" className="hint">
          {status()}
        </p>
        <ErrorMessage error={isReady ? search.error : null} />
        {groups.map(
          ({ name, events }) =>
            events.length > 0 && (
              <section key={name} className="search-group">
                <h3>{name}</h3>
                <ul>
                  {events.map((event) => {
                    const calendar = calendars.find(({ id }) => id === event.calendarId);
                    return (
                      <li key={eventKey(event)}>
                        <button type="button" onClick={() => onSelect(event)}>
                          <span className="dot" style={{ backgroundColor: calendar?.color }} />
                          <span className="search-title">{event.title}</span>
                          <span className="hint">
                            {[formatWhen(event, timezone), calendar?.name, event.location].filter(Boolean).join(' · ')}
                          </span>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              </section>
            ),
        )}
      </div>
    </Dialog>
  );
}
