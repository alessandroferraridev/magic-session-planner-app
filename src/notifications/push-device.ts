import Constants from 'expo-constants';
import * as Notifications from 'expo-notifications';
import { AndroidImportance } from 'expo-notifications';
import { Platform } from 'react-native';

export type PushPermission = 'granted' | 'denied' | 'undetermined';
export type PushData = Record<string, unknown>;

/** Expo push is available on Android and iOS builds (not on the web). */
export const pushSupported = true;

export const pushPlatform: 'android' | 'ios' = Platform.OS === 'ios' ? 'ios' : 'android';

function projectId(extra: unknown = Constants.expoConfig?.extra): string | undefined {
  const id = (extra as { eas?: { projectId?: unknown } } | undefined)?.eas?.projectId;
  return typeof id === 'string' ? id : undefined;
}

const toPermission = (status: string): PushPermission =>
  status === 'granted' ? 'granted' : status === 'denied' ? 'denied' : 'undetermined';

export async function pushPermission(): Promise<PushPermission> {
  return toPermission((await Notifications.getPermissionsAsync()).status);
}

/** Asks the system once; only after the user chose to turn notifications on. */
export async function requestPushPermission(): Promise<PushPermission> {
  if (Platform.OS === 'android') {
    await Notifications.setNotificationChannelAsync('default', {
      name: 'Games',
      importance: AndroidImportance.DEFAULT,
    });
  }
  return toPermission((await Notifications.requestPermissionsAsync()).status);
}

/** The installation's Expo push token (FCM on Android). */
export async function expoPushToken(): Promise<string> {
  const { data } = await Notifications.getExpoPushTokenAsync({ projectId: projectId() });
  return data;
}

/** Shows alerts while the app is open too; the listener updates the screen. */
export function configureForegroundPresentation() {
  Notifications.setNotificationHandler({
    handleNotification: async () => ({
      shouldShowBanner: true,
      shouldShowList: true,
      shouldPlaySound: false,
      shouldSetBadge: false,
    }),
  });
}

export function onPushReceived(listener: (data: PushData) => void) {
  const sub = Notifications.addNotificationReceivedListener((n) =>
    listener((n.request.content.data ?? {}) as PushData),
  );
  return () => sub.remove();
}

export function onPushOpened(listener: (data: PushData) => void) {
  const sub = Notifications.addNotificationResponseReceivedListener((r) =>
    listener((r.notification.request.content.data ?? {}) as PushData),
  );
  return () => sub.remove();
}
