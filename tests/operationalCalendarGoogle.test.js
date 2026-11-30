import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const read = (path) => readFile(new URL(`../${path}`, import.meta.url), 'utf8');

test('operational calendar is ready for central Google Calendar OAuth sync', async () => {
  const schema = await read('prisma/schema.prisma');
  const oauthService = await read('src/services/googleCalendarOAuthService.js');
  const activityRoutes = await read('src/routes/api/activity.js');
  const eventService = await read('src/services/operationalEventService.js');

  assert.match(schema, /model GoogleCalendarConnection/);
  assert.match(schema, /email\s+String\s+@unique/);
  assert.match(schema, /encryptedTokens\s+String/);
  assert.match(schema, /model GoogleCalendarSyncChannel/);
  assert.match(schema, /googleEventId\s+String\?/);
  assert.match(schema, /googleCalendarId\s+String\?/);
  assert.match(schema, /googleMeetAccessType\s+String\?/);
  assert.match(schema, /@@index\(\[googleCalendarId, googleEventId\]\)/);

  assert.match(oauthService, /google\.auth\.OAuth2/);
  assert.match(oauthService, /GOOGLE_CALENDAR_ACCOUNT_EMAIL \|\| COORDINATOR_EMAIL/);
  assert.equal((await import('../config/installation.js')).COORDINATOR_EMAIL, 'coordinadorbrainstudio@gmail.com');
  assert.match(oauthService, /encrypt\(JSON\.stringify\(mergedTokens\)\)/);
  assert.match(oauthService, /decryptTokens\(connection\.encryptedTokens\)/);
  assert.match(oauthService, /listAccessibleGoogleCalendars/);
  assert.match(oauthService, /setActiveGoogleCalendar/);

  assert.match(activityRoutes, /google-calendar\/auth-url/);
  assert.match(activityRoutes, /google-calendar\/oauth-callback/);
  assert.match(activityRoutes, /google-calendar\/status/);
  assert.match(activityRoutes, /google-calendar\/calendars/);
  assert.match(activityRoutes, /google-calendar\/active-calendar/);
  assert.match(activityRoutes, /google-calendar\/sync/);
  assert.match(eventService, /syncOperationalEventToGoogle/);
  assert.match(eventService, /syncGoogleCalendarToOperationalEvents/);
  assert.match(eventService, /getGoogleErrorDetails/);
  assert.match(eventService, /new Error\(`Google Calendar sync failed:/);
  assert.match(eventService, /isGoogleEventAlreadyDeleted/);
  assert.match(eventService, /status === 404 \|\| status === 410/);
  assert.match(eventService, /reason === 'deleted'/);
  assert.match(eventService, /extendedProperties\?\.\private\?\.brainOperationalEventId/);
  assert.match(eventService, /agencyOffsetDateTime/);
  assert.match(eventService, /isAllDayRange/);
  assert.match(eventService, /decodeGoogleDescription/);
  assert.match(eventService, /timeZone:\s*event\.googleTimeZone \|\| agencyTimeZone\(\)/);
  assert.doesNotMatch(eventService, /start:\s*\{\s*dateTime:\s*new Date\(event\.startAt\)\.toISOString\(\)/);
});

test('operational calendar records the authenticated creator for dashboard challenges', async () => {
  const schema = await read('prisma/schema.prisma');
  const activityRoutes = await read('src/routes/api/activity.js');
  const eventService = await read('src/services/operationalEventService.js');
  const eventModel = schema.match(/model OperationalEvent \{[\s\S]*?\n\}/)?.[0] || '';

  assert.match(eventModel, /createdById\s+String\?/);
  assert.match(eventModel, /createdBy\s+User\?/);
  assert.match(eventModel, /@@index\(\[createdById, createdAt\]\)/);
  assert.match(activityRoutes, /createOperationalEvent\(req\.body, req\.user\?\.userId \|\| null\)/);
  assert.match(eventService, /createOperationalEvent\(data, createdById = null[,)]/);
  assert.match(eventService, /createdById/);
});

test('operational calendar fixes current render and role issues', async () => {
  const calendar = await read('src/components/modules/Activity/OperationalCalendar.jsx');
  const activityMap = await read('src/components/modules/Activity/ActivityMap.jsx');
  const callback = await read('src/components/modules/Activity/GoogleCalendarCallback.jsx');
  const app = await read('src/App.jsx');
  const activityStatus = await read('src/services/activityStatusService.js');

  assert.match(calendar, /from 'date-fns\/locale'/);
  assert.match(calendar, /role === 'PROJECT_MANAGER'/);
  assert.doesNotMatch(calendar, /role === 'PM'/);
  assert.match(calendar, /if \(!res\.ok\) \{[\s\S]*throw new Error/);
  assert.match(calendar, /Authorization:\s*`Bearer \$\{localStorage\.getItem\('authToken'\)\}`/);
  assert.match(calendar, /google-calendar\/auth-url/);
  assert.match(calendar, /google-calendar\/sync/);
  assert.match(calendar, /monthCalendarDays/);
  assert.match(calendar, /eventsByDay/);
  assert.match(calendar, /segmentStartsHere/);
  assert.match(calendar, /segmentEndsHere/);
  assert.match(calendar, /normalizeCalendarDescription/);
  assert.match(calendar, /formData\.isAllDay/);
  assert.match(calendar, /checked=\{formData\.isAllDay\}/);
  assert.doesNotMatch(calendar, /showTimeSelect/);
  assert.match(calendar, /getInitialBogotaCalendarRange/);
  assert.match(calendar, /CalendarDateTimePicker/);
  assert.doesNotMatch(calendar, /type="time"|\(Bogotá\)/);
  assert.match(calendar, /strictParsing/);
  assert.match(calendar, /data-operational-calendar="traditional-month-grid"/);
  assert.match(calendar, /grid-cols-5/);
  assert.match(calendar, /\['Lun', 'Mar', 'Mié', 'Jue', 'Vie'\]/);
  assert.doesNotMatch(calendar, /Sab|Dom|Add event|Horario configurado en America\/Bogota/);
  assert.doesNotMatch(calendar, /rounded-xl bg-zinc-950/);
  assert.match(calendar, /bg-primary/);
  assert.match(calendar, /handleEmptyDayClick/);
  assert.match(calendar, /setSelectedDayAgenda\(day\)/);
  assert.match(calendar, /eventsByDay\.get\(format\(selectedDayAgenda/);
  assert.doesNotMatch(calendar, /overflow > 0[\s\S]{0,300}onClick=\{\(\) => handleEmptyDayClick\(day\)\}/);
  assert.match(calendar, /getEventTypeStyles/);
  assert.match(calendar, /hoveredEvent/);
  assert.match(calendar, /data-operational-event-popover="preview"/);
  assert.match(calendar, /onMouseEnter=\{\(e\) => handleEventMouseEnter\(e, event\)\}/);
  assert.match(calendar, /DialogContent/);
  assert.match(calendar, /event\.key === 'Escape'/);
  assert.match(calendar, /deleteCandidate/);
  assert.match(calendar, /data-operational-delete-dialog="event"/);
  assert.doesNotMatch(calendar, /window\.confirm/);
  assert.match(calendar, /error\.details \|\| error\.error \|\| 'Failed to delete event'/);
  assert.match(callback, /google-calendar\/oauth-callback/);
  assert.match(app, /google-calendar\/callback/);
  assert.match(activityMap, /role === 'PROJECT_MANAGER'/);
  assert.match(activityStatus, /currentEvent/);
});

test('multi-day calendar bands show their title once and omit the all-day caption', async () => {
  const calendar = await read('src/components/modules/Activity/OperationalCalendar.jsx');

  assert.match(calendar, /segmentShowsLabel/);
  assert.match(calendar, /event\.segmentShowsLabel\s*&&\s*\(/);
  assert.doesNotMatch(calendar, /isAllDayEvent\(event\)\s*\?\s*'Todo el dia'/);
  assert.doesNotMatch(calendar, /· Todo el dia/);
});
