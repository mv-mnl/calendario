import { lazy, Suspense } from 'react';
import { LoginPage } from './auth/LoginPage';
import { useMe } from './auth/queries';
import { ErrorMessage } from './ui/ErrorMessage';

// FullCalendar pesa: se descarga solo después de iniciar sesión.
const CalendarPage = lazy(async () => ({ default: (await import('./calendar/CalendarPage')).CalendarPage }));

function Loading() {
  return (
    <p role="status" className="centered">
      Cargando…
    </p>
  );
}

export function App() {
  const me = useMe();
  if (me.isPending) return <Loading />;
  if (me.isError) {
    return (
      <main className="centered">
        <ErrorMessage error={me.error} />
        <button type="button" disabled={me.isFetching} onClick={() => void me.refetch()}>
          Reintentar
        </button>
      </main>
    );
  }
  if (!me.data) return <LoginPage />;
  return (
    <Suspense fallback={<Loading />}>
      <CalendarPage user={me.data} />
    </Suspense>
  );
}
