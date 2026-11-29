import type { Entitlements } from '@shared/plans';
import type { EventType, InvitationContent, RsvpStatus } from '@shared/schemas';

export interface EventDetail {
  event: {
    id: string; ownerId: string; type: EventType; title: string; date: string; venueName: string | null; venueAddress: string | null;
    lat: number | null; lng: number | null; slug: string; coverR2Key: string | null; templateId: string | null; planId: string | null;
    status: 'active' | 'archived'; invitation: InvitationContent;
  };
  template: { id: string; name: string; isPremium: boolean; config: Record<string, string> } | null;
  role: 'owner' | 'collaborator' | 'viewer';
  entitlements: Entitlements;
  usage: { guestSeats: number };
}

export interface GuestRow {
  id: string; groupId: string | null; groupName: string | null; side: string | null; fullName: string; email: string | null; phone: string | null;
  isChild: boolean; diet: string | null; tags: string[]; rsvpStatus: RsvpStatus; rsvpAt: string | null; tableId: string | null; tableName: string | null; checkedInAt: string | null;
}

export interface GroupRow {
  id: string; name: string; side: 'bride' | 'groom' | 'both' | 'other'; token: string; maxSeats: number; notes: string | null; remindedAt: string | null;
  members: number; confirmed: number; pending: number;
}
