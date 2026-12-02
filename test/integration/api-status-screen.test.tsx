import { render, screen, userEvent, waitFor } from '@testing-library/react-native';
import { getLocales } from 'expo-localization';
import { ApiStatusScreen } from '@/features/system-status/ApiStatusScreen';
import { createI18n } from '@/i18n';
import { Providers } from '@/providers/AppProviders';
import { createQueryClient } from '@/query/query-client';
import { DATABASE_DOWN, fakeResponse, READY, SCHEMA_PENDING } from '../support/fetch';

const API = 'http://192.168.1.20:3000';

const GOOGLE = { id: 'google', flows: { android: 'native', ios: 'native' } };
const APPLE = { id: 'apple', flows: { android: 'browser', ios: 'native' } };

let fetchMock: jest.SpiedFunction<typeof fetch>;
/** Readiness responses; /v1/auth/providers is answered separately. */
let readinessMock: jest.Mock<Promise<Response>, [string, RequestInit | undefined]>;
let providersResponse: () => Promise<Response>;
const clients: ReturnType<typeof createQueryClient>[] = [];

beforeEach(() => {
  readinessMock = jest.fn();
  // The API enables both providers; this build supports Google only.
  providersResponse = async () =>
    fakeResponse({ status: 200, body: { providers: [GOOGLE, APPLE] } });
  fetchMock = jest.spyOn(globalThis, 'fetch').mockImplementation((input, init) => {
    const url = String(input);
    if (url.endsWith('/v1/auth/providers')) return providersResponse();
    return readinessMock(url, init);
  });
});

afterEach(() => {
  fetchMock.mockRestore();
  // Drop cached queries so garbage-collection timers do not outlive the test.
  clients.splice(0).forEach((client) => client.clear());
});

async function renderScreen(apiBaseUrl: string | null = API, language?: 'en' | 'it') {
  const queryClient = createQueryClient();
  clients.push(queryClient);
  await render(
    <Providers queryClient={queryClient} i18n={createI18n(language)}>
      <ApiStatusScreen apiBaseUrl={apiBaseUrl} />
    </Providers>,
  );
  return { queryClient };
}

