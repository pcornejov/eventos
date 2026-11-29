import { z } from 'zod';

// Montos CLP siempre enteros no negativos.
export const clp = z.number().int().nonnegative();
export const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}(T.*)?$/, 'Fecha inválida');

export const roleSchema = z.enum(['organizer', 'provider', 'admin']);
export type Role = z.infer<typeof roleSchema>;

export const registerSchema = z.object({
  email: z.string().trim().toLowerCase().email('Email inválido'),
  password: z.string().min(8, 'La contraseña debe tener al menos 8 caracteres').max(200),
  name: z.string().trim().min(2, 'Ingresa tu nombre').max(120),
  role: z.enum(['organizer', 'provider']).default('organizer'),
});
export type RegisterInput = z.infer<typeof registerSchema>;

export const loginSchema = z.object({
  email: z.string().trim().toLowerCase().email('Email inválido'),
  password: z.string().min(1, 'Ingresa tu contraseña'),
});
export type LoginInput = z.infer<typeof loginSchema>;

export interface SessionUser {
  id: string;
  email: string;
  name: string;
  role: Role;
  impersonatorId?: string | null;
}

export interface ApiErrorBody {
  error: string;
  code?: string;
  message?: string;
  key?: string;
  limit?: number;
  current?: number;
  issues?: unknown;
}

// ---------- Eventos ----------
export const eventTypeSchema = z.enum(['wedding', 'birthday', 'baptism', 'corporate', 'other']);
export type EventType = z.infer<typeof eventTypeSchema>;
export const EVENT_TYPE_LABELS: Record<EventType, string> = {
  wedding: 'Matrimonio',
  birthday: 'Cumpleaños',
  baptism: 'Bautizo',
  corporate: 'Corporativo',
  other: 'Otro',
};

export const eventCreateSchema = z.object({
  type: eventTypeSchema,
  title: z.string().trim().min(3, 'El título es muy corto').max(120),
  date: isoDate,
  venueName: z.string().trim().max(160).optional().nullable(),
  venueAddress: z.string().trim().max(240).optional().nullable(),
  lat: z.number().min(-90).max(90).optional().nullable(),
  lng: z.number().min(-180).max(180).optional().nullable(),
  templateId: z.string().optional().nullable(),
});
export const eventUpdateSchema = eventCreateSchema.partial().extend({
  status: z.enum(['active', 'archived']).optional(),
});

export const invitationContentSchema = z.object({
  headline: z.string().max(160).optional(),
  hosts: z.string().max(160).optional(),
  message: z.string().max(2000).optional(),
  coverUrl: z.string().max(500).optional(),
  primaryColor: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional(),
  accentColor: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional(),
  musicUrl: z.string().url().max(500).optional().or(z.literal('')),
  dressCode: z.string().max(200).optional(),
  showMap: z.boolean().optional(),
  itinerary: z.array(z.object({ time: z.string().max(10), title: z.string().max(120) })).max(20).optional(),
  brandName: z.string().max(80).optional(),
});
export type InvitationContent = z.infer<typeof invitationContentSchema>;

// ---------- Invitados ----------
export const sideSchema = z.enum(['bride', 'groom', 'both', 'other']);
export const SIDE_LABELS: Record<z.infer<typeof sideSchema>, string> = { bride: 'Novia', groom: 'Novio', both: 'Ambos', other: 'Otro' };
export const rsvpStatusSchema = z.enum(['pending', 'yes', 'no', 'maybe']);
export type RsvpStatus = z.infer<typeof rsvpStatusSchema>;
export const RSVP_LABELS: Record<RsvpStatus, string> = { pending: 'Pendiente', yes: 'Confirmado', no: 'No asiste', maybe: 'Tal vez' };

export const groupCreateSchema = z.object({
  name: z.string().trim().min(1, 'Nombre requerido').max(120),
  side: sideSchema.default('both'),
  maxSeats: z.number().int().min(1).max(50).default(1),
  notes: z.string().max(500).optional().nullable(),
});
export const groupUpdateSchema = groupCreateSchema.partial();

export const guestCreateSchema = z.object({
  fullName: z.string().trim().min(1, 'Nombre requerido').max(120),
  groupId: z.string().optional().nullable(),
  email: z.string().trim().email().optional().nullable().or(z.literal('')),
  phone: z.string().trim().max(30).optional().nullable(),
  isChild: z.boolean().default(false),
  diet: z.string().trim().max(120).optional().nullable(),
  tags: z.array(z.string().trim().max(30)).max(10).default([]),
  rsvpStatus: rsvpStatusSchema.optional(),
});
export const guestUpdateSchema = guestCreateSchema.partial();
export const guestBulkSchema = z.object({
  ids: z.array(z.string()).min(1).max(1000),
  patch: z.object({
    groupId: z.string().nullable().optional(),
    rsvpStatus: rsvpStatusSchema.optional(),
    diet: z.string().max(120).nullable().optional(),
    addTag: z.string().max(30).optional(),
    isChild: z.boolean().optional(),
  }).optional(),
  delete: z.boolean().optional(),
});

export const rsvpQuestionSchema = z.object({
  label: z.string().trim().min(1).max(200),
  type: z.enum(['text', 'select', 'bool']),
  options: z.array(z.string().max(80)).max(20).default([]),
});

