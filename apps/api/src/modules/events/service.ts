import { and, eq, exists, gt, inArray, isNotNull, isNull, lt, or, sql, type AnyColumn, type SQL } from 'drizzle-orm';
import type { Db } from '../../db/client.js';
import { calendars, eventExceptions, events } from '../../db/schema.js';
import { AppError, validationError } from '../../errors.js';
import type { User } from '../auth/schemas.js';
import { calendarNotFound, ownedCalendars } from '../calendars/service.js';
import {
  addDays,
  assertValidSeries,
  continueFrom,
  datesNear,
  daysBetween,
  endBefore,
  findOccurrenceDate,
  firstMatchingDate,
  formatRule,
  occurrenceKey,
  parseRule,
  RuleError,
  sameTiming,
  shiftRule,
  startDateOf,
  timingOn,
  type Rule,
  type Series,
  type Timing,
} from './recurrence.js';
import {
  eventInputSchema,
  type DeleteEventQuery,
  type Event,
  type EventInput,
  type ListEventsQuery,
  type UpdateEvent,
  type UpdateEventQuery,
} from './schemas.js';

type EventRow = typeof events.$inferSelect;
type ExceptionRow = typeof eventExceptions.$inferSelect;
type Transaction = Parameters<Parameters<Db['transaction']>[0]>[0];

const TIMING_FIELDS = ['allDay', 'startsAt', 'endsAt', 'timezone', 'startDate', 'endDate'] as const;
const TEXT_FIELDS = ['title', 'description', 'location'] as const;
const NO_TIMING = { allDay: null, startsAt: null, endsAt: null, timezone: null, startDate: null, endDate: null };

function eventNotFound(): AppError {
  return new AppError(404, 'EVENT_NOT_FOUND', 'El evento no existe.');
}

function occurrenceNotFound(): AppError {
  return new AppError(404, 'OCCURRENCE_NOT_FOUND', 'La ocurrencia no existe.');
}

/** Convierte los errores de la regla en errores de validación. */
function checkRule<T>(action: () => T): T {
  try {
    return action();
  } catch (error) {
    if (error instanceof RuleError) throw validationError([{ path: 'rrule', message: error.message }]);
    throw error;
  }
}

// --- Entre filas y eventos

type TimingColumns = Pick<EventRow, 'startsAt' | 'endsAt' | 'timezone' | 'startDate' | 'endDate'> & {
  allDay: boolean | null;
};

function toOffsetIso(date: Date, timeZone: string): string {
  return Temporal.Instant.fromEpochMilliseconds(date.getTime()).toString({ timeZone });
}

/** Fechas de una fila, o null en una excepción que conserva las de la serie. */
function timingOf(row: TimingColumns): Timing | null {
  const { allDay, startsAt, endsAt, timezone, startDate, endDate } = row;
  if (allDay && startDate && endDate) return { allDay: true, startDate, endDate };
  if (allDay === false && startsAt && endsAt && timezone) {
    return {
      allDay: false,
      startsAt: toOffsetIso(startsAt, timezone),
      endsAt: toOffsetIso(endsAt, timezone),
      timezone,
    };
  }
  return null;
}

function eventTiming(row: EventRow): Timing {
  const timing = timingOf(row);
  // La restricción events_timing lo impide.
  if (!timing) throw new Error(`El evento ${row.id} tiene fechas inconsistentes`);
  return timing;
}

/** Columnas de fecha completas: al cambiar de tipo, las del otro quedan en null. */
function timingColumns(timing: Timing) {
  return timing.allDay
    ? { ...NO_TIMING, ...timing }
    : { ...NO_TIMING, ...timing, startsAt: new Date(timing.startsAt), endsAt: new Date(timing.endsAt) };
}

function seriesOf(row: EventRow): Series | null {
  if (row.rrule === null) return null;
  const timing = eventTiming(row);
  return { timing, rule: parseRule(row.rrule, timing) };
}

function toEvent(row: EventRow): Event {
  const { id, calendarId, title, description, location, rrule } = row;
  const timing = eventTiming(row);
  const occurrenceStart = rrule === null ? null : timing.allDay ? timing.startDate : timing.startsAt;
  return { id, calendarId, title, description, location, rrule, occurrenceStart, ...timing };
}

