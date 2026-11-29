import { test, expect, type Page } from '@playwright/test';
import { login } from './helpers';

const clp = async (page: Page, testId: string) => Number(((await page.getByTestId(testId).textContent()) ?? '').replace(/\D/g, ''));

test('crear gasto con 2 abonos → KPI de presupuesto actualizado', async ({ page }) => {
  await login(page, 'pro@demo.local');
  await page.getByRole('link', { name: /Matrimonio Camila & Diego/ }).click();
  const eventUrl = page.url();
  await expect(page.getByTestId('kpi-paid')).toBeVisible();
  const paidBefore = await clp(page, 'kpi-paid');
  const pctBefore = await clp(page, 'kpi-budget-pct');

  await page.goto(`${eventUrl}/presupuesto`);
  const committedBefore = await clp(page, 'budget-committed');
  await page.getByRole('button', { name: 'Agregar gasto' }).click();
  await page.getByLabel('Descripción').fill('Torta de novios E2E');
  await page.getByLabel('Categoría').selectOption({ label: 'Otros' });
  await page.getByLabel('Total (CLP)').fill('1000000');
  await page.getByRole('button', { name: 'Guardar' }).click();
  const card = page.getByTestId('expense-card').filter({ hasText: 'Torta de novios E2E' });
  await expect(card).toBeVisible();

  // Abono 1: pagado
  await card.getByRole('button', { name: /\+ Abono/ }).click();
  await page.getByLabel('Monto (CLP)').fill('400000');
  await page.getByLabel('Vencimiento').fill('2026-12-01');
  await page.getByLabel('Ya está pagado').check();
  await page.getByRole('button', { name: 'Guardar abono' }).click();
  await expect(card.getByText('Pagado $400.000')).toBeVisible();
  // Abono 2: pendiente
  await card.getByRole('button', { name: /\+ Abono/ }).click();
  await page.getByLabel('Monto (CLP)').fill('600000');
  await page.getByLabel('Vencimiento').fill('2027-01-15');
  await page.getByRole('button', { name: 'Guardar abono' }).click();
  await expect(card.locator('li')).toHaveCount(2);

  await expect.poll(() => clp(page, 'budget-committed')).toBe(committedBefore + 1_000_000);
  await page.goto(eventUrl);
  await expect.poll(() => clp(page, 'kpi-paid')).toBe(paidBefore + 400_000);
  expect(await clp(page, 'kpi-budget-pct')).toBeGreaterThan(pctBefore);
});
