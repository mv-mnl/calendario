const TIMEZONES = Intl.supportedValuesOf('timeZone');

interface TimezoneSelectProps {
  value: string;
  onChange: (timezone: string) => void;
}

export function TimezoneSelect({ value, onChange }: TimezoneSelectProps) {
  // La zona guardada puede ser un alias que el navegador no lista, como UTC.
  const options = TIMEZONES.includes(value) ? TIMEZONES : [value, ...TIMEZONES];
  return (
    <label>
      Zona horaria
      <select value={value} onChange={(event) => onChange(event.target.value)}>
        {options.map((timezone) => (
          <option key={timezone} value={timezone}>
            {timezone.replaceAll('_', ' ')}
          </option>
        ))}
      </select>
    </label>
  );
}
