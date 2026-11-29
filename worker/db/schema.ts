import { sqliteTable, text, integer, real, primaryKey, uniqueIndex, index } from 'drizzle-orm/sqlite-core';

// Convenciones: ids TEXT (uuid), fechas ISO UTC en TEXT, montos CLP INTEGER.
const id = () => text('id').primaryKey();
const createdAt = () => text('created_at').notNull().$defaultFn(() => new Date().toISOString());

export const users = sqliteTable('users', {
  id: id(),
  email: text('email').notNull().unique(),
  passwordHash: text('password_hash').notNull(),
  name: text('name').notNull(),
  role: text('role', { enum: ['organizer', 'provider', 'admin'] }).notNull().default('organizer'),
  disabled: integer('disabled', { mode: 'boolean' }).notNull().default(false),
  createdAt: createdAt(),
});

export const sessions = sqliteTable('sessions', {
  id: id(),
  userId: text('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  expiresAt: text('expires_at').notNull(),
  impersonatorId: text('impersonator_id'),
}, (t) => [index('sessions_user_idx').on(t.userId)]);

export const plans = sqliteTable('plans', {
  id: id(),
  code: text('code').notNull().unique(),
  name: text('name').notNull(),
  priceClp: integer('price_clp').notNull().default(0),
  billing: text('billing', { enum: ['free', 'one_time', 'monthly'] }).notNull(),
  active: integer('active', { mode: 'boolean' }).notNull().default(true),
});

export const planLimits = sqliteTable('plan_limits', {
  planId: text('plan_id').notNull().references(() => plans.id, { onDelete: 'cascade' }),
  key: text('key').notNull(),
  value: integer('value').notNull(),
}, (t) => [primaryKey({ columns: [t.planId, t.key] })]);

export const settings = sqliteTable('settings', {
  key: text('key').primaryKey(),
  value: text('value').notNull(),
});

export const templates = sqliteTable('templates', {
  id: id(),
  name: text('name').notNull(),
  eventType: text('event_type').notNull(),
  isPremium: integer('is_premium', { mode: 'boolean' }).notNull().default(false),
  configJson: text('config_json').notNull().default('{}'),
  previewR2Key: text('preview_r2_key'),
  active: integer('active', { mode: 'boolean' }).notNull().default(true),
});

export const events = sqliteTable('events', {
  id: id(),
  ownerId: text('owner_id').notNull().references(() => users.id),
  type: text('type', { enum: ['wedding', 'birthday', 'baptism', 'corporate', 'other'] }).notNull(),
  title: text('title').notNull(),
  date: text('date').notNull(),
  venueName: text('venue_name'),
  venueAddress: text('venue_address'),
  lat: real('lat'),
  lng: real('lng'),
  slug: text('slug').notNull().unique(),
  coverR2Key: text('cover_r2_key'),
  templateId: text('template_id').references(() => templates.id),
  invitationJson: text('invitation_json').notNull().default('{}'),
  planId: text('plan_id').references(() => plans.id),
  status: text('status', { enum: ['active', 'archived'] }).notNull().default('active'),
  createdAt: createdAt(),
});

export const eventMembers = sqliteTable('event_members', {
  eventId: text('event_id').notNull().references(() => events.id, { onDelete: 'cascade' }),
  userId: text('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  role: text('role', { enum: ['owner', 'collaborator', 'viewer'] }).notNull(),
}, (t) => [primaryKey({ columns: [t.eventId, t.userId] })]);

export const subscriptions = sqliteTable('subscriptions', {
  id: id(),
  userId: text('user_id').notNull().references(() => users.id),
  planId: text('plan_id').notNull().references(() => plans.id),
  status: text('status', { enum: ['active', 'canceled', 'past_due'] }).notNull(),
  currentPeriodEnd: text('current_period_end').notNull(),
});

export const purchases = sqliteTable('purchases', {
  id: id(),
  eventId: text('event_id').notNull().references(() => events.id, { onDelete: 'cascade' }),
  planId: text('plan_id').notNull().references(() => plans.id),
  amountClp: integer('amount_clp').notNull(),
  status: text('status', { enum: ['pending', 'paid', 'failed', 'refunded'] }).notNull(),
  providerRef: text('provider_ref').unique(),
  createdAt: createdAt(),
});

export const guestGroups = sqliteTable('guest_groups', {
  id: id(),
  eventId: text('event_id').notNull().references(() => events.id, { onDelete: 'cascade' }),
  name: text('name').notNull(),
  side: text('side', { enum: ['bride', 'groom', 'both', 'other'] }).notNull().default('both'),
  token: text('token').notNull().unique(),
  maxSeats: integer('max_seats').notNull().default(1),
  notes: text('notes'),
  remindedAt: text('reminded_at'),
}, (t) => [index('groups_event_idx').on(t.eventId)]);

export const guests = sqliteTable('guests', {
  id: id(),
  eventId: text('event_id').notNull().references(() => events.id, { onDelete: 'cascade' }),
  groupId: text('group_id').references(() => guestGroups.id, { onDelete: 'set null' }),
  fullName: text('full_name').notNull(),
  email: text('email'),
  phone: text('phone'),
  isChild: integer('is_child', { mode: 'boolean' }).notNull().default(false),
  diet: text('diet'),
  tagsJson: text('tags_json').notNull().default('[]'),
  rsvpStatus: text('rsvp_status', { enum: ['pending', 'yes', 'no', 'maybe'] }).notNull().default('pending'),
  rsvpAt: text('rsvp_at'),
  tableId: text('table_id').references(() => tables.id, { onDelete: 'set null' }),
  seatNo: integer('seat_no'),
  checkedInAt: text('checked_in_at'),
}, (t) => [index('guests_event_idx').on(t.eventId), index('guests_group_idx').on(t.groupId)]);

export const rsvpQuestions = sqliteTable('rsvp_questions', {
  id: id(),
  eventId: text('event_id').notNull().references(() => events.id, { onDelete: 'cascade' }),
  label: text('label').notNull(),
  type: text('type', { enum: ['text', 'select', 'bool'] }).notNull(),
  optionsJson: text('options_json').notNull().default('[]'),
});

export const rsvpAnswers = sqliteTable('rsvp_answers', {
  id: id(),
  guestId: text('guest_id').notNull().references(() => guests.id, { onDelete: 'cascade' }),
  questionId: text('question_id').notNull().references(() => rsvpQuestions.id, { onDelete: 'cascade' }),
  answer: text('answer').notNull(),
}, (t) => [uniqueIndex('rsvp_answer_unique').on(t.guestId, t.questionId)]);

export const giftItems = sqliteTable('gift_items', {
  id: id(),
  eventId: text('event_id').notNull().references(() => events.id, { onDelete: 'cascade' }),
  title: text('title').notNull(),
  description: text('description'),
  imageR2Key: text('image_r2_key'),
  type: text('type', { enum: ['item', 'fund'] }).notNull(),
  targetClp: integer('target_clp').notNull(),
  minContributionClp: integer('min_contribution_clp'),
});

export const giftContributions = sqliteTable('gift_contributions', {
  id: id(),
  giftItemId: text('gift_item_id').notNull().references(() => giftItems.id, { onDelete: 'cascade' }),
  contributorName: text('contributor_name').notNull(),
  message: text('message'),
  amountClp: integer('amount_clp').notNull(),
  feeClp: integer('fee_clp').notNull(),
  netClp: integer('net_clp').notNull(),
  status: text('status', { enum: ['pending', 'paid', 'failed', 'refunded'] }).notNull(),
  paymentRef: text('payment_ref').unique(),
  createdAt: createdAt(),
});

export const budgetCategories = sqliteTable('budget_categories', {
  id: id(),
  eventId: text('event_id').notNull().references(() => events.id, { onDelete: 'cascade' }),
  name: text('name').notNull(),
  estimatedClp: integer('estimated_clp').notNull().default(0),
  sort: integer('sort').notNull().default(0),
});

export const expenses = sqliteTable('expenses', {
  id: id(),
  eventId: text('event_id').notNull().references(() => events.id, { onDelete: 'cascade' }),
  categoryId: text('category_id').references(() => budgetCategories.id, { onDelete: 'set null' }),
  providerId: text('provider_id').references(() => providers.id, { onDelete: 'set null' }),
  description: text('description').notNull(),
  totalClp: integer('total_clp').notNull(),
  status: text('status', { enum: ['quote', 'hired', 'paid'] }).notNull().default('quote'),
});

export const paymentsOut = sqliteTable('payments_out', {
  id: id(),
  expenseId: text('expense_id').notNull().references(() => expenses.id, { onDelete: 'cascade' }),
  amountClp: integer('amount_clp').notNull(),
  dueDate: text('due_date').notNull(),
  paidAt: text('paid_at'),
  method: text('method'),
  receiptR2Key: text('receipt_r2_key'),
});

export const tables = sqliteTable('tables', {
  id: id(),
  eventId: text('event_id').notNull().references(() => events.id, { onDelete: 'cascade' }),
  name: text('name').notNull(),
  shape: text('shape', { enum: ['round', 'rect'] }).notNull().default('round'),
  capacity: integer('capacity').notNull(),
  x: integer('x').notNull().default(0),
  y: integer('y').notNull().default(0),
  rotation: integer('rotation').notNull().default(0),
});

export const seatingRules = sqliteTable('seating_rules', {
  id: id(),
  eventId: text('event_id').notNull().references(() => events.id, { onDelete: 'cascade' }),
  guestAId: text('guest_a_id').notNull().references(() => guests.id, { onDelete: 'cascade' }),
  guestBId: text('guest_b_id').notNull().references(() => guests.id, { onDelete: 'cascade' }),
  rule: text('rule', { enum: ['together', 'apart'] }).notNull(),
});

export const checklistItems = sqliteTable('checklist_items', {
  id: id(),
  eventId: text('event_id').notNull().references(() => events.id, { onDelete: 'cascade' }),
  title: text('title').notNull(),
  dueDate: text('due_date'),
  doneAt: text('done_at'),
  category: text('category'),
  sort: integer('sort').notNull().default(0),
});

export const providers = sqliteTable('providers', {
  id: id(),
  userId: text('user_id').references(() => users.id, { onDelete: 'set null' }),
  slug: text('slug').notNull().unique(),
  name: text('name').notNull(),
  category: text('category').notNull(),
  region: text('region').notNull(),
  commune: text('commune'),
  description: text('description'),
  logoR2Key: text('logo_r2_key'),
  galleryJson: text('gallery_json').notNull().default('[]'),
  priceFromClp: integer('price_from_clp'),
  active: integer('active', { mode: 'boolean' }).notNull().default(true),
});

export const agreements = sqliteTable('agreements', {
  id: id(),
  providerId: text('provider_id').notNull().references(() => providers.id, { onDelete: 'cascade' }),
  title: text('title').notNull(),
  discountType: text('discount_type', { enum: ['percent', 'fixed'] }).notNull(),
  discountValue: integer('discount_value').notNull(),
  conditions: text('conditions'),
  code: text('code'),
  validFrom: text('valid_from').notNull(),
  validTo: text('valid_to').notNull(),
  feeType: text('fee_type', { enum: ['percent', 'fixed', 'per_lead'] }).notNull(),
  feeValue: integer('fee_value').notNull(),
  providerAccepted: integer('provider_accepted', { mode: 'boolean' }).notNull().default(false),
  active: integer('active', { mode: 'boolean' }).notNull().default(true),
});

export const leads = sqliteTable('leads', {
  id: id(),
  providerId: text('provider_id').notNull().references(() => providers.id, { onDelete: 'cascade' }),
  eventId: text('event_id').notNull().references(() => events.id, { onDelete: 'cascade' }),
  agreementId: text('agreement_id').references(() => agreements.id, { onDelete: 'set null' }),
  message: text('message').notNull(),
  status: text('status', { enum: ['new', 'contacted', 'won', 'lost'] }).notNull().default('new'),
  createdAt: createdAt(),
});

/** Invitación pendiente a colaborar (el email aún no tiene cuenta); se reclama al registrarse. */
export const eventInvites = sqliteTable('event_invites', {
  id: id(),
  eventId: text('event_id').notNull().references(() => events.id, { onDelete: 'cascade' }),
  email: text('email').notNull(),
  role: text('role', { enum: ['collaborator', 'viewer'] }).notNull(),
  invitedBy: text('invited_by').references(() => users.id, { onDelete: 'set null' }),
  createdAt: createdAt(),
}, (t) => [uniqueIndex('event_invites_unique').on(t.eventId, t.email)]);

/** Cola de recordatorios generada por el cron (links listos para enviar por WhatsApp). */
export const reminderQueue = sqliteTable('reminder_queue', {
  id: id(),
  eventId: text('event_id').notNull().references(() => events.id, { onDelete: 'cascade' }),
  groupId: text('group_id').notNull().references(() => guestGroups.id, { onDelete: 'cascade' }),
  pending: integer('pending').notNull(),
  createdAt: createdAt(),
  sentAt: text('sent_at'),
}, (t) => [index('reminder_queue_event_idx').on(t.eventId)]);

/** Intento de pago (checkout) del PaymentProvider; `ref` es el identificador ante el proveedor. */
export const paymentIntents = sqliteTable('payment_intents', {
  ref: text('ref').primaryKey(),
  kind: text('kind', { enum: ['gift', 'pro', 'planner'] }).notNull(),
  targetId: text('target_id').notNull(),
  userId: text('user_id'),
  amountClp: integer('amount_clp').notNull(),
  description: text('description').notNull(),
  returnUrl: text('return_url').notNull(),
  status: text('status', { enum: ['pending', 'paid', 'failed', 'refunded'] }).notNull().default('pending'),
  createdAt: createdAt(),
  completedAt: text('completed_at'),
});

export const auditLog = sqliteTable('audit_log', {
  id: id(),
  actorId: text('actor_id'),
  action: text('action').notNull(),
  entity: text('entity').notNull(),
  entityId: text('entity_id'),
  payloadJson: text('payload_json').notNull().default('{}'),
  createdAt: createdAt(),
});

export type User = typeof users.$inferSelect;
export type Event = typeof events.$inferSelect;
export type Guest = typeof guests.$inferSelect;
export type GuestGroup = typeof guestGroups.$inferSelect;
