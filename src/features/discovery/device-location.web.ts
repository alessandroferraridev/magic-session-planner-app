import type { LocationOutcome } from './device-location';

export type { LocationOutcome, Position } from './device-location';

const FIX_TIMEOUT_MS = 15_000;

/**
 * Web build (web.md): one approximate browser position, requested only on
 * the explicit search action. A refusal can only be changed in the browser's
 * site settings, so canAskAgain is false.
 */
export function currentPosition(
  geolocation: Geolocation | undefined = globalThis.navigator?.geolocation,
): Promise<LocationOutcome> {
  if (!geolocation) return Promise.resolve({ status: 'unavailable' });
  return new Promise((resolve) => {
    geolocation.getCurrentPosition(
      (fix) =>
        resolve({
          status: 'ok',
          position: { latitude: fix.coords.latitude, longitude: fix.coords.longitude },
        }),
      (error) =>
        resolve(
          error.code === error.PERMISSION_DENIED
            ? { status: 'denied', canAskAgain: false }
            : { status: 'unavailable' },
        ),
      { enableHighAccuracy: false, timeout: FIX_TIMEOUT_MS, maximumAge: 60_000 },
    );
  });
}

/** Browsers offer no settings deep link; the screen explains the steps instead. */
export const canOpenLocationSettings = false;

export async function openLocationSettings(): Promise<void> {
  // Not available on the web.
}
