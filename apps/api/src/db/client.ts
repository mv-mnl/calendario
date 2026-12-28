import { drizzle } from 'drizzle-orm/node-postgres';
import pg from 'pg';
import * as schema from './schema.js';

export type Database = ReturnType<typeof createDatabase>;
export type Db = Database['db'];

export function createDatabase(url: string, onError: (error: Error) => void) {
  const pool = new pg.Pool({ connectionString: url, connectionTimeoutMillis: 3000 });
  // Sin este manejador, perder una conexión inactiva detendría el proceso.
  pool.on('error', onError);

  return {
    db: drizzle(pool, { schema }),
    ping: async () => {
      await pool.query('select 1');
    },
    close: () => pool.end(),
  };
}
