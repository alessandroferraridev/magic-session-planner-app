import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { TFunction } from 'i18next';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, View } from 'react-native';
import {
  createHostingApi,
  uuidV7,
  type CommandReply,
  type Decision,
  type MySessionsRole,
  type Operation,
  type Participant,
  type Session,
} from '@/api/hosting-api';
import { ApiError } from '@/api/http-client';
import { useAuth } from '@/auth/AuthProvider';
import { Button } from '@/components/Button';
import { Badge, Body, Card, InfoRow, ListRow, Notice, SectionTitle } from '@/components/ui';
import { apiBaseUrl } from '@/config/env';
import { hostingErrorMessage } from '@/features/hosting/hosting-errors';
import { onOperationOutcome, type OperationOutcome } from '@/notifications/sync';
import { spacing } from '@/theme/tokens';
import { hasSlots, NO_SLOT, SlotPicker, type Slot } from './SlotPicker';

/** Request body fields for a preference; empty when there is none. */
function preferenceOf(slot: Slot) {
  return {
    ...(slot.groupIndex !== null ? { preferredGroupIndex: slot.groupIndex } : {}),
    ...(slot.teamIndex !== null ? { preferredTeamIndex: slot.teamIndex } : {}),
    ...(slot.role !== null ? { preferredRole: slot.role } : {}),
  };
}

export const participationKeys = {
  participants: (id: string) => ['session-participants', id] as const,
  mine: (role: MySessionsRole) => ['my-sessions', role] as const,
};

function useParticipationApi() {
  const { client } = useAuth();
  const api = useMemo(() => createHostingApi(apiBaseUrl), []);
  const authorized = useMemo(() => client.authorized.bind(client), [client]);
  return { api, authorized };
}

/**
 * A key is reused while the outcome of a command is unknown (network failure,
 * timeout) and dropped once the server has answered, so an ambiguous result is
 * never silently turned into a second command.
 */
function useCommandKey() {
  const key = useRef<string | null>(null);
  return {
    get: () => (key.current ??= uuidV7()),
    settle: (error?: unknown) => {
      if (!(error instanceof ApiError) || error.kind === 'http') key.current = null;
    },
  };
}

const TERMINAL = new Set<Operation['status']>(['succeeded', 'rejected', 'expired']);

/**
 * After a 202: "In progress" with an explicit Check result action. At the
 * deadline a local timer (no request) switches the label to Outcome unknown.
 */
export function OperationNotice({
  operation,
  onSettled,
}: {
  operation: Operation;
  onSettled: (outcome: { ok: true } | { ok: false; message: string }) => void;
}) {
  const { t } = useTranslation();
  const { api, authorized } = useParticipationApi();
  const [current, setCurrent] = useState(operation);
  const [unknown, setUnknown] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    // Server clock offset: the deadline is compared with the server's time.
    const left = Date.parse(current.executionDeadlineAt) - Date.parse(current.serverTime) || 0;
    const timer = setTimeout(() => setUnknown(true), Math.max(0, left));
    return () => clearTimeout(timer);
  }, [current.executionDeadlineAt, current.serverTime]);

  const finish = (next: OperationOutcome) => {
    if (next.status === 'succeeded') onSettled({ ok: true });
    else
      onSettled({
        ok: false,
        message: participationErrorMessage(
          next.status === 'expired' ? 'OPERATION_EXPIRED' : (next.errorCode ?? ''),
          t,
        ),
      });
  };
  // A terminal push or snapshot settles the command without a request.
  const finishRef = useRef(finish);
  useEffect(() => {
    finishRef.current = finish;
  });
  useEffect(
    () =>
      onOperationOutcome((outcome) => {
        if (outcome.operationId === operation.operationId) finishRef.current(outcome);
      }),
    [operation.operationId],
  );
  const check = useMutation({
    mutationFn: () => authorized((token) => api.operation(token, current.operationId)),
    onMutate: () => setError(null),
    onSuccess: (next) => {
      if (TERMINAL.has(next.status)) finish(next);
      else setCurrent(next);
    },
    onError: (e) => setError(hostingErrorMessage(e, t)),
  });

  return (
    <Card>
      <InfoRow testID="operation-state" icon={unknown ? 'help-circle-outline' : 'timer-sand'}>
        {t(unknown ? 'participation.operation.unknown' : 'participation.operation.pending')}
      </InfoRow>
      <Body muted>{t('participation.operation.explain')}</Body>
      <Button
        testID="operation-check"
        variant="secondary"
        icon="refresh"
        label={t('participation.operation.check')}
        busy={check.isPending}
        onPress={() => check.mutate()}
      />
      <Notice message={error} />
    </Card>
  );
}

