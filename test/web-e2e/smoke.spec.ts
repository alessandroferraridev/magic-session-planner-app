import { expect, test, type Browser, type Page } from '@playwright/test';

/**
 * Web smoke (web.md, roadmap steps 5 and 5b) against the API E2E server:
 * two accounts, sign-in and onboarding, a venue and a published game, nearby
 * discovery with a mocked browser position, a seat request approved by the
 * host, the exact address for the approved player, and a scoreboard game.
 */

// Milan, where the E2E geocoder places "Via Roma 1".
const MILAN = { latitude: 45.4642, longitude: 9.19 };
// Fresh accounts on every run, so a reused database still starts at onboarding.
const RUN = Date.now().toString(36);

async function signedIn(browser: Browser, subject: string, name: string): Promise<Page> {
  const context = await browser.newContext({
    geolocation: MILAN,
    permissions: ['geolocation'],
    locale: 'en-US',
  });
  // E2E builds sign the Google test token for this subject.
  await context.addInitScript((s) => window.localStorage.setItem('msp:e2e-subject', s), subject);
  const page = await context.newPage();
  await page.goto('/');
  await page.getByTestId('google-sign-in').click();
  await expect(page.getByTestId('onboarding-screen')).toBeVisible();
  await page.getByTestId('display-name').fill(name);
  await page.getByTestId('adult-declaration').click();
  await page.getByTestId('policy-acceptance').click();
  await page.getByTestId('onboarding-submit').click();
  await expect(page.getByTestId('discover-screen')).toBeVisible();
  return page;
}

test('two accounts: host publishes, player requests, host approves, they play', async ({
  browser,
}) => {
  // Host: venue and a published Commander game.
  const host = await signedIn(browser, `e2e-web-host-${RUN}`, 'Jace');
  await host.getByTestId('tab-settings').click();
  await host.getByTestId('venues-link').click();
  await host.getByTestId('venue-address').fill('Via Roma 1');
  await host.getByTestId('venue-search').click();
  await host.getByTestId('venue-result-0').click();
  await host.getByTestId('venue-name').fill('Corner Game Store');
  await host.getByTestId('venue-category-public_space').click();
  await host.getByTestId('venue-save').click();

  await host.goto('/host');
  await host.getByTestId('host-title').fill(`Web commander night ${RUN}`);
  await host.getByTestId('format-search').fill('commander');
  await host.getByTestId('format-option-commander-multiplayer').click();
  await expect(host.getByTestId('format-selected')).toBeVisible();
  await host.getByTestId('host-create').click();
  await host.waitForURL(/\/sessions\/[0-9a-f-]+$/);
  const sessionUrl = new URL(host.url()).pathname;
  await host.getByTestId('session-publish').click();
  await expect(host.getByTestId('session-lifecycle')).toContainText('Published');

  // Player: finds the game nearby (city only) and asks for a seat.
  const player = await signedIn(browser, `e2e-web-player-${RUN}`, 'Liliana');
  await player.getByTestId('discover-use-location').click();
  await player.getByText(`Web commander night ${RUN}`).first().click();
  await expect(player.getByTestId('session-screen')).toBeVisible();
  await expect(player.getByText('Address:', { exact: false })).toHaveCount(0);
  await player.getByTestId('seat-request').click();
  await expect(player.getByTestId('seat-status')).toHaveText('Waiting for the host');

  // Host: approves the request (entry read: the page is opened again).
  await host.goto(sessionUrl);
  await expect(host.getByText('Requests (1)')).toBeVisible();
  await host.getByTestId('request-0-approve').click();
  await expect(host.getByText('Players (2)')).toBeVisible();

  // Player: approved, sees the exact place.
  await player.goto(sessionUrl);
  await expect(player.getByTestId('seat-status')).toHaveText('You have a seat');
  await player.getByTestId('session-show-address').click();
  await expect(player.getByTestId('session-address')).toContainText('Via Roma 1');

  // Host: a scoreboard game with both players.
  await host.getByTestId('games-new').click();
  await expect(host.getByTestId('new-game-screen')).toBeVisible();
  await host.getByTestId('new-game-start').click();
  await expect(host.getByTestId('game-screen')).toBeVisible();
  await host.getByTestId('side-0-minus').click();
  await expect(host.getByTestId('side-0-life')).toHaveText('39');
  await expect(host.getByText('Saved')).toBeVisible();
});
