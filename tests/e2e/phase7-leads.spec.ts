import { test, expect } from '@playwright/test';
import { login } from './helpers';

test('organizador pide cotización → proveedor la ve en su bandeja', async ({ page, browser }) => {
  const msg = `Cotización E2E ${Date.now()}: cóctel para 120 personas`;
  await login(page, 'pro@demo.local');
  await page.getByRole('link', { name: /Matrimonio Camila & Diego/ }).click();
  await page.getByRole('link', { name: 'Proveedores', exact: true }).first().click();
  await page.getByLabel('Categoría').selectOption('Banquetería');
  const card = page.locator('article', { hasText: 'Banquetería Los Aromos' });
  await expect(card.getByText(/Convenio: 10% dcto/)).toBeVisible();
  await card.getByRole('button', { name: /Solicitar cotización|Cotizar de nuevo/ }).click();
  await page.getByLabel('Mensaje').fill(msg);
  await page.getByRole('button', { name: 'Enviar solicitud' }).click();
  await expect(page.getByText('Solicitud enviada a Banquetería Los Aromos.')).toBeVisible();

  const prov = await browser.newContext();
  const pp = await prov.newPage();
  await login(pp, 'proveedor@demo.local');
  await expect(pp).toHaveURL(/\/proveedor$/);
  const lead = pp.getByTestId('lead-card').filter({ hasText: msg });
  await expect(lead).toBeVisible();
  await expect(lead).toContainText('Matrimonio Camila & Diego');
  await expect(lead).toContainText('Convenio: 10% de descuento exclusivo');
  await lead.getByRole('combobox').selectOption('contacted');
  await expect(lead.getByRole('combobox')).toHaveValue('contacted');
  await prov.close();
});

test('directorio público filtra y oculta convenios vencidos', async ({ page }) => {
  await page.goto('/proveedores');
  await page.getByLabel('Categoría').selectOption('Música');
  await expect(page.locator('article')).toHaveCount(2);
  await expect(page.locator('article', { hasText: 'Cuerdas del Sur' }).getByText(/Convenio/)).toHaveCount(0);
  await expect(page.locator('article', { hasText: 'DJ Andes Sound' }).getByText(/Convenio: 15% dcto/)).toBeVisible();
});