/** Message for an error code of a participation command or operation. */
export function participationErrorMessage(code: string, t: TFunction) {
  return hostingErrorMessage(new ApiError('http', 409, code), t);
}

/** The player's own seat: request, wait, withdraw or leave. */
export function SeatCard({
  session,
  onSession,
  onRefresh,
}: {
  session: Session;
  onSession: (session: Session) => void;
  onRefresh: () => Promise<unknown>;
}) {
  const { t } = useTranslation();
  const { api, authorized } = useParticipationApi();
  const queryClient = useQueryClient();
  const key = useCommandKey();
  const [operation, setOperation] = useState<Operation | null>(null);
  const [preference, setPreference] = useState<Slot>(NO_SLOT);
  const [message, setMessage] = useState<{ tone: 'danger' | 'success'; text: string } | null>(null);
  const own = session.ownParticipation;
  const status = own?.status ?? null;
  const live = session.lifecycle === 'published';
  const refreshLists = () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: participationKeys.mine('requested') }),
      queryClient.invalidateQueries({ queryKey: participationKeys.mine('confirmed') }),
    ]);

  const request = useMutation({
    mutationFn: (): Promise<CommandReply<Session>> =>
      authorized((token) =>
        api.requestSeat(token, session.id, key.get(), session.version, preferenceOf(preference)),
      ),
    onMutate: () => setMessage(null),
    onSuccess: async (result) => {
      key.settle();
      if (result.kind === 'accepted') setOperation(result.operation);
      else {
        onSession(result.value);
        setMessage({ tone: 'success', text: t('participation.seat.sent') });
      }
      await refreshLists();
    },
    onError: async (e) => {
      key.settle(e);
      setMessage({ tone: 'danger', text: hostingErrorMessage(e, t) });
      await onRefresh();
    },
  });
  const withdraw = useMutation({
    mutationFn: () => authorized((token) => api.withdraw(token, session.id)),
    onMutate: () => setMessage(null),
    onSuccess: async (updated) => {
      onSession(updated);
      await refreshLists();
    },
    onError: async (e) => {
      setMessage({ tone: 'danger', text: hostingErrorMessage(e, t) });
      await onRefresh();
    },
  });

  if (operation) {
    return (
      <OperationNotice
        operation={operation}
        onSettled={async (outcome) => {
          setOperation(null);
          setMessage(
            outcome.ok
              ? { tone: 'success', text: t('participation.seat.sent') }
              : { tone: 'danger', text: outcome.message },
          );
          await Promise.all([onRefresh(), refreshLists()]);
        }}
      />
    );
  }

  const canRequest = live && (status === null || status === 'withdrawn');
  const active = status === 'pending' || status === 'approved';
  return (
    <Card>
      <SectionTitle icon="account-group-outline">{t('participation.seat.title')}</SectionTitle>
      {status === 'pending' ? (
        <Badge
          testID="seat-status"
          tone="warning"
          icon="timer-sand"
          label={t('participation.seat.pending')}
        />
      ) : status === 'approved' ? (
        <Badge
          testID="seat-status"
          tone="success"
          icon="check-circle-outline"
          label={t('participation.seat.approved')}
        />
      ) : status === 'rejected' ? (
        <Badge
          testID="seat-status"
          tone="danger"
          icon="close-circle-outline"
          label={t('participation.seat.rejected')}
        />
      ) : null}
      {status === 'pending' ? <Body muted>{t('participation.seat.pendingNote')}</Body> : null}
      {status === 'approved' && live ? (
        <Body muted>{t('participation.seat.approvedNote')}</Body>
      ) : null}
      {canRequest ? (
        <>
          <Body muted>{t('participation.seat.requestNote')}</Body>
          {hasSlots(session) ? (
            <SlotPicker
              testID="seat-preference"
              label={t('participation.slot.preference')}
              session={session}
              value={preference}
              onChange={(slot) => {
                // A different preference is a different command.
                key.settle();
                setPreference(slot);
              }}
            />
          ) : null}
          <Button
            testID="seat-request"
            icon="hand-wave-outline"
            label={t('participation.seat.request')}
            busy={request.isPending}
            onPress={() => request.mutate()}
          />
        </>
      ) : null}
      {active && session.lifecycle !== 'cancelled' && session.lifecycle !== 'completed' ? (
        <Button
          testID="seat-withdraw"
          variant="danger"
          icon="account-remove-outline"
          label={t(
            status === 'pending' ? 'participation.seat.withdraw' : 'participation.seat.leave',
          )}
          busy={withdraw.isPending}
          onPress={() => withdraw.mutate()}
        />
      ) : null}
      {!canRequest && !active && !live && status === null ? (
        <Body muted>{t('participation.seat.closed')}</Body>
      ) : null}
      <Notice testID="seat-message" tone={message?.tone} message={message?.text} />
    </Card>
  );
}

