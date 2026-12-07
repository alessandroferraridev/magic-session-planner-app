import * as Location from 'expo-location';
import { Linking } from 'react-native';

export type Position = { latitude: number; longitude: number };

export type LocationOutcome =
  | { status: 'ok'; position: Position }
  /** Permission refused; canAskAgain false means only the system settings can change it. */
  | { status: 'denied'; canAskAgain: boolean }
  /** Location services off or no fix in time. */
  | { status: 'unavailable' };

const FIX_TIMEOUT_MS = 15_000;

/**
 * One foreground position on an explicit user action (architecture.md
 * "Geographic search"): approximate accuracy is enough to find the city. The
 * position is kept only in memory for the current search, never stored.
 */
export async function currentPosition(): Promise<LocationOutcome> {
  const permission = await Location.requestForegroundPermissionsAsync();
  if (permission.status !== 'granted')
    return { status: 'denied', canAskAgain: permission.canAskAgain };
  try {
    const fix = await Promise.race([
      Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Low }),
      new Promise<null>((resolve) => setTimeout(() => resolve(null), FIX_TIMEOUT_MS)),
    ]);
    if (!fix) return { status: 'unavailable' };
    return {
      status: 'ok',
      position: { latitude: fix.coords.latitude, longitude: fix.coords.longitude },
    };
  } catch {
    return { status: 'unavailable' };
  }
}

export function openLocationSettings(): Promise<void> {
  return Linking.openSettings();
}

/** Native builds can open the app's system settings page. */
export const canOpenLocationSettings = true;
