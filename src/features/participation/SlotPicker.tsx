import { useTranslation } from 'react-i18next';
import type { Session } from '@/api/hosting-api';
import { Choice } from '@/components/Choice';

export interface Slot {
  groupIndex: number | null;
  teamIndex: number | null;
  role: string | null;
}

export const NO_SLOT: Slot = { groupIndex: null, teamIndex: null, role: null };

const ANY = 'any';

/** Whether the game has more than one place to choose (tables, teams or roles). */
export function hasSlots(session: Session) {
  return session.groups.length > 1 || session.groups.some((g) => g.teams.length || g.roles.length);
}

/**
 * Table, team and role choice: a player's preference when requesting, or the
 * host's placement when approving. "No preference" leaves it to the server.
 */
export function SlotPicker({
  session,
  value,
  onChange,
  label,
  testID,
}: {
  session: Session;
  value: Slot;
  onChange: (slot: Slot) => void;
  label: string;
  testID: string;
}) {
  const { t } = useTranslation();
  const groups = session.groups;
  const group =
    groups.find((g) => g.index === value.groupIndex) ??
    (groups.length === 1 ? groups[0] : undefined);
  const any = { value: ANY, label: t('participation.slot.any') };
  return (
    <>
      {groups.length > 1 ? (
        <Choice
          testID={`${testID}-table`}
          label={label}
          value={value.groupIndex === null ? ANY : String(value.groupIndex)}
          options={[
            any,
            ...groups.map((g) => ({
              value: String(g.index),
              label: t('participation.players.table', { index: g.index }),
            })),
          ]}
          onChange={(v) =>
            onChange({ groupIndex: v === ANY ? null : Number(v), teamIndex: null, role: null })
          }
        />
      ) : null}
      {group && group.teams.length > 0 ? (
        <Choice
          testID={`${testID}-team`}
          label={t('participation.slot.team')}
          value={value.teamIndex === null ? ANY : String(value.teamIndex)}
          options={[
            any,
            ...group.teams.map((team) => ({
              value: String(team.index),
              label: t('participation.players.team', { index: team.index }),
            })),
          ]}
          onChange={(v) =>
            onChange({
              ...value,
              groupIndex: group.index,
              teamIndex: v === ANY ? null : Number(v),
            })
          }
        />
      ) : null}
      {group && group.roles.length > 0 ? (
        <Choice
          testID={`${testID}-role`}
          label={t('participation.slot.role')}
          value={value.role ?? ANY}
          options={[any, ...group.roles.map((r) => ({ value: r.role, label: r.role }))]}
          onChange={(v) =>
            onChange({ ...value, groupIndex: group.index, role: v === ANY ? null : v })
          }
        />
      ) : null}
    </>
  );
}