function slotLabel(p: Participant, t: TFunction) {
  const slot = p.assignment ?? p.preference;
  if (!slot) return undefined;
  const parts = [t('participation.players.table', { index: slot.groupIndex })];
  if (slot.teamIndex) parts.push(t('participation.players.team', { index: slot.teamIndex }));
  if (slot.role) parts.push(slot.role);
  return parts.join(' · ');
}

/** Host: pending requests (approve/reject) and the approved players. Players: the table. */
export function PlayersCard({
  session,
  onSession,
  onRefresh,
}: {
  session: Session;
  onSession: (session: Session) => void;
  onRefresh: () => Promise<unknown>;
}) {
  const { t } = useTranslation();
  const { api, authorized } = useParticipationApi();
  const queryClient = useQueryClient();
  const keys = useRef(new Map<string, string>());
  const [operation, setOperation] = useState<Operation | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [placements, setPlacements] = useState<Record<string, Slot>>({});
  const isHost = session.viewerRole === 'host';
  const participants = useQuery({
    queryKey: participationKeys.participants(session.id),
    queryFn: () => authorized((token) => api.participants(token, session.id)),
  });
  const refresh = () =>
    Promise.all([
      onRefresh(),
      queryClient.invalidateQueries({ queryKey: participationKeys.participants(session.id) }),
    ]);
  const dropKeys = (id: string) => {
    for (const k of keys.current.keys()) if (k.startsWith(`${id}:`)) keys.current.delete(k);
  };
  const decide = useMutation({
    mutationFn: ({ id, decision }: { id: string; decision: Decision }) => {
      const place = placements[id];
      const assignment =
        decision === 'approve' && place && place.groupIndex !== null
          ? { groupIndex: place.groupIndex, teamIndex: place.teamIndex, role: place.role }
          : undefined;
      const k = `${id}:${decision}:${JSON.stringify(assignment ?? null)}`;
      const idempotencyKey = keys.current.get(k) ?? uuidV7();
      keys.current.set(k, idempotencyKey);
      return authorized((token) =>
        api.decide(token, session.id, id, idempotencyKey, decision, session.version, assignment),
      );
    },
    onMutate: () => setError(null),
    onSuccess: async (result, { id }) => {
      dropKeys(id);
      if (result.kind === 'accepted') setOperation(result.operation);
      else onSession(result.value.session);
      await queryClient.invalidateQueries({
        queryKey: participationKeys.participants(session.id),
      });
    },
    onError: async (e, { id }) => {
      if (!(e instanceof ApiError) || e.kind === 'http') dropKeys(id);
      setError(hostingErrorMessage(e, t));
      await refresh();
    },
  });

  const list = participants.data?.participants ?? [];
  const pending = list.filter((p) => p.status === 'pending');
  const approved = list.filter((p) => p.status === 'approved');
  const name = (p: Participant) => p.displayName ?? t('participation.players.unavailable');
  const open = session.lifecycle === 'published';

  return (
    <>
      {operation ? (
        <OperationNotice
          operation={operation}
          onSettled={async (outcome) => {
            setOperation(null);
            if (!outcome.ok) setError(outcome.message);
            await refresh();
          }}
        />
      ) : null}
      {isHost ? (
        <Card>
          <SectionTitle icon="account-clock-outline">
            {t('participation.requests.title', { count: pending.length })}
          </SectionTitle>
          {participants.isPending ? <Body muted>{t('participation.loading')}</Body> : null}
          {participants.data && pending.length === 0 ? (
            <Body muted>{t('participation.requests.empty')}</Body>
          ) : null}
          {pending.map((p, index) => (
            <View key={p.id} style={styles.request} testID={`request-${index}`}>
              <InfoRow icon="account-outline">
                {slotLabel(p, t) ? `${name(p)} · ${slotLabel(p, t)}` : name(p)}
              </InfoRow>
              {open && hasSlots(session) ? (
                <SlotPicker
                  testID={`request-${index}-place`}
                  label={t('participation.slot.placement')}
                  session={session}
                  value={
                    placements[p.id] ?? {
                      groupIndex: p.preference?.groupIndex ?? null,
                      teamIndex: p.preference?.teamIndex ?? null,
                      role: p.preference?.role ?? null,
                    }
                  }
                  onChange={(slot) => setPlacements((all) => ({ ...all, [p.id]: slot }))}
                />
              ) : null}
              {open ? (
                <View style={styles.pair}>
                  <View style={styles.flex}>
                    <Button
                      testID={`request-${index}-approve`}
                      icon="check"
                      label={t('participation.requests.approve')}
                      disabled={decide.isPending || session.availableSeats <= 0}
                      onPress={() => decide.mutate({ id: p.id, decision: 'approve' })}
                    />
                  </View>
                  <View style={styles.flex}>
                    <Button
                      testID={`request-${index}-reject`}
                      variant="danger"
                      icon="close"
                      label={t('participation.requests.reject')}
                      disabled={decide.isPending}
                      onPress={() => decide.mutate({ id: p.id, decision: 'reject' })}
                    />
                  </View>
                </View>
              ) : null}
            </View>
          ))}
          {pending.length > 0 && session.availableSeats <= 0 ? (
            <Body muted>{t('participation.requests.full')}</Body>
          ) : null}
        </Card>
      ) : null}
      <Card>
        <SectionTitle icon="account-group-outline">
          {t('participation.players.title', { count: approved.length })}
        </SectionTitle>
        {participants.data && approved.length === 0 ? (
          <Body muted>{t('participation.players.empty')}</Body>
        ) : null}
        {approved.map((p, index) => (
          <InfoRow
            key={p.id}
            testID={`player-${index}`}
            icon={p.isHost ? 'crown-outline' : 'account-check-outline'}
          >
            {[
              p.isHost ? t('participation.players.host', { name: name(p) }) : name(p),
              slotLabel(p, t),
            ]
              .filter(Boolean)
              .join(' · ')}
          </InfoRow>
        ))}
        <Notice
          message={
            error ?? (participants.error ? hostingErrorMessage(participants.error, t) : null)
          }
        />
      </Card>
    </>
  );
}

