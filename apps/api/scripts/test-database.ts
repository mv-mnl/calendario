import { fileURLToPath } from 'node:url';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import pg from 'pg';
import { createDatabase } from '../src/db/client.js';

/** URL de una base hermana de la de desarrollo, con un sufijo. */
export function siblingDatabaseUrl(suffix: 'vitest' | 'e2e'): string {
  if (!process.env.DATABASE_URL) throw new Error('Falta DATABASE_URL para las pruebas');
  const url = new URL(process.env.DATABASE_URL);
  url.pathname += `_${suffix}`;
  return url.href;
}

/** Recrea una base exclusiva para pruebas. Nunca toca la de desarrollo. */
export async function recreateDatabase(suffix: 'vitest' | 'e2e'): Promise<string> {
  const url = siblingDatabaseUrl(suffix);
  const name = pg.escapeIdentifier(new URL(url).pathname.slice(1));
  const admin = new pg.Client({ connectionString: process.env.DATABASE_URL });
  await admin.connect();
  await admin.query(`drop database if exists ${name} with (force)`);
  await admin.query(`create database ${name}`);
  await admin.end();

  const database = createDatabase(url, () => {});
  await migrate(database.db, { migrationsFolder: fileURLToPath(new URL('../src/db/migrations', import.meta.url)) });
  await database.close();
  return url;
}
