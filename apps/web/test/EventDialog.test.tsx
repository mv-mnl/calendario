import type { CalendarEvent } from '@calendario/api-client';
import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { eventTimes, morningOf } from '../src/calendar/event-times';
import { EventDialog } from '../src/calendar/EventDialog';
import { fail, ok, renderWithQueries } from './helpers';

const { POST, PATCH, DELETE } = vi.hoisted(() => ({ POST: vi.fn(), PATCH: vi.fn(), DELETE: vi.fn() }));
vi.mock('../src/api', () => ({ api: { POST, PATCH, DELETE } }));

const TIMEZONE = 'America/El_Salvador';
const calendars = [
  { id: 'c1', name: 'Personal', color: '#3b82f6', isVisible: true },
  { id: 'c2', name: 'Trabajo', color: '#e11d48', isVisible: true },
];
// Las 02:30 ocurren dos veces en Madrid ese día; esta es la segunda.
const event: CalendarEvent = {
  id: 'e1',
  calendarId: 'c1',
  title: 'Guardia',
  description: '',
  location: '',
  allDay: false,
  startsAt: '2026-10-25T02:30:00+01:00',
  endsAt: '2026-10-25T03:30:00+01:00',
  timezone: 'Europe/Madrid',
  rrule: null,
  occurrenceStart: null,
};
const onClose = vi.fn();

beforeEach(() => {
  for (const mock of [POST, PATCH, DELETE, onClose]) mock.mockReset();
  // jsdom no implementa los diálogos modales.
  HTMLDialogElement.prototype.showModal = function () {
    this.open = true;
  };
  HTMLDialogElement.prototype.close = function () {
    this.open = false;
  };
});
afterEach(cleanup);

function renderDialog(existing?: CalendarEvent) {
  renderWithQueries(
    <EventDialog
      event={existing}
      initialTimes={existing ? eventTimes(existing, TIMEZONE) : morningOf('2026-01-31', TIMEZONE)}
      calendars={calendars}
      defaultCalendarId="c1"
      onClose={onClose}
    />,
  );
}
const save = () => userEvent.click(screen.getByRole('button', { name: 'Guardar' }));

it('crea un evento con hora en el calendario elegido', async () => {
  POST.mockResolvedValue(ok({ event }, 201));
  renderDialog();
  await userEvent.type(screen.getByLabelText('Título'), 'Reunión');
  await userEvent.selectOptions(screen.getByLabelText('Calendario'), 'Trabajo');
  fireEvent.change(screen.getByLabelText('Hora de inicio'), { target: { value: '23:30' } });
  await save();
  await waitFor(() => expect(onClose).toHaveBeenCalled());
  expect(POST).toHaveBeenCalledWith('/api/v1/events', {
    body: {
      title: 'Reunión',
      calendarId: 'c2',
      location: '',
      description: '',
      allDay: false,
      startsAt: '2026-01-31T23:30:00-06:00',
      endsAt: '2026-02-01T00:30:00-06:00',
      timezone: TIMEZONE,
      rrule: null,
    },
  });
});

it('crea un evento de todo el día con final exclusivo', async () => {
  POST.mockResolvedValue(ok({ event }, 201));
  renderDialog();
  await userEvent.type(screen.getByLabelText('Título'), 'Feriado');
  await userEvent.click(screen.getByLabelText('Todo el día'));
  await save();
  await waitFor(() => expect(POST).toHaveBeenCalled());
  expect(POST.mock.calls[0]?.[1].body).toMatchObject({ allDay: true, startDate: '2026-01-31', endDate: '2026-02-01' });
  expect(POST.mock.calls[0]?.[1].body).not.toHaveProperty('startsAt');
});

it('no envía un final anterior al inicio', async () => {
  renderDialog();
  await userEvent.type(screen.getByLabelText('Título'), 'Imposible');
  fireEvent.change(screen.getByLabelText('Hora de fin'), { target: { value: '08:00' } });
  await save();
  expect(screen.getByRole('alert').textContent).toBe('El fin debe ser posterior al inicio.');
  expect(POST).not.toHaveBeenCalled();
});

it('envía solo lo que cambió: reenviar una hora ambigua podría mover el evento', async () => {
  PATCH.mockResolvedValue(ok({ event }));
  renderDialog(event);
  await userEvent.type(screen.getByLabelText('Ubicación'), 'Madrid');
  await save();
  await waitFor(() => expect(onClose).toHaveBeenCalled());
  expect(PATCH.mock.calls[0]?.[1].body).toEqual({ location: 'Madrid' });
});

