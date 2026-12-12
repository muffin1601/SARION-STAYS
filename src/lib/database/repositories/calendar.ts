import "server-only";

import { createHash, randomBytes } from "node:crypto";
import { getAccessiblePropertyIds, requireAccess } from "@/lib/auth/access";
import { assertStayInterval, findAvailabilityConflicts } from "@/lib/calendar/availability";
import { parseIcalEvents } from "@/lib/calendar/ical";
import { fetchRemoteIcal, validateRemoteIcalUrl } from "@/lib/calendar/safe-fetch";
import { getPrisma } from "@/lib/prisma/client";
import type { AvailabilityBlockInput, IcalFeedInput } from "@/lib/validations/calendar";
import { blockClashes } from "@/lib/operations/stays";
import { writeAudit } from "./audit";

const activeStatuses = ["CONFIRMED", "TENTATIVE"] as const;
const syncCooldownMs = 5 * 60 * 1_000;

function safeSyncError(error: unknown) {
  const message = error instanceof Error ? error.message : "";
  if (/exceeds the (1 MB|event) limit/i.test(message)) return "Calendar feed exceeds the supported size or event limit.";
  if (/calendar host is not allowed|credential-free HTTPS/i.test(message)) return "The calendar URL is not permitted.";
  if (/redirected too many times/i.test(message)) return "The calendar provider redirected too many times.";
  if (/could not be reached/i.test(message)) return "The calendar provider could not be reached.";
  return "The calendar response could not be processed.";
}

export async function getCalendarForUser(filters: { startsOn: string; endsOn: string; propertyId?: string; unitId?: string }) {
  assertStayInterval(filters);
  const context = await requireAccess({ permission: "calendar.read", propertyId: filters.propertyId });
  const prisma = getPrisma();
  const propertyIds = filters.propertyId ? [filters.propertyId] : await getAccessiblePropertyIds(context);
  const scope = { organisationId: context.organisationId, ...(propertyIds ? { propertyId: { in: propertyIds } } : {}), ...(filters.unitId ? { OR: [{ unitId: filters.unitId }, { unitId: null }] } : {}) };
  const overlaps = { startsOn: { lt: new Date(`${filters.endsOn}T00:00:00.000Z`) }, endsOn: { gt: new Date(`${filters.startsOn}T00:00:00.000Z`) } };
  const [events, blocks, properties, feeds, dayUses] = await Promise.all([
    prisma.calendarEvent.findMany({ where: { ...scope, ...overlaps, status: { in: [...activeStatuses] } }, select: { id: true, propertyId: true, unitId: true, icalFeedId: true, source: true, status: true, summary: true, startsOn: true, endsOn: true, reservation: { select: { id: true, status: true, arrivalTime: true, departureTime: true, guest: { select: { fullName: true } } } } }, orderBy: { startsOn: "asc" }, take: 1000 }),
    prisma.availabilityBlock.findMany({ where: { ...scope, ...overlaps, status: "ACTIVE" }, select: { id: true, propertyId: true, unitId: true, category: true, reason: true, notes: true, startsOn: true, endsOn: true }, orderBy: { startsOn: "asc" }, take: 1000 }),
    prisma.property.findMany({ where: { organisationId: context.organisationId, ...(propertyIds ? { id: { in: propertyIds } } : {}) }, select: { id: true, name: true, units: { where: { status: { not: "ARCHIVED" } }, select: { id: true, name: true, code: true }, orderBy: { name: "asc" } } }, orderBy: { name: "asc" } }),
    prisma.icalFeed.findMany({ where: { organisationId: context.organisationId, ...(propertyIds ? { propertyId: { in: propertyIds } } : {}) }, select: { id: true, propertyId: true, unitId: true, providerName: true, enabled: true, syncStatus: true, lastAttemptedAt: true, lastSuccessfulAt: true, lastError: true, nextEligibleSyncAt: true, exportTokenCreatedAt: true }, orderBy: { updatedAt: "desc" }, take: 50 }),
    // Day-use stays have no calendar event (they hold no night), so they are listed from reservations.
    prisma.reservation.findMany({ where: { organisationId: context.organisationId, ...(propertyIds ? { propertyId: { in: propertyIds } } : {}), ...(filters.unitId ? { unitId: filters.unitId } : {}), stayType: "day_use", status: { notIn: ["CANCELLED", "NO_SHOW"] }, checkIn: { gte: new Date(`${filters.startsOn}T00:00:00.000Z`), lt: new Date(`${filters.endsOn}T00:00:00.000Z`) } }, select: { id: true, propertyId: true, unitId: true, reference: true, status: true, checkIn: true, arrivalTime: true, departureTime: true, guest: { select: { fullName: true } } }, orderBy: { checkIn: "asc" }, take: 500 }),
  ]);
  return {
    context,
    properties,
    events: events.map(({ reservation, ...event }) => ({ ...event, startsOn: event.startsOn.toISOString().slice(0, 10), endsOn: event.endsOn.toISOString().slice(0, 10), booking: reservation ? { id: reservation.id, guest: reservation.guest.fullName, status: reservation.status.toLowerCase(), arrivalTime: reservation.arrivalTime?.toISOString().slice(11, 16) ?? null, departureTime: reservation.departureTime?.toISOString().slice(11, 16) ?? null } : null })),
    blocks: blocks.map((block) => ({ ...block, startsOn: block.startsOn.toISOString().slice(0, 10), endsOn: block.endsOn.toISOString().slice(0, 10) })),
    dayUses: dayUses.map((stay) => ({ id: stay.id, propertyId: stay.propertyId, unitId: stay.unitId, reference: stay.reference, guest: stay.guest.fullName, status: stay.status.toLowerCase(), date: stay.checkIn.toISOString().slice(0, 10), arrivalTime: stay.arrivalTime?.toISOString().slice(11, 16) ?? null, departureTime: stay.departureTime?.toISOString().slice(11, 16) ?? null })),
    feeds: feeds.map((feed) => ({ ...feed, syncStatus: feed.syncStatus.toLowerCase(), lastAttemptedAt: feed.lastAttemptedAt?.toISOString() ?? null, lastSuccessfulAt: feed.lastSuccessfulAt?.toISOString() ?? null, nextEligibleSyncAt: feed.nextEligibleSyncAt?.toISOString() ?? null, exportTokenCreatedAt: feed.exportTokenCreatedAt?.toISOString() ?? null })),
  };
}

