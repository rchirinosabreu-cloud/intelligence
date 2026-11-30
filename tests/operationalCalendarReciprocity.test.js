import test from 'node:test';
import assert from 'node:assert/strict';
import { releaseSteps } from './support/dbReleaseSteps.js';
import { readFile } from 'node:fs/promises';

import {
  buildGoogleEventPayload,
  buildGoogleRecurrence,
  expandOperationalEventOccurrences,
  getGoogleRecurrenceData,
  listAllGoogleEventPages,
  mapGoogleEventDates,
  mapGoogleEventType,
  resolveGoogleMemberIds
} from '../src/services/operationalEventService.js';
import {
  addExternalEmailTags,
  fromBogotaDatePickerValue,
  explainGoogleSyncError,
  getExternalAttendeeEmails,
  getGoogleConnectionHealth,
  isGoogleAccountConnected,
  getCalendarPopoverPosition,
  getDayEventDisplay,
  normalizeCalendarDescription,
  summarizeGoogleSyncResults,
  toBogotaDatePickerValue
} from '../src/components/modules/Activity/calendarPresentation.js';

test('Google synchronization errors become clear Spanish explanations', () => {
  assert.equal(
    explainGoogleSyncError('Google Calendar sync failed: {"reason":"timeRangeEmpty","location":"timeMax"}'),
    'El evento no tiene un rango de tiempo válido para Google Calendar. Es histórico y su hora de finalización está vacía o no es posterior al inicio. Esto no afecta la sincronización de los demás eventos.'
  );
  assert.equal(
    explainGoogleSyncError('Google Calendar sync failed: permiso denegado'),
    'Google rechazó la sincronización de este evento. Puedes reintentarlo; si vuelve a fallar, los detalles técnicos permiten identificar la causa.'
  );
});

test('calendar popovers open above bottom-row events and below when space allows', () => {
  assert.deepEqual(
    getCalendarPopoverPosition({ left: 60, top: 740, bottom: 770 }, { width: 1280, height: 800 }),
    { left: 60, top: 532, placement: 'top' }
  );
  assert.deepEqual(
    getCalendarPopoverPosition({ left: 60, top: 100, bottom: 130 }, { width: 1280, height: 800 }),
    { left: 60, top: 138, placement: 'bottom' }
  );
});

test('Google Calendar pagination reaches the final page and returns its sync token', async () => {
  const calls = [];
  const calendar = {
    events: {
      list: async (params) => {
        calls.push(params);
        if (!params.pageToken) {
          return { data: { items: [{ id: 'first' }], nextPageToken: 'page-2' } };
        }
        return { data: { items: [{ id: 'second' }], nextSyncToken: 'sync-final' } };
      }
    }
  };

  const result = await listAllGoogleEventPages(calendar, { calendarId: 'primary', maxResults: 250 });

  assert.deepEqual(result.items.map(item => item.id), ['first', 'second']);
  assert.equal(result.nextSyncToken, 'sync-final');
  assert.equal(calls[1].pageToken, 'page-2');
});

test('Google Calendar pagination marks an expired sync token for a full retry', async () => {
  const error = Object.assign(new Error('Sync token is no longer valid'), { code: 410 });
  const calendar = { events: { list: async () => { throw error; } } };

  await assert.rejects(
    () => listAllGoogleEventPages(calendar, { calendarId: 'primary', syncToken: 'expired' }),
    candidate => candidate.code === 'GOOGLE_SYNC_TOKEN_EXPIRED'
  );
});

test('weekly Brainstudio recurrence becomes a Google RRULE', () => {
  assert.deepEqual(buildGoogleRecurrence({
    recurrence: 'WEEKLY',
    recurrenceEnd: new Date('2026-09-30T23:59:59.000Z')
  }), ['RRULE:FREQ=WEEKLY;UNTIL=20260930T235959Z']);
  assert.equal(buildGoogleRecurrence({ recurrence: 'NONE' }), undefined);
});

test('Google all-day end dates remain exclusive and identifiable', () => {
  const dates = mapGoogleEventDates({
    start: { date: '2026-08-20' },
    end: { date: '2026-08-21' }
  });

  assert.equal(dates.isAllDay, true);
  assert.equal(dates.startAt.toISOString(), '2026-08-20T05:00:00.000Z');
  assert.equal(dates.endAt.toISOString(), '2026-08-21T05:00:00.000Z');
});

