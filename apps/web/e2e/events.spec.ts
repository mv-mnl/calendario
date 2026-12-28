import { expect, test } from './fixtures';

test('crear con un clic, editar con el teclado y eliminar', async ({ calendar, page }) => {
  await calendar.day('2027-03-16').click();
  await expect(page.getByLabel('Fecha de inicio')).toHaveValue('2027-03-16');
  await page.getByLabel('Título').fill('Dentista');
  await calendar.button('Guardar').click();
  await calendar.expectClosed();
  await expect(calendar.day('2027-03-16')).toContainText('09:00');

  await calendar.button('Agenda').click();
  const row = calendar.events('Dentista');
  await expect(row).toBeVisible();
  const isFocused = () =>
    page.evaluate(() => document.activeElement !== document.body && !!document.activeElement?.textContent?.includes('Dentista'));
  for (let i = 0; i < 30 && !(await isFocused()); i++) await page.keyboard.press('Tab');
  await page.keyboard.press('Enter');
  await page.getByLabel('Título').fill('Dentista infantil');
  await page.keyboard.press('Enter');
  await calendar.expectClosed();

  await calendar.events('Dentista infantil').click();
  await calendar.button('Eliminar').click();
  await calendar.button('Sí, eliminar').click();
  await calendar.expectClosed();
  await expect(page.getByText('No hay eventos para mostrar')).toBeVisible();
});

test('un evento de todo el día ocupa hasta su último día incluido', async ({ calendar, page }) => {
  await calendar.button('Nuevo evento').click();
  await page.getByLabel('Título').fill('Vacaciones');
  await page.getByLabel('Todo el día').check();
  await page.getByLabel('Fecha de inicio').fill('2027-03-30');
  await page.getByLabel('Fecha de fin').fill('2027-04-01');
  await calendar.button('Guardar').click();
  await calendar.expectClosed();
  await calendar.button('Agenda').click();
  await expect(calendar.events('Vacaciones')).toHaveCount(2);
  await calendar.button('Siguiente').click();
  await expect(calendar.events('Vacaciones')).toHaveCount(1);
});

test('arrastrar en el mes conserva la hora, también después de recargar', async ({ calendar, page }) => {
  await calendar.seed({ title: 'Reunión', start: '2027-03-15T15:30', end: '2027-03-15T16:30' });
  const saved = page.waitForResponse((response) => response.request().method() === 'PATCH');
  await calendar.drag(calendar.events('Reunión'), calendar.day('2027-03-18'));
  expect((await (await saved).json()).event.startsAt).toBe('2027-03-18T15:30:00-06:00');
  await page.reload();
  await expect(calendar.day('2027-03-18')).toContainText('15:30');
});

test('si no se puede guardar, el evento vuelve a su sitio y se avisa', async ({ calendar, page }) => {
  await calendar.seed({ title: 'Reunión', start: '2027-03-15T15:30', end: '2027-03-15T16:30' });
  await page.route('**/api/v1/events/*', (route) => route.fulfill({ status: 502, body: '' }));
  await calendar.drag(calendar.events('Reunión'), calendar.day('2027-03-18'));
  await expect(page.getByRole('alert')).toHaveText('El servidor no responde.');
  await expect(calendar.day('2027-03-15')).toContainText('Reunión');
});

test('ocultar y eliminar calendarios', async ({ calendar, page }) => {
  await calendar.seed({ title: 'Personal 1', start: '2027-03-15', end: '2027-03-16' });
  await calendar.button('Nuevo calendario').click();
  await page.getByLabel('Nombre').fill('Trabajo');
  await calendar.button('Guardar').click();
  await calendar.expectClosed();
  await expect(page.getByRole('checkbox', { name: 'Trabajo' })).toBeChecked();

  await page.getByRole('checkbox', { name: 'Personal' }).click();
  await expect(calendar.events('Personal 1')).toHaveCount(0);
  await page.getByRole('checkbox', { name: 'Personal' }).click();
  await expect(calendar.events('Personal 1')).toHaveCount(1);

  await calendar.button('Editar Personal').click();
  await calendar.button('Eliminar').click();
  await calendar.button('Sí, eliminar').click();
  await calendar.expectClosed();
  await expect(calendar.events('Personal 1')).toHaveCount(0);
});

test('al cambiar de zona, las horas se muestran en la nueva', async ({ calendar, page }) => {
  await calendar.seed({ title: 'Llamada', start: '2027-03-15T15:30', end: '2027-03-15T16:30' });
  await calendar.button('Ajustes').click();
  await page.getByLabel('Zona horaria').selectOption('Europe/Madrid');
  await calendar.button('Guardar').click();
  await calendar.expectClosed();
  await expect(calendar.day('2027-03-15')).toContainText('22:30');
});
