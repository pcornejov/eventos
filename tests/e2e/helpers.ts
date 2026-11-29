import { expect, type Page } from '@playwright/test';

export const DEMO_PASSWORD = process.env.DEMO_PASSWORD ?? 'demo-pass-123';
let n = 0;
export const uniqueEmail = (p = 'e2e') => `${p}${Date.now()}${n++}@test.local`;

export async function registerOrganizer(page: Page, name = 'Organizadora E2E') {
  const email = uniqueEmail();
  await page.goto('/registro');
  await page.getByLabel('Nombre').fill(name);
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Contraseña').fill('secreto123');
  await page.getByRole('button', { name: 'Crear cuenta' }).click();
  await expect(page).toHaveURL(/\/app$/);
  return email;
}

export async function login(page: Page, email: string, password = DEMO_PASSWORD) {
  await page.goto('/login');
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Contraseña').fill(password);
  await page.getByRole('button', { name: 'Entrar' }).click();
  await expect(page).not.toHaveURL(/\/login/);
}

export async function createEvent(page: Page, title = 'Matrimonio E2E') {
  await page.goto('/app/nuevo');
  await page.getByLabel('Nombre del evento').fill(title);
  await page.getByLabel('Fecha y hora').fill('2027-06-12T18:30');
  await page.getByRole('button', { name: 'Crear evento' }).click();
  await expect(page).toHaveURL(/\/app\/e\/[^/]+$/);
  return page.url().split('/app/e/')[1];
}