test('day overflow can be expanded without opening event creation', () => {
  const events = Array.from({ length: 7 }, (_, index) => ({ id: String(index + 1) }));
  assert.deepEqual(getDayEventDisplay(events, false), { visible: events.slice(0, 4), overflow: 3 });
  assert.deepEqual(getDayEventDisplay(events, true), { visible: events, overflow: 0 });
});

test('manual sync summary aggregates every connected Google account', () => {
  const summary = summarizeGoogleSyncResults([
    { email: 'social@brainstudio.com', imported: 3, updated: 5, skipped: 1, connected: true },
    { email: 'coordinador@brainstudio.com', imported: 2, updated: 4, skipped: 0, connected: true }
  ]);

  assert.deepEqual(summary, { imported: 5, updated: 9, skipped: 1, failed: 0 });
});

test('calendar overflow opens an accessible day agenda and provides a mobile agenda', async () => {
  const calendar = await readFile(new URL('../src/components/modules/Activity/OperationalCalendar.jsx', import.meta.url), 'utf8');

  assert.match(calendar, /setSelectedDayAgenda\(day\)/);
  assert.match(calendar, /data-operational-day-agenda="dialog"/);
  assert.match(calendar, /role="dialog"/);
  assert.match(calendar, /aria-modal="true"/);
  assert.match(calendar, /md:hidden/);
  assert.doesNotMatch(calendar, /onClick=\{\(\) => handleEmptyDayClick\(day\)\}[\s\S]{0,180}\{overflow\} mas/);
});

test('Meet generation honors the selected Google organizer account', async () => {
  const calendar = await readFile(new URL('../src/components/modules/Activity/OperationalCalendar.jsx', import.meta.url), 'utf8');
  const routes = await readFile(new URL('../src/routes/api/activity.js', import.meta.url), 'utf8');

  assert.match(calendar, /googleConnectionId:\s*formData\.googleConnectionId/);
  assert.match(routes, /createMeetEvent\(title, startAt, endAt, description, googleConnectionId\)/);
});

test('connection health distinguishes healthy, delayed and error states', () => {
  const now = new Date('2026-08-20T20:00:00.000Z');
  assert.equal(getGoogleConnectionHealth({ lastSyncedAt: '2026-08-20T19:59:00.000Z', channelExpiresAt: '2026-08-21T20:00:00.000Z', errorCount: 0 }, now).status, 'healthy');
  assert.equal(getGoogleConnectionHealth({ lastSyncedAt: '2026-08-20T19:40:00.000Z', channelExpiresAt: '2026-08-21T20:00:00.000Z', errorCount: 0 }, now).status, 'delayed');
  assert.equal(getGoogleConnectionHealth({ lastSyncedAt: '2026-08-20T19:59:00.000Z', channelExpiresAt: '2026-08-21T20:00:00.000Z', errorCount: 2 }, now).status, 'error');
});

test('status endpoint exposes operational health without exposing tokens', async () => {
  const oauth = await readFile(new URL('../src/services/googleCalendarOAuthService.js', import.meta.url), 'utf8');
  assert.match(oauth, /incrementalSyncReady/);
  assert.match(oauth, /channelExpiresAt/);
  assert.match(oauth, /errorCount/);
  assert.match(oauth, /syncErrors/);
  assert.doesNotMatch(oauth, /encryptedTokens:\s*true/);
});

test('calendar exposes failed events, retry recovery and an organized manual sync control', async () => {
  const calendar = await readFile(new URL('../src/components/modules/Activity/OperationalCalendar.jsx', import.meta.url), 'utf8');
  const schema = await readFile(new URL('../prisma/schema.prisma', import.meta.url), 'utf8');
  const service = await readFile(new URL('../src/services/operationalEventService.js', import.meta.url), 'utf8');

  assert.match(calendar, /google-calendar\/sync/);
  assert.match(calendar, /Sincronizar/);
  assert.match(calendar, /data-google-calendar-errors="dialog"/);
  assert.match(calendar, /Reintentar/);
  assert.match(calendar, /pointer-events-none/);
  assert.match(calendar, /googleSyncError/);
  assert.match(calendar, /Ver detalles técnicos/);
  assert.match(schema, /googleSyncError\s+String\?/);
  assert.match(service, /googleSyncError:\s*details/);
  assert.match(service, /googleSyncError:\s*null/);
});

