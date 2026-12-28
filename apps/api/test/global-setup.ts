import { recreateDatabase } from '../scripts/test-database.js';

export default async function setup(): Promise<void> {
  await recreateDatabase('vitest');
}
