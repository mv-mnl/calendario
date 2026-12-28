import { randomInt, randomUUID } from 'node:crypto';
import AxeBuilder from '@axe-core/playwright';
import { test as base, expect, type Locator, type Page } from '@playwright/test';

export { expect };

/** Miércoles 10 de marzo de 2027 a mediodía en El Salvador. */
export const NOW = new Date('2027-03-10T12:00:00-06:00');
export const PASSWORD = 'clave de prueba 1';

export interface EventSeed {
  title: string;
  /** Sin horas, es de todo el día y `end` es exclusivo. */
  start: string;
  end: string;
  rrule?: string;
  location?: string;
}

export class CalendarApp {
  constructor(
    readonly page: Page,
    readonly email: string,
  ) {}

  /** Botones de la aplicación; los del segundo diálogo quedan al final. */
  button(name: string): Locator {
    return this.page.getByRole('button', { name, exact: true }).last();
  }

  /** Celda del mes o columna del día. */
  day(date: string): Locator {
    return this.page.locator(`.calendar-view [data-date="${date}"]`).first();
  }

  events(title: string): Locator {
    return this.page.locator('.calendar-view').getByText(title, { exact: true });
  }

  async register(): Promise<void> {
    await this.page.goto('/');
    await this.button('Crear una cuenta').click();
    await this.page.getByLabel('Correo').fill(this.email);
    await this.page.getByLabel('Contraseña').fill(PASSWORD);
    await this.button('Crear cuenta').click();
    await expect(this.page.locator('.view-title')).toHaveText('marzo de 2027');
  }

  /** Crea eventos por la API, para que cada prueba ejercite solo lo suyo. */
  async seed(...events: EventSeed[]): Promise<void> {
    const headers = { origin: 'http://localhost:5173' };
    const { calendars } = await (await this.page.request.get('/api/v1/calendars')).json();
    for (const { start, end, ...event } of events) {
      const times = start.includes('T')
        ? { allDay: false, startsAt: `${start}:00-06:00`, endsAt: `${end}:00-06:00` }
        : { allDay: true, startDate: start, endDate: end };
      const response = await this.page.request.post('/api/v1/events', {
        headers,
        data: { calendarId: calendars[0].id, ...event, ...times },
      });
      expect(response.status()).toBe(201);
    }
    await this.page.reload();
    await expect(this.page.locator('.view-title')).toBeVisible();
  }

  async drag(event: Locator, target: Locator): Promise<void> {
    const from = await event.boundingBox();
    const to = await target.boundingBox();
    if (!from || !to) throw new Error('El evento o el destino no se ven');
    const { mouse } = this.page;
    await mouse.move(from.x + 10, from.y + from.height / 2);
    await mouse.down();
    await mouse.move(from.x + 30, from.y + from.height / 2, { steps: 5 });
    await mouse.move(to.x + to.width / 2, to.y + to.height / 2, { steps: 10 });
    await mouse.up();
  }

  async expectClosed(): Promise<void> {
    await expect(this.page.getByRole('dialog')).toHaveCount(0);
  }

  async expectAccessible(): Promise<void> {
    const { violations } = await new AxeBuilder({ page: this.page })
      .withTags(['wcag2a', 'wcag2aa'])
      // Es el panel de horas interno de FullCalendar; los navegadores ya permiten enfocarlo.
      .disableRules(['scrollable-region-focusable'])
      .analyze();
    expect(violations.map(({ id, nodes }) => ({ id, nodes: nodes.map(({ html }) => html) }))).toEqual([]);
  }
}

export const test = base.extend<{ calendar: CalendarApp }>({
  // Cada prueba simula otra IP: la API limita los intentos de sesión por IP.
  // eslint-disable-next-line no-empty-pattern
  extraHTTPHeaders: async ({}, use) => {
    await use({ 'x-forwarded-for': `203.0.${randomInt(256)}.${randomInt(256)}` });
  },
  page: async ({ page }, use) => {
    await page.clock.setFixedTime(NOW);
    await use(page);
  },
  /** Un usuario nuevo con la sesión iniciada. */
  calendar: async ({ page }, use) => {
    const calendar = new CalendarApp(page, `${randomUUID()}@example.com`);
    await calendar.register();
    await use(calendar);
  },
});