test('delete confirmation releases the event modal interaction lock and cancel restores it', async () => {
  const calendar = await readFile(new URL('../src/components/modules/Activity/OperationalCalendar.jsx', import.meta.url), 'utf8');

  assert.match(calendar, /handleRequestDelete[\s\S]{0,180}setIsModalOpen\(false\)/);
  assert.match(calendar, /handleCancelDelete[\s\S]{0,180}setIsModalOpen\(true\)/);
  assert.match(calendar, /onClick=\{handleCancelDelete\}/);
});

test('historical reconciliation requires an explicit bounded event selection', async () => {
  const service = await readFile(new URL('../src/services/operationalEventService.js', import.meta.url), 'utf8');
  const routes = await readFile(new URL('../src/routes/api/activity.js', import.meta.url), 'utf8');
  const calendar = await readFile(new URL('../src/components/modules/Activity/OperationalCalendar.jsx', import.meta.url), 'utf8');

  assert.match(service, /reconcilePendingOperationalEvents/);
  assert.match(service, /eventIds\.length > 20/);
  assert.match(routes, /google-calendar\/reconciliation/);
  assert.match(calendar, /Confirmar y sincronizar/);
  assert.match(calendar, /puede enviar invitaciones/i);
});

test('external guests become validated, normalized and unique email tags', () => {
  assert.deepEqual(
    addExternalEmailTags(['cliente@empresa.com'], ' SOCIAL@BRAINSTUDIO.COM, cliente@empresa.com; invalido '),
    {
      emails: ['cliente@empresa.com', 'social@brainstudio.com'],
      invalid: ['invalido']
    }
  );
});

test('Google Calendar HTML descriptions are converted to readable plain text', () => {
  const description = '<p>Enlace donde nos reuniremos:</p><p><a href="https://meet.google.com/abc-defg-hij">Google Meet</a></p>';
  assert.equal(normalizeCalendarDescription(description), 'Enlace donde nos reuniremos:\nGoogle Meet');
});

