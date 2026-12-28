import { expect, test } from './fixtures';

const background = () => getComputedStyle(document.documentElement).backgroundColor;
const DARK = 'rgb(18, 23, 22)';
const LIGHT = 'rgb(244, 245, 243)';

test('el tema sigue al dispositivo, salvo que se elija uno', async ({ calendar, page }) => {
  expect(await page.evaluate(background)).toBe(LIGHT);
  await page.emulateMedia({ colorScheme: 'dark' });
  expect(await page.evaluate(background)).toBe(DARK);

  await calendar.button('Ajustes').click();
  await page.getByRole('combobox', { name: 'Tema' }).selectOption('Claro');
  await calendar.button('Guardar').click();
  await calendar.expectClosed();
  expect(await page.evaluate(background)).toBe(LIGHT);
  await page.reload();
  expect(await page.evaluate(background)).toBe(LIGHT);
});

for (const colorScheme of ['light', 'dark'] as const) {
  test(`accesibilidad y contraste con tema ${colorScheme}`, async ({ calendar, page }) => {
    await page.emulateMedia({ colorScheme });
    await calendar.seed(
      { title: 'Reunión', start: '2027-03-15T15:30', end: '2027-03-15T16:30', rrule: 'FREQ=WEEKLY' },
      { title: 'Vacaciones', start: '2027-03-22', end: '2027-03-25' },
    );
    for (const view of ['Mes', 'Semana', 'Agenda']) {
      await calendar.button(view).click();
      await calendar.expectAccessible();
    }
    await calendar.events('Reunión').first().click();
    await calendar.button('Eliminar…').click();
    await calendar.expectAccessible();
    await page.keyboard.press('Escape');
    await page.keyboard.press('Escape');
    await calendar.expectClosed();
    await calendar.button('Buscar').click();
    await page.getByLabel('Texto').fill('vacaciones');
    await expect(page.getByText('1 resultado.')).toBeVisible();
    await calendar.expectAccessible();
  });
}
