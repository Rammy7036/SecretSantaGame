import { useEffect, useState } from 'react';
import { ArrowRight, Lock } from 'lucide-react';
import {
  ApiError,
  fetchPublicEvent,
  joinEvent,
  seedParticipantHub,
} from '../lib/api';
import { navigate } from '../lib/router';
import {
  formatBudgetRange,
  normalizeParticipantName,
} from '../shared/secretSantaCore';
import { PublicEventSummary } from '../shared/types';

interface JoinEventPageProps {
  initialEventId?: string;
}

interface SavedParticipantShortcut {
  fullName: string;
  participantPath: string;
}

function getSavedMap(eventId: string): Record<string, SavedParticipantShortcut> {
  try {
    const raw = window.localStorage.getItem(
      `ss_joined_map_${eventId.trim().toUpperCase()}`
    );
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, SavedParticipantShortcut>;
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function getSavedShortcut(eventId: string): SavedParticipantShortcut | null {
  try {
    const raw = window.localStorage.getItem(
      `ss_joined_${eventId.trim().toUpperCase()}`
    );
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<SavedParticipantShortcut>;
    if (
      typeof parsed?.fullName === 'string' &&
      typeof parsed?.participantPath === 'string' &&
      parsed.participantPath.startsWith('/p/')
    ) {
      return {
        fullName: parsed.fullName,
        participantPath: parsed.participantPath,
      };
    }
  } catch {
    // Ignore storage errors
  }
  return null;
}

function saveShortcutForEvent(
  eventId: string,
  fullName: string,
  participantPath: string
): void {
  const keyUpper = eventId.trim().toUpperCase();
  const entry = { fullName, participantPath };
  try {
    window.localStorage.setItem(`ss_joined_${keyUpper}`, JSON.stringify(entry));
    const map = getSavedMap(keyUpper);
    const { normalized } = normalizeParticipantName(fullName);
    if (normalized) {
      map[normalized] = entry;
      window.localStorage.setItem(
        `ss_joined_map_${keyUpper}`,
        JSON.stringify(map)
      );
    }
  } catch {
    // Ignore storage error
  }
}

export function JoinEventPage({ initialEventId }: JoinEventPageProps) {
  const [eventIdInput, setEventIdInput] = useState(initialEventId || '');
  const [eventInfo, setEventInfo] = useState<PublicEventSummary | null>(null);
  const [loadingEvent, setLoadingEvent] = useState(Boolean(initialEventId));
  const [lookupError, setLookupError] = useState<string | null>(null);

  const [fullName, setFullName] = useState('');
  const [joining, setJoining] = useState(false);
  const [joinError, setJoinError] = useState<string | null>(null);
  const [recoveryPath, setRecoveryPath] = useState<string | null>(null);
  const [savedShortcut, setSavedShortcut] =
    useState<SavedParticipantShortcut | null>(() =>
      initialEventId ? getSavedShortcut(initialEventId) : null
    );

  useEffect(() => {
    if (!initialEventId) {
      setEventInfo(null);
      setLoadingEvent(false);
      setSavedShortcut(null);
      setRecoveryPath(null);
      return;
    }
    setSavedShortcut(getSavedShortcut(initialEventId));
    setRecoveryPath(null);
    let active = true;
    setLoadingEvent(true);
    setLookupError(null);
    fetchPublicEvent(initialEventId)
      .then((res) => {
        if (active) setEventInfo(res.event);
      })
      .catch((err) => {
        if (active) {
          setEventInfo(null);
          setLookupError(
            err instanceof Error ? err.message : 'Event could not be found.'
          );
        }
      })
      .finally(() => {
        if (active) setLoadingEvent(false);
      });
    return () => {
      active = false;
    };
  }, [initialEventId]);

  const handleLookup = (e: React.FormEvent) => {
    e.preventDefault();
    const raw = eventIdInput.trim();
    if (!raw) {
      setLookupError('Enter an Event ID or paste an invitation link.');
      return;
    }

    let id = raw;
    try {
      if (raw.startsWith('http://') || raw.startsWith('https://')) {
        const parsed = new URL(raw);
        if (parsed.pathname.startsWith('/p/')) {
          navigate(parsed.pathname);
          return;
        }
        const match = parsed.pathname.match(/\/join\/([^/?#]+)/i);
        if (match?.[1]) id = decodeURIComponent(match[1]);
      } else if (raw.startsWith('/p/')) {
        navigate(raw);
        return;
      } else if (raw.includes('/join/')) {
        const match = raw.match(/\/join\/([^/?#]+)/i);
        if (match?.[1]) id = decodeURIComponent(match[1]);
      }
    } catch {
      // Keep raw string
    }

    navigate(`/join/${encodeURIComponent(id)}`);
  };

  const handleJoin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!eventInfo) return;
    setJoinError(null);
    setRecoveryPath(null);
    setJoining(true);
    try {
      const res = await joinEvent(eventInfo.eventId, fullName);
      if (
        !res?.event?.eventId ||
        !res?.participant?.participantId ||
        !res?.participantPath
      ) {
        throw new Error(
          'Unable to complete registration because the server returned an incomplete response.'
        );
      }
      const token = res.participantPath.split('/').pop() || '';
      if (token) {
        seedParticipantHub(res.event.eventId, token, {
          event: res.event,
          participant: {
            participantId: res.participant.participantId,
            fullName: res.participant.fullName,
            isHost: false,
            revealCompleted: false,
            revealCompletedAt: null,
            joinedAt: res.participant.joinedAt,
          },
          myVote: null,
          budgetSummary: {
            totalParticipants: res.event.participantCount,
            votedCount: 0,
            acceptCount: 0,
            suggestCount: 0,
            skipCount: 0,
            pendingCount: res.event.participantCount,
            suggestions: [],
          },
          assignment: null,
        });
      }
      saveShortcutForEvent(
        eventInfo.eventId,
        res.participant.fullName,
        res.participantPath
      );
      navigate(res.participantPath);
    } catch (err) {
      const isDuplicate =
        err instanceof ApiError &&
        (err.status === 409 || err.code === 'DUPLICATE_NAME') &&
        err.message.toLowerCase().includes('already');

      if (isDuplicate) {
        setJoinError("You're already participating in this Secret Santa event!");
        const { normalized } = normalizeParticipantName(fullName);
        const map = getSavedMap(eventInfo.eventId);
        const matched =
          (normalized && map[normalized]) ||
          (savedShortcut &&
          normalizeParticipantName(savedShortcut.fullName).normalized ===
            normalized
            ? savedShortcut
            : null);
        if (matched?.participantPath) {
          setRecoveryPath(matched.participantPath);
        }
      } else {
        setJoinError(
          err instanceof Error ? err.message : 'Unable to join this event.'
        );
      }
      setJoining(false);
    }
  };

  const showLookupCard = !initialEventId || Boolean(lookupError);

  return (
    <div className="max-w-[680px] mx-auto px-4 sm:px-6 py-10 sm:py-12 space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="space-y-1.5">
          <p className="text-sm font-medium text-[#A31621]">Join Event</p>
          <h1 className="font-display text-3xl sm:text-4xl font-bold text-zinc-900 text-balance">
            Join Secret Santa
          </h1>
          <p className="text-sm text-zinc-600">
            Enter your full name to participate—no sign-up needed.
          </p>
        </div>
        {initialEventId && eventInfo && (
          <button
            type="button"
            onClick={() => navigate('/join')}
            className="text-xs font-medium text-zinc-600 hover:text-zinc-900 underline cursor-pointer"
          >
            Find a different event
          </button>
        )}
      </div>

      {showLookupCard && (
        <form
          onSubmit={handleLookup}
          className="bg-white border border-zinc-200 rounded-xl p-6 space-y-3"
        >
          <label
            htmlFor="lookup-event-id"
            className="block text-xs font-semibold text-zinc-700"
          >
            Event ID or Invitation Link
          </label>
          <div className="flex flex-col sm:flex-row gap-2">
            <input
              id="lookup-event-id"
              type="text"
              value={eventIdInput}
              onChange={(e) => setEventIdInput(e.target.value)}
              placeholder="e.g. EVT-8F3A2B or paste invitation link"
              className="flex-1 min-h-[44px] px-3.5 py-2 text-sm bg-white border border-zinc-300 rounded-lg text-zinc-900 focus:outline-none focus:ring-2 focus:ring-[#A31621]/25 focus:border-[#A31621]"
            />
            <button
              type="submit"
              className="min-h-[44px] px-5 py-2 text-sm font-semibold text-white bg-[#1B4332] rounded-lg hover:bg-[#10281E] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Find Event
            </button>
          </div>
          {lookupError && (
            <p className="text-xs font-medium text-[#A31621]" role="alert">
              {lookupError}
            </p>
          )}
        </form>
      )}

      {loadingEvent && (
        <div className="bg-white border border-zinc-200 rounded-xl p-6 space-y-3 animate-pulse">
          <div className="h-5 w-48 bg-zinc-200 rounded" />
          <div className="h-4 w-72 bg-zinc-100 rounded" />
          <div className="h-11 w-full bg-zinc-100 rounded" />
        </div>
      )}

      {!loadingEvent && eventInfo && savedShortcut && (
        <div className="bg-emerald-50/80 border border-emerald-200 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <p className="text-xs sm:text-sm text-emerald-950">
            Already joined as <strong>{savedShortcut.fullName}</strong>?
          </p>
          <button
            type="button"
            onClick={() => navigate(savedShortcut.participantPath)}
            className="inline-flex items-center justify-center gap-1.5 min-h-[40px] px-4 py-2 text-xs sm:text-sm font-semibold text-white bg-[#1B4332] rounded-lg hover:bg-[#10281E] whitespace-nowrap shrink-0 cursor-pointer"
          >
            <span>Open My Secret Santa Page</span>
            <ArrowRight className="w-4 h-4" />
          </button>
        </div>
      )}

      {!loadingEvent && eventInfo && (
        <div className="bg-white border border-zinc-200 rounded-xl p-6 sm:p-8 space-y-6">
          <div className="space-y-2 border-b border-zinc-200 pb-5">
            <div className="flex flex-wrap items-center gap-2 text-xs text-zinc-500">
              <span>{eventInfo.eventType}</span>
              <span aria-hidden="true">·</span>
              <span>Hosted by {eventInfo.hostName}</span>
              <span aria-hidden="true">·</span>
              <span className="tabular-nums">
                {eventInfo.participantCount} joined
              </span>
            </div>
            <h2 className="font-display text-2xl sm:text-3xl font-bold text-zinc-900">
              {eventInfo.eventName}
            </h2>
            {eventInfo.description && (
              <p className="text-sm text-zinc-600 leading-relaxed">
                {eventInfo.description}
              </p>
            )}
            <div className="pt-2 flex flex-wrap gap-x-6 gap-y-2 text-xs text-zinc-600">
              <span>
                Exchange Date:{' '}
                <strong className="text-zinc-900">
                  {eventInfo.exchangeDate || 'To be confirmed'}
                </strong>
              </span>
              <span>
                Gift Budget:{' '}
                <strong className="text-zinc-900 tabular-nums">
                  {eventInfo.budgetFinalized
                    ? formatBudgetRange(
                        eventInfo.finalMinBudget,
                        eventInfo.finalMaxBudget,
                        eventInfo.currency
                      )
                    : formatBudgetRange(
                        eventInfo.suggestedMinBudget,
                        eventInfo.suggestedMaxBudget,
                        eventInfo.currency
                      )}
                </strong>
              </span>
            </div>
          </div>

          {eventInfo.status === 'DRAWN' ? (
            <div className="bg-zinc-50 border border-zinc-200 rounded-lg p-5 flex items-start gap-3">
              <Lock className="w-5 h-5 text-[#A31621] shrink-0 mt-0.5" />
              <div className="space-y-1">
                <p className="text-sm font-semibold text-zinc-900">
                  Registration is closed
                </p>
                <p className="text-xs text-zinc-600 leading-relaxed">
                  The draw has already completed. Use your saved link if you
                  already joined.
                </p>
              </div>
            </div>
          ) : (
            <form onSubmit={handleJoin} className="space-y-4">
              <div>
                <label
                  htmlFor="participant-full-name"
                  className="block text-xs font-semibold text-zinc-700 mb-1.5"
                >
                  Your Full Name
                </label>
                <input
                  id="participant-full-name"
                  type="text"
                  required
                  value={fullName}
                  onChange={(e) => {
                    setFullName(e.target.value);
                    if (joinError) setJoinError(null);
                    if (recoveryPath) setRecoveryPath(null);
                  }}
                  placeholder="Enter your full name"
                  className="w-full min-h-[44px] px-3.5 py-2 text-sm bg-white border border-zinc-300 rounded-lg text-zinc-900 focus:outline-none focus:ring-2 focus:ring-[#A31621]/25 focus:border-[#A31621]"
                />
              </div>

              {joinError && (
                <div className="space-y-2.5" role="alert">
                  <p className="text-sm font-medium text-[#A31621]">
                    {joinError}
                  </p>
                  {recoveryPath && (
                    <button
                      type="button"
                      onClick={() => navigate(recoveryPath)}
                      className="inline-flex items-center justify-center gap-1.5 min-h-[40px] px-4 py-2 text-xs sm:text-sm font-semibold text-white bg-[#1B4332] rounded-lg hover:bg-[#10281E] cursor-pointer"
                    >
                      <span>Open My Secret Santa Page</span>
                      <ArrowRight className="w-4 h-4" />
                    </button>
                  )}
                </div>
              )}

              <button
                type="submit"
                disabled={joining}
                className="w-full min-h-[44px] px-6 py-3 text-sm font-semibold text-white bg-[#A31621] rounded-lg hover:bg-[#85111A] disabled:opacity-50 transition-colors cursor-pointer"
              >
                {joining ? 'Joining...' : 'Join Secret Santa'}
              </button>
            </form>
          )}
        </div>
      )}
    </div>
  );
}