/** Una ocurrencia de la serie con sus cambios propios. */
function toOccurrence(row: EventRow, original: Timing, exception?: ExceptionRow): Event {
  const { id, calendarId, rrule } = row;
  return {
    id,
    calendarId,
    title: exception?.title ?? row.title,
    description: exception?.description ?? row.description,
    location: exception?.location ?? row.location,
    rrule,
    occurrenceStart: original.allDay ? original.startDate : original.startsAt,
    ...((exception && timingOf(exception)) ?? original),
  };
}

function exceptionKey(exception: ExceptionRow): string {
  const { originalStartDate, originalStartsAt } = exception;
  if (originalStartDate) return originalStartDate;
  if (originalStartsAt) return originalStartsAt.toISOString();
  throw new Error(`La excepción ${exception.id} no tiene inicio original`);
}

function originalColumns(original: Timing) {
  return original.allDay
    ? { originalStartDate: original.startDate, originalStartsAt: null }
    : { originalStartDate: null, originalStartsAt: new Date(original.startsAt) };
}

// --- Cambios

function inputTiming(input: EventInput, user: User): Timing {
  return input.allDay
    ? { allDay: true, startDate: input.startDate, endDate: input.endDate }
    : {
        allDay: false,
        startsAt: input.startsAt,
        endsAt: input.endsAt,
        timezone: input.timezone ?? user.timezone,
      };
}

type EventText = Pick<Event, 'calendarId' | (typeof TEXT_FIELDS)[number]>;

/** Combina los valores actuales con los cambios y valida el resultado completo. */
function mergeChanges(current: EventText, currentTiming: Timing, changes: UpdateEvent, user: User) {
  const { calendarId, title, description, location } = current;
  const { rrule: _rrule, ...otherChanges } = changes;
  const allDay = changes.allDay ?? currentTiming.allDay;
  const result = eventInputSchema.safeParse({
    calendarId,
    title,
    description,
    location,
    ...(allDay === currentTiming.allDay && currentTiming),
    ...otherChanges,
    allDay,
  });
  if (!result.success) {
    throw validationError(
      result.error.issues.map((issue) => ({ path: issue.path.join('.'), message: issue.message })),
    );
  }
  const input = result.data;
  const text = {
    calendarId: input.calendarId,
    title: input.title,
    description: input.description ?? '',
    location: input.location ?? '',
  };
  return { text, timing: inputTiming(input, user) };
}

function changesTiming(changes: UpdateEvent): boolean {
  return TIMING_FIELDS.some((field) => changes[field] !== undefined);
}

/** Lo que queda de una excepción cuando su ocurrencia recibe cambios de toda la serie. */
function withoutChanged(exception: ExceptionRow, changes: UpdateEvent): ExceptionRow {
  const kept = { ...exception, ...(changesTiming(changes) && NO_TIMING) };
  for (const field of TEXT_FIELDS) if (changes[field] !== undefined) kept[field] = null;
  return kept;
}

function isEmpty(exception: ExceptionRow): boolean {
  return !exception.isCancelled && exception.allDay === null && TEXT_FIELDS.every((field) => exception[field] === null);
}

// --- Búsqueda

function matchesText(q: string, ...fields: (AnyColumn | SQL)[]): SQL<boolean> {
  const text = sql`concat_ws(' ', ${sql.join(fields, sql`, `)})`;
  return sql<boolean>`strpos(lower(unaccent(${text})), lower(unaccent(${q}))) > 0`;
}