export const publicRsvpSchema = z.object({
  attendees: z.array(z.object({ guestId: z.string(), status: z.enum(['yes', 'no', 'maybe']) })).max(50),
  companions: z.array(z.object({ fullName: z.string().trim().min(1).max(120), isChild: z.boolean().default(false), diet: z.string().max(120).optional() })).max(20).default([]),
  answers: z.array(z.object({ questionId: z.string(), answer: z.string().max(1000) })).max(50).default([]),
});
export type PublicRsvpInput = z.infer<typeof publicRsvpSchema>;

// ---------- Checklist ----------
export const checklistItemSchema = z.object({
  title: z.string().trim().min(1, 'Escribe la tarea').max(200),
  category: z.string().trim().max(60).optional().nullable(),
  dueDate: isoDate.optional().nullable(),
});

// ---------- Presupuesto ----------
export const budgetCategorySchema = z.object({
  name: z.string().trim().min(1, 'Nombre requerido').max(80),
  estimatedClp: clp.default(0),
  sort: z.number().int().optional(),
});
export const expenseStatusSchema = z.enum(['quote', 'hired', 'paid']);
export const EXPENSE_STATUS_LABELS: Record<z.infer<typeof expenseStatusSchema>, string> = { quote: 'Cotización', hired: 'Contratado', paid: 'Pagado' };
export const expenseSchema = z.object({
  description: z.string().trim().min(1, 'Describe el gasto').max(200),
  categoryId: z.string().nullable().optional(),
  providerId: z.string().nullable().optional(),
  totalClp: clp,
  status: expenseStatusSchema.default('hired'),
});
export const paymentOutSchema = z.object({
  amountClp: clp.refine((n) => n > 0, 'El monto debe ser mayor a 0'),
  dueDate: isoDate,
  paidAt: isoDate.nullable().optional(),
  method: z.string().max(60).nullable().optional(),
});

// ---------- Mesas ----------
export const tableSchema = z.object({
  name: z.string().trim().min(1).max(60),
  shape: z.enum(['round', 'rect']).default('round'),
  capacity: z.number().int().min(1).max(40),
  x: z.number().int().min(0).max(4000).default(40),
  y: z.number().int().min(0).max(4000).default(40),
  rotation: z.number().int().min(-360).max(360).default(0),
});
export const assignSchema = z.object({ guestId: z.string(), tableId: z.string().nullable() });
export const seatingRuleSchema = z.object({ guestAId: z.string(), guestBId: z.string(), rule: z.enum(['together', 'apart']) }).refine((r) => r.guestAId !== r.guestBId, 'Elige dos invitados distintos');

// ---------- Regalos ----------
export const giftItemSchema = z.object({
  title: z.string().trim().min(1, 'Título requerido').max(120),
  description: z.string().trim().max(500).nullable().optional(),
  type: z.enum(['item', 'fund']),
  targetClp: clp.refine((n) => n > 0, 'La meta debe ser mayor a 0'),
  minContributionClp: clp.nullable().optional(),
});
export const contributeSchema = z.object({
  giftItemId: z.string(),
  contributorName: z.string().trim().min(2, 'Ingresa tu nombre').max(80),
  message: z.string().trim().max(500).optional().nullable(),
  amountClp: clp.refine((n) => n > 0, 'Ingresa un monto'),
});

// ---------- Proveedores ----------
export const PROVIDER_CATEGORIES = ['Banquetería', 'Fotografía', 'Música', 'Locaciones', 'Decoración', 'Vestuario y belleza', 'Otros'] as const;
export const REGIONS = ['Arica y Parinacota', 'Tarapacá', 'Antofagasta', 'Atacama', 'Coquimbo', 'Valparaíso', 'Metropolitana', "O'Higgins", 'Maule', 'Ñuble', 'Biobío', 'Araucanía', 'Los Ríos', 'Los Lagos', 'Aysén', 'Magallanes'] as const;
export const leadStatusSchema = z.enum(['new', 'contacted', 'won', 'lost']);
export const LEAD_STATUS_LABELS: Record<z.infer<typeof leadStatusSchema>, string> = { new: 'Nuevo', contacted: 'Contactado', won: 'Ganado', lost: 'Perdido' };
export const leadCreateSchema = z.object({ message: z.string().trim().min(5, 'Cuéntale al proveedor qué necesitas').max(2000), agreementId: z.string().nullable().optional() });
export const hireSchema = z.object({ totalClp: clp, description: z.string().trim().max(200).optional(), categoryId: z.string().nullable().optional() });
export const providerProfileSchema = z.object({
  name: z.string().trim().min(2).max(120),
  category: z.string().trim().min(2).max(60),
  region: z.string().trim().min(2).max(60),
  commune: z.string().trim().max(80).nullable().optional(),
  description: z.string().trim().max(3000).nullable().optional(),
  priceFromClp: clp.nullable().optional(),
});
export const agreementSchema = z.object({
  providerId: z.string(),
  title: z.string().trim().min(3).max(160),
  discountType: z.enum(['percent', 'fixed']),
  discountValue: z.number().int().positive(),
  conditions: z.string().max(1000).nullable().optional(),
  code: z.string().max(40).nullable().optional(),
  validFrom: isoDate,
  validTo: isoDate,
  feeType: z.enum(['percent', 'fixed', 'per_lead']),
  feeValue: z.number().int().nonnegative(),
  active: z.boolean().default(true),
}).refine((a) => a.discountType !== 'percent' || a.discountValue <= 100, 'El descuento no puede superar 100%').refine((a) => a.validFrom <= a.validTo, 'La vigencia termina antes de empezar');
