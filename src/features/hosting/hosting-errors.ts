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

/** Combines a local date (YYYY-MM-DD) and time (HH:MM) into an instant. */
export function localDateTime(date: string, time: string): Date | null {
  const d = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date.trim());
  const h = /^(\d{1,2}):(\d{2})$/.exec(time.trim());
  if (!d || !h) return null;
  const [year, month, day, hour, minute] = [d[1], d[2], d[3], h[1], h[2]].map(Number) as [
    number,
    number,
    number,
    number,
    number,
  ];
  const value = new Date(year, month - 1, day, hour, minute);
  const exact =
    value.getFullYear() === year &&
    value.getMonth() === month - 1 &&
    value.getDate() === day &&
    value.getHours() === hour &&
    value.getMinutes() === minute;
  return exact ? value : null;
}

/** Tomorrow's date in local time, as YYYY-MM-DD. */
export function tomorrow(now = new Date()): string {
  const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}