describe('API status screen', () => {
  it('shows loading, then a connected database from the readiness endpoint', async () => {
    let resolve!: (response: Response) => void;
    readinessMock.mockReturnValueOnce(new Promise((r) => (resolve = r)));
    await renderScreen();

    expect(screen.getByRole('header', { name: 'Server connection' })).toBeOnTheScreen();
    expect(screen.getByText('Checking connection…')).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Check again' })).toBeBusy();

    resolve(fakeResponse({ status: 200, body: READY }));
    expect(await screen.findByText('Everything is working')).toBeOnTheScreen();
    expect(screen.getByLabelText('Database: Connected')).toBeOnTheScreen();
    expect(screen.getByLabelText('API: Reachable')).toBeOnTheScreen();
    expect(screen.getByText('Server: 192.168.1.20:3000')).toBeOnTheScreen();
    expect(screen.getByText(/^Last checked at /)).toBeOnTheScreen();
    expect(readinessMock).toHaveBeenCalledTimes(1);
    expect(readinessMock).toHaveBeenCalledWith(`${API}/health/ready`, expect.anything());
    expect(fetchMock).toHaveBeenCalledWith(`${API}/v1/auth/providers`, expect.anything());
  });

  it('distinguishes a reachable API whose database is down', async () => {
    readinessMock.mockResolvedValueOnce(fakeResponse({ status: 503, body: DATABASE_DOWN }));
    await renderScreen();
    expect(
      await screen.findByText('The API is running but the database is not ready'),
    ).toBeOnTheScreen();
    expect(screen.getByLabelText('Database: Not available')).toBeOnTheScreen();
  });

  it('flags pending database migrations', async () => {
    readinessMock.mockResolvedValueOnce(fakeResponse({ status: 503, body: SCHEMA_PENDING }));
    await renderScreen();
    expect(await screen.findByText('Database update pending')).toBeOnTheScreen();
    expect(screen.getByLabelText('Database: Connected')).toBeOnTheScreen();
  });

  it('shows an error and recovers only through explicit retry', async () => {
    jest.useFakeTimers();
    try {
      readinessMock
        .mockRejectedValueOnce(new TypeError('Network request failed'))
        .mockResolvedValueOnce(fakeResponse({ status: 200, body: READY }));
      await renderScreen();

      expect(await screen.findByRole('alert')).toHaveTextContent(/Cannot reach the API/);
      expect(screen.getByText(/Check your internet connection/)).toBeOnTheScreen();

      // No polling or automatic retry: time passing triggers no request.
      await jest.advanceTimersByTimeAsync(5 * 60_000);
      expect(readinessMock).toHaveBeenCalledTimes(1);

      const user = userEvent.setup({ advanceTimers: jest.advanceTimersByTimeAsync });
      await user.press(screen.getByRole('button', { name: 'Try again' }));
      expect(await screen.findByText('Everything is working')).toBeOnTheScreen();
      expect(readinessMock).toHaveBeenCalledTimes(2);
      expect(screen.queryByRole('alert')).not.toBeOnTheScreen();
    } finally {
      jest.useRealTimers();
    }
  });

  it('maps server errors and invalid responses to specific messages', async () => {
    readinessMock.mockResolvedValueOnce(
      fakeResponse({ status: 500, body: { code: 'INTERNAL_ERROR', requestId: 'r' } }),
    );
    await renderScreen();
    expect(await screen.findByText('The server returned an unexpected error.')).toBeOnTheScreen();

    readinessMock.mockResolvedValueOnce(fakeResponse({ status: 200, body: { status: 'ok' } }));
    await userEvent.setup().press(screen.getByRole('button', { name: 'Try again' }));
    expect(
      await screen.findByText('The server sent a response the app does not understand.'),
    ).toBeOnTheScreen();
  });

  it('explains a missing API configuration without calling any host', async () => {
    await renderScreen(null);
    expect(
      await screen.findByText('The API address is not configured for this build.'),
    ).toBeOnTheScreen();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('renders in Italian from the device language and switches language explicitly', async () => {
    jest
      .mocked(getLocales)
      .mockReturnValueOnce([
        { languageCode: 'it', languageTag: 'it-IT' } as ReturnType<typeof getLocales>[number],
      ]);
    readinessMock.mockResolvedValue(fakeResponse({ status: 200, body: READY }));
    await renderScreen();

    expect(await screen.findByText('Tutto funziona')).toBeOnTheScreen();
    expect(screen.getByRole('header', { name: 'Connessione al server' })).toBeOnTheScreen();
    expect(screen.getByLabelText('Database: Connesso')).toBeOnTheScreen();
    expect(screen.getByRole('radio', { name: 'Italiano' })).toBeSelected();

    await userEvent.setup().press(screen.getByRole('radio', { name: 'English' }));
    expect(await screen.findByText('Everything is working')).toBeOnTheScreen();
    expect(screen.getByRole('radio', { name: 'English' })).toBeSelected();
    // Changing language re-renders from cache; it does not refetch.
    expect(readinessMock).toHaveBeenCalledTimes(1);
  });

  it('re-checks readiness when the user asks, even after success', async () => {
    readinessMock
      .mockResolvedValueOnce(fakeResponse({ status: 200, body: READY }))
      .mockResolvedValueOnce(fakeResponse({ status: 503, body: DATABASE_DOWN }));
    await renderScreen();
    await screen.findByText('Everything is working');

    await userEvent.setup().press(screen.getByRole('button', { name: 'Check again' }));
    await waitFor(() => expect(screen.getByLabelText('Database: Not available')).toBeOnTheScreen());
    expect(readinessMock).toHaveBeenCalledTimes(2);
  });

  it('shows only sign-in methods both enabled by the API and supported by this build', async () => {
    readinessMock.mockResolvedValueOnce(fakeResponse({ status: 200, body: READY }));
    await renderScreen();
    expect(await screen.findByLabelText('Sign-in methods: Google')).toBeOnTheScreen();
    expect(screen.queryByText(/Apple/)).not.toBeOnTheScreen();
  });

  it('reports sign-in methods as unavailable when the provider list fails', async () => {
    providersResponse = async () => {
      throw new TypeError('Network request failed');
    };
    readinessMock.mockResolvedValueOnce(fakeResponse({ status: 200, body: READY }));
    await renderScreen(API, 'it');
    expect(await screen.findByLabelText('Metodi di accesso: Non disponibili')).toBeOnTheScreen();
  });
});
