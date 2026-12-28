import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
  testDir: 'e2e',
  outputDir: 'test-results',
  fullyParallel: true,
  workers: 4,
  timeout: 30_000,
  expect: { timeout: 7_000 },
  reporter: 'list',
  use: {
    baseURL: 'http://localhost:5173',
    locale: 'es-SV',
    // Distinta de la del usuario: el calendario debe seguir la suya, no la del navegador.
    timezoneId: 'Asia/Tokyo',
    screenshot: 'only-on-failure',
    trace: 'retain-on-failure',
  },
  projects: [
    { name: 'escritorio', use: { ...devices['Desktop Chrome'] }, testIgnore: /mobile/ },
    { name: 'celular', use: { ...devices['Pixel 7'] }, testMatch: /mobile/ },
  ],
});