export async function createAvailabilityBlockForUser(input: AvailabilityBlockInput) {
  assertStayInterval(input);
  const context = await requireAccess({ permission: "calendar.write", propertyId: input.propertyId });
  const prisma = getPrisma();
  if (input.unitId) {
    const unit = await prisma.unit.findFirst({ where: { id: input.unitId, propertyId: input.propertyId, organisationId: context.organisationId }, select: { id: true } });
    if (!unit) throw new Error("Unit does not belong to this property.");
  }
  await assertBlockIsFree(context.organisationId, input.propertyId, input.unitId || null, input.startsOn, input.endsOn);
  return prisma.$transaction(async (tx) => {
    const block = await tx.availabilityBlock.create({ data: { organisationId: context.organisationId, propertyId: input.propertyId, unitId: input.unitId || null, category: input.category, reason: input.reason, notes: input.notes || null, startsOn: new Date(`${input.startsOn}T00:00:00.000Z`), endsOn: new Date(`${input.endsOn}T00:00:00.000Z`), createdById: context.userId, updatedById: context.userId } });
    await writeAudit(tx, { organisationId: context.organisationId, actorId: context.userId, action: "calendar.blocked", entityType: "availability_block", entityId: block.id, metadata: { propertyId: input.propertyId, unitId: input.unitId || null, startsOn: input.startsOn, endsOn: input.endsOn, category: input.category } });
    return block;
  });
}

