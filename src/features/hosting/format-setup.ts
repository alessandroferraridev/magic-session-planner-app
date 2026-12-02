import type { FormatDefinition, RulesProfile } from '@/api/hosting-api';

/**
 * Builds a typed `formatSelection` (API formats.md "Session format
 * selection") from a catalogue profile and the host's answers. The server is
 * authoritative; this mirrors its rules so the form only asks what the
 * profile needs and catches obvious mistakes before sending.
 */

/** Host fields the app's form can collect today. */
const SUPPORTED_FIELDS = new Set([
  'pool-reference',
  'proxy-policy',
  'commander',
  'bracket',
  'points',
  'materials',
  'cube',
  'shared-pool',
  'teams',
  'roles',
  'planar-deck',
  'scheme-deck',
  'vanguard',
  'digital-client',
  'devices',
  'rules-authority',
  'custom-label',
  'historical-cutoff',
  'layout-notes',
]);

export type TextSetupField =
  | 'pointsReference'
  | 'productLabel'
  | 'cubeLabel'
  | 'sharedPoolDescription'
  | 'roleName'
  | 'clientName'
  | 'rulesAuthority'
  | 'customLabel'
  | 'cutoffDate'
  | 'layoutNotes';

export interface SetupValues {
  deckSupply: 'bring-own' | 'host-provided' | 'mixed';
  proxyPolicy: 'none' | 'by-agreement' | 'allowed';
  targetBracket: number | null;
  quantity: number;
  devicesProvided: boolean;
  text: Partial<Record<TextSetupField, string>>;
}

export const DEFAULT_SETUP: SetupValues = {
  deckSupply: 'bring-own',
  proxyPolicy: 'by-agreement',
  targetBracket: 2,
  quantity: 3,
  devicesProvided: false,
  text: {},
};

export interface ProfileChoice {
  definition: FormatDefinition;
  profile: RulesProfile;
}

/** Profiles the host can configure in the app (active, no base/modifier picking). */
export function isSupported({ definition, profile }: ProfileChoice): boolean {
  return (
    definition.lifecycle !== 'retired' &&
    definition.kind !== 'modifier-recipe' &&
    profile.hostFields.every((f) => SUPPORTED_FIELDS.has(f))
  );
}

/** Text answers the profile requires, in display order. */
export function textFieldsFor(profile: RulesProfile): TextSetupField[] {
  const fields = new Set(profile.hostFields);
  const medium = profile.media[0];
  const out: TextSetupField[] = [];
  if (fields.has('points')) out.push('pointsReference');
  if (fields.has('materials')) out.push('productLabel');
  if (fields.has('cube')) out.push('cubeLabel');
  if (fields.has('shared-pool')) out.push('sharedPoolDescription');
  if (fields.has('roles')) out.push('roleName');
  if (
    (fields.has('digital-client') || medium === 'device-play') &&
    clientOf(profile) === 'host-declared'
  )
    out.push('clientName');
  if (fields.has('rules-authority')) out.push('rulesAuthority');
  if (fields.has('custom-label')) out.push('customLabel');
  if (fields.has('historical-cutoff')) out.push('cutoffDate');
  if (fields.has('layout-notes')) out.push('layoutNotes');
  return out;
}

const clientOf = (profile: RulesProfile) => profile.clients?.[0] ?? 'host-declared';

export const hasBracket = (profile: RulesProfile) => profile.hostFields.includes('bracket');
export const hasProxyPolicy = (profile: RulesProfile) =>
  profile.hostFields.includes('proxy-policy');
export const hasMaterials = (profile: RulesProfile) => profile.hostFields.includes('materials');

export type PlanResult =
  { ok: true; gamePlan: Record<string, unknown> } | { ok: false; reason: 'solo' | 'capacity' };

/** Chooses a game plan compatible with the profile layout and human capacity. */
export function gamePlanFor(profile: RulesProfile, capacity: number): PlanResult {
  const { layout } = profile;
  if (capacity < 2 && !layout.allowsSolo) return { ok: false, reason: 'solo' };
  const structure = layout.structures[0] as string;
  const modes = layout.modes;
  const teamed = structure === 'teams' || profile.hostFields.includes('teams');
  const teamSize = layout.teamSize ?? 2;

  if (modes.includes('team-match') && teamed) {
    const teamCount = capacity / teamSize;
    if (!Number.isInteger(teamCount) || teamCount < 2) return { ok: false, reason: 'capacity' };
    return { ok: true, gamePlan: { mode: 'team-match', structure, teamSize, teamCount } };
  }
  const perGame =
    structure === 'duel' ? 2 : (layout.playersPerGame ?? (teamed ? undefined : capacity));
  if (teamed) {
    const players = perGame ?? capacity;
    if (players % teamSize !== 0 || players / teamSize < 2)
      return { ok: false, reason: 'capacity' };
    if (players === capacity && modes.includes('single-game'))
      return {
        ok: true,
        gamePlan: { mode: 'single-game', structure, teamSize, playersPerGame: players },
      };
    return pods(modes, structure, players, capacity, { teamSize });
  }
  const players = perGame as number;
  if (players === capacity && modes.includes('single-game'))
    return { ok: true, gamePlan: { mode: 'single-game', structure, playersPerGame: players } };
  if (structure === 'duel' && modes.includes('duel-rotation') && capacity >= 2)
    return { ok: true, gamePlan: { mode: 'duel-rotation', structure } };
  return pods(modes, structure, players, capacity, {});
}

