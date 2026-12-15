import type { ConversationEventBrief, EventType } from '../api/types';

const VALID_EVENT_TYPES = new Set<EventType>([
  'wedding',
  'birthday',
  'college_fest',
  'community',
  'corporate',
  'other',
]);

const EVENT_TYPE_ALIASES: Record<string, EventType> = {
  wedding: 'wedding',
  shaadi: 'wedding',
  shadi: 'wedding',
  lagna: 'wedding',
  vivah: 'wedding',
  marriage: 'wedding',
  reception: 'wedding',
  birthday: 'birthday',
  janmadin: 'birthday',
  vadhdivas: 'birthday',
  college_fest: 'college_fest',
  'college fest': 'college_fest',
  fest: 'college_fest',
  community: 'community',
  corporate: 'corporate',
  conference: 'corporate',
  summit: 'corporate',
  seminar: 'corporate',
  other: 'other',
};

function normalizeEventType(raw: unknown): EventType | null {
  if (typeof raw !== 'string') return null;
  const cleaned = raw.trim().toLowerCase().replace(/[\s-]+/g, '_');
  if (VALID_EVENT_TYPES.has(cleaned as EventType)) {
    return cleaned as EventType;
  }
  const spaceKey = raw.trim().toLowerCase();
  return EVENT_TYPE_ALIASES[spaceKey] ?? EVENT_TYPE_ALIASES[cleaned] ?? null;
}

function normalizeIsoDate(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(trimmed);
  if (!match) return null;

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const parsed = new Date(Date.UTC(year, month - 1, day));
  if (
    parsed.getUTCFullYear() !== year ||
    parsed.getUTCMonth() + 1 !== month ||
    parsed.getUTCDate() !== day
  ) {
    return null;
  }
  return trimmed;
}

function normalizePositiveNumber(raw: unknown): number | null {
  if (typeof raw === 'number') {
    return Number.isFinite(raw) ? raw : null;
  }
  if (typeof raw === 'string') {
    const cleaned = raw.replace(/[₹,\s]/g, '').replace(/^inr/i, '');
    if (!cleaned) return null;
    const num = Number(cleaned);
    return Number.isFinite(num) ? num : null;
  }
  return null;
}

export function sanitizeBriefToolArgs(
  rawArgs: unknown
): Partial<ConversationEventBrief> {
  if (!rawArgs || typeof rawArgs !== 'object' || Array.isArray(rawArgs)) {
    return {};
  }

  const args = rawArgs as Record<string, unknown>;
  const updates: Partial<ConversationEventBrief> = {};

  if (typeof args.name === 'string' && args.name.trim()) {
    updates.name = args.name.trim().slice(0, 200);
  }

  const eventType = normalizeEventType(args.event_type);
  if (eventType) {
    updates.event_type = eventType;
  }

  const eventDate = normalizeIsoDate(args.event_date);
  if (eventDate) {
    updates.event_date = eventDate;
  }

  if (typeof args.location === 'string' && args.location.trim()) {
    updates.location = args.location.trim().slice(0, 250);
  }

  const guestCount = normalizePositiveNumber(args.guest_count);
  if (guestCount !== null && Number.isInteger(guestCount) && guestCount >= 1 && guestCount <= 1_000_000) {
    updates.guest_count = guestCount;
  }

  const totalBudget = normalizePositiveNumber(args.total_budget);
  if (totalBudget !== null && totalBudget >= 1000) {
    updates.total_budget = totalBudget;
  }

  if (typeof args.description === 'string' && args.description.trim()) {
    updates.description = args.description.trim().slice(0, 500);
  }

  if (typeof args.preferences === 'string' && args.preferences.trim()) {
    updates.preferences = args.preferences.trim().slice(0, 500);
  }

  return updates;
}
