import { expect, test } from './fixtures';

test('en celular empieza en la agenda y permite crear con el dedo', async ({ calendar, page }) => {
  await expect(calendar.button('Agenda')).toHaveAttribute('aria-pressed', 'true');
  await calendar.button('Mes').tap();
  await calendar.day('2027-03-16').tap();
  await expect(page.getByLabel('Fecha de inicio')).toHaveValue('2027-03-16');
  await page.getByLabel('Título').fill('Dentista');
  await calendar.button('Guardar').tap();
  await calendar.expectClosed();
  await expect(calendar.events('Dentista')).toBeVisible();

  await calendar.button('Nuevo evento').tap();
  await expect(page.getByRole('dialog', { name: 'Nuevo evento' })).toBeVisible();
});

test('mover un evento manteniéndolo pulsado', async ({ calendar, page }) => {
  await calendar.seed({ title: 'Cita', start: '2027-03-15T15:30', end: '2027-03-15T16:30' });
  await calendar.button('Mes').tap();
  const from = await calendar.events('Cita').boundingBox();
  const to = await calendar.day('2027-03-18').boundingBox();
  if (!from || !to) throw new Error('No se ve el evento');
  const cdp = await page.context().newCDPSession(page);
  const touch = (type: 'touchStart' | 'touchMove' | 'touchEnd', x = 0, y = 0) =>
    cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y }] });
  const start = { x: from.x + from.width / 2, y: from.y + from.height / 2 };
  const end = { x: to.x + to.width / 2, y: to.y + to.height / 2 };

  const saved = page.waitForResponse((response) => response.request().method() === 'PATCH');
  await touch('touchStart', start.x, start.y);
  await page.waitForTimeout(600);
  for (let i = 1; i <= 10; i++) {
    await touch('touchMove', start.x + ((end.x - start.x) * i) / 10, start.y + ((end.y - start.y) * i) / 10);
  }
  await touch('touchEnd');
  expect((await (await saved).json()).event.startsAt).toBe('2027-03-18T15:30:00-06:00');
});

test('nada se desborda y los calendarios se despliegan', async ({ calendar, page }) => {
  await calendar.seed({ title: 'Un título bastante largo para una celda', start: '2027-03-15', end: '2027-03-19' });
  const overflow = () => page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  for (const view of ['Mes', 'Semana', 'Día', 'Agenda']) {
    await calendar.button(view).tap();
    expect(await overflow()).toBeLessThanOrEqual(0);
  }
  await calendar.button('Semana').tap();
  await expect(page.getByRole('columnheader', { name: /10/ })).toBeVisible();
  await expect(page.getByRole('checkbox', { name: 'Personal' })).toBeHidden();
  await calendar.button('Calendarios').tap();
  await expect(page.getByRole('checkbox', { name: 'Personal' })).toBeVisible();
  await calendar.expectAccessible();
});
