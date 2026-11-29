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
