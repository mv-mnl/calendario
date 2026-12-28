import type { Calendar, CalendarEvent, EventChanges, EventInput, UpdateScope } from '@calendario/api-client';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '../api';
import { unwrap } from '../api-error';

const CALENDARS_KEY = ['calendars'];
const EVENTS_KEY = ['events'];

/** Identifica una ocurrencia: las de una misma serie comparten id. */
export function eventKey({ id, occurrenceStart }: Pick<CalendarEvent, 'id' | 'occurrenceStart'>): string {
  return `${id}|${occurrenceStart ?? ''}`;
}

/** Parte de la API que indica a qué ocurrencias se aplica un cambio. */
function target(event: CalendarEvent, scope?: UpdateScope) {
  return { path: { id: event.id }, query: scope && { scope, occurrenceStart: event.occurrenceStart ?? undefined } };
}

interface EventUpdate {
  event: CalendarEvent;
  changes: EventChanges;
  /** Obligatorio si el evento se repite. */
  scope?: UpdateScope;
  discardExceptions?: boolean;
}

export interface Range {
  from: string;
  to: string;
}

export function useCalendars() {
  return useQuery({
    queryKey: CALENDARS_KEY,
    queryFn: async () => (await unwrap(api.GET('/api/v1/calendars'))).calendars,
  });
}

/** Eventos de todos los calendarios. La página oculta los que no están visibles. */
export function useEvents(range: Range | null) {
  return useQuery({
    queryKey: [...EVENTS_KEY, range],
    queryFn: async ({ signal }) =>
      range ? (await unwrap(api.GET('/api/v1/events', { params: { query: range }, signal }))).events : [],
    enabled: range !== null,
    placeholderData: keepPreviousData,
  });
}

export function useSearch(query: Range & { q: string }, enabled: boolean) {
  return useQuery({
    queryKey: [...EVENTS_KEY, 'search', query],
    queryFn: async ({ signal }) => (await unwrap(api.GET('/api/v1/events', { params: { query }, signal }))).events,
    enabled,
  });
}

export type CalendarValues = Pick<Calendar, 'name' | 'color'>;

export function useSaveCalendar() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, ...body }: CalendarValues & { id?: string }) =>
      id
        ? unwrap(api.PATCH('/api/v1/calendars/{id}', { params: { path: { id } }, body }))
        : unwrap(api.POST('/api/v1/calendars', { body })),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: CALENDARS_KEY }),
  });
}

export function useToggleCalendar() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, isVisible }: Pick<Calendar, 'id' | 'isVisible'>) =>
      unwrap(api.PATCH('/api/v1/calendars/{id}', { params: { path: { id } }, body: { isVisible } })),
    // Responde al instante; si falla, la recarga restaura el valor guardado.
    onMutate: async ({ id, isVisible }) => {
      await queryClient.cancelQueries({ queryKey: CALENDARS_KEY });
      queryClient.setQueryData<Calendar[]>(CALENDARS_KEY, (calendars) =>
        calendars?.map((calendar) => (calendar.id === id ? { ...calendar, isVisible } : calendar)),
      );
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: CALENDARS_KEY }),
  });
}

export function useDeleteCalendar() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => unwrap(api.DELETE('/api/v1/calendars/{id}', { params: { path: { id } } })),
    onSuccess: () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: CALENDARS_KEY }),
        queryClient.invalidateQueries({ queryKey: EVENTS_KEY }),
      ]),
  });
}

export function useCreateEvent() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body: EventInput) => unwrap(api.POST('/api/v1/events', { body })),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: EVENTS_KEY }),
  });
}

export function useUpdateEvent() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ event, changes, scope, discardExceptions }: EventUpdate) => {
      const { path, query } = target(event, scope);
      return unwrap(
        api.PATCH('/api/v1/events/{id}', {
          params: { path, query: { ...query, ...(discardExceptions && { discardExceptions: 'true' }) } },
          body: changes,
        }),
      );
    },
    onSuccess: ({ event: saved }, { event, scope }) => {
      // Un cambio de varias ocurrencias solo lo conoce completo la API.
      if (!scope || scope === 'this') {
        queryClient.setQueriesData<CalendarEvent[]>({ queryKey: EVENTS_KEY }, (events) =>
          events?.map((current) => (eventKey(current) === eventKey(event) ? saved : current)),
        );
      }
      return queryClient.invalidateQueries({ queryKey: EVENTS_KEY });
    },
  });
}

export function useDeleteEvent() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ event, scope }: { event: CalendarEvent; scope?: UpdateScope }) =>
      unwrap(api.DELETE('/api/v1/events/{id}', { params: target(event, scope) })),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: EVENTS_KEY }),
  });
}
