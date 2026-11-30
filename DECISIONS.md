# Decisiones

Registro de decisiones tomadas durante la implementación cuando el plan era ambiguo.

## Fase 1
- **Versiones**: Vite 8, React 19, Tailwind 4, Hono 4, Drizzle 0.45, Zod 4, Vitest 4.1.
- **TypeScript 6.0** (no 7): `typescript-eslint` aún no soporta TS 7.
- **`@cloudflare/vitest-plugin`** en lugar de `@cloudflare/vitest-pool-workers`: el paquete original fue renombrado y deprecado; es el mismo producto.
- **`.npmrc` con `legacy-peer-deps=true`**: npm 10 falla (`edgesOut`) al resolver peers opcionales de Vitest 4/5.
- **IDs**: UUID en TEXT. Fechas ISO en TEXT. Booleanos como INTEGER (modo boolean de Drizzle).
- **Tabla `settings` (clave/valor)** agregada al modelo de §2 para la configuración global del admin (comisión de regalos, aporte mínimo, textos legales).
- **Columnas extra**: `users.disabled`, `sessions.impersonator_id` (impersonar en solo lectura), `events.invitation_json` (contenido del editor), `guest_groups.reminded_at`, `agreements.provider_accepted`.
- **Panel del proveedor** en `/proveedor`; directorio público en `/proveedores`.
- **Registro público** solo permite rol `organizer` o `provider`; los admin se crean por seed o desde el admin.
- **Sesión**: cookie `sid` HttpOnly, SameSite=Lax, 14 días. PBKDF2-SHA256 100k iteraciones (máximo que permite Workers).
- **Impersonación**: una sesión con `impersonator_id` responde 403 `READ_ONLY` a cualquier escritura en `/api/*`.
- **Drizzle + subconsultas correlacionadas**: Drizzle omite el prefijo de tabla en consultas de una sola tabla, así que las subconsultas `sql` usan nombres SQL explícitos con alias (`guests gx`).

## Fase 2
- **Límites**: valor `-1` = ilimitado; features `1`/`0`. Claves en `shared/plans.ts` (solo nombres, nunca valores).
- **Resolución de plan** (`getEntitlements`): plan no-Free asignado al evento (compra Pro / cambio manual del admin) → suscripción Planner vigente del owner → Free.
- **Conteo de personas**: invitados registrados + cupos reservados aún sin nombre en cada grupo (`Σ max(cupos, miembros)` + invitados sin grupo). Agregar un invitado a un grupo con cupos libres no consume cupo nuevo.
- **Cupo de eventos**: sin suscripción, `max_events` de Free cuenta solo los eventos activos en Free (los Pro se compran por evento). Con Planner cuenta todos los eventos activos del owner.
- **402** siempre con `{code:"PLAN_LIMIT", key, limit, current, message}`; las features bloqueadas usan `limit: 0`.
- **Seed**: IDs deterministas + `ON CONFLICT DO NOTHING`; los usuarios demo hacen upsert del hash para que coincida con `seed/.demo-credentials` (las contraseñas se reutilizan si el archivo existe; `DEMO_PASSWORD` permite fijarlas). Los tests de API corren el mismo seed en cada archivo.
- **Comisión de regalos** en *basis points* (`gift_fee_bps = 350` → 3,5 %) para evitar floats.
- Plan **Pro** tiene `max_events = 1` (aplica por evento); **Planner** `max_events = 15`.
- **D1: máx. 100 parámetros por sentencia**: inserciones múltiples se trocean (o se usan `db.batch` de sentencias individuales).

## Fase 3
- **RSVP**: el grupo no puede superar `max_seats` ni en confirmados ni en personas totales (miembros + acompañantes nuevos) → 409 `SEATS_EXCEEDED`. Los acompañantes se crean como invitados del grupo con etiqueta "Acompañante". Las respuestas a preguntas se guardan en el primer invitado del grupo.
- **`/i/:slug`**: el Worker toma `index.html` desde ASSETS, reescribe `<title>`/OG con HTMLRewriter y embebe los datos de la invitación en `<script id="__INVITE__">` para hidratar sin un segundo request. Si ASSETS no está disponible (tests), usa un shell mínimo.
- **Imágenes** en R2 (`MEDIA`), servidas por `/api/media/*` con caché inmutable; máx. 5 MB, JPG/PNG/WEBP/GIF.
- **"Tiempo real"** en confirmaciones = polling cada 15 s (sin WebSockets/Durable Objects en la demo).
- **Recordatorios** (Pro, `feature_reminders`): lista de links solo de grupos con pendientes + marca `reminded_at`. El link por grupo y el botón WhatsApp están en todos los planes.
- **E2E**: `scripts/e2e-server.sh` compila, crea una D1 local aislada (`.wrangler/e2e`) con seed y levanta `wrangler dev` sobre el build; Playwright usa el Chromium preinstalado.

