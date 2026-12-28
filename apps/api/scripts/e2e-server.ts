import { recreateDatabase } from './test-database.js';

process.env.DATABASE_URL = await recreateDatabase('e2e');
await import('../src/server.js');
