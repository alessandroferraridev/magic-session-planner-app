export type PushPermission = 'granted' | 'denied' | 'undetermined';
export type PushData = Record<string, unknown>;

/** The API registers Expo push tokens for Android and iOS only (web.md). */
export const pushSupported = false;
export const pushPlatform = 'android' as const;

export const pushPermission = async (): Promise<PushPermission> => 'denied';
export const requestPushPermission = async (): Promise<PushPermission> => 'denied';
export const expoPushToken = async (): Promise<string> => {
  throw new Error('Push is not available on the web');
};
export const configureForegroundPresentation = () => undefined;
export const onPushReceived = (_listener: (data: PushData) => void) => () => undefined;
export const onPushOpened = (_listener: (data: PushData) => void) => () => undefined;