## Fase 4
- **Real** = suma de gastos en estado `hired` o `paid`; las cotizaciones (`quote`) se muestran aparte y no cuentan como real.
- **Porcentajes** con aritmética entera y redondeo half-up (`shared/budget.ts#pct`).
- **Abonos** (`payments_out`) requieren `feature_budget_full` (Pro); Free tiene presupuesto simple (categorías + gastos). La suma de abonos no puede superar el total del gasto (409). Un gasto contratado pasa a `paid` automáticamente cuando sus abonos pagados cubren el total.
- **Alertas**: abonos impagos que vencen en ≤ 15 días, incluidos los vencidos (marcados).
- **Checklist**: plantillas por tipo en `shared/checklist.ts` con días relativos a la fecha del evento; "Restaurar plantilla" recalcula desde la fecha actual del evento.

## Fase 5
- **Mesas**: todo `/tables/*` exige `feature_tables` (402 en Free). Solo se sientan invitados confirmados (`NOT_CONFIRMED` 409).
- **Un invitado, una mesa**: `guests.table_id` es una sola columna; asignar a otra mesa lo mueve. La asignación usa un `UPDATE … WHERE (SELECT COUNT(*)…) < capacity` atómico para no exceder la capacidad ante concurrencia (409 `TABLE_FULL`).
- **Reglas juntos/separados**: solo advertencias (`shared/seating.ts`), visibles en el plano y en la lista.
- **Asignación accesible**: además del drag & drop (`@dnd-kit/core`), cada invitado tiene un selector de mesa (teclado/móvil); ese componente tiene test de UI.
- **Exportes**: PNG con `html-to-image` y PDF con `jspdf` (plano + lista por mesa), ambos cargados con `import()` dinámico solo al exportar.

## Fase 6
- **`PaymentProvider`** (`worker/services/payments.ts`): `createCheckout`, `verifyWebhook`, `refund`. Implementación `MockPaymentProvider`: checkout = página propia `/checkout/:ref` (aprobar/rechazar) y webhook firmado con HMAC-SHA256 (`MOCK_PAYMENT_SECRET`, por defecto `dev-mock-secret`; en producción se define con `wrangler secret put`).
- **Tabla `payment_intents`** (migración 0001): un intento por checkout (`gift`, `pro`, `planner`). El webhook marca el intent con un `UPDATE … WHERE status='pending'` condicional: solo la primera notificación aplica efectos → idempotente (mismo `payment_ref` dos veces = un aporte / una compra).
- **Aportes**: se crean `pending` al iniciar el checkout con `fee_clp`/`net_clp` calculados con la comisión vigente (`gift_fee_bps`), y pasan a `paid`/`failed` con el webhook. Aporte mínimo = máx(global, mínimo del regalo). Un ítem no acepta más que su saldo; un fondo puede superar la meta.
- **Compra Pro**: al aprobarse, `events.plan_id` pasa a Pro al instante (sin cache). Solo el owner puede comprar; un evento que ya no es Free responde 409.
- **Planner**: suscripción mensual simulada de 30 días con el mismo mock.
- **Modal de upgrade** único, escucha cualquier 402 del cliente API y se apila sobre otros modales.

## Fase 7
- **Convenio visible** = `active` + aceptado por el proveedor + `valid_from ≤ ahora ≤ valid_to` (`worker/services/providers.ts`). Los vencidos o no aceptados no se muestran en directorio, perfil ni pueden asociarse a un lead.
- **Lead**: si no se indica convenio, se asocia automáticamente al convenio vigente del proveedor.
- **Marcar contratado** crea un gasto `hired` vinculado al proveedor (categoría = la del proveedor, se crea si no existe) y marca sus leads del evento como `won`. Un proveedor solo puede quedar contratado una vez por evento (409).
- **Panel del proveedor**: todo se limita al proveedor del usuario; acceder a leads/convenios ajenos → 403. Perfiles creados por proveedores nuevos quedan `active = false` hasta aprobación del admin.
- **Fees** de convenio solo se registran (no se cobran en la demo).

## Fase 8
- **Backoffice** en `/api/admin/*` (solo rol admin: 401 sin sesión, 403 otros roles). Toda mutación registra `audit_log` con actor, acción, entidad y payload (para límites y configuración, `before`/`after`).
- **Límites editables** con `PUT /api/admin/plans/:id/limits` (upsert por clave): el cambio aplica en la siguiente request, sin caché ni deploy.
- **Impersonar**: crea una sesión del usuario con `impersonator_id` (2 h) y guarda la sesión del admin en la cookie `admin_sid`; `POST /api/auth/stop-impersonation` la restaura. Toda escritura en impersonación → 403 `READ_ONLY`. No se puede impersonar a otro admin.
- **Finanzas demo**: compras Pro pagadas, suscripciones activas, aportes (bruto/comisión/neto), fees por lead devengados según convenio y reembolso simulado de aportes vía `PaymentProvider.refund`.
- **Configuración**: `gift_fee_bps` (entero, máx. 5000 = 50 %), `gift_min_contribution_clp`, textos legales y WhatsApp de soporte.
- Un admin no puede deshabilitarse ni quitarse el rol a sí mismo.
- **Lighthouse**: `/i/:slug` lleva `noindex` a propósito (invitaciones privadas), por eso la categoría SEO no se evalúa en el gate; se exige Performance ≥ 85 (`scripts/lighthouse.sh`).