it('pide confirmación para eliminar y conserva el diálogo si falla', async () => {
  DELETE.mockResolvedValue(fail(404, 'El evento no existe.'));
  renderDialog(event);
  await userEvent.click(screen.getByRole('button', { name: 'Eliminar' }));
  expect(DELETE).not.toHaveBeenCalled();
  await userEvent.click(screen.getByRole('button', { name: 'Sí, eliminar' }));
  expect((await screen.findByRole('alert')).textContent).toBe('El evento no existe.');
  expect(onClose).not.toHaveBeenCalled();
});

describe('eventos que se repiten', () => {
  const series: CalendarEvent = {
    ...event,
    startsAt: '2026-01-12T09:00:00-06:00',
    endsAt: '2026-01-12T10:00:00-06:00',
    timezone: TIMEZONE,
    rrule: 'FREQ=WEEKLY;BYDAY=MO',
    occurrenceStart: '2026-01-12T09:00:00-06:00',
  };
  const occurrence = { scope: 'this', occurrenceStart: series.occurrenceStart };
  // Los dos diálogos tienen un botón Guardar; el segundo es el del alcance.
  const confirm = (name: string) => userEvent.click(screen.getAllByRole('button', { name }).at(-1) as HTMLElement);

  it('crea una serie con los días elegidos', async () => {
    POST.mockResolvedValue(ok({ event }, 201));
    renderDialog();
    await userEvent.type(screen.getByLabelText('Título'), 'Gimnasio');
    await userEvent.selectOptions(screen.getByLabelText('Se repite'), 'Cada semana');
    await userEvent.click(screen.getByLabelText('lunes'));
    await save();
    await waitFor(() => expect(POST).toHaveBeenCalled());
    // El 31 de enero de 2026, fecha inicial, es sábado.
    expect(POST.mock.calls[0]?.[1].body.rrule).toBe('FREQ=WEEKLY;BYDAY=MO,SA');
  });

  it('pregunta el alcance y lo envía con la ocurrencia', async () => {
    PATCH.mockResolvedValue(ok({ event: series }));
    renderDialog(series);
    await userEvent.type(screen.getByLabelText('Título'), ' nocturna');
    await save();
    expect(PATCH).not.toHaveBeenCalled();
    await confirm('Guardar');
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(PATCH).toHaveBeenCalledWith('/api/v1/events/{id}', {
      params: { path: { id: 'e1' }, query: occurrence },
      body: { title: 'Guardia nocturna' },
    });
  });

  it('no ofrece "solo este" si cambia la repetición', async () => {
    renderDialog(series);
    await userEvent.selectOptions(screen.getByLabelText('Se repite'), 'Cada día');
    await save();
    expect(screen.queryByLabelText('Solo este evento')).toBeNull();
    expect(screen.getByLabelText('Todos los eventos')).toBeTruthy();
  });

  it('avisa antes de descartar cambios de otras ocurrencias', async () => {
    const conflict = fail(409, 'Este cambio descarta 2 ocurrencias.');
    conflict.error.error.code = 'EXCEPTIONS_WOULD_BE_LOST';
    PATCH.mockResolvedValueOnce(conflict).mockResolvedValueOnce(ok({ event: series }));
    renderDialog(series);
    fireEvent.change(screen.getByLabelText('Hora de inicio'), { target: { value: '08:00' } });
    await save();
    await userEvent.click(screen.getByLabelText('Todos los eventos'));
    await confirm('Guardar');
    expect((await screen.findByRole('alert')).textContent).toBe('Este cambio descarta 2 ocurrencias.');
    expect(onClose).not.toHaveBeenCalled();
    await confirm('Descartar y guardar');
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(PATCH.mock.calls.map((call) => call[1].params.query)).toEqual([
      { ...occurrence, scope: 'all' },
      { ...occurrence, scope: 'all', discardExceptions: 'true' },
    ]);
  });

  it('elimina con el alcance elegido', async () => {
    DELETE.mockResolvedValue(ok(undefined, 204));
    renderDialog(series);
    await userEvent.click(screen.getByRole('button', { name: 'Eliminar…' }));
    await userEvent.click(screen.getByLabelText('Este y los siguientes'));
    await confirm('Eliminar');
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(DELETE.mock.calls[0]?.[1].params.query).toEqual({ ...occurrence, scope: 'following' });
  });
});