function pods(
  modes: string[],
  structure: string,
  players: number,
  capacity: number,
  extra: Record<string, unknown>,
): PlanResult {
  const groupCount = capacity / players;
  if (!modes.includes('multiple-pods') || !Number.isInteger(groupCount) || groupCount < 2)
    return { ok: false, reason: 'capacity' };
  return {
    ok: true,
    gamePlan: { mode: 'multiple-pods', structure, playersPerGame: players, groupCount, ...extra },
  };
}

const trimmed = (value: string | undefined) => value?.trim() ?? '';

/** Required text answers that are still empty. */
export function missingText(profile: RulesProfile, values: SetupValues): TextSetupField[] {
  return textFieldsFor(profile).filter((f) => trimmed(values.text[f]).length < 2);
}

/** The typed formatSelection document for the API. */
export function buildSelection(
  catalogue: { revision: string; schemaVersion: number },
  { definition, profile }: ProfileChoice,
  capacity: number,
  values: SetupValues,
): { ok: true; selection: Record<string, unknown> } | { ok: false; reason: string } {
  const plan = gamePlanFor(profile, capacity);
  if (!plan.ok) return { ok: false, reason: plan.reason };
  if (missingText(profile, values).length > 0) return { ok: false, reason: 'missing' };
  const fields = new Set(profile.hostFields);
  const medium = profile.media[0] as string;
  if (medium === 'device-play') {
    fields.add('digital-client');
    fields.add('devices');
  }
  const text = (f: TextSetupField) => trimmed(values.text[f]);
  const settings: Record<string, unknown> = {};
  const logistics: Record<string, unknown> = {};

  if (fields.has('proxy-policy')) {
    logistics.deckSupply = values.deckSupply;
    logistics.proxyPolicy = values.proxyPolicy;
  }
  if (fields.has('commander') || fields.has('bracket')) {
    settings.commander =
      fields.has('bracket') && values.targetBracket
        ? { bracketRevision: catalogue.revision, targetBracket: values.targetBracket }
        : {};
  }
  if (fields.has('points')) settings.points = { reference: text('pointsReference') };
  if (fields.has('materials')) {
    settings.limited = {
      materials: [
        {
          productLabel: text('productLabel'),
          itemUnit: 'booster',
          quantity: values.quantity,
          allocation: 'per-player',
        },
      ],
    };
    logistics.productSupply = values.deckSupply;
    logistics.basicLands = 'host-provided';
    logistics.poolOwnership = 'keep';
  }
  if (fields.has('cube')) settings.cube = { label: text('cubeLabel'), returnPolicy: 'return' };
  if (fields.has('shared-pool'))
    settings.sharedPool = { description: text('sharedPoolDescription'), returnPolicy: 'return' };
  if (fields.has('roles')) settings.roles = { planned: [{ role: text('roleName'), perGame: 1 }] };
  if (fields.has('planar-deck')) settings.planarDeck = { provider: 'host' };
  if (fields.has('scheme-deck')) settings.schemeDeck = { provider: 'host' };
  if (fields.has('vanguard')) settings.vanguard = { provider: 'host' };
  if (fields.has('digital-client')) {
    const client = clientOf(profile);
    settings.digital = {
      client,
      ...(client === 'host-declared' ? { clientName: text('clientName') } : {}),
      availability: 'players-check',
    };
  }
  if (fields.has('devices')) {
    logistics.devices = values.devicesProvided ? 'host-provided' : 'bring-own';
    logistics.networkAvailable = true;
    logistics.powerAvailable = true;
  }
  if (fields.has('rules-authority')) settings.rules = { authority: text('rulesAuthority') };
  if (fields.has('custom-label')) settings.custom = { label: text('customLabel') };
  if (fields.has('historical-cutoff')) settings.historical = { cutoffDate: text('cutoffDate') };
  if (fields.has('layout-notes')) settings.layoutNotes = text('layoutNotes');

  return {
    ok: true,
    selection: {
      formatCode: definition.code,
      formatRevision: catalogue.revision,
      profileCode: profile.code,
      schemaVersion: catalogue.schemaVersion,
      medium,
      playIntent: 'casual',
      gamePlan: plan.gamePlan,
      settings,
      logistics,
    },
  };
}

/** Catalogue search over labels and codes (aliases are resolved by the API). */
export function searchProfiles(
  formats: FormatDefinition[],
  query: string,
  language: 'en' | 'it',
): ProfileChoice[] {
  const q = query.trim().toLowerCase();
  return formats
    .flatMap((definition) => definition.profiles.map((profile) => ({ definition, profile })))
    .filter(isSupported)
    .filter(
      ({ definition, profile }) =>
        q.length === 0 ||
        definition.label[language].toLowerCase().includes(q) ||
        definition.code.includes(q) ||
        profile.label[language].toLowerCase().includes(q),
    );
}
