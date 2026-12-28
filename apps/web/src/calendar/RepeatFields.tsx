import {
  monthlyOption,
  monthlyOptions,
  selectedWeekdays,
  WEEKDAYS,
  weekdayCode,
  type MonthlyMode,
  type Repeat,
} from './repeat';

const UNITS = {
  DAILY: ['día', 'días'],
  WEEKLY: ['semana', 'semanas'],
  MONTHLY: ['mes', 'meses'],
  YEARLY: ['año', 'años'],
};

interface RepeatFieldsProps {
  repeat: Repeat;
  /** Vacía mientras se escribe la fecha. */
  startDate: string;
  onChange: (repeat: Repeat) => void;
}

export function RepeatFields({ repeat, startDate, onChange }: RepeatFieldsProps) {
  const { frequency } = repeat;
  const set = (changes: Partial<Repeat>) => onChange({ ...repeat, ...changes });

  const frequencySelect = (
    <label>
      Se repite
      <select value={frequency} onChange={(e) => set({ frequency: e.target.value as Repeat['frequency'] })}>
        <option value="NONE">No se repite</option>
        <option value="DAILY">Cada día</option>
        <option value="WEEKLY">Cada semana</option>
        <option value="MONTHLY">Cada mes</option>
        <option value="YEARLY">Cada año</option>
        {repeat.customRule && <option value="CUSTOM">Personalizada</option>}
      </select>
    </label>
  );
  if (frequency === 'NONE' || frequency === 'CUSTOM' || !startDate) return frequencySelect;

  const [singular, plural] = UNITS[frequency];
  const weekdays = selectedWeekdays(repeat, startDate);
  return (
    <>
      {frequencySelect}
      <div className="repeat">
        <label className="inline">
          Cada
          <input
            type="number"
            min={1}
            max={999}
            required
            value={repeat.interval}
            onChange={(e) => set({ interval: e.target.value })}
          />
          {repeat.interval === '1' ? singular : plural}
        </label>

        {frequency === 'WEEKLY' && (
          <fieldset className="weekdays">
            <legend>Días</legend>
            {WEEKDAYS.map(({ code, short, name }) => (
              <label key={code} title={name}>
                <input
                  type="checkbox"
                  aria-label={name}
                  checked={weekdays.includes(code)}
                  // El día de inicio siempre se repite.
                  disabled={code === weekdayCode(startDate)}
                  onChange={(e) =>
                    set({ weekdays: e.target.checked ? [...weekdays, code] : weekdays.filter((day) => day !== code) })
                  }
                />
                <span aria-hidden="true">{short}</span>
              </label>
            ))}
          </fieldset>
        )}

        {frequency === 'MONTHLY' && (
          <label>
            Qué día
            <select
              value={monthlyOption(repeat, startDate)?.mode}
              onChange={(e) => set({ monthlyMode: e.target.value as MonthlyMode })}
            >
              {monthlyOptions(startDate).map(({ mode, label }) => (
                <option key={mode} value={mode}>
                  {label}
                </option>
              ))}
            </select>
          </label>
        )}

        <div className="date-time">
          <label>
            Termina
            <select value={repeat.end} onChange={(e) => set({ end: e.target.value as Repeat['end'] })}>
              <option value="never">Nunca</option>
              <option value="until">En una fecha</option>
              <option value="count">Tras varias veces</option>
            </select>
          </label>
          {repeat.end === 'until' && (
            <label>
              Último día
              <input
                type="date"
                required
                min={startDate}
                max="2200-12-30"
                value={repeat.until}
                onChange={(e) => set({ until: e.target.value })}
              />
            </label>
          )}
          {repeat.end === 'count' && (
            <label>
              Veces
              <input
                type="number"
                required
                min={1}
                max={1000}
                value={repeat.count}
                onChange={(e) => set({ count: e.target.value })}
              />
            </label>
          )}
        </div>
      </div>
    </>
  );
}
