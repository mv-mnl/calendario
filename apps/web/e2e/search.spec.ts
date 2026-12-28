import { expect, test } from './fixtures';

test('busca sin tildes, separa lo próximo de lo anterior y abre el evento', async ({ calendar, page }) => {
  await calendar.seed(
    { title: 'Reunión pasada', start: '2027-02-01', end: '2027-02-02' },
    { title: 'Reunión futura', start: '2027-06-15T10:00', end: '2027-06-15T11:00', location: 'Sala 3' },
    { title: 'Cena', start: '2027-03-12', end: '2027-03-13' },
  );
  await calendar.button('Buscar').click();
  await page.getByLabel('Texto').fill('REUNION');
  await expect(page.getByRole('status').filter({ hasText: 'resultados' })).toHaveText('2 resultados.');
  await expect(page.locator('.search-group')).toHaveText([/Próximos.*futura.*10:00.*Sala 3/, /Anteriores.*pasada/]);

  await page.getByRole('button', { name: /Reunión futura/ }).click();
  await expect(page.getByLabel('Título')).toHaveValue('Reunión futura');
  await page.keyboard.press('Escape');
  await expect(page.locator('.view-title')).toHaveText('junio de 2027');
});

test('permite moverse a otros periodos', async ({ calendar, page }) => {
  await calendar.seed({ title: 'Eclipse', start: '2028-01-20', end: '2028-01-21' });
  await calendar.button('Buscar').click();
  await page.getByLabel('Texto').fill('eclipse');
  await expect(page.getByText('Sin resultados en este periodo.')).toBeVisible();
  await calendar.button('Periodo siguiente').click();
  await expect(page.getByRole('button', { name: /Eclipse/ })).toBeVisible();
});