test('calendar dialogs use the shared modal system, wide layout and scroll containment', async () => {
  const calendar = await readFile(new URL('../src/components/modules/Activity/OperationalCalendar.jsx', import.meta.url), 'utf8');

  assert.match(calendar, /<Dialog open=\{!!selectedDayAgenda\}/);
  assert.match(calendar, /<Dialog open=\{isModalOpen\}/);
  assert.match(calendar, /max-w-3xl/);
  assert.match(calendar, /data-operational-event-form="dialog"/);
  assert.match(calendar, /data-calendar-scroll-container="event-form"[^>]*className="[^"]*overflow-y-auto[^"]*pb-6/);
  assert.match(calendar, /data-calendar-form-footer="event-form"[^>]*className="[^"]*shrink-0[^"]*py-4/);
  assert.match(calendar, /max-h-\[calc\(100dvh-1rem\)\]/);
  assert.match(calendar, /data-operational-external-guests="tags"/);
  assert.doesNotMatch(calendar, /value=\{\(formData\.attendeeEmails \|\| \[\]\)\.join\(', '\)\}/);
});

test('calendar header hides connect actions for accounts that are already linked', async () => {
  const calendar = await readFile(new URL('../src/components/modules/Activity/OperationalCalendar.jsx', import.meta.url), 'utf8');

  assert.match(calendar, /COORDINATOR_EMAIL && !isGoogleAccountConnected\(googleConnections, COORDINATOR_EMAIL\)/);
  assert.match(calendar, /SHARED_MAILBOXES\[0\] && !isGoogleAccountConnected\(googleConnections, SHARED_MAILBOXES\[0\]\)/);
  const accounts = [
    { email: 'SOCIAL@example.test', isActive: true },
    { email: 'coordinacion@example.test', reconnectRequired: true },
    { email: 'archivo@example.test', isActive: false }
  ];
  assert.equal(isGoogleAccountConnected(accounts, 'social@example.test'), true);
  assert.equal(isGoogleAccountConnected(accounts, 'coordinacion@example.test'), false);
  assert.equal(isGoogleAccountConnected(accounts, 'archivo@example.test'), false);
  assert.equal(isGoogleAccountConnected(accounts, ''), false);
  assert.doesNotMatch(calendar, /Actualizaci[oó]n autom[aá]tica[\s\S]{0,80}<\/button>/i);
});

test('all-day Brainstudio events use Google date fields with an exclusive end date', () => {
  const payload = buildGoogleEventPayload({
    id: 'event-1',
    title: 'Día creativo',
    type: 'PROJECT',
    description: '',
    startAt: new Date('2026-08-20T05:00:00.000Z'),
    endAt: new Date('2026-08-21T05:00:00.000Z'),
    isAllDay: true,
    attendeeEmails: [],
    recurrence: 'NONE'
  });

  assert.deepEqual(payload.start, { date: '2026-08-20' });
  assert.deepEqual(payload.end, { date: '2026-08-21' });
});

test('calendar exposes fetch failures and its principal controls have accessible names', async () => {
  const calendar = await readFile(new URL('../src/components/modules/Activity/OperationalCalendar.jsx', import.meta.url), 'utf8');
  assert.match(calendar, /data-calendar-load-error="status"/);
  assert.match(calendar, /refetchEvents/);
  assert.match(calendar, /aria-label="Mes anterior"/);
  assert.match(calendar, /aria-label="Mes siguiente"/);
  assert.match(calendar, /htmlFor="operational-event-title"/);
  assert.match(calendar, /id="operational-event-title"/);
  assert.doesNotMatch(calendar, /border-red-200\s+bg-red-50/);
});

test('internal team addresses never reappear as external guest tags', () => {
  assert.deepEqual(getExternalAttendeeEmails(
    ['helen@brainstudio.com', 'cliente@empresa.com', 'fred@fireflies.ai'],
    [{ email: 'HELEN@BRAINSTUDIO.COM' }]
  ), ['cliente@empresa.com']);
});

test('calendar form values round-trip as Bogota wall-clock time on every device', () => {
  const pickerValue = toBogotaDatePickerValue('2026-09-03T14:30:00.000Z');
  assert.deepEqual(
    [pickerValue.getFullYear(), pickerValue.getMonth(), pickerValue.getDate(), pickerValue.getHours(), pickerValue.getMinutes()],
    [2026, 8, 3, 9, 30]
  );
  assert.equal(fromBogotaDatePickerValue(pickerValue), '2026-09-03T09:30:00-05:00');
});

test('Google special event types and Brainstudio metadata keep their operational meaning', () => {
  assert.equal(mapGoogleEventType({ eventType: 'outOfOffice', summary: 'OOO' }), 'ABSENCE');
  assert.equal(mapGoogleEventType({ eventType: 'focusTime', summary: 'Focus time' }), 'PROJECT');
  assert.equal(mapGoogleEventType({
    summary: 'Llamada',
    extendedProperties: { private: { brainEventType: 'PRODUCTION' } }
  }), 'PRODUCTION');
});

test('custom Google recurrence rules are preserved for a round trip', () => {
  const rawRules = ['RRULE:FREQ=MONTHLY;BYDAY=1MO;COUNT=6'];
  assert.deepEqual(getGoogleRecurrenceData({ recurrence: rawRules }), {
    recurrence: 'GOOGLE',
    recurrenceEnd: null,
    googleRecurrence: rawRules
  });
  assert.deepEqual(buildGoogleRecurrence({ recurrence: 'GOOGLE', googleRecurrence: rawRules }), rawRules);
  assert.equal(getGoogleRecurrenceData({ recurrence: ['RRULE:FREQ=WEEKLY;BYDAY=MO,WE;COUNT=8'] }).recurrence, 'GOOGLE');
});

test('weekly series are expanded into stable calendar occurrences inside the requested range', () => {
  const occurrences = expandOperationalEventOccurrences([{
    id: 'weekly-1',
    title: 'Comité semanal',
    recurrence: 'WEEKLY',
    recurrenceEnd: new Date('2026-09-30T23:59:59.000Z'),
    startAt: new Date('2026-08-26T14:00:00.000Z'),
    endAt: new Date('2026-08-26T15:00:00.000Z')
  }], new Date('2026-09-01T00:00:00.000Z'), new Date('2026-09-30T23:59:59.000Z'));

  assert.deepEqual(occurrences.map(event => event.startAt.toISOString()), [
    '2026-09-02T14:00:00.000Z',
    '2026-09-09T14:00:00.000Z',
    '2026-09-16T14:00:00.000Z',
    '2026-09-23T14:00:00.000Z',
    '2026-09-30T14:00:00.000Z'
  ]);
  assert.equal(new Set(occurrences.map(event => event.occurrenceKey)).size, 5);
  assert.equal(occurrences[0].seriesStartAt.toISOString(), '2026-08-26T14:00:00.000Z');
});

test('Google full synchronization preserves recurrence masters instead of flattening instances', async () => {
  const service = await readFile(new URL('../src/services/operationalEventService.js', import.meta.url), 'utf8');
  assert.match(service, /singleEvents:\s*false/);
  assert.doesNotMatch(service, /singleEvents:\s*false,[\s\S]{0,80}orderBy:\s*'startTime'/);
});

test('Google attendees are mapped back to internal team members without case sensitivity', () => {
  assert.deepEqual(resolveGoogleMemberIds(
    [{ email: 'HELEN@BRAINSTUDIO.COM' }, { email: 'cliente@empresa.com' }],
    [{ id: 'helen-id', email: 'helen@brainstudio.com' }, { id: 'rodny-id', email: 'rodny@brainstudio.com' }]
  ), ['helen-id']);
});

test('patching a timed event into an all-day event explicitly clears stale Google time fields', () => {
  const payload = buildGoogleEventPayload({
    id: 'event-convert-all-day',
    title: 'Permiso',
    type: 'ABSENCE',
    description: '',
    startAt: new Date('2026-09-03T05:00:00.000Z'),
    endAt: new Date('2026-09-05T05:00:00.000Z'),
    isAllDay: true,
    attendeeEmails: [],
    recurrence: 'NONE'
  }, { operation: 'patch' });

  assert.deepEqual(payload.start, { date: '2026-09-03', dateTime: null, timeZone: null });
  assert.deepEqual(payload.end, { date: '2026-09-05', dateTime: null, timeZone: null });
});

test('patching an all-day event into a timed event explicitly clears stale Google date fields', () => {
  const payload = buildGoogleEventPayload({
    id: 'event-convert-timed',
    title: 'Producción',
    type: 'PRODUCTION',
    description: '',
    startAt: new Date('2026-09-03T14:00:00.000Z'),
    endAt: new Date('2026-09-03T15:00:00.000Z'),
    isAllDay: false,
    attendeeEmails: [],
    recurrence: 'NONE'
  }, { operation: 'patch' });

  assert.deepEqual(payload.start, {
    date: null,
    dateTime: '2026-09-03T09:00:00-05:00',
    timeZone: 'America/Bogota'
  });
  assert.deepEqual(payload.end, {
    date: null,
    dateTime: '2026-09-03T10:00:00-05:00',
    timeZone: 'America/Bogota'
  });
});

test('patching a non-recurring event clears an existing Google recurrence and stale Meet location', () => {
  const payload = buildGoogleEventPayload({
    id: 'event-clear-google-fields',
    title: 'Seguimiento',
    type: 'PROJECT',
    description: 'Avances del proyecto',
    startAt: new Date('2026-09-03T14:00:00.000Z'),
    endAt: new Date('2026-09-03T15:00:00.000Z'),
    isAllDay: false,
    attendeeEmails: [],
    recurrence: 'NONE',
    meetingLink: ''
  }, { operation: 'patch' });

  assert.deepEqual(payload.recurrence, []);
  assert.equal(payload.location, null);
});

test('managed Google Meet lines are not duplicated in the Google description', () => {
  const payload = buildGoogleEventPayload({
    id: 'event-meet-description',
    title: 'Reunión',
    type: 'MEETING',
    description: 'Agenda\n\nGoogle Meet: https://meet.google.com/abc-defg-hij',
    startAt: new Date('2026-09-03T14:00:00.000Z'),
    endAt: new Date('2026-09-03T15:00:00.000Z'),
    isAllDay: false,
    attendeeEmails: [],
    recurrence: 'NONE',
    meetingLink: 'https://meet.google.com/abc-defg-hij'
  });

  assert.equal(payload.description, 'Agenda\n\nGoogle Meet: https://meet.google.com/abc-defg-hij');
});

test('timed Google events use explicit RFC3339 Bogota offsets at midnight', () => {
  const payload = buildGoogleEventPayload({
    id: 'event-midnight',
    title: 'Permiso',
    type: 'ABSENCE',
    description: '',
    startAt: new Date('2026-09-03T05:00:00.000Z'),
    endAt: new Date('2026-09-05T04:59:59.000Z'),
    isAllDay: false,
    attendeeEmails: [],
    recurrence: 'NONE'
  });

  assert.deepEqual(payload.start, {
    dateTime: '2026-09-03T00:00:00-05:00',
    timeZone: 'America/Bogota'
  });
  assert.deepEqual(payload.end, {
    dateTime: '2026-09-04T23:59:59-05:00',
    timeZone: 'America/Bogota'
  });
});

test('all-day state is persisted and exposed by the operational calendar', async () => {
  const schema = await readFile(new URL('../prisma/schema.prisma', import.meta.url), 'utf8');
  const service = await readFile(new URL('../src/services/operationalEventService.js', import.meta.url), 'utf8');
  const calendar = await readFile(new URL('../src/components/modules/Activity/OperationalCalendar.jsx', import.meta.url), 'utf8');

  assert.match(schema, /isAllDay\s+Boolean\s+@default\(false\)/);
  assert.match(service, /isAllDay:\s*mapGoogleEventDates\(event\)\.isAllDay/);
  assert.match(service, /isAllDay:\s*Boolean\(data\.isAllDay\)/);
  assert.match(calendar, /Todo el día/);
  assert.match(calendar, /formData\.isAllDay/);
});

test('external guest tags stay in one horizontal row without changing field height', async () => {
  const calendar = await readFile(new URL('../src/components/modules/Activity/OperationalCalendar.jsx', import.meta.url), 'utf8');

  assert.match(calendar, /data-operational-external-guests="tags"/);
  assert.match(calendar, /flex-nowrap/);
  assert.match(calendar, /overflow-x-auto/);
  assert.match(calendar, /overflow-y-hidden/);
  assert.match(calendar, /scrollbar-width:none/);
  assert.doesNotMatch(calendar, /Presiona Enter para aÃ±adir/);
  assert.doesNotMatch(calendar, /data-operational-external-guests="tags"[\s\S]{0,500}flex-wrap/);
});

// Antes esta prueba exigía la casilla «Invitar a Fireflies» y que su elección viajara de
// ida y vuelta. Rodny la retiró el 6 de octubre de 2026: toda reunión lleva a Fireflies y
// ya no se pregunta. Lo que sigue vigente es que la columna existe y que el bot acaba en
// la lista de invitados que se sincroniza con Google. El resto vive en
// `tests/firefliesAutoJoin.test.js`.
test('calendar meetings always carry the Fireflies guest into Google', async () => {
  const schema = await readFile(new URL('../prisma/schema.prisma', import.meta.url), 'utf8');
  const service = await readFile(new URL('../src/services/operationalEventService.js', import.meta.url), 'utf8');

  assert.match(schema, /captureWithFireflies\s+Boolean\s+@default\(false\)/);
  assert.match(service, /FIREFLIES_BOT_EMAIL/);
  assert.match(service, /withFirefliesInvite\(validated\.type/);
  assert.match(service, /captureWithFireflies: shouldInviteFireflies\(validated\.type\)/);
});

test('the database release applies the calendar invitation schema idempotently', async () => {
  const bootstrap = await readFile(new URL('../scripts/ensure-calendar-invitations-schema.js', import.meta.url), 'utf8');

  assert.ok(releaseSteps.includes('ensure-calendar-invitations-schema.js'));
  assert.match(bootstrap, /ADD COLUMN IF NOT EXISTS "captureWithFireflies"/);
  assert.match(bootstrap, /ADD COLUMN IF NOT EXISTS "attendeeEmails"/);
  assert.match(bootstrap, /ADD COLUMN IF NOT EXISTS "googleConnectionId"/);
  assert.match(bootstrap, /CREATE TABLE IF NOT EXISTS "GoogleCalendarEventLink"/);
});
