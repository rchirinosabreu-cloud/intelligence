import { getVisibleOperationalEventWhere } from './operationalEventVisibility.js';

function invitation(member) {
  const email = (member.email || member.user?.email || '').trim().toLowerCase();
  const addresses = [...new Set([email, member.email, member.user?.email].filter(Boolean))];
  return { OR: [
    { memberIds: { has: member.id } },
    ...(addresses.length ? [{ attendeeEmails: { hasSome: addresses } }, { organizerEmail: { in: addresses } }] : [])
  ] };
}

export async function listCitedDashboardEvents({ db, now, member, viewer, horizonDays }) {
  const horizonEnd = new Date(now.getTime() + horizonDays * 86400000);
  const events = await db.operationalEvent.findMany({
    where: { AND: [
      getVisibleOperationalEventWhere(), invitation(member), ...(viewer ? [invitation(viewer)] : []),
      { startAt: { lte: horizonEnd } },
      { OR: [
        { endAt: { gte: now } },
        { AND: [{ recurrence: { in: ['WEEKLY', 'GOOGLE'] } }, { OR: [{ recurrenceEnd: null }, { recurrenceEnd: { gte: now } }] }] }
      ] }
    ] },
    select: {
      id: true, title: true, type: true, startAt: true, endAt: true, isAllDay: true,
      memberIds: true, attendeeEmails: true, organizerEmail: true, attendeeResponses: true,
      meetingLink: true, googleHtmlLink: true, recurrence: true, recurrenceEnd: true,
      googleRecurrence: true, googleCancelled: true, googleSyncStatus: true, googleTimeZone: true,
      googleEventId: true, googleICalUID: true, googleOriginalStartAt: true, googleRecurringEventId: true
    },
    orderBy: { startAt: 'asc' }
  });
  const { expandOperationalEventOccurrences } = await import('./operationalEventService.js');
  return expandOperationalEventOccurrences(events, now, horizonEnd);
}
