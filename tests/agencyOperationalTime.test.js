import test from 'node:test';
import assert from 'node:assert/strict';
import { setBrowserAgencyTimeZone } from '../src/lib/agencyTime.js';
import { agencyCalendarDay, startOfAgencyDay } from '../src/lib/agencyCalendar.js';
import { focusDeadlineForSave, focusTimeFromIso } from '../src/lib/taskFocus.js';
import { nextFollowUpPlan } from '../src/lib/crmNextFollowUp.js';
import { isTaskOverdue } from '../src/lib/taskDeadlines.js';
import {
  combineBogotaDateAndTime, formatBogotaClock, getBogotaCalendarFormRange, getCalendarStartValidationError,
  moveBogotaCalendarStart, serializeBogotaCalendarEventDates
} from '../src/components/modules/Activity/calendarPresentation.js';
import {
  buildGoogleEventPayload, expandOperationalEventOccurrences, mapGoogleEventDates
} from '../src/services/operationalEventService.js';
import { getTeamActivityStatus } from '../src/services/activityStatusService.js';

function inAgency(t, zone) {
  setBrowserAgencyTimeZone(zone);
  t.after(() => setBrowserAgencyTimeZone(undefined));
}

test('Madrid separa el día elegido de un vencimiento, la hora comprometida y el aviso del CRM a las ocho', t => {
  inAgency(t, 'Europe/Madrid');
  const due = { status: 'PENDIENTE', dueDate: '2026-06-30T00:00:00.000Z' };
  assert.equal(isTaskOverdue(due, '2026-06-30T21:59:59Z'), false);
  assert.equal(isTaskOverdue(due, '2026-06-30T22:00:00Z'), true);
  for (const [day, utcHour] of [['2026-07-01', '06'], ['2026-12-01', '07']]) {
    const instant = day + 'T' + utcHour + ':00:00.000Z';
    assert.equal(focusDeadlineForSave(day, '08:00'), instant);
    assert.equal(focusTimeFromIso(instant), '08:00');
    assert.equal(nextFollowUpPlan({ nextAction: 'Llamar', nextFollowUpAt: day }).dueAt.toISOString(), instant);
  }
});

test('el formulario rechaza horas inexistentes y conserva un evento guardado en la segunda hora repetida', t => {
  inAgency(t, 'America/New_York');
  const spring = new Date(2026, 2, 8, 12);
  assert.equal(combineBogotaDateAndTime(spring, '02:30'), null);
  const invalid = moveBogotaCalendarStart({ startAt: spring, endAt: spring, endTime: '03:30' }, spring, '02:30');
  assert.match(getCalendarStartValidationError(invalid), /no existe/);
  assert.throws(() => focusDeadlineForSave('2026-03-08', '02:30'), /no existe/);
  assert.equal(focusDeadlineForSave('2026-11-01', '01:30'), '2026-11-01T05:30:00.000Z');
  const original = { startAt: '2026-11-01T06:30:59Z', endAt: '2026-11-01T07:00:00Z', isAllDay: false };
  const form = getBogotaCalendarFormRange(original.startAt, original.endAt);
  assert.equal(formatBogotaClock(original.startAt), '01:30');
  assert.equal(serializeBogotaCalendarEventDates(form, original).startAt, original.startAt);
  assert.equal(focusDeadlineForSave('2026-11-01', '01:30', original.startAt), original.startAt);
});

test('Google conserva días civiles de 23 horas y ventanas de actividad de 25 horas', async t => {
  inAgency(t, 'America/New_York');
  const range = mapGoogleEventDates({ start: { date: '2026-03-08' }, end: { date: '2026-03-09' } });
  assert.equal((range.endAt - range.startAt) / 3600000, 23);
  const payload = buildGoogleEventPayload({ ...range, attendeeEmails: [] });
  assert.deepEqual(payload.start, { date: '2026-03-08' });
  assert.deepEqual(payload.end, { date: '2026-03-09' });
  const allDayWeekly = { ...range, id: 'allDay', recurrence: 'WEEKLY' };
  const [next] = expandOperationalEventOccurrences([allDayWeekly], '2026-03-15T04:00Z', '2026-03-16T04:00Z');
  assert.equal(next.endAt.toISOString(), '2026-03-16T04:00:00.000Z');
  await getTeamActivityStatus({
    db: { teamMember: { findMany: async () => [] } }, now: new Date('2026-11-01T12:00Z'),
    readEvents: async (a, b) => {
      assert.equal((b - a + 1) / 3600000, 25);
      assert.equal(a.toISOString(), '2026-11-01T04:00:00.000Z');
      return [];
    }
  });
});

test('una serie local mantiene su hora de pared al cambiar el huso; Google conserva su propia zona', t => {
  inAgency(t, 'Europe/Madrid');
  const weekly = { id: 'm', startAt: '2026-03-23T08:30:00Z', endAt: '2026-03-23T09:30:00Z', recurrence: 'WEEKLY', attendeeEmails: [] };
  const [next] = expandOperationalEventOccurrences([weekly], '2026-03-30T00:00Z', '2026-03-31T00:00Z');
  assert.equal(next.startAt.toISOString(), '2026-03-30T07:30:00.000Z');
  assert.equal(buildGoogleEventPayload(next).start.dateTime, '2026-03-30T09:30:00+02:00');
  assert.equal(buildGoogleEventPayload({ ...next, googleTimeZone: 'Asia/Tokyo' }).start.timeZone, 'Asia/Tokyo');
});

test('un día civil puede empezar a la una o quedar omitido', () => {
  assert.equal(startOfAgencyDay('2026-09-06', 'America/Santiago'), '2026-09-06T04:00:00.000Z');
  assert.equal(agencyCalendarDay('2026-09-06T03:59:59Z', 'America/Santiago'), '2026-09-05');
  assert.equal(startOfAgencyDay('2011-12-30', 'Pacific/Apia'), null);
});
