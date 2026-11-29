import { test, expect, devices } from '@playwright/test';
import { login, registerOrganizer, createEvent } from './helpers';

test.use({ ...devices['Pixel 7'] });

test('check-in móvil: buscar invitación por código y marcar llegada del grupo', async ({ page }) => {
  await login(page, 'pro@demo.local');
  await page.getByRole('link', { name: /Matrimonio Camila & Diego/ }).click();
  const eventId = page.url().split('/app/e/')[1];
  await page.goto(`/checkin/${eventId}`);
  const before = (await page.getByTestId('arrivals').textContent())!;
  await page.getByLabel('Código de invitación').fill('demo-familia-gonzalez');
  await page.getByRole('button', { name: 'Buscar' }).click();
  const group = page.getByTestId('checkin-group');
  await expect(group).toContainText('González');
  await group.getByRole('button', { name: 'Marcar llegada de todo el grupo' }).click();
  await expect(group.getByRole('button', { name: 'Deshacer' }).first()).toBeVisible();
  await expect(page.getByTestId('arrivals')).not.toHaveText(before);
  // QRs por grupo
  await page.getByRole('button', { name: 'QRs por grupo' }).click();
  await expect(page.getByRole('img', { name: /QR de Familia González/ }).first()).toBeVisible();
});

test('panel responsive en móvil: menú lateral y modal de upgrade en Free', async ({ page }) => {
  await registerOrganizer(page);
  const id = await createEvent(page, 'Evento móvil');
  await page.getByRole('button', { name: 'Abrir menú' }).click();
  await page.getByRole('link', { name: 'Mesas' }).click();
  await expect(page.getByText('Mesas es parte de Pro')).toBeVisible();
  await page.goto(`/app/e/${id}/colaboradores`);
  await expect(page.getByText('Colaboradores es parte de Pro')).toBeVisible();
});
