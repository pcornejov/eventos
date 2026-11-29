import { test, expect } from '@playwright/test';
import { createEvent, login, registerOrganizer } from './helpers';

test('aporte completo a la lista de regalos con checkout mock', async ({ page, browser }) => {
  const guest = await browser.newContext();
  const gp = await guest.newPage();
  await gp.goto('/r/camila-y-diego');
  await expect(gp.getByRole('heading', { name: 'Camila & Diego' })).toBeVisible();
  const card = gp.locator('article', { hasText: 'Luna de miel en Japón' });
  await card.getByRole('button', { name: 'Regalar' }).click();
  await gp.getByLabel('Tu nombre').fill('Amiga E2E');
  await gp.getByLabel('Monto (CLP)').fill('25000');
  await gp.getByLabel('Mensaje (opcional)').fill('¡Buen viaje!');
  await gp.getByRole('button', { name: 'Ir a pagar' }).click();
  await expect(gp).toHaveURL(/\/checkout\/mock_/);
  await expect(gp.getByTestId('checkout-amount')).toContainText('25.000');
  await gp.getByRole('button', { name: 'Aprobar pago' }).click();
  await expect(gp.getByTestId('checkout-result')).toHaveText('Pago aprobado');
  await gp.getByRole('link', { name: 'Volver' }).click();
  await expect(gp.getByText('¡Gracias por tu aporte!')).toBeVisible();
  await guest.close();

  await login(page, 'pro@demo.local');
  await page.getByRole('link', { name: /Matrimonio Camila & Diego/ }).click();
  await page.getByRole('link', { name: 'Regalos' }).click();
  const row = page.getByRole('row', { name: /Amiga E2E/ });
  await expect(row).toContainText('$25.000');
  await expect(row).toContainText('$875'); // 3,5 %
  await expect(row).toContainText('$24.125');
  await expect(row).toContainText('Pagado');
});

test('upgrade a Pro desde el modal de límite libera el invitado 21', async ({ page }) => {
  await registerOrganizer(page);
  const eventId = await createEvent(page, 'Cumple con límite');
  // Crear 20 invitados vía API autenticada del navegador (más rápido que la UI).
  await page.evaluate(async (id) => {
    for (let i = 0; i < 20; i++) await fetch(`/api/app/events/${id}/guests`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ fullName: `Invitado ${i + 1}` }) });
  }, eventId);
  await page.goto(`/app/e/${eventId}/invitados`);
  await page.getByRole('button', { name: 'Agregar invitado' }).click();
  await page.getByLabel('Nombre completo').fill('Invitado 21');
  await page.getByRole('button', { name: 'Guardar' }).click();
  await expect(page.getByTestId('upgrade-modal')).toContainText('20');
  await page.getByRole('link', { name: 'Mejorar a Pro' }).click();
  await page.getByRole('button', { name: 'Mejorar este evento a Pro' }).click();
  await page.getByRole('button', { name: 'Aprobar pago' }).click();
  await page.getByRole('link', { name: 'Volver' }).click();
  await expect(page.getByText(/Tu evento ya es Pro/)).toBeVisible();
  await page.goto(`/app/e/${eventId}/invitados`);
  await page.getByRole('button', { name: 'Agregar invitado' }).click();
  await page.getByLabel('Nombre completo').fill('Invitado 21');
  await page.getByRole('button', { name: 'Guardar' }).click();
  await expect(page.getByRole('cell', { name: 'Invitado 21', exact: true })).toBeVisible();
});
