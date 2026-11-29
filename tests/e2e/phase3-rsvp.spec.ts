import { test, expect } from '@playwright/test';
import { createEvent, registerOrganizer } from './helpers';

test('crear evento → agregar invitado → abrir link → confirmar → dashboard muestra 1 confirmado', async ({ page, context }) => {
  await registerOrganizer(page);
  const eventId = await createEvent(page);
  await expect(page.getByTestId('kpi-confirmed')).toHaveText('0');

  // Grupo + invitado
  await page.goto(`/app/e/${eventId}/invitados`);
  await page.getByRole('button', { name: 'Nuevo grupo' }).click();
  await page.getByLabel('Nombre').fill('Familia Prueba');
  await page.getByLabel('Cupos (personas)').fill('2');
  await page.getByRole('button', { name: 'Guardar' }).click();
  await page.getByRole('button', { name: 'Agregar invitado' }).click();
  await page.getByLabel('Nombre completo').fill('Ana Prueba');
  await page.getByLabel('Grupo / familia').selectOption({ label: 'Familia Prueba (0/2)' });
  await page.getByRole('button', { name: 'Guardar' }).click();
  await expect(page.getByRole('cell', { name: 'Ana Prueba', exact: true })).toBeVisible();

  // Link personalizado desde Envío
  await page.goto(`/app/e/${eventId}/envio`);
  const item = page.locator('li', { hasText: 'Familia Prueba' });
  const url = (await item.locator('.truncate').textContent())!.trim();
  expect(url).toMatch(/\/i\/.+\?g=/);

  // Invitado abre el link en otra pestaña sin sesión
  const guest = await context.browser()!.newContext();
  const gp = await guest.newPage();
  await gp.goto(url);
  await expect(gp.getByRole('heading', { name: 'Confirma tu asistencia' })).toBeVisible();
  await gp.getByRole('button', { name: /Enviar respuesta/ }).click();
  await expect(gp.getByTestId('rsvp-done')).toBeVisible();
  await guest.close();

  // Dashboard
  await page.goto(`/app/e/${eventId}`);
  await expect(page.getByTestId('kpi-confirmed')).toHaveText('1');
});

test('/i/:slug incluye meta OG del evento', async ({ request }) => {
  const res = await request.get('/i/camila-y-diego');
  expect(res.status()).toBe(200);
  expect(await res.text()).toContain('<meta property="og:title" content="Camila &amp; Diego"');
});
