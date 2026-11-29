import { Hono } from 'hono';
import { and, eq, inArray } from 'drizzle-orm';
import type { AppEnv } from '../types';
import { events, guestGroups, guests, rsvpAnswers, rsvpQuestions, templates } from '../db/schema';
import { body, conflict, notFound } from '../lib/http';
import { uid } from '../lib/ids';
import { publicRsvpSchema } from '../../shared/schemas';
import { getEntitlements } from '../services/plans';
import type { DB } from '../db/client';

export const publicRoutes = new Hono<AppEnv>();

export async function publicInvitation(db: DB, slug: string, groupToken?: string | null) {
  const ev = await db.select().from(events).where(eq(events.slug, slug)).get();
  if (!ev || ev.status !== 'active') return null;
  const tpl = ev.templateId ? await db.select().from(templates).where(eq(templates.id, ev.templateId)).get() : null;
  const ent = await getEntitlements(db, ev.id);
  let group = null;
  if (groupToken) {
    const g = await db.select().from(guestGroups).where(and(eq(guestGroups.token, groupToken), eq(guestGroups.eventId, ev.id))).get();
    if (g) {
      const members = await db
        .select({ id: guests.id, fullName: guests.fullName, rsvpStatus: guests.rsvpStatus, isChild: guests.isChild })
        .from(guests)
        .where(eq(guests.groupId, g.id))
        .orderBy(guests.fullName)
        .all();
      group = { name: g.name, token: g.token, maxSeats: g.maxSeats, guests: members };
    }
  }
  const questions = (await db.select().from(rsvpQuestions).where(eq(rsvpQuestions.eventId, ev.id)).all()).map((q) => ({
    id: q.id,
    label: q.label,
    type: q.type,
    options: JSON.parse(q.optionsJson) as string[],
  }));
  const invitation = JSON.parse(ev.invitationJson || '{}') as Record<string, unknown>;
  if (!(ent.limits.feature_branding ?? 0)) delete invitation.brandName;
  return {
    event: {
      title: ev.title,
      type: ev.type,
      date: ev.date,
      slug: ev.slug,
      venueName: ev.venueName,
      venueAddress: ev.venueAddress,
      lat: ev.lat,
      lng: ev.lng,
      coverUrl: ev.coverR2Key ? `/api/media/${ev.coverR2Key}` : ((invitation.coverUrl as string) || null),
    },
    invitation,
    template: tpl ? { name: tpl.name, config: JSON.parse(tpl.configJson) as Record<string, string> } : null,
    giftsEnabled: (ent.limits.feature_gifts ?? 0) !== 0,
    group,
    groupTokenInvalid: !!groupToken && !group,
    questions,
  };
}

publicRoutes.get('/invitations/:slug', async (c) => {
  const data = await publicInvitation(c.get('db'), c.req.param('slug'), c.req.query('g'));
  if (!data) throw notFound('Invitación');
  return c.json(data);
});

publicRoutes.post('/rsvp/:token', async (c) => {
  const db = c.get('db');
  const g = await db.select().from(guestGroups).where(eq(guestGroups.token, c.req.param('token'))).get();
  if (!g) throw notFound('Invitación');
  const ev = await db.select({ status: events.status, date: events.date }).from(events).where(eq(events.id, g.eventId)).get();
  if (!ev || ev.status !== 'active') throw notFound('Invitación');
  const input = await body(c, publicRsvpSchema);
  const members = await db.select().from(guests).where(eq(guests.groupId, g.id)).all();
  const memberIds = new Set(members.map((m) => m.id));
  for (const a of input.attendees) if (!memberIds.has(a.guestId)) throw notFound('Invitado');

  // Estado final del grupo tras la respuesta.
  const statusById = new Map(members.map((m) => [m.id, m.rsvpStatus as string]));
  for (const a of input.attendees) statusById.set(a.guestId, a.status);
  const yes = [...statusById.values()].filter((s) => s === 'yes').length + input.companions.length;
  const totalPeople = members.length + input.companions.length;
  if (yes > g.maxSeats || totalPeople > g.maxSeats) {
    throw conflict('SEATS_EXCEEDED', `Tu invitación es para ${g.maxSeats} ${g.maxSeats === 1 ? 'persona' : 'personas'}.`, { maxSeats: g.maxSeats, requested: Math.max(yes, totalPeople) });
  }
  const now = new Date().toISOString();
  const stmts = [];
  for (const a of input.attendees) {
    stmts.push(db.update(guests).set({ rsvpStatus: a.status, rsvpAt: now, ...(a.status !== 'yes' ? { tableId: null } : {}) }).where(eq(guests.id, a.guestId)));
  }
  const companionIds: string[] = [];
  for (const comp of input.companions) {
    const id = uid();
    companionIds.push(id);
    stmts.push(db.insert(guests).values({ id, eventId: g.eventId, groupId: g.id, fullName: comp.fullName, isChild: comp.isChild, diet: comp.diet ?? null, rsvpStatus: 'yes', rsvpAt: now, tagsJson: '["Acompañante"]' }));
  }
  // Respuestas a preguntas: se guardan en el primer invitado del grupo.
  const primary = members[0]?.id ?? companionIds[0];
  if (primary && input.answers.length) {
    const qs = await db.select({ id: rsvpQuestions.id }).from(rsvpQuestions).where(and(eq(rsvpQuestions.eventId, g.eventId), inArray(rsvpQuestions.id, input.answers.map((a) => a.questionId)))).all();
    const valid = new Set(qs.map((q) => q.id));
    for (const a of input.answers.filter((x) => valid.has(x.questionId))) {
      stmts.push(
        db.insert(rsvpAnswers).values({ id: uid(), guestId: primary, questionId: a.questionId, answer: a.answer }).onConflictDoUpdate({ target: [rsvpAnswers.guestId, rsvpAnswers.questionId], set: { answer: a.answer } }),
      );
    }
  }
  if (stmts.length) await db.batch(stmts as [typeof stmts[number], ...typeof stmts]);
  return c.json({ ok: true, confirmed: yes });
});
