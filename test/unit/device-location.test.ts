import * as Location from 'expo-location';
import { Linking } from 'react-native';
import { currentPosition, openLocationSettings } from '@/features/discovery/device-location';

jest.mock('expo-location', () => ({
  Accuracy: { Low: 2 },
  requestForegroundPermissionsAsync: jest.fn(),
  getCurrentPositionAsync: jest.fn(),
}));

const permission = Location.requestForegroundPermissionsAsync as jest.Mock;
const position = Location.getCurrentPositionAsync as jest.Mock;

beforeEach(() => {
  permission.mockReset();
  position.mockReset();
});

describe('currentPosition', () => {
  it('returns one approximate fix after the foreground permission', async () => {
    permission.mockResolvedValue({ status: 'granted', canAskAgain: true });
    position.mockResolvedValue({ coords: { latitude: 45.46, longitude: 9.19 } });
    await expect(currentPosition()).resolves.toEqual({
      status: 'ok',
      position: { latitude: 45.46, longitude: 9.19 },
    });
    expect(position).toHaveBeenCalledWith({ accuracy: Location.Accuracy.Low });
  });

  it('reports a refused permission and whether the app may ask again', async () => {
    permission.mockResolvedValue({ status: 'denied', canAskAgain: false });
    await expect(currentPosition()).resolves.toEqual({ status: 'denied', canAskAgain: false });
    expect(position).not.toHaveBeenCalled();
  });

  it('reports an unavailable position when the fix fails or times out', async () => {
    permission.mockResolvedValue({ status: 'granted', canAskAgain: true });
    position.mockRejectedValueOnce(new Error('Location services are disabled'));
    await expect(currentPosition()).resolves.toEqual({ status: 'unavailable' });

    jest.useFakeTimers();
    position.mockReturnValueOnce(new Promise(() => undefined));
    const pending = currentPosition();
    await jest.advanceTimersByTimeAsync(15_000);
    await expect(pending).resolves.toEqual({ status: 'unavailable' });
    jest.useRealTimers();
  });
});

it('opens the app system settings for recovery', async () => {
  const open = jest.spyOn(Linking, 'openSettings').mockResolvedValue(undefined);
  await openLocationSettings();
  expect(open).toHaveBeenCalled();
});