## Fase 9
- **Colaboradores** (`feature_collaborators`): el owner invita por email con rol `collaborator` (edita) o `viewer` (solo lectura). Si el email no tiene cuenta, queda en `event_invites` (migración 0002) y se reclama automáticamente al registrarse o iniciar sesión. Los proveedores no pueden colaborar.
- **Check-in** (`feature_checkin`): el QR de cada grupo codifica su link personal (`/i/:slug?g=token`), así sirve tanto para confirmar como para entrar. La vista `/checkin/:eventId` escanea con la cámara (`getUserMedia` + `jsqr`, cargado bajo demanda), permite buscar por código o nombre y marcar a todo el grupo. Los QRs se generan en el navegador (`qrcode`) y se pueden imprimir.
- **Cron diario** (12:00 UTC): purga sesiones vencidas y genera `reminder_queue` para eventos futuros con `feature_reminders`: grupos con pendientes no recordados en 7 días, sin duplicar. La cola aparece en **Envío** con links de WhatsApp; al enviar se marca `sent_at` y `reminded_at`.
- **Deploy** (`scripts/deploy.sh`): crea D1/R2 si faltan y escribe el `database_id` real en `wrangler.jsonc`, aplica migraciones y seed remotos, define `MOCK_PAYMENT_SECRET`, despliega con `APP_ENV=production` y corre `scripts/smoke.sh`.

## Deploy (producción demo)
- **URL**: https://eventos-pro.pablo-cornejo-v.workers.dev — D1 `eventos-pro` con migraciones y seed; contraseñas demo aleatorias en `seed/.demo-credentials` (local, no versionado).
- **Sin R2**: la cuenta no tiene R2 habilitado; el binding `MEDIA` es opcional y sin él la subida de fotos responde 503 `MEDIA_DISABLED` (el resto funciona). Al habilitar R2 en el dashboard, `npm run deploy` crea el bucket y lo vuelve a enlazar.
- **Modo standalone**: el proxy del entorno de desarrollo reescribe `Authorization`, lo que rompe la subida de Workers Static Assets (usa un JWT propio). `scripts/deploy.sh` detecta el fallo y despliega `worker/standalone.ts`, que embebe `dist/client` en el bundle (~630 KB gzip) con el mismo comportamiento de fallback SPA. Desde una máquina normal el deploy usa Static Assets.
- **Cron**: la cuenta Free ya usa sus 5 cron triggers en otros Workers, así que el cron diario (sesiones + recordatorios) no quedó activo. La app funciona igual; la cola de recordatorios automáticos no se genera hasta liberar un cron o pasar a Workers Paid.
- `seed/build.ts` ya no sobrescribe las credenciales reales cuando se usa `DEMO_PASSWORD` (tests/e2e).

## Cambio de nombre a Party Pass
- Marca visible, títulos, Worker (`party-pass`, URL `https://party-pass.pablo-cornejo-v.workers.dev`), bucket R2 (`party-pass-media`) y códigos de beneficio (`PARTY-…`) pasan a Party Pass.
- La base D1 conserva el nombre interno `eventos-pro` (D1 no se puede renombrar y no es visible para usuarios).

## Rediseño visual (identidad Party Pass)
- **Paleta** (tokens en `src/index.css`): morado `#3B0D55` (brand-700), lima `#E4F72A`, rosado `#F1B8EC`, coral `#FF6B9A`, crema `#FBF1E7` (fondo), tinta `#1E0630`. **Tipografías**: Bricolage Grotesque (titulares, `font-display-tight`) + Inter (texto), desde Google Fonts cargadas sin bloquear el render (Lighthouse móvil en `/i/:slug` se mantiene en 99).
- **Referencias**: identidad del documento de modelo de negocio; ideas (no copias) de Partiful (titulares gigantes, invitación como póster), Plandra (hogar del evento con módulos, notificaciones flotantes) e Invítalo ("3 pasos" con piezas de producto). Titular "La previa empieza aquí." para no parecerse al de Invítalo ("Todo tu evento, en un solo lugar.").
- **Invitación**: plantillas con fuente sans = formato póster (titular gigante sobre bloque de color); serif = layout elegante de matrimonio. Plantilla por defecto = colores Party Pass. "Fiesta" pasó a "Party Pass" y "Minimal" a "Rosa".
- **Íconos**: set SVG propio (`src/components/brand/Icon.tsx`) en lugar de emojis en la navegación. Logo provisorio "P" sobre cuadrado lima.
- La landing solo muestra funciones que existen hoy; amigo secreto, gastos compartidos y álbum quedan para la siguiente etapa.
- **Estilo en todas las pantallas**: colores neutros (stone) reemplazados por tokens de marca; encabezados de sección en Bricolage; KPIs como bloques de color (lima, rosado, morado, tinta); emojis reemplazados por íconos SVG (`EmptyState` acepta nombre de ícono); pantallas "parte de Pro", plan, lista de regalos pública, checkout, check-in, directorio y perfil de proveedor rediseñados. Los botones de WhatsApp conservan el verde de WhatsApp para que se reconozcan. Los números de los KPIs se adaptan al ancho en móvil.
