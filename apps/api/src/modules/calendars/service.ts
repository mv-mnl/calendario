import { and, asc, eq, isNull } from 'drizzle-orm';
import type { Db } from '../../db/client.js';
import { calendars, events } from '../../db/schema.js';
import { AppError } from '../../errors.js';
import type { Calendar, CreateCalendar, UpdateCalendar } from './schemas.js';

const calendarColumns = {
  id: calendars.id,
  name: calendars.name,
  color: calendars.color,
  isVisible: calendars.isVisible,
};

export function calendarNotFound(): AppError {
  return new AppError(404, 'CALENDAR_NOT_FOUND', 'El calendario no existe.');
}

/** Calendarios sin eliminar del usuario. Toda consulta de calendarios o eventos parte de aquí. */
export function ownedCalendars(userId: string) {
  return and(eq(calendars.userId, userId), isNull(calendars.deletedAt));
}

export function createCalendarService(db: Db) {
  return {
    list(userId: string): Promise<Calendar[]> {
      return db
        .select(calendarColumns)
        .from(calendars)
        .where(ownedCalendars(userId))
        .orderBy(asc(calendars.createdAt), asc(calendars.id));
    },

    async create(userId: string, input: CreateCalendar): Promise<Calendar> {
      const [calendar] = await db
        .insert(calendars)
        .values({ ...input, userId })
        .returning(calendarColumns);
      if (!calendar) throw new Error('No se pudo crear el calendario');
      return calendar;
    },

    async update(userId: string, id: string, changes: UpdateCalendar): Promise<Calendar> {
      const [calendar] = await db
        .update(calendars)
        .set(changes)
        .where(and(eq(calendars.id, id), ownedCalendars(userId)))
        .returning(calendarColumns);
      if (!calendar) throw calendarNotFound();
      return calendar;
    },

    /** Borrado lógico del calendario y de sus eventos. */
    async remove(userId: string, id: string): Promise<void> {
      const deletedAt = new Date();
      await db.transaction(async (tx) => {
        const removed = await tx
          .update(calendars)
          .set({ deletedAt })
          .where(and(eq(calendars.id, id), ownedCalendars(userId)))
          .returning({ id: calendars.id });
        if (removed.length === 0) throw calendarNotFound();
        await tx
          .update(events)
          .set({ deletedAt })
          .where(and(eq(events.calendarId, id), isNull(events.deletedAt)));
      });
    },
  };
}

export type CalendarService = ReturnType<typeof createCalendarService>;
