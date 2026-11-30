import { DEFAULT_TIME_ZONE } from '../../config/installation.js';

let browserZone;
export const setBrowserAgencyTimeZone = timeZone => { browserZone = timeZone; };
export const agencyTimeZone = () => browserZone || (typeof process !== 'undefined' && process.env?.AGENCY_TIMEZONE) || DEFAULT_TIME_ZONE;

// A wall-clock time can occur twice (fall back) or never (spring forward).
// Verify the possible offsets against the actual civil date; choose the first occurrence.
export function wallTimeToIso(day, time, zone = agencyTimeZone()) {
  const clock = time?.length === 5 ? time + ':00' : time;
  const wall = Date.parse(day + 'T' + clock + 'Z');
  if (!Number.isFinite(wall)) return null;
  const fmt = new Intl.DateTimeFormat('en-CA', {
    timeZone: zone, year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23'
  });
  const civil = instant => {
    const p = Object.fromEntries(fmt.formatToParts(instant).map(part => [part.type, part.value]));
    return p.year + '-' + p.month + '-' + p.day + 'T' + p.hour + ':' + p.minute + ':' + p.second;
  };
  const offsets = [-86400000, 86400000].map(delta => {
    const probe = wall + delta;
    return Date.parse(civil(probe) + 'Z') - probe;
  });
  const candidates = [...new Set(offsets)].map(offset => wall - offset).sort((a, b) => a - b);
  const found = candidates.find(instant => civil(instant) === day + 'T' + clock);
  return found === undefined ? null : new Date(found).toISOString();
}