/** A block may not cover a booking: cancel or move the booking first. */
async function assertBlockIsFree(organisationId: string, propertyId: string, unitId: string | null, startsOn: string, endsOn: string) {
  const stays = await getPrisma().reservation.findMany({
    where: { organisationId, propertyId, ...(unitId ? { unitId } : {}), status: { in: ["TENTATIVE", "CONFIRMED", "CHECKED_IN"] }, checkIn: { lt: new Date(`${endsOn}T00:00:00.000Z`) }, checkOut: { gte: new Date(`${startsOn}T00:00:00.000Z`) } },
    select: { checkIn: true, checkOut: true, stayType: true, guest: { select: { fullName: true } } }, take: 20,
  });
  const span = { startsOn, endsOn };
  const clash = stays.find((stay) => blockClashes({ stayType: stay.stayType, checkIn: stay.checkIn.toISOString().slice(0, 10), checkOut: stay.checkOut.toISOString().slice(0, 10) }, span));
  if (clash) throw new Error(`${clash.guest.fullName} is booked during these dates. Cancel or move that booking first.`);
}

export async function updateAvailabilityBlockForUser(id: string, input: AvailabilityBlockInput) {
  assertStayInterval(input);
  const prisma = getPrisma();
  const block = await prisma.availabilityBlock.findUnique({ where: { id }, select: { propertyId: true, organisationId: true, status: true, unitId: true } });
  if (!block || block.status !== "ACTIVE") throw new Error("Block not found.");
  const context = await requireAccess({ permission: "calendar.write", propertyId: block.propertyId });
  if (block.organisationId !== context.organisationId) throw new Error("Block not found.");
  await assertBlockIsFree(context.organisationId, block.propertyId, block.unitId, input.startsOn, input.endsOn);
  return prisma.$transaction(async (tx) => {
    const updated = await tx.availabilityBlock.update({ where: { id }, data: { category: input.category, reason: input.reason, notes: input.notes || null, startsOn: new Date(`${input.startsOn}T00:00:00.000Z`), endsOn: new Date(`${input.endsOn}T00:00:00.000Z`), updatedById: context.userId } });
    await writeAudit(tx, { organisationId: context.organisationId, actorId: context.userId, action: "calendar.block_updated", entityType: "availability_block", entityId: id, metadata: { startsOn: input.startsOn, endsOn: input.endsOn, category: input.category } });
    return updated;
  });
}

export async function cancelAvailabilityBlockForUser(id: string) {
  const prisma = getPrisma();
  const block = await prisma.availabilityBlock.findUnique({ where: { id }, select: { propertyId: true } });
  if (!block) throw new Error("Block not found.");
  const context = await requireAccess({ permission: "calendar.write", propertyId: block.propertyId });
  return prisma.$transaction(async (tx) => {
    const updated = await tx.availabilityBlock.update({ where: { id }, data: { status: "CANCELLED", updatedById: context.userId } });
    await writeAudit(tx, { organisationId: context.organisationId, actorId: context.userId, action: "calendar.block_reopened", entityType: "availability_block", entityId: id });
    return updated;
  });
}

export async function createIcalFeedForUser(input: IcalFeedInput) {
  await validateRemoteIcalUrl(input.feedUrl);
  const context = await requireAccess({ permission: "calendar.sync", propertyId: input.propertyId });
  const prisma = getPrisma();
  if (input.unitId) {
    const unit = await prisma.unit.findFirst({ where: { id: input.unitId, propertyId: input.propertyId, organisationId: context.organisationId }, select: { id: true } });
    if (!unit) throw new Error("Unit does not belong to this property.");
  }
  return prisma.$transaction(async (tx) => {
    const feed = await tx.icalFeed.create({ data: { organisationId: context.organisationId, propertyId: input.propertyId, unitId: input.unitId || null, channelListingId: input.channelListingId || null, providerName: input.providerName, feedUrl: input.feedUrl } });
    await writeAudit(tx, { organisationId: context.organisationId, actorId: context.userId, action: "calendar.feed_created", entityType: "ical_feed", entityId: feed.id, metadata: { propertyId: input.propertyId, provider: input.providerName } });
    return feed;
  });
}

async function accessFeed(id: string) {
  const feed = await getPrisma().icalFeed.findUnique({ where: { id } });
  if (!feed) throw new Error("Feed not found.");
  const context = await requireAccess({ permission: "calendar.sync", propertyId: feed.propertyId });
  return { feed, context };
}