/** "My games" as a player: confirmed seats and requests waiting for the host. */
export function PlayerSessionsSection() {
  const { t } = useTranslation();
  const { api, authorized } = useParticipationApi();
  const confirmed = useQuery({
    queryKey: participationKeys.mine('confirmed'),
    queryFn: () => authorized((token) => api.mySessions(token, 'active', 'confirmed')),
  });
  const requested = useQuery({
    queryKey: participationKeys.mine('requested'),
    queryFn: () => authorized((token) => api.mySessions(token, 'active', 'requested')),
  });
  const error = confirmed.error ?? requested.error;
  return (
    <>
      <SectionTitle icon="cards-playing-outline">{t('participation.mine.playing')}</SectionTitle>
      {confirmed.data?.length === 0 ? (
        <Body muted>{t('participation.mine.playingEmpty')}</Body>
      ) : null}
      {confirmed.data?.map((s, index) => (
        <ListRow
          key={s.id}
          href={`/sessions/${s.id}`}
          testID={`playing-session-${index}`}
          icon="account-check-outline"
          tone="success"
          title={s.title}
          subtitle={s.city?.name}
          accessibilityLabel={`${s.title} · ${t('participation.seat.approved')}`}
        />
      ))}
      <SectionTitle icon="timer-sand">{t('participation.mine.waiting')}</SectionTitle>
      {requested.data?.length === 0 ? (
        <Body muted>{t('participation.mine.waitingEmpty')}</Body>
      ) : null}
      {requested.data?.map((s, index) => (
        <ListRow
          key={s.id}
          href={`/sessions/${s.id}`}
          testID={`requested-session-${index}`}
          icon="timer-sand"
          tone="warning"
          title={s.title}
          subtitle={s.city?.name}
          accessibilityLabel={`${s.title} · ${t('participation.seat.pending')}`}
        />
      ))}
      <Notice message={error ? hostingErrorMessage(error, t) : null} />
    </>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  pair: { flexDirection: 'row', gap: spacing.md },
  request: { gap: spacing.sm },
});
