import type { FormatCatalogue, FormatDefinition, RulesProfile } from '@/api/hosting-api';

const label = (en: string, it = en) => ({ en, it });

function profile(code: string, patch: Partial<RulesProfile>): RulesProfile {
  return {
    code,
    label: label('Standard', 'Standard'),
    reviewStatus: 'reviewed',
    media: ['paper'],
    guidance: {},
    layout: { modes: ['single-game'], structures: ['free-for-all'], allowsSolo: false },
    hostFields: [],
    ...patch,
  } as RulesProfile;
}

function format(
  code: string,
  name: string,
  profiles: RulesProfile[],
  patch: Partial<FormatDefinition> = {},
): FormatDefinition {
  return {
    code,
    kind: 'base',
    label: label(name),
    families: ['constructed'],
    lifecycle: 'active',
    profiles,
    ...patch,
  } as FormatDefinition;
}

export const COMMANDER = format('commander', 'Commander', [
  profile('commander-multiplayer', {
    label: label('Multiplayer', 'Multigiocatore'),
    layout: {
      modes: ['single-game', 'multiple-pods'],
      structures: ['free-for-all'],
      playersPerGame: 4,
      allowsSolo: false,
    },
    hostFields: ['pool-reference', 'proxy-policy', 'commander', 'bracket'],
  }),
]);

export const MODERN = format('modern', 'Modern', [
  profile('modern-constructed', {
    layout: {
      modes: ['single-game', 'duel-rotation', 'multiple-pods'],
      structures: ['duel'],
      allowsSolo: false,
    },
    hostFields: ['pool-reference', 'proxy-policy'],
  }),
]);

export const TEAM_SEALED = format(
  'team-sealed',
  'Team Sealed',
  [
    profile('three-player-team-sealed', {
      layout: {
        modes: ['team-match'],
        structures: ['teams'],
        teamSize: 3,
        allowsSolo: false,
      },
      hostFields: ['teams', 'materials'],
    }),
  ],
  { kind: 'preparation-recipe', families: ['limited'] },
);

export const TWO_HG = format('two-headed-giant', '2HG', [
  profile('two-headed-giant-casual', {
    layout: {
      modes: ['single-game', 'multiple-pods'],
      structures: ['teams'],
      teamSize: 2,
      playersPerGame: 4,
      allowsSolo: false,
    },
    hostFields: ['teams', 'rules-authority'],
  }),
]);

export const ARENA = format('arena-brawl', 'Arena Brawl', [
  profile('arena-brawl-100', {
    media: ['device-play'],
    clients: ['arena'],
    layout: { modes: ['duel-rotation'], structures: ['duel'], allowsSolo: false },
    hostFields: ['digital-client'],
  }),
]);

export const KITCHEN = format(
  'custom',
  'Custom',
  [
    profile('custom-house', {
      media: ['device-play'],
      layout: { modes: ['single-game'], structures: ['cooperative'], allowsSolo: true },
      hostFields: [
        'custom-label',
        'points',
        'cube',
        'shared-pool',
        'roles',
        'planar-deck',
        'scheme-deck',
        'vanguard',
        'historical-cutoff',
        'layout-notes',
      ],
    }),
  ],
  { kind: 'custom' },
);

export const UNSUPPORTED = [
  format('pauper-2hg', 'Recipe on a base', [profile('recipe', { hostFields: ['base-format'] })], {
    kind: 'preparation-recipe',
  }),
  format('planechase', 'Planechase', [profile('planechase-standard', {})], {
    kind: 'modifier-recipe',
  }),
  format('old-thing', 'Retired', [profile('old', {})], { lifecycle: 'retired' }),
];

export const CATALOGUE: FormatCatalogue = {
  revision: '2026-11-27.1',
  schemaVersion: 1,
  formats: [COMMANDER, MODERN, TEAM_SEALED, TWO_HG, ARENA, KITCHEN, ...UNSUPPORTED],
  aliases: [],
  officialHub: [],
};

export const choice = (definition: FormatDefinition) => ({
  definition,
  profile: definition.profiles[0] as RulesProfile,
});