export async function setIcalFeedEnabledForUser(id: string, enabled: boolean) {
  const { feed, context } = await accessFeed(id);
  return getPrisma().$transaction(async (tx) => {
    const updated = await tx.icalFeed.update({ where: { id }, data: { enabled, syncStatus: enabled ? "IDLE" : "DISABLED", ...(enabled ? {} : { exportTokenHash: null, exportTokenCreatedAt: null }) } });
    await writeAudit(tx, { organisationId: context.organisationId, actorId: context.userId, action: enabled ? "calendar.feed_enabled" : "calendar.feed_disabled", entityType: "ical_feed", entityId: id, metadata: { provider: feed.providerName } });
    return updated;
  });
}

export async function retireIcalFeedForUser(id: string) {
  const { feed, context } = await accessFeed(id);
  return getPrisma().$transaction(async (tx) => {
    const cancelled = await tx.calendarEvent.updateMany({ where: { icalFeedId: id, source: "EXTERNAL", status: { not: "CANCELLED" } }, data: { status: "CANCELLED" } });
    await tx.icalFeed.update({ where: { id }, data: { enabled: false, syncStatus: "DISABLED", exportTokenHash: null, exportTokenCreatedAt: null } });
    await writeAudit(tx, { organisationId: context.organisationId, actorId: context.userId, action: "calendar.feed_retired", entityType: "ical_feed", entityId: id, metadata: { provider: feed.providerName, cancelledEvents: cancelled.count } });
    return { cancelledEvents: cancelled.count };
  });
}

type FeedRow = Awaited<ReturnType<ReturnType<typeof getPrisma>["icalFeed"]["findUnique"]>> & {};

/** Fetches, parses and applies one feed. Shared by manual and scheduled sync. */
async function performFeedSync(feed: FeedRow, actorId: string | null) {
  const id = feed.id;
  const now = new Date();
  const nextEligibleSyncAt = new Date(now.getTime() + syncCooldownMs);
  const lock = await getPrisma().icalFeed.updateMany({ where: { id, enabled: true, syncStatus: { not: "RUNNING" }, OR: [{ nextEligibleSyncAt: null }, { nextEligibleSyncAt: { lte: now } }] }, data: { syncStatus: "RUNNING", lastAttemptedAt: now, lastError: null, nextEligibleSyncAt } });
  if (!lock.count) throw new Error("A sync is already running or waiting for its cooldown.");
  try {
    const payload = await fetchRemoteIcal(feed.feedUrl);
    const parsed = parseIcalEvents(payload);
    await getPrisma().$transaction(async (tx) => {
      for (const event of parsed) {
        await tx.calendarEvent.upsert({ where: { icalFeedId_externalUid: { icalFeedId: id, externalUid: event.uid } }, create: { organisationId: feed.organisationId, propertyId: feed.propertyId, unitId: feed.unitId, icalFeedId: id, source: "EXTERNAL", status: event.cancelled ? "CANCELLED" : "CONFIRMED", externalUid: event.uid, summary: event.summary, startsOn: new Date(`${event.startsOn}T00:00:00.000Z`), endsOn: new Date(`${event.endsOn}T00:00:00.000Z`), sourceUpdatedAt: event.updatedAt }, update: { status: event.cancelled ? "CANCELLED" : "CONFIRMED", summary: event.summary, startsOn: new Date(`${event.startsOn}T00:00:00.000Z`), endsOn: new Date(`${event.endsOn}T00:00:00.000Z`), sourceUpdatedAt: event.updatedAt } });
      }
      const upstreamUids = parsed.map((event) => event.uid);
      // Portals (Booking.com included) drop stays from their feed once they are over, so an
      // event missing upstream only means "freed up" if it has not ended yet. Past stays are kept.
      const todayUtc = new Date(`${now.toISOString().slice(0, 10)}T00:00:00.000Z`);
      const removed = await tx.calendarEvent.updateMany({ where: { icalFeedId: id, source: "EXTERNAL", status: { not: "CANCELLED" }, endsOn: { gt: todayUtc }, ...(upstreamUids.length ? { externalUid: { notIn: upstreamUids } } : {}) }, data: { status: "CANCELLED" } });
      await tx.icalFeed.update({ where: { id }, data: { syncStatus: "SUCCESS", lastSuccessfulAt: new Date(), lastError: null } });
      await writeAudit(tx, { organisationId: feed.organisationId, actorId, action: "calendar.feed_synced", entityType: "ical_feed", entityId: id, metadata: { events: parsed.length, upstreamRemovals: removed.count, trigger: actorId ? "manual" : "scheduled" } });
    });
    return { events: parsed.length };
  } catch (error) {
    await getPrisma().icalFeed.update({ where: { id }, data: { syncStatus: "ERROR", lastError: safeSyncError(error) } });
    throw new Error("Calendar sync failed. Check the feed configuration and try again.");
  }
}

