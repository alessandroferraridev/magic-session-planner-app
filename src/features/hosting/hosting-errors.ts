import type { TFunction } from 'i18next';
import { ApiError } from '@/api/http-client';

const KNOWN = [
  'CONTENT_NOT_ALLOWED',
  'CITY_UNRESOLVED',
  'GEOCODING_UNAVAILABLE',
  'VENUE_LIMIT_REACHED',
  'DRAFT_LIMIT_REACHED',
  'PUBLISHED_LIMIT_REACHED',
  'MEMBERSHIP_LIMIT_REACHED',
  'TABLE_FULL',
  'SESSION_CLOSED',
  'CONFLICT',
  'FORMAT_PROFILE_CHANGED',
  'UNSUPPORTED_FORMAT_SCHEMA',
  'VALIDATION_FAILED',
  'JOINING_CLOSED',
  'REQUEST_REJECTED',
  'REQUEST_LIMIT_REACHED',
  'SLOT_UNAVAILABLE',
  'PARTICIPATION_UNAVAILABLE',
  'ACCOUNT_UNAVAILABLE',
  'OPERATION_EXPIRED',
  'OPERATION_NOT_FOUND',
] as const;

/** Localized, actionable message for a hosting request failure. */
export function hostingErrorMessage(error: unknown, t: TFunction): string {
  if (!(error instanceof ApiError)) return t('hosting.errors.failed');
  if (error.kind !== 'http') return t('hosting.errors.network');
  if (error.code === 'RATE_LIMITED')
    return t('hosting.errors.RATE_LIMITED', { seconds: error.retryAfterSeconds ?? 60 });
  const code = KNOWN.find((c) => c === error.code);
  return code ? t(`hosting.errors.${code}`) : t('hosting.errors.failed');
}

type Wall = [year: number, month: number, day: number, hour: number, minute: number];

/** Wall-clock fields of an instant in an IANA timezone. */
function wallIn(instant: number, timeZone: string): Wall {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone,
    hourCycle: 'h23',
    year: 'numeric',
    month: 'numeric',
    day: 'numeric',
    hour: 'numeric',
    minute: 'numeric',
  }).formatToParts(new Date(instant));
  const get = (type: string) => Number(parts.find((p) => p.type === type)?.value);
  return [get('year'), get('month'), get('day'), get('hour'), get('minute')];
}

const sameWall = (x: Wall, y: Wall) => x.every((v, i) => v === y[i]);

/**
 * Combines a date (YYYY-MM-DD) and time (HH:MM) into an instant. With an IANA
 * timezone they are the venue's wall clock (daylight saving included; times
 * skipped by a clock change are rejected); without one, the device's.
 */
export function localDateTime(date: string, time: string, timeZone?: string): Date | null {
  const d = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date.trim());
  const h = /^(\d{1,2}):(\d{2})$/.exec(time.trim());
  if (!d || !h) return null;
  const wall = [d[1], d[2], d[3], h[1], h[2]].map(Number) as Wall;
  const [year, month, day, hour, minute] = wall;
  if (!timeZone) {
    const value = new Date(year, month - 1, day, hour, minute);
    const exact =
      value.getFullYear() === year &&
      value.getMonth() === month - 1 &&
      value.getDate() === day &&
      value.getHours() === hour &&
      value.getMinutes() === minute;
    return exact ? value : null;
  }
  try {
    const asUtc = Date.UTC(year, month - 1, day, hour, minute);
    const check = new Date(asUtc);
    if (check.getUTCDate() !== day || check.getUTCHours() !== hour) return null;
    // Two passes settle the offset across a daylight-saving boundary.
    const offset = (instant: number) => {
      const [y, mo, da, ho, mi] = wallIn(instant, timeZone);
      return Date.UTC(y, mo - 1, da, ho, mi) - instant;
    };
    let instant = asUtc - offset(asUtc);
    instant = asUtc - offset(instant);
    return sameWall(wallIn(instant, timeZone), wall) ? new Date(instant) : null;
  } catch {
    return null;
  }
}

/** Tomorrow's date in local time, as YYYY-MM-DD. */
export function tomorrow(now = new Date()): string {
  const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}
