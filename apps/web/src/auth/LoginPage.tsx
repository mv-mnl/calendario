import { useState } from 'react';
import { ErrorMessage } from '../ui/ErrorMessage';
import { useStartSession, type Credentials } from './queries';

const TEXT = {
  login: { title: 'Inicia sesión', submit: 'Entrar', switchTo: 'Crear una cuenta' },
  register: { title: 'Crea tu cuenta', submit: 'Crear cuenta', switchTo: 'Ya tengo una cuenta' },
};

export function LoginPage() {
  const [mode, setMode] = useState<Credentials['mode']>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const session = useStartSession();
  const text = TEXT[mode];

  return (
    <main className="login">
      <form
        className="login-card"
        onSubmit={(event) => {
          event.preventDefault();
          session.mutate({ mode, email, password });
        }}
      >
        <p className="brand">Calendario</p>
        <h1>{text.title}</h1>
        <label>
          Correo
          <input
            type="email"
            autoComplete="username"
            required
            autoFocus
            value={email}
            onChange={(event) => setEmail(event.target.value)}
          />
        </label>
        <label>
          Contraseña
          <input
            type="password"
            autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
            required
            minLength={mode === 'register' ? 10 : undefined}
            maxLength={128}
            aria-describedby={mode === 'register' ? 'password-hint' : undefined}
            value={password}
            onChange={(event) => setPassword(event.target.value)}
          />
        </label>
        {mode === 'register' && (
          <p id="password-hint" className="hint">
            Usa al menos 10 caracteres.
          </p>
        )}
        <ErrorMessage error={session.error} />
        <button type="submit" className="primary" disabled={session.isPending}>
          {session.isPending ? 'Espera…' : text.submit}
        </button>
        <button
          type="button"
          className="link"
          onClick={() => {
            session.reset();
            setMode(mode === 'login' ? 'register' : 'login');
          }}
        >
          {text.switchTo}
        </button>
      </form>
    </main>
  );
}