export async function syncIcalFeedForUser(id: string) {
  const { feed, context } = await accessFeed(id);
  if (!feed.enabled) throw new Error("This feed is disabled.");
  if (feed.nextEligibleSyncAt && feed.nextEligibleSyncAt > new Date()) throw new Error("Please wait a few minutes before syncing this feed again.");
  return performFeedSync(feed, context.userId);
}

/**
 * Scheduled refresh for every enabled feed past its cooldown. Called only by the
 * CRON_SECRET-protected route; there is no user, so audit entries have no actor.
 * A feed stuck in RUNNING for over 15 minutes (crashed worker) is released.
 */
export async function syncDueFeedsAsSystem(limit = 25) {
  const prisma = getPrisma();
  const now = new Date();
  await prisma.icalFeed.updateMany({ where: { syncStatus: "RUNNING", lastAttemptedAt: { lt: new Date(now.getTime() - 15 * 60_000) } }, data: { syncStatus: "ERROR", lastError: "The previous sync did not finish." } });
  const feeds = await prisma.icalFeed.findMany({ where: { enabled: true, syncStatus: { not: "RUNNING" }, OR: [{ nextEligibleSyncAt: null }, { nextEligibleSyncAt: { lte: now } }] }, orderBy: { lastAttemptedAt: { sort: "asc", nulls: "first" } }, take: limit });
  const results: Array<{ id: string; ok: boolean; events?: number }> = [];
  for (const feed of feeds) {
    try {
      const result = await performFeedSync(feed, null);
      results.push({ id: feed.id, ok: true, events: result.events });
    } catch {
      results.push({ id: feed.id, ok: false });
    }
  }
  return { attempted: results.length, succeeded: results.filter((row) => row.ok).length, results };
}

export async function rotateExportTokenForUser(id: string) {
  const { feed, context } = await accessFeed(id);
  if (!feed.enabled) throw new Error("Enable the feed before creating an export URL.");
  const token = randomBytes(32).toString("base64url");
  await getPrisma().$transaction(async (tx) => {
    await tx.icalFeed.update({ where: { id }, data: { exportTokenHash: createHash("sha256").update(token).digest("hex"), exportTokenCreatedAt: new Date() } });
    await writeAudit(tx, { organisationId: context.organisationId, actorId: context.userId, action: "calendar.export_token_rotated", entityType: "ical_feed", entityId: id });
  });
  return token;
}

export async function checkAvailabilityForUser(input: { propertyId: string; unitId?: string; startsOn: string; endsOn: string }) {
  assertStayInterval(input);
  const context = await requireAccess({ permission: "calendar.read", propertyId: input.propertyId });
  const where = { organisationId: context.organisationId, propertyId: input.propertyId, ...(input.unitId ? { OR: [{ unitId: input.unitId }, { unitId: null }] } : {}), startsOn: { lt: new Date(`${input.endsOn}T00:00:00.000Z`) }, endsOn: { gt: new Date(`${input.startsOn}T00:00:00.000Z`) } };
  const [events, blocks] = await Promise.all([getPrisma().calendarEvent.findMany({ where: { ...where, status: { in: [...activeStatuses] } }, select: { id: true, startsOn: true, endsOn: true } }), getPrisma().availabilityBlock.findMany({ where: { ...where, status: "ACTIVE" }, select: { id: true, startsOn: true, endsOn: true } })]);
  const existing = [...events, ...blocks].map((row) => ({ id: row.id, startsOn: row.startsOn.toISOString().slice(0, 10), endsOn: row.endsOn.toISOString().slice(0, 10) }));
  return { available: findAvailabilityConflicts(input, existing).length === 0 };
}
