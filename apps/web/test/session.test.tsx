import { cleanup, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { App } from '../src/App';
import { ApiError } from '../src/api-error';
import { fail, ok, renderWithQueries } from './helpers';

const { GET, POST } = vi.hoisted(() => ({ GET: vi.fn(), POST: vi.fn() }));
vi.mock('../src/api', () => ({ api: { GET, POST } }));
vi.mock('../src/calendar/CalendarPage', () => ({
  CalendarPage: ({ user }: { user: { email: string } }) => <p>Calendario de {user.email}</p>,
}));

const user = { id: '1', email: 'ana@example.com', timezone: 'America/El_Salvador' };

beforeEach(() => {
  GET.mockReset();
  POST.mockReset();
});
afterEach(cleanup);

async function fillAndSubmit(button: string) {
  await userEvent.type(await screen.findByLabelText('Correo'), user.email);
  await userEvent.type(screen.getByLabelText('Contraseña'), 'una clave segura');
  await userEvent.click(screen.getByRole('button', { name: button }));
}

it('sin sesión pide iniciarla y después muestra el calendario', async () => {
  GET.mockResolvedValue(fail(401, 'Inicia sesión para continuar.'));
  POST.mockResolvedValue(ok({ user }));
  renderWithQueries(<App />);
  await fillAndSubmit('Entrar');
  expect(await screen.findByText(`Calendario de ${user.email}`)).toBeTruthy();
  expect(POST).toHaveBeenCalledWith('/api/v1/auth/login', {
    body: { email: user.email, password: 'una clave segura' },
  });
});

it('muestra el mensaje y los detalles si el registro falla', async () => {
  GET.mockResolvedValue(fail(401, ''));
  POST.mockResolvedValue(fail(400, 'Los datos enviados no son válidos.', [{ path: 'email', message: 'Correo raro.' }]));
  renderWithQueries(<App />);
  await userEvent.click(await screen.findByRole('button', { name: 'Crear una cuenta' }));
  await fillAndSubmit('Crear cuenta');
  expect((await screen.findByRole('alert')).textContent).toBe('Los datos enviados no son válidos.Correo raro.');
});

it('distingue una caída del servidor de no tener sesión, y permite reintentar', async () => {
  GET.mockRejectedValue(new TypeError('fetch failed'));
  renderWithQueries(<App />);
  expect((await screen.findByRole('alert')).textContent).toBe('No se pudo conectar con el servidor.');
  GET.mockResolvedValue(ok({ user }));
  await userEvent.click(screen.getByRole('button', { name: 'Reintentar' }));
  expect(await screen.findByText(`Calendario de ${user.email}`)).toBeTruthy();
});

it('vuelve al inicio de sesión cuando la sesión caduca', async () => {
  GET.mockResolvedValue(ok({ user }));
  const queryClient = renderWithQueries(<App />);
  await screen.findByText(`Calendario de ${user.email}`);
  await queryClient
    .fetchQuery({ queryKey: ['events'], queryFn: () => Promise.reject(new ApiError(401, 'Caducó')) })
    .catch(() => {});
  expect(await screen.findByRole('heading', { name: 'Inicia sesión' })).toBeTruthy();
});
