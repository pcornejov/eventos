# eventos-pro

Plataforma para organizar eventos (foco inicial: matrimonios) con panel **pro** para quien organiza, **red curada de proveedores con convenio** y **backoffice autoadministrable**. Demo funcional sobre Cloudflare (un solo Worker: API + SPA + páginas públicas).

> Los pagos son **simulados** (`MockPaymentProvider`). No se cobra dinero real.

**Demo en línea:** https://eventos-pro.pablo-cornejo-v.workers.dev (las contraseñas demo se entregan aparte; ver `seed/.demo-credentials` de quien hizo el deploy).

## Stack

| Capa | Tecnología |
|---|---|
| Runtime | Cloudflare Workers (+ Static Assets, D1, R2, Cron Triggers) |
| API | Hono + Zod (schemas compartidos en `shared/`) |
| BD | D1 + Drizzle ORM (migraciones en `migrations/`) |
| Front | Vite + React 19 + TypeScript + React Router + TanStack Query + Tailwind 4 |
| UI extra | `@dnd-kit/core` (mesas), Recharts (KPIs), `qrcode` + `jsqr` (check-in) |
| Tests | Vitest + `@cloudflare/vitest-plugin` (API/D1 en workerd), Testing Library (UI), Playwright (e2e) |

## Puesta en marcha

```bash
npm install
npm run seed:local     # migraciones + seed en D1 local; escribe seed/.demo-credentials
npm run dev            # http://localhost:5173 (Vite + Worker real en workerd)
```

Las contraseñas demo se generan al hacer seed y quedan en `seed/.demo-credentials` (ignorado por git). Para fijarlas: `DEMO_PASSWORD=algo-seguro npm run seed:local`.

## Cuentas demo

| Rol | Email | Escenario |
|---|---|---|
| Admin | `admin@demo.local` | Backoffice completo |
| Organizador Free | `free@demo.local` | Cumpleaños con 18 invitados, cerca del límite de 20 |
| Organizador Pro | `pro@demo.local` | Matrimonio de 120 invitados con mesas, presupuesto, regalos y checklist |
| Proveedor | `proveedor@demo.local` | Banquetería con convenio y 3 leads |

Invitación de ejemplo: `/i/camila-y-diego` · con link personal: `/i/camila-y-diego?g=demo-familia-gonzalez` · lista de regalos: `/r/camila-y-diego`.

## Guion de demo (5 minutos)

1. **Landing → invitación (30 s).** Abre `/` y luego "Ver invitación de ejemplo". Muestra cuenta regresiva, mapa, itinerario. Comparte el link en WhatsApp: el preview usa los meta OG inyectados por el Worker.
2. **RSVP sin cuenta (40 s).** Abre `/i/camila-y-diego?g=demo-familia-gonzalez` en una ventana privada, confirma asistencia y agrega un acompañante: el servidor no deja superar los cupos del grupo.
3. **Dashboard Pro (60 s).** Entra como `pro@demo.local` → *Matrimonio Camila & Diego*. KPIs de confirmados, % de presupuesto usado, pagos que vencen en 15 días y regalos recaudados. En **Confirmaciones** se ve la respuesta recién enviada.
4. **Mesas (40 s).** En **Mesas**, arrastra un invitado a otra mesa (o usa el selector), mueve y rota una mesa, mira la advertencia de la regla "separados" y exporta el plano a PDF.
5. **Presupuesto + proveedores (50 s).** En **Proveedores**, filtra por Fotografía, pide una cotización (lead) y "Marca contratado" → aparece como gasto en **Presupuesto**; agrégale un abono con vencimiento.
6. **Límite Free y upgrade (40 s).** Entra como `free@demo.local`, agrega invitados hasta el 21 → modal de upgrade (el límite lo aplica el servidor: 402 `PLAN_LIMIT`). "Mejorar a Pro" → checkout simulado → aprobar → el evento pasa a Pro al instante.
7. **Backoffice (40 s).** Como `admin@demo.local`: en **Planes y límites** cambia `max_guests` de Free de 20 a 30 (sin deploy), revisa **Finanzas** (comisiones de regalos, fees por lead) y la **Auditoría** del cambio. "Ver como" un usuario en solo lectura.
8. **Proveedor (20 s).** Como `proveedor@demo.local`: bandeja de leads con el convenio aplicado; cambia el estado a "Contactado".

Bonus: **Check-in QR** (`/checkin/:eventId`, desde el menú del evento) en el celular: escanea el QR de un grupo (pestaña "QRs por grupo") y marca la llegada.

## Scripts

| Script | Qué hace |
|---|---|
| `npm run dev` | Desarrollo con Vite + Worker |
| `npm run typecheck` / `lint` / `test` / `build` | Gate de cada fase |
| `npm run test:e2e` | Playwright contra `wrangler dev` del build, con D1 aislada y seed (`scripts/e2e-server.sh`) |
| `npm run lighthouse -- <url>` | Lighthouse móvil sobre `/i/:slug` (falla si Performance < 85) |
| `npm run gate` | typecheck + lint + test + build + e2e |
| `npm run seed:local` | Migraciones + seed idempotente en D1 local |
| `npm run db:generate` | Genera una migración tras cambiar `worker/db/schema.ts` |
| `npm run deploy` | Crea D1/R2 si faltan, build, migraciones y seed remotos, `wrangler deploy` y smoke test |
| `npm run smoke -- <url>` | Smoke test post-deploy (`/api/health`, invitación seed con `og:title`, API protegida) |

### Deploy

```bash
export CLOUDFLARE_API_TOKEN=...        # permisos: Workers, D1, R2
export CLOUDFLARE_ACCOUNT_ID=...       # si el token ve varias cuentas
npm run deploy
```

Si la subida de Static Assets falla, el script despliega en modo *standalone* (SPA embebida en el Worker); también se puede forzar con `DEPLOY_MODE=standalone`. Si R2 no está habilitado en la cuenta, despliega sin subida de imágenes.

El script escribe el `database_id` real en `wrangler.jsonc`, define el secret `MOCK_PAYMENT_SECRET` y termina con el smoke test sobre la URL `*.workers.dev`.

## Estructura

```
worker/            API Hono (routes/, services/, middleware/, db/schema.ts, cron.ts)
src/               SPA React (features/organizer|provider|admin|public, components/ui)
shared/            Schemas Zod y lógica compartida (planes, presupuesto, CSV, comisiones, mesas)
seed/              Seed demo determinista (TS → SQL)
migrations/        SQL generado por drizzle-kit
tests/             api/ (workerd + D1), unit/, ui/ (jsdom), e2e/ (Playwright)
```

Reglas del repo en [`CLAUDE.md`](CLAUDE.md); decisiones tomadas durante la implementación en [`DECISIONS.md`](DECISIONS.md).

## Fuera de alcance (siguiente etapa)

Pasarela real (Flow / Mercado Pago, con modelo marketplace + split para regalos), WhatsApp Cloud API, emails transaccionales, SEO programático por categoría × comuna y facturación electrónica (SII).
