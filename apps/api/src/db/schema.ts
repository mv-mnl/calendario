import { sql } from 'drizzle-orm';
import { boolean, check, date, index, pgTable, text, timestamp, unique, uuid } from 'drizzle-orm/pg-core';

const instant = (name: string) => timestamp(name, { withTimezone: true });

const timestamps = {
  createdAt: instant('created_at').notNull().defaultNow(),
  updatedAt: instant('updated_at')
    .notNull()
    .defaultNow()
    .$onUpdate(() => new Date()),
};

export const users = pgTable(
  'users',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    email: text('email').notNull().unique(),
    passwordHash: text('password_hash').notNull(),
    timezone: text('timezone').notNull(),
    ...timestamps,
  },
  (table) => [check('users_email_lowercase', sql`${table.email} = lower(${table.email})`)],
);

export const sessions = pgTable(
  'sessions',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    /** SHA-256 del token. El token nunca se guarda. */
    tokenHash: text('token_hash').notNull().unique(),
    expiresAt: instant('expires_at').notNull(),
    ...timestamps,
  },
  (table) => [index('sessions_user_id_idx').on(table.userId), index('sessions_expires_at_idx').on(table.expiresAt)],
);

export const calendars = pgTable(
  'calendars',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    color: text('color').notNull(),
    isVisible: boolean('is_visible').notNull().default(true),
    ...timestamps,
    deletedAt: instant('deleted_at'),
  },
  (table) => [
    index('calendars_user_id_idx').on(table.userId),
    check('calendars_color_hex', sql`${table.color} ~ '^#[0-9a-f]{6}$'`),
  ],
);

/**
 * Un evento tiene hora (startsAt, endsAt y timezone) o es de todo el día
 * (startDate y endDate, fechas sin zona con final exclusivo). Nunca ambos.
 */
export const events = pgTable(
  'events',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    calendarId: uuid('calendar_id')
      .notNull()
      .references(() => calendars.id, { onDelete: 'cascade' }),
    title: text('title').notNull(),
    description: text('description').notNull().default(''),
    location: text('location').notNull().default(''),
    allDay: boolean('all_day').notNull(),
    startsAt: instant('starts_at'),
    endsAt: instant('ends_at'),
    timezone: text('timezone'),
    startDate: date('start_date', { mode: 'string' }),
    endDate: date('end_date', { mode: 'string' }),
    /** Regla RFC 5545 sin DTSTART. Las fechas de la fila son las de la primera ocurrencia. */
    rrule: text('rrule'),
    ...timestamps,
    deletedAt: instant('deleted_at'),
  },
  (table) => [
    index('events_calendar_id_starts_at_idx').on(table.calendarId, table.startsAt),
    index('events_calendar_id_start_date_idx').on(table.calendarId, table.startDate),
    check(
      'events_timing',
      sql`case when ${table.allDay}
        then num_nonnulls(${table.startDate}, ${table.endDate}) = 2
          and num_nonnulls(${table.startsAt}, ${table.endsAt}, ${table.timezone}) = 0
          and ${table.endDate} > ${table.startDate}
        else num_nonnulls(${table.startDate}, ${table.endDate}) = 0
          and num_nonnulls(${table.startsAt}, ${table.endsAt}, ${table.timezone}) = 3
          and ${table.endsAt} > ${table.startsAt}
        end`,
    ),
  ],
);

/**
 * Cambios de una sola ocurrencia, identificada por la serie y su inicio original.
 * Un campo en null conserva el valor de la serie.
 */
export const eventExceptions = pgTable(
  'event_exceptions',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    eventId: uuid('event_id')
      .notNull()
      .references(() => events.id, { onDelete: 'cascade' }),
    originalStartsAt: instant('original_starts_at'),
    originalStartDate: date('original_start_date', { mode: 'string' }),
    isCancelled: boolean('is_cancelled').notNull().default(false),
    title: text('title'),
    description: text('description'),
    location: text('location'),
    allDay: boolean('all_day'),
    startsAt: instant('starts_at'),
    endsAt: instant('ends_at'),
    timezone: text('timezone'),
    startDate: date('start_date', { mode: 'string' }),
    endDate: date('end_date', { mode: 'string' }),
    ...timestamps,
  },
  (table) => [
    unique('event_exceptions_original_starts_at_unique').on(table.eventId, table.originalStartsAt),
    unique('event_exceptions_original_start_date_unique').on(table.eventId, table.originalStartDate),
    check('event_exceptions_original', sql`num_nonnulls(${table.originalStartsAt}, ${table.originalStartDate}) = 1`),
    check(
      'event_exceptions_timing',
      sql`case
        when ${table.allDay} is null
          then num_nonnulls(${table.startsAt}, ${table.endsAt}, ${table.timezone}, ${table.startDate}, ${table.endDate}) = 0
        when ${table.allDay}
          then num_nonnulls(${table.startDate}, ${table.endDate}) = 2
            and num_nonnulls(${table.startsAt}, ${table.endsAt}, ${table.timezone}) = 0
            and ${table.endDate} > ${table.startDate}
        else num_nonnulls(${table.startDate}, ${table.endDate}) = 0
          and num_nonnulls(${table.startsAt}, ${table.endsAt}, ${table.timezone}) = 3
          and ${table.endsAt} > ${table.startsAt}
        end`,
    ),
  ],
);
