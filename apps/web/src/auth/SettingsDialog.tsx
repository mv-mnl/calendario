import type { User } from '@calendario/api-client';
import { useState } from 'react';
import { applyTheme, currentTheme, type Theme } from '../theme';
import { Dialog } from '../ui/Dialog';
import { ErrorMessage } from '../ui/ErrorMessage';
import { TimezoneSelect } from '../ui/TimezoneSelect';
import { useLogout, useUpdateTimezone } from './queries';

export function SettingsDialog({ user, onClose }: { user: User; onClose: () => void }) {
  const [timezone, setTimezone] = useState(user.timezone);
  const [theme, setTheme] = useState(currentTheme);
  const update = useUpdateTimezone();
  const logout = useLogout();
  const isPending = update.isPending || logout.isPending;

  function save(): void {
    applyTheme(theme);
    if (timezone === user.timezone) onClose();
    else update.mutate(timezone, { onSuccess: onClose });
  }

  return (
    <Dialog title="Ajustes" onClose={onClose}>
      <form
        className="form"
        onSubmit={(event) => {
          event.preventDefault();
          save();
        }}
      >
        <p className="hint">Sesión iniciada como {user.email}</p>
        <TimezoneSelect value={timezone} onChange={setTimezone} />
        <p className="hint">El calendario se muestra en esta zona. Los eventos guardados conservan la suya.</p>
        <label>
          Tema
          <select value={theme} onChange={(event) => setTheme(event.target.value as Theme)}>
            <option value="system">Automático, según el dispositivo</option>
            <option value="light">Claro</option>
            <option value="dark">Oscuro</option>
          </select>
        </label>
        <ErrorMessage error={update.error ?? logout.error} />
        <footer className="form-actions">
          <button type="button" className="danger-text" disabled={isPending} onClick={() => logout.mutate()}>
            Cerrar sesión
          </button>
          <button type="submit" className="primary" disabled={isPending}>
            Guardar
          </button>
        </footer>
      </form>
    </Dialog>
  );
}
