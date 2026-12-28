import { createHash, randomBytes } from 'node:crypto';
import { hash, verify } from '@node-rs/argon2';
import { and, eq, gt, lte } from 'drizzle-orm';
import type { Config } from '../../config.js';
import type { Db } from '../../db/client.js';
import { calendars, sessions, users } from '../../db/schema.js';
import { AppError } from '../../errors.js';
import type { User } from './schemas.js';

const DAY_MS = 24 * 60 * 60 * 1000;
export const SESSION_DURATION_MS = 30 * DAY_MS;
/** Renueva como máximo una vez al día, para no escribir en cada petición. */
const RENEW_BELOW_MS = SESSION_DURATION_MS - DAY_MS;

// Argon2id (algoritmo predeterminado de la librería) con los mínimos de OWASP.
const ARGON2_OPTIONS = { memoryCost: 19456, timeCost: 2, parallelism: 1 };

const userColumns = { id: users.id, email: users.email, timezone: users.timezone };

export interface ActiveSession {
  id: string;
  user: User;
  renewed: boolean;
}

function hashToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

export function createAuthService(db: Db, config: Pick<Config, 'ALLOW_REGISTRATION' | 'DEFAULT_TIMEZONE'>) {
  // Se verifica cuando el correo no existe, para que la respuesta tarde lo mismo.
  const dummyHash = hash(randomBytes(16).toString('hex'), ARGON2_OPTIONS);

  async function createSession(tx: Pick<Db, 'insert'>, userId: string): Promise<string> {
    const token = randomBytes(32).toString('base64url');
    await tx.insert(sessions).values({
      userId,
      tokenHash: hashToken(token),
      expiresAt: new Date(Date.now() + SESSION_DURATION_MS),
    });
    return token;
  }

  return {
    async register(email: string, password: string): Promise<{ user: User; token: string }> {
      if (!config.ALLOW_REGISTRATION) {
        throw new AppError(403, 'REGISTRATION_DISABLED', 'El registro está desactivado.');
      }
      const passwordHash = await hash(password, ARGON2_OPTIONS);
      return db.transaction(async (tx) => {
        const [user] = await tx
          .insert(users)
          .values({ email, passwordHash, timezone: config.DEFAULT_TIMEZONE })
          .onConflictDoNothing({ target: users.email })
          .returning(userColumns);
        if (!user) throw new AppError(409, 'EMAIL_TAKEN', 'Ya existe una cuenta con ese correo.');

        await tx.insert(calendars).values({ userId: user.id, name: 'Personal', color: '#3b82f6' });
        return { user, token: await createSession(tx, user.id) };
      });
    },

    async login(email: string, password: string): Promise<{ user: User; token: string }> {
      const [found] = await db
        .select({ user: userColumns, passwordHash: users.passwordHash })
        .from(users)
        .where(eq(users.email, email));
      const matches = await verify(found?.passwordHash ?? (await dummyHash), password);
      if (!found || !matches) {
        throw new AppError(401, 'INVALID_CREDENTIALS', 'El correo o la contraseña no son correctos.');
      }

      await db.delete(sessions).where(lte(sessions.expiresAt, new Date()));
      return { user: found.user, token: await createSession(db, found.user.id) };
    },

    async findSession(token: string): Promise<ActiveSession | null> {
      const now = Date.now();
      const [row] = await db
        .select({ id: sessions.id, expiresAt: sessions.expiresAt, user: userColumns })
        .from(sessions)
        .innerJoin(users, eq(users.id, sessions.userId))
        .where(and(eq(sessions.tokenHash, hashToken(token)), gt(sessions.expiresAt, new Date(now))));
      if (!row) return null;

      const renewed = row.expiresAt.getTime() - now < RENEW_BELOW_MS;
      if (renewed) {
        await db
          .update(sessions)
          .set({ expiresAt: new Date(now + SESSION_DURATION_MS) })
          .where(eq(sessions.id, row.id));
      }
      return { id: row.id, user: row.user, renewed };
    },

    async deleteSession(id: string): Promise<void> {
      await db.delete(sessions).where(eq(sessions.id, id));
    },

    async updateUser(id: string, changes: { timezone: string }): Promise<User> {
      const [user] = await db.update(users).set(changes).where(eq(users.id, id)).returning(userColumns);
      if (!user) throw new AppError(401, 'UNAUTHENTICATED', 'Inicia sesión para continuar.');
      return user;
    },
  };
}

export type AuthService = ReturnType<typeof createAuthService>;
