import {
  DEFAULT_SETUP,
  buildSelection,
  gamePlanFor,
  isSupported,
  missingText,
  searchProfiles,
  textFieldsFor,
} from '@/features/hosting/format-setup';
import {
  ARENA,
  CATALOGUE,
  COMMANDER,
  KITCHEN,
  MODERN,
  TEAM_SEALED,
  TWO_HG,
  UNSUPPORTED,
  choice,
} from '../support/catalogue';

describe('format setup', () => {
  it('offers only profiles the form can configure', () => {
    expect(isSupported(choice(COMMANDER))).toBe(true);
    for (const f of UNSUPPORTED) expect(isSupported(choice(f))).toBe(false);
    const all = searchProfiles(CATALOGUE.formats, '', 'en').map((c) => c.profile.code);
    expect(all).not.toContain('recipe');
    expect(searchProfiles(CATALOGUE.formats, 'comm', 'en').map((c) => c.definition.code)).toEqual([
      'commander',
    ]);
    expect(searchProfiles(CATALOGUE.formats, 'multigioc', 'it').map((c) => c.profile.code)).toEqual(
      ['commander-multiplayer'],
    );
    expect(searchProfiles(CATALOGUE.formats, 'team-', 'en')).toHaveLength(1);
  });

  it('plans single games, pods, duels and teams from the human capacity', () => {
    const plan = (c: ReturnType<typeof choice>, capacity: number) =>
      gamePlanFor(c.profile, capacity);
    expect(plan(choice(COMMANDER), 4)).toEqual({
      ok: true,
      gamePlan: { mode: 'single-game', structure: 'free-for-all', playersPerGame: 4 },
    });
    expect(plan(choice(COMMANDER), 8)).toEqual({
      ok: true,
      gamePlan: {
        mode: 'multiple-pods',
        structure: 'free-for-all',
        playersPerGame: 4,
        groupCount: 2,
      },
    });
    expect(plan(choice(COMMANDER), 5)).toEqual({ ok: false, reason: 'capacity' });
    expect(plan(choice(COMMANDER), 1)).toEqual({ ok: false, reason: 'solo' });
    expect(plan(choice(MODERN), 2)).toMatchObject({ gamePlan: { mode: 'single-game' } });
    expect(plan(choice(MODERN), 6)).toMatchObject({ gamePlan: { mode: 'duel-rotation' } });
    expect(plan(choice(ARENA), 4)).toMatchObject({ gamePlan: { mode: 'duel-rotation' } });
    expect(plan(choice(TEAM_SEALED), 6)).toEqual({
      ok: true,
      gamePlan: { mode: 'team-match', structure: 'teams', teamSize: 3, teamCount: 2 },
    });
    expect(plan(choice(TEAM_SEALED), 4)).toEqual({ ok: false, reason: 'capacity' });
    expect(plan(choice(TWO_HG), 4)).toEqual({
      ok: true,
      gamePlan: { mode: 'single-game', structure: 'teams', teamSize: 2, playersPerGame: 4 },
    });
    expect(plan(choice(TWO_HG), 8)).toMatchObject({
      gamePlan: { mode: 'multiple-pods', groupCount: 2, teamSize: 2 },
    });
    expect(plan(choice(TWO_HG), 6)).toEqual({ ok: false, reason: 'capacity' });
    expect(plan(choice(KITCHEN), 1)).toMatchObject({ ok: true, gamePlan: { playersPerGame: 1 } });
  });

  it('builds the Commander selection with the bracket of the current revision', () => {
    expect(buildSelection(CATALOGUE, choice(COMMANDER), 4, DEFAULT_SETUP)).toEqual({
      ok: true,
      selection: {
        formatCode: 'commander',
        formatRevision: '2026-11-27.1',
        profileCode: 'commander-multiplayer',
        schemaVersion: 1,
        medium: 'paper',
        playIntent: 'casual',
        gamePlan: { mode: 'single-game', structure: 'free-for-all', playersPerGame: 4 },
        settings: { commander: { bracketRevision: '2026-11-27.1', targetBracket: 2 } },
        logistics: { deckSupply: 'bring-own', proxyPolicy: 'by-agreement' },
      },
    });
    expect(
      buildSelection(CATALOGUE, choice(COMMANDER), 4, { ...DEFAULT_SETUP, targetBracket: null }),
    ).toMatchObject({ selection: { settings: { commander: {} } } });
    expect(buildSelection(CATALOGUE, choice(COMMANDER), 5, DEFAULT_SETUP)).toEqual({
      ok: false,
      reason: 'capacity',
    });
  });

  it('asks for the text a profile needs and fills every block', () => {
    const kitchen = choice(KITCHEN);
    expect(textFieldsFor(kitchen.profile)).toEqual([
      'pointsReference',
      'cubeLabel',
      'sharedPoolDescription',
      'roleName',
      'clientName',
      'customLabel',
      'cutoffDate',
      'layoutNotes',
    ]);
    expect(buildSelection(CATALOGUE, kitchen, 2, DEFAULT_SETUP)).toEqual({
      ok: false,
      reason: 'missing',
    });
    const text = {
      pointsReference: 'Points',
      cubeLabel: 'My cube',
      sharedPoolDescription: 'One pool',
      roleName: 'Archenemy',
      clientName: 'Forge',
      customLabel: 'House rules night',
      cutoffDate: '2003-07-01',
      layoutNotes: 'One table',
    };
    expect(missingText(kitchen.profile, { ...DEFAULT_SETUP, text })).toEqual([]);
    const built = buildSelection(CATALOGUE, kitchen, 2, {
      ...DEFAULT_SETUP,
      devicesProvided: true,
      text,
    });
    expect(built).toMatchObject({
      ok: true,
      selection: {
        medium: 'device-play',
        settings: {
          points: { reference: 'Points' },
          cube: { label: 'My cube', returnPolicy: 'return' },
          sharedPool: { description: 'One pool' },
          roles: { planned: [{ role: 'Archenemy', perGame: 1 }] },
          planarDeck: { provider: 'host' },
          schemeDeck: { provider: 'host' },
          vanguard: { provider: 'host' },
          digital: { client: 'host-declared', clientName: 'Forge' },
          custom: { label: 'House rules night' },
          historical: { cutoffDate: '2003-07-01' },
          layoutNotes: 'One table',
        },
        logistics: { devices: 'host-provided', networkAvailable: true },
      },
    });

    const sealed = buildSelection(CATALOGUE, choice(TEAM_SEALED), 6, {
      ...DEFAULT_SETUP,
      deckSupply: 'host-provided',
      quantity: 6,
      text: { productLabel: 'Play Booster' },
    });
    expect(sealed).toMatchObject({
      selection: {
        settings: { limited: { materials: [{ productLabel: 'Play Booster', quantity: 6 }] } },
        logistics: { productSupply: 'host-provided', basicLands: 'host-provided' },
      },
    });
    const arena = buildSelection(CATALOGUE, choice(ARENA), 4, DEFAULT_SETUP);
    expect(arena).toMatchObject({
      selection: {
        settings: { digital: { client: 'arena' } },
        logistics: { devices: 'bring-own' },
      },
    });
    expect(
      buildSelection(CATALOGUE, choice(TWO_HG), 4, {
        ...DEFAULT_SETUP,
        text: { rulesAuthority: 'Club' },
      }),
    ).toMatchObject({ selection: { settings: { rules: { authority: 'Club' } } } });
  });
});
