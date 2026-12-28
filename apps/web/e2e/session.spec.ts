import { expect, PASSWORD, test } from './fixtures';

test('cerrar sesión, fallar la contraseña y volver a entrar', async ({ calendar, page }) => {
  await calendar.button('Ajustes').click();
  await calendar.button('Cerrar sesión').click();
  await expect(page.getByRole('heading', { name: 'Inicia sesión' })).toBeVisible();
  await page.reload();

  await page.getByLabel('Correo').fill(calendar.email);
  await page.getByLabel('Contraseña').fill('otra clave');
  await calendar.button('Entrar').click();
  await expect(page.getByRole('alert')).toHaveText('El correo o la contraseña no son correctos.');

  await page.getByLabel('Contraseña').fill(PASSWORD);
  await page.keyboard.press('Enter');
  await expect(calendar.button('Nuevo evento')).toBeVisible();
});

test('la sesión no queda al alcance de JavaScript', async ({ calendar, page }) => {
  await expect(calendar.button('Nuevo evento')).toBeVisible();
  const visible = await page.evaluate(() => document.cookie + JSON.stringify(localStorage));
  expect(visible).not.toContain('session');
});
