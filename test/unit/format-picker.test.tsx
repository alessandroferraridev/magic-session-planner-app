import { render as rtlRender, screen, userEvent } from '@testing-library/react-native';
import type { ReactElement } from 'react';
import { I18nextProvider } from 'react-i18next';
import { FORMAT_ART } from '@/features/hosting/format-art.generated';
import {
  FormatBanner,
  FormatPicker,
  choicesFor,
  formatHint,
} from '@/features/hosting/FormatPicker';
import { createI18n } from '@/i18n';
import { ARENA, COMMANDER, MODERN, TEAM_SEALED, TWO_HG } from '../support/catalogue';

const i18n = createI18n('en');
const render = (ui: ReactElement) => rtlRender(<I18nextProvider i18n={i18n}>{ui}</I18nextProvider>);

const FORMATS = [MODERN, TEAM_SEALED, ARENA, TWO_HG, COMMANDER];
const codes = (list: ReturnType<typeof choicesFor>) => list.map((c) => c.definition.code);

describe('format picker choices', () => {
  it('lists popular formats in the curated order', () => {
    expect(codes(choicesFor(FORMATS, 'popular', '', 'en'))).toEqual([
      'commander',
      'modern',
      'two-headed-giant',
    ]);
  });

  it('filters by family and searches the whole catalogue', () => {
    expect(codes(choicesFor(FORMATS, 'limited', '', 'en'))).toEqual(['team-sealed']);
    // A search ignores the chosen family.
    expect(codes(choicesFor(FORMATS, 'limited', 'mod', 'en'))).toEqual(['modern']);
  });

  it('builds the one-line hint from deck size and table shape', () => {
    const t = i18n.t;
    const profile = { ...COMMANDER.profiles[0]!, guidance: { deckSizeExact: 100 } };
    expect(formatHint(profile, t)).toBe('100 cards · multiplayer');
    const modern = { ...MODERN.profiles[0]!, guidance: { mainDeckMin: 60 } };
    expect(formatHint(modern, t)).toBe('60+ cards · 2 players');
  });

  it('bundles credited art for the catalogue formats', () => {
    for (const code of ['commander', 'modern', 'standard', 'booster-draft', 'cube-draft']) {
      expect(FORMAT_ART[code]?.artist).toBeTruthy();
    }
    expect(FORMAT_ART.custom).toBeUndefined();
  });
});

describe('FormatPicker', () => {
  it('switches family, selects a tile and hides art from screen readers', async () => {
    const onSelect = jest.fn();
    await render(
      <FormatPicker formats={FORMATS} query="" onQuery={jest.fn()} onSelect={onSelect} />,
    );
    const user = userEvent.setup();
    expect(screen.getByRole('radio', { name: 'Popular' })).toBeSelected();
    // The credit is visible but not read per tile: the radio name is format + hint.
    expect(
      screen.getByText(`Art: ${FORMAT_ART.commander!.artist}`, { includeHiddenElements: true }),
    ).toBeOnTheScreen();
    expect(screen.queryByText(`Art: ${FORMAT_ART.commander!.artist}`)).toBeNull();
    expect(screen.getByRole('radio', { name: 'Commander, multiplayer' })).toBeOnTheScreen();
    await user.press(screen.getByRole('radio', { name: 'Limited' }));
    expect(screen.queryByTestId('format-option-commander-multiplayer')).toBeNull();
    await user.press(screen.getByTestId('format-option-three-player-team-sealed'));
    expect(onSelect).toHaveBeenCalledWith(expect.objectContaining({ definition: TEAM_SEALED }));
  });

  it('explains an empty search', async () => {
    await render(
      <FormatPicker formats={FORMATS} query="zzz" onQuery={jest.fn()} onSelect={jest.fn()} />,
    );
    expect(screen.getByText('No format matches this search.')).toBeOnTheScreen();
    expect(screen.queryByRole('radio', { name: 'Popular' })).toBeNull();
  });

  it('shows the full credit in the selected banner, none for custom formats', async () => {
    const art = FORMAT_ART.commander!;
    await render(<FormatBanner code="commander" title="Commander · Multiplayer" />);
    expect(screen.getByTestId('format-credit')).toHaveTextContent(
      `Art: ${art.artist} · ${art.card} (${art.set})`,
    );
    await render(<FormatBanner code="custom" title="Custom" />);
    expect(screen.queryByTestId('format-credit')).toBeNull();
  });
});
