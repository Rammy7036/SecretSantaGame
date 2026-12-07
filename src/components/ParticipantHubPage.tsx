import { useCallback, useRef, useState } from 'react';
import { Clock, Gift } from 'lucide-react';
import {
  consumeParticipantHubSeed,
  fetchParticipantHub,
  markRevealDone,
} from '../lib/api';
import { useSmartSync } from '../lib/useSmartSync';
import { formatBudgetRange } from '../shared/secretSantaCore';
import { ParticipantHubData } from '../shared/types';
import { SecretSantaRevealCard } from './SecretSantaRevealCard';

interface ParticipantHubPageProps {
  eventId: string;
  participantToken: string;
}

export function ParticipantHubPage({
  eventId,
  participantToken,
}: ParticipantHubPageProps) {
  const initialSeedRef = useRef<ParticipantHubData | null | undefined>(
    undefined
  );
  if (initialSeedRef.current === undefined) {
    initialSeedRef.current = consumeParticipantHubSeed(
      eventId,
      participantToken
    );
  }
  const initialSeed = initialSeedRef.current;

  const [data, setData] = useState<ParticipantHubData | null>(initialSeed);
  const [error, setError] = useState<string | null>(null);

  const applyHubSnapshot = useCallback((res: ParticipantHubData) => {
    setData(res);
    setError(null);
  }, []);

  const { initialLoading, syncRetrying, markLocalMutation } =
    useSmartSync<ParticipantHubData>({
      fetcher: () => fetchParticipantHub(eventId, participantToken),
      onData: applyHubSnapshot,
      onFatalError: (err) => {
        setError(
          err instanceof Error
            ? err.message
            : 'Unable to load your Secret Santa page.'
        );
      },
      intervalMs: 3500,
      hasInitialData: Boolean(initialSeed),
    });

  const handleMarkDone = async () => {
    setError(null);
    const updated = await markRevealDone(eventId, participantToken);
    markLocalMutation(updated);
    setData(updated);
  };

  if (initialLoading) {
    return (
      <div className="max-w-[780px] mx-auto px-4 sm:px-6 py-12 space-y-6 animate-pulse">
        <div className="h-8 w-64 bg-zinc-200 rounded" />
        <div className="h-48 w-full bg-zinc-100 rounded-xl" />
      </div>
    );
  }

  if (error && !data) {
    return (
      <div className="max-w-[660px] mx-auto px-4 sm:px-6 py-12">
        <div className="bg-white border border-zinc-200 rounded-xl p-6 space-y-3">
          <h1 className="font-display text-2xl font-bold text-zinc-900">
            Secret Santa Page Unavailable
          </h1>
          <p className="text-sm text-[#A31621]">{error}</p>
        </div>
      </div>
    );
  }

  if (!data) return null;

  const activeMin = data.event.budgetFinalized
    ? data.event.finalMinBudget
    : data.event.suggestedMinBudget;
  const activeMax = data.event.budgetFinalized
    ? data.event.finalMaxBudget
    : data.event.suggestedMaxBudget;

  const statusLabel =
    data.event.status === 'DRAWN'
      ? data.participant.revealCompleted
        ? 'Draw Complete · Reveal Confirmed'
        : 'Draw Complete · Ready to Reveal'
      : 'Open · Waiting for Draw';

  return (
    <div className="max-w-[800px] mx-auto px-4 sm:px-6 py-10 sm:py-12 space-y-6">
      {/* Event Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3 border-b border-zinc-200 pb-5">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2 text-xs text-zinc-500">
            <span>{data.event.eventType}</span>
            <span aria-hidden="true">·</span>
            <span>Hosted by {data.event.hostName}</span>
            <span aria-hidden="true">·</span>
            <span className="tabular-nums">
              {data.event.participantCount} participants
            </span>
          </div>
          <h1 className="font-display text-3xl sm:text-4xl font-bold text-zinc-900">
            {data.event.eventName}
          </h1>
          <p className="text-sm text-zinc-600">
            Participant:{' '}
            <strong className="text-zinc-900">
              {data.participant.fullName}
            </strong>
          </p>
        </div>

        {syncRetrying && (
          <p className="text-xs font-medium text-amber-700" role="status">
            Reconnecting automatically...
          </p>
        )}
      </div>

      {error && (
        <p className="text-sm font-medium text-[#A31621]" role="alert">
          {error}
        </p>
      )}

      {/* Read-Only Event Details */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-white border border-zinc-200 rounded-xl p-5 space-y-1">
          <p className="text-xs font-medium text-zinc-500">Exchange Date</p>
          <p className="text-base sm:text-lg font-semibold text-zinc-900 tabular-nums">
            {data.event.exchangeDate || 'To be confirmed'}
          </p>
        </div>

        <div className="bg-white border border-zinc-200 rounded-xl p-5 space-y-1">
          <p className="text-xs font-medium text-zinc-500">Gift Budget</p>
          <p className="text-base sm:text-lg font-semibold text-zinc-900 tabular-nums">
            {formatBudgetRange(activeMin, activeMax, data.event.currency)}
          </p>
        </div>

        <div
          className={`border rounded-xl p-5 space-y-1 ${
            data.event.status === 'DRAWN'
              ? 'bg-emerald-50/70 border-emerald-200'
              : 'bg-white border-zinc-200'
          }`}
        >
          <p className="text-xs font-medium text-zinc-500">Event Status</p>
          <p className="text-base sm:text-lg font-semibold text-zinc-900">
            {statusLabel}
          </p>
        </div>
      </div>

      {/* Secret Santa Waiting / Reveal Section */}
      {data.event.status === 'DRAWN' && data.assignment ? (
        <SecretSantaRevealCard
          eventName={data.event.eventName}
          eventType={data.event.eventType}
          participantName={data.participant.fullName}
          recipientName={data.assignment.recipientName}
          exchangeDate={data.event.exchangeDate}
          minBudget={activeMin}
          maxBudget={activeMax}
          currency={data.event.currency}
          revealCompleted={data.participant.revealCompleted}
          revealCompletedAt={data.participant.revealCompletedAt}
          onConfirmDone={handleMarkDone}
        />
      ) : (
        <section className="bg-white border border-zinc-200 rounded-xl p-6 sm:p-8 space-y-4">
          <div className="flex items-start gap-3.5">
            <div className="w-10 h-10 rounded-full bg-[#1B4332]/10 border border-[#1B4332]/20 flex items-center justify-center shrink-0">
              <Gift className="w-5 h-5 text-[#1B4332]" />
            </div>
            <div className="space-y-1.5">
              <h2 className="font-display text-2xl font-bold text-zinc-900">
                Waiting for Secret Santa Draw
              </h2>
              <p className="text-sm text-zinc-600 leading-relaxed">
                You&apos;re in, <strong>{data.participant.fullName}</strong>!{' '}
                {data.event.hostName} will start the draw once everyone has
                joined. Your secret gift recipient will appear right here as
                soon as the draw is ready.
              </p>
            </div>
          </div>

          <div className="border-t border-zinc-200 pt-3 flex items-center gap-2 text-xs text-zinc-500">
            <Clock className="w-3.5 h-3.5 text-[#1B4332] shrink-0" />
            <span>
              Keep this page open or return anytime—updates appear
              automatically.
            </span>
          </div>
        </section>
      )}
    </div>
  );
}
