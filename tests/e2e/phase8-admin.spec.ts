import { test, expect, type Page } from '@playwright/test';
import { login } from './helpers';

async function addGuest(page: Page, name: string) {
  await page.getByRole('button', { name: 'Agregar invitado' }).click();
  await page.getByLabel('Nombre completo').fill(name);
  await page.getByRole('button', { name: 'Guardar' }).click();
}

test('admin cambia max_guests de Free a 30 → el organizador Free puede agregar el invitado 21', async ({ page, browser }) => {
  // Organizador Free: 18 invitados en el seed → llena hasta 20 y el 21 se bloquea.
  const org = await browser.newContext();
  const op = await org.newPage();
  await login(op, 'free@demo.local');
  await op.getByRole('link', { name: /Cumpleaños 30 de Sofía/ }).click();
  await op.getByRole('link', { name: 'Invitados' }).click();
  await expect(op.getByTestId('seat-usage')).toContainText('18 personas de 20');
  await addGuest(op, 'Invitado 19');
  await addGuest(op, 'Invitado 20');
  await expect(op.getByTestId('seat-usage')).toContainText('20 personas de 20');
  await addGuest(op, 'Invitado 21');
  await expect(op.getByTestId('upgrade-modal')).toBeVisible();
  await op.getByRole('button', { name: 'Ahora no' }).click();
  await op.getByRole('button', { name: 'Cancelar' }).click();

  // Admin sube el límite a 30 desde el backoffice.
  await login(page, 'admin@demo.local');
  await expect(page).toHaveURL(/\/admin$/);
  await page.getByRole('link', { name: 'Planes y límites' }).click();
  await expect(page.getByTestId('limit-free-max_guests')).toHaveText('20');
  await page.getByRole('button', { name: 'Editar Free' }).click();
  await page.getByLabel('max_guests').fill('30');
  await page.getByRole('button', { name: 'Guardar' }).click();
  await expect(page.getByTestId('limit-free-max_guests')).toHaveText('30');
  await page.getByRole('link', { name: 'Auditoría' }).click();
  await expect(page.getByRole('row', { name: /plan\.limits/ }).first()).toContainText('admin@demo.local');

  // Sin deploy: el organizador agrega el invitado 21.
  await op.reload();
  await expect(op.getByTestId('seat-usage')).toContainText('20 personas de 30');
  await addGuest(op, 'Invitado 21');
  await expect(op.getByRole('cell', { name: 'Invitado 21', exact: true })).toBeVisible();
  await expect(op.getByTestId('seat-usage')).toContainText('21 personas de 30');
  await org.close();

  // Restaurar el límite para no afectar otros tests.
  await page.getByRole('link', { name: 'Planes y límites' }).click();
  await page.getByRole('button', { name: 'Editar Free' }).click();
  await page.getByLabel('max_guests').fill('20');
  await page.getByRole('button', { name: 'Guardar' }).click();
  await expect(page.getByTestId('limit-free-max_guests')).toHaveText('20');
});