export function createEventService(db: Db) {
  async function assertOwnsCalendar(tx: Transaction, userId: string, calendarId: string): Promise<void> {
    // El bloqueo evita guardar un evento en un calendario que se está eliminando.
    const found = await tx
      .select({ id: calendars.id })
      .from(calendars)
      .where(and(eq(calendars.id, calendarId), ownedCalendars(userId)))
      .for('share');
    if (found.length === 0) throw calendarNotFound();
  }

  /** Bloquea el evento: los cambios de una misma serie se aplican de uno en uno. */
  async function lockEvent(tx: Transaction, user: User, id: string): Promise<EventRow> {
    const [row] = await tx
      .select({ event: events })
      .from(events)
      .innerJoin(calendars, eq(calendars.id, events.calendarId))
      .where(and(eq(events.id, id), isNull(events.deletedAt), ownedCalendars(user.id)))
      .for('update', { of: events });
    if (!row) throw eventNotFound();
    return row.event;
  }

  async function saveEvent(tx: Transaction, id: string, values: Partial<EventRow>): Promise<EventRow> {
    const [row] = await tx.update(events).set(values).where(eq(events.id, id)).returning();
    if (!row) throw eventNotFound();
    return row;
  }

  /** Valida `scope` y localiza la ocurrencia. En `all` sin ocurrencia, es la primera. */
  async function resolveTarget(tx: Transaction, row: EventRow, series: Series, query: DeleteEventQuery) {
    const { scope, occurrenceStart } = query;
    if (!scope) throw validationError([{ path: 'scope', message: 'Es obligatorio en eventos que se repiten.' }]);
    if (!occurrenceStart && scope !== 'all') {
      throw validationError([{ path: 'occurrenceStart', message: 'Es obligatorio con this y following.' }]);
    }
    const start = startDateOf(series.timing);
    const date = occurrenceStart ? findOccurrenceDate(series, occurrenceStart) : start;
    if (date === null) throw occurrenceNotFound();
    const original = timingOn(series.timing, date);
    const key = occurrenceKey(original);

    const exceptions = await tx.select().from(eventExceptions).where(eq(eventExceptions.eventId, row.id));
    const exception = exceptions.find((candidate) => exceptionKey(candidate) === key);
    if (occurrenceStart && exception?.isCancelled) throw occurrenceNotFound();
    return {
      date,
      original,
      key,
      exceptions,
      exception,
      // Desde la primera ocurrencia, "este y los siguientes" son todos.
      scope: scope === 'following' && date === start ? 'all' : scope,
    };
  }

  type Target = Awaited<ReturnType<typeof resolveTarget>>;

  async function saveException(
    tx: Transaction,
    row: EventRow,
    { original, exception }: Target,
    values: Partial<ExceptionRow>,
  ): Promise<ExceptionRow | undefined> {
    let saved: ExceptionRow | undefined;
    if (exception) {
      [saved] = await tx
        .update(eventExceptions)
        .set(values)
        .where(eq(eventExceptions.id, exception.id))
        .returning();
    } else {
      [saved] = await tx
        .insert(eventExceptions)
        .values({ ...values, ...originalColumns(original), eventId: row.id })
        .returning();
    }
    if (saved && isEmpty(saved)) await deleteExceptions(tx, [saved]);
    // La serie cuenta como modificada, para la sincronización futura.
    await saveEvent(tx, row.id, { updatedAt: new Date() });
    return saved;
  }

  async function deleteExceptions(tx: Transaction, exceptions: ExceptionRow[]): Promise<void> {
    if (exceptions.length === 0) return;
    await tx.delete(eventExceptions).where(
      inArray(
        eventExceptions.id,
        exceptions.map(({ id }) => id),
      ),
    );
  }

  async function updateOccurrence(
    tx: Transaction,
    user: User,
    row: EventRow,
    target: Target,
    changes: UpdateEvent,
  ): Promise<Event> {
    if (changes.rrule !== undefined) {
      throw validationError([{ path: 'rrule', message: 'La repetición se cambia en esta y las siguientes, o en todas.' }]);
    }
    if (changes.calendarId !== undefined && changes.calendarId !== row.calendarId) {
      throw validationError([
        { path: 'calendarId', message: 'El calendario se cambia en esta y las siguientes, o en todas.' },
      ]);
    }
    const { original, exception } = target;
    const current = toOccurrence(row, original, exception);
    const { text, timing } = mergeChanges(current, timingWithin(current), changes, user);
    const saved = await saveException(tx, row, target, {
      title: text.title === row.title ? null : text.title,
      description: text.description === row.description ? null : text.description,
      location: text.location === row.location ? null : text.location,
      ...(sameTiming(timing, original) ? NO_TIMING : timingColumns(timing)),
    });
    return toOccurrence(row, original, saved);
  }

  /** Edita la serie completa (o un evento simple), o la divide y edita la parte nueva. */
  async function updateSeries(
    tx: Transaction,
    user: User,
    row: EventRow,
    series: Series | null,
    target: Target | null,
    changes: UpdateEvent,
    discardExceptions: boolean,
  ): Promise<Event> {
    const firstTiming = eventTiming(row);
    const split = target?.scope === 'following';
    const movesTiming = changesTiming(changes);
    // Si la ocurrencia ya se había movido, el usuario edita las fechas que ve.
    const moved = movesTiming && target?.exception ? timingOf(target.exception) : null;
    const base = moved ?? target?.original ?? firstTiming;
    const { text, timing: edited } = mergeChanges(row, base, changes, user);

    // Las fechas recibidas son las de la ocurrencia editada: la serie se desplaza lo mismo.
    const oldStart = split ? target.date : startDateOf(firstTiming);
    const newStart = target
      ? addDays(oldStart, daysBetween(startDateOf(base), startDateOf(edited)))
      : startDateOf(edited);
    let timing = !split && !movesTiming ? firstTiming : target ? timingOn(edited, newStart) : edited;

    const rule = checkRule((): Rule | null => {
      if (changes.rrule === null) return null;
      if (changes.rrule !== undefined) return parseRule(changes.rrule, timing);
      if (!series) return null;
      return shiftRule(split ? continueFrom(series, target.date) : series.rule, oldStart, newStart);
    });
    // Una regla nueva para toda la serie puede no incluir su inicio: empieza en la primera fecha que cumpla.
    if (rule && changes.rrule && target && !split) {
      timing = timingOn(timing, checkRule(() => firstMatchingDate({ timing, rule })));
    }
    const updated = rule && { timing, rule };
    if (updated) checkRule(() => assertValidSeries(updated));

    // Una excepción sobrevive si su ocurrencia original sigue existiendo en la serie.
    const affected = (target?.exceptions ?? [])
      .filter((exception) => !split || exceptionKey(exception) >= target.key)
      .map((exception) => (exception === target?.exception ? withoutChanged(exception, changes) : exception));
    const survives = (exception: ExceptionRow) =>
      !isEmpty(exception) && updated !== null && findOccurrenceDate(updated, exceptionKey(exception)) !== null;
    const lost = affected.filter((exception) => !isEmpty(exception) && !survives(exception));
    if (lost.length > 0 && !discardExceptions) {
      throw new AppError(
        409,
        'EXCEPTIONS_WOULD_BE_LOST',
        `Este cambio descarta lo que modificaste o eliminaste por separado en ${lost.length} ` +
          `${lost.length === 1 ? 'ocurrencia' : 'ocurrencias'} de la serie.`,
      );
    }

    if (text.calendarId !== row.calendarId) await assertOwnsCalendar(tx, user.id, text.calendarId);
    const values = { ...text, ...timingColumns(timing), allDay: timing.allDay, rrule: rule && formatRule(rule, timing) };

    let saved: EventRow;
    if (split && series) {
      await saveEvent(tx, row.id, { rrule: formatRule(endBefore(series.rule, target.date), series.timing) });
      const [created] = await tx.insert(events).values(values).returning();
      if (!created) throw new Error('No se pudo crear la serie nueva');
      saved = created;
    } else {
      saved = await saveEvent(tx, row.id, values);
    }

    await deleteExceptions(
      tx,
      affected.filter((exception) => !survives(exception)),
    );
    for (const { id, title, description, location, ...exception } of affected.filter(survives)) {
      const { allDay, startsAt, endsAt, timezone, startDate, endDate } = exception;
      await tx
        .update(eventExceptions)
        .set({
          eventId: saved.id,
          title,
          description,
          location,
          allDay,
          startsAt,
          endsAt,
          timezone,
          startDate,
          endDate,
        })
        .where(eq(eventExceptions.id, id));
    }
    return toEvent(saved);
  }

  return {
    async list(user: User, { from, to, calendarIds, q }: ListEventsQuery): Promise<Event[]> {
      const start = Temporal.Instant.from(from).toZonedDateTimeISO(user.timezone);
      const end = Temporal.Instant.from(to).toZonedDateTimeISO(user.timezone);
      if (Temporal.ZonedDateTime.compare(end, start) <= 0) {
        throw validationError([{ path: 'to', message: 'Debe ser posterior a from.' }]);
      }
      if (Temporal.ZonedDateTime.compare(end, start.add({ years: 1 })) > 0) {
        throw validationError([{ path: 'to', message: 'El rango admite un máximo de 1 año.' }]);
      }

      // Un evento de todo el día no tiene zona: se compara con los días que
      // toca el rango en la zona del usuario.
      const rangeStart = new Date(from);
      const rangeEnd = new Date(to);
      const firstDay = start.toPlainDate().toString();
      const lastDay = end.subtract({ milliseconds: 1 }).toPlainDate().toString();
      const inRange = (table: typeof events | typeof eventExceptions) =>
        or(
          and(lt(table.startsAt, rangeEnd), gt(table.endsAt, rangeStart)),
          and(sql`${table.startDate} <= ${lastDay}`, gt(table.endDate, firstDay)),
        );
      const touchesRange = (timing: Timing) =>
        timing.allDay
          ? timing.startDate <= lastDay && timing.endDate > firstDay
          : Date.parse(timing.startsAt) < rangeEnd.getTime() && Date.parse(timing.endsAt) > rangeStart.getTime();

      // De las series se traen las que ya empezaron, y las que tienen una ocurrencia
      // movida al rango aunque la serie empiece después.
      const mayRepeatInRange = and(
        isNotNull(events.rrule),
        or(
          lt(events.startsAt, rangeEnd),
          sql`${events.startDate} <= ${lastDay}`,
          exists(
            db
              .select({ id: eventExceptions.id })
              .from(eventExceptions)
              .where(and(eq(eventExceptions.eventId, events.id), inRange(eventExceptions))),
          ),
        ),
      );
      const matches = q ? matchesText(q, events.title, events.description, events.location) : sql<boolean>`true`;
      const rows = await db
        .select({ event: events, matches })
        .from(events)
        .innerJoin(calendars, eq(calendars.id, events.calendarId))
        .where(
          and(
            ownedCalendars(user.id),
            isNull(events.deletedAt),
            calendarIds && inArray(events.calendarId, calendarIds),
            or(and(isNull(events.rrule), inRange(events), matches), mayRepeatInRange),
          ),
        );

      const seriesIds = rows.filter(({ event }) => event.rrule !== null).map(({ event }) => event.id);
      const exceptionMatches = q
        ? matchesText(
            q,
            sql`coalesce(${eventExceptions.title}, ${events.title})`,
            sql`coalesce(${eventExceptions.description}, ${events.description})`,
            sql`coalesce(${eventExceptions.location}, ${events.location})`,
          )
        : sql<boolean>`true`;
      const exceptions = seriesIds.length
        ? await db
            .select({ exception: eventExceptions, matches: exceptionMatches })
            .from(eventExceptions)
            .innerJoin(events, eq(events.id, eventExceptions.eventId))
            .where(inArray(eventExceptions.eventId, seriesIds))
        : [];
      const exceptionsBySeries = Map.groupBy(exceptions, ({ exception }) => exception.eventId);

      const found = rows.flatMap(({ event: row, matches: seriesMatches }) => {
        const series = seriesOf(row);
        if (!series) return [toEvent(row)];
        const own = exceptionsBySeries.get(row.id) ?? [];
        const exceptionKeys = new Set(own.map(({ exception }) => exceptionKey(exception)));
        const regular = seriesMatches
          ? datesNear(series, firstDay, lastDay)
              .map((date) => timingOn(series.timing, date))
              .filter((timing) => touchesRange(timing) && !exceptionKeys.has(occurrenceKey(timing)))
              .map((timing) => toOccurrence(row, timing))
          : [];
        const changed = own.flatMap(({ exception, matches: exceptionMatch }) => {
          if (exception.isCancelled || !exceptionMatch) return [];
          const date = findOccurrenceDate(series, exceptionKey(exception));
          if (date === null) return [];
          const original = timingOn(series.timing, date);
          return touchesRange(timingOf(exception) ?? original) ? [toOccurrence(row, original, exception)] : [];
        });
        return [...regular, ...changed];
      });

      const startOf = (event: Event) =>
        event.allDay
          ? Temporal.PlainDate.from(event.startDate).toZonedDateTime(user.timezone).epochMilliseconds
          : Date.parse(event.startsAt);
      return found
        .map((event) => ({ event, start: startOf(event) }))
        .sort(
          (a, b) =>
            a.start - b.start ||
            Number(b.event.allDay) - Number(a.event.allDay) ||
            a.event.title.localeCompare(b.event.title, 'es') ||
            a.event.id.localeCompare(b.event.id),
        )
        .map(({ event }) => event);
    },

    async get(user: User, id: string): Promise<Event> {
      const [row] = await db
        .select({ event: events })
        .from(events)
        .innerJoin(calendars, eq(calendars.id, events.calendarId))
        .where(and(eq(events.id, id), isNull(events.deletedAt), ownedCalendars(user.id)));
      if (!row) throw eventNotFound();
      return toEvent(row.event);
    },

    create(user: User, input: EventInput): Promise<Event> {
      const { calendarId, title, description, location } = input;
      const timing = inputTiming(input, user);
      const rrule = checkRule(() => {
        if (!input.rrule) return null;
        const rule = parseRule(input.rrule, timing);
        assertValidSeries({ timing, rule });
        return formatRule(rule, timing);
      });
      return db.transaction(async (tx) => {
        await assertOwnsCalendar(tx, user.id, calendarId);
        const [row] = await tx
          .insert(events)
          .values({ calendarId, title, description, location, rrule, ...timingColumns(timing), allDay: timing.allDay })
          .returning();
        if (!row) throw new Error('No se pudo crear el evento');
        return toEvent(row);
      });
    },

    update(user: User, id: string, changes: UpdateEvent, query: UpdateEventQuery): Promise<Event> {
      return db.transaction(async (tx) => {
        const row = await lockEvent(tx, user, id);
        const series = seriesOf(row);
        if (!series) {
          assertSingleScope(query);
          return updateSeries(tx, user, row, null, null, changes, false);
        }
        const target = await resolveTarget(tx, row, series, query);
        return target.scope === 'this'
          ? updateOccurrence(tx, user, row, target, changes)
          : updateSeries(tx, user, row, series, target, changes, query.discardExceptions);
      });
    },

    remove(user: User, id: string, query: DeleteEventQuery): Promise<void> {
      return db.transaction(async (tx) => {
        const row = await lockEvent(tx, user, id);
        const series = seriesOf(row);
        if (!series) {
          assertSingleScope(query);
          await saveEvent(tx, id, { deletedAt: new Date() });
          return;
        }
        const target = await resolveTarget(tx, row, series, query);
        if (target.scope === 'all') {
          await saveEvent(tx, id, { deletedAt: new Date() });
        } else if (target.scope === 'this') {
          const cancelled = { isCancelled: true, title: null, description: null, location: null, ...NO_TIMING };
          await saveException(tx, row, target, cancelled);
        } else {
          await saveEvent(tx, id, { rrule: formatRule(endBefore(series.rule, target.date), series.timing) });
          await deleteExceptions(
            tx,
            target.exceptions.filter((exception) => exceptionKey(exception) >= target.key),
          );
        }
      });
    },
  };
}

function timingWithin(event: Event): Timing {
  return event.allDay
    ? { allDay: true, startDate: event.startDate, endDate: event.endDate }
    : { allDay: false, startsAt: event.startsAt, endsAt: event.endsAt, timezone: event.timezone };
}

/** Un cliente que cree que el evento se repite tiene datos viejos: no se adivina qué quiso hacer. */
function assertSingleScope({ scope }: DeleteEventQuery): void {
  if (scope && scope !== 'all') {
    throw validationError([{ path: 'scope', message: 'Este evento no se repite.' }]);
  }
}

export type EventService = ReturnType<typeof createEventService>;
