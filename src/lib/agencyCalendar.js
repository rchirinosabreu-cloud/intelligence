import { agencyTimeZone, wallTimeToIso } from './agencyTime.js';

let formatter;
let formatterZone;

function partsFor(value, zone) {
  const instant = new Date(value);
  if (value == null || !Number.isFinite(instant.getTime())) return null;
  if (formatterZone !== zone || !formatter) {
    formatter = new Intl.DateTimeFormat('en-CA', {
      timeZone: zone, year: 'numeric', month: '2-digit', day: '2-digit',
      hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23', timeZoneName: 'longOffset'
    });
    formatterZone = zone;
  }
  return Object.fromEntries(formatter.formatToParts(instant).map(part => [part.type, part.value]));
}

// Keep the civil date and offset in calendar payloads, including both occurrences of a repeated hour.
export function agencyOffsetDateTime(value, zone = agencyTimeZone()) {
  const p = partsFor(value, zone);
  if (!p) return null;
  const offset = p.timeZoneName.replace('GMT', '') || '+00:00';
  return `${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}:${p.second}${offset}`;
}

export const agencyCalendarDay = (value = new Date(), zone = agencyTimeZone()) =>
  agencyOffsetDateTime(value, zone)?.slice(0, 10) ?? null;

export const addCivilDays = (day, amount) =>
  new Date(Date.parse(day + 'T00:00:00Z') + amount * 86400000).toISOString().slice(0, 10);

// Some zones advance at midnight. An all-day event begins at the first instant of its civil date.
export function startOfAgencyDay(day, zone = agencyTimeZone()) {
  const midnight = wallTimeToIso(day, '00:00', zone);
  if (midnight) return midnight;
  const utcMidnight = Date.parse(day + 'T00:00:00Z');
  if (!Number.isFinite(utcMidnight)) return null;
  let low = utcMidnight - 86400000;
  let high = utcMidnight + 86400000;
  while (low < high) {
    const mid = low + Math.floor((high - low) / 2);
    if (agencyCalendarDay(mid, zone) < day) low = mid + 1;
    else high = mid;
  }
  return agencyCalendarDay(low, zone) === day ? new Date(low).toISOString() : null;
}
