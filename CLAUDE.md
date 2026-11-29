# eventos-pro — convenciones

- TypeScript estricto. Montos SIEMPRE en CLP como enteros.
- Fechas en ISO UTC en BD; mostrar en America/Santiago.
- Toda validación de entrada con zod en shared/; el front reutiliza los mismos schemas.
- Límites de plan SOLO vía worker/services/plans.ts; prohibido hardcodear números de plan.
- Cada endpoint nuevo lleva test en tests/api.
- UI en español de Chile (tuteo). Sin voseo.
- No agregar dependencias pesadas sin anotarlo en DECISIONS.md.
- Pagos solo a través de la interfaz PaymentProvider (worker/services/payments.ts).

## Comandos
- `npm run dev` — Vite + Worker real (workerd) con D1/R2 locales.
- `npm run seed:local` — migraciones + seed demo en D1 local (credenciales en `seed/.demo-credentials`).
- Gate: `npm run typecheck && npm run lint && npm test && npm run build`; e2e: `npm run test:e2e`.
- Tras cambiar `worker/db/schema.ts`: `npm run db:generate` (crea SQL en migrations/).
- Tras cambiar `wrangler.jsonc`: `npm run cf-typegen`.

## Estructura
- `worker/` API Hono (rutas en `worker/routes`, servicios en `worker/services`).
- `src/` SPA React; áreas: `features/organizer`, `features/provider`, `features/admin`, `features/public`.
- `shared/` schemas zod y tipos compartidos.
