import { fileURLToPath } from 'node:url';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { createDatabase } from './client.js';

const url = process.env.DATABASE_URL;
if (!url) {
  console.error('Falta DATABASE_URL. Revisa tu archivo .env.');
  process.exit(1);
}

const database = createDatabase(url, (error) => console.error(error));
try {
  await migrate(database.db, { migrationsFolder: fileURLToPath(new URL('./migrations', import.meta.url)) });
  console.log('Migraciones aplicadas.');
} finally {
  await database.close();
}
