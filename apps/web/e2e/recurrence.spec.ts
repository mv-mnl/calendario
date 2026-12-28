import { expect, test } from './fixtures';

/** Lunes y miércoles hasta el 24 de marzo: 1, 3, 8, 10, 15, 17, 22 y 24. */
const GYM = {
  title: 'Gimnasio',
  start: '2027-03-01T07:00',
  end: '2027-03-01T08:00',
  rrule: 'FREQ=WEEKLY;BYDAY=MO,WE;UNTIL=20270324',
};

test('crear una serie semanal', async ({ calendar, page }) => {
  await calendar.day('2027-03-01').click();
  await page.getByLabel('Título').fill('Gimnasio');
  await page.getByLabel('Se repite').selectOption('Cada semana');
  await page.getByLabel('miércoles').check();
  await page.getByLabel('Termina').selectOption('Tras varias veces');
  await page.getByRole('spinbutton', { name: 'Veces' }).fill('5');
  await calendar.button('Guardar').click();
  await calendar.expectClosed();
  await expect(calendar.events('Gimnasio')).toHaveCount(5);
  await expect(calendar.day('2027-03-03')).toContainText('Gimnasio');
});

test('editar solo una, y avisar antes de perderla al mover todas', async ({ calendar, page }) => {
  await calendar.seed(GYM);
  await calendar.events('Gimnasio').nth(2).click();
  await page.getByLabel('Título').fill('Piscina');
  await calendar.button('Guardar').click();
  await expect(page.getByLabel('Solo este evento')).toBeChecked();
  await calendar.button('Guardar').click();
  await calendar.expectClosed();
  await expect(calendar.events('Piscina')).toHaveCount(1);
  await expect(calendar.events('Gimnasio')).toHaveCount(7);

  await calendar.drag(calendar.events('Gimnasio').first(), calendar.day('2027-03-02'));
  await page.getByLabel('Todos los eventos').check();
  await calendar.button('Guardar').click();
  await expect(page.getByRole('alert')).toContainText('1 ocurrencia');
  await calendar.button('Descartar y guardar').click();
  await calendar.expectClosed();
  await expect(calendar.events('Gimnasio')).toHaveCount(8);
  await expect(calendar.day('2027-03-25')).toContainText('Gimnasio');
});

test('cancelar el alcance devuelve el evento arrastrado a su sitio', async ({ calendar }) => {
  await calendar.seed(GYM);
  await calendar.drag(calendar.events('Gimnasio').first(), calendar.day('2027-03-02'));
  await calendar.button('Cancelar').click();
  await expect(calendar.day('2027-03-01')).toContainText('Gimnasio');
  await expect(calendar.day('2027-03-02')).not.toContainText('Gimnasio');
});

test('eliminar este y los siguientes', async ({ calendar, page }) => {
  await calendar.seed(GYM);
  await calendar.events('Gimnasio').nth(3).click();
  await calendar.button('Eliminar…').click();
  await page.getByLabel('Este y los siguientes').check();
  await calendar.button('Eliminar').click();
  await calendar.expectClosed();
  await expect(calendar.events('Gimnasio')).toHaveCount(3);
});
