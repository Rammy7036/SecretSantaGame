import { useCallback, useEffect, useRef, useState } from 'react';
import { motion } from 'motion/react';
import {
  CheckCircle2,
  AlertTriangle,
  Check,
  Copy,
  Download,
  EyeOff,
  Gift,
  Lock,
  MessageCircle,
  Play,
  Sparkles,
  Trash2,
} from 'lucide-react';
import {
  consumeHostDashboardSeed,
  deleteEvent,
  fetchHostDashboard,
  finalizeEventBudget,
  markRevealDone,
  setHostParticipation,
  startSecretSantaDraw,
} from '../lib/api';
import { navigate } from '../lib/router';
import { downloadHostSummaryCardPng } from '../lib/revealCardExport';
import { useSmartSync } from '../lib/useSmartSync';
import {
  escapeCsvCell,
  formatBudgetRange,
} from '../shared/secretSantaCore';
import { HostDashboardData } from '../shared/types';
import { SecretSantaRevealCard } from './SecretSantaRevealCard';

interface HostDashboardPageProps {
  eventId: string;
  hostToken?: string;
}

function storageKeyForHostParticipant(eventId: string): string {
  return `ss_host_participant_path_${eventId.trim().toUpperCase()}`;
}

function extractParticipantToken(path: string | null): string | null {
  if (!path) return null;
  const parts = path.split('/').filter(Boolean);
  return parts.length === 3 && parts[0] === 'p' ? parts[2] : null;
}

export function HostDashboardPage({
  eventId,
  hostToken,
}: HostDashboardPageProps) {
  const initialSeedRef = useRef<HostDashboardData | null | undefined>(
    undefined
  );
  if (initialSeedRef.current === undefined) {
    initialSeedRef.current = consumeHostDashboardSeed(eventId);
  }
  const initialSeed = initialSeedRef.current;

  const [data, setData] = useState<HostDashboardData | null>(initialSeed);
  const [error, setError] = useState<string | null>(null);
  const [actionMsg, setActionMsg] = useState<string | null>(null);

  const [finalMin, setFinalMin] = useState(
    initialSeed ? String(initialSeed.event.suggestedMinBudget) : ''
  );
  const [finalMax, setFinalMax] = useState(
    initialSeed ? String(initialSeed.event.suggestedMaxBudget) : ''
  );
  const budgetDirtyRef = useRef(false);
  const [savingBudget, setSavingBudget] = useState(false);

  const [updatingParticipation, setUpdatingParticipation] = useState(false);
  const [hostParticipantPath, setHostParticipantPath] = useState<string | null>(
    () => {
      try {
        return (
          window.sessionStorage.getItem(storageKeyForHostParticipant(eventId)) ||
          null
        );
      } catch {
        return null;
      }
    }
  );
  const [showHostReveal, setShowHostReveal] = useState(false);

  const [confirmDrawOpen, setConfirmDrawOpen] = useState(false);
  const [runningDraw, setRunningDraw] = useState(false);

  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const [copiedInvite, setCopiedInvite] = useState(false);
  const [bannerImgFailed, setBannerImgFailed] = useState(false);

  const applyDashboardSnapshot = useCallback(
    (res: HostDashboardData, isInitial: boolean) => {
      setData(res);
      setError(null);
      if (!res.event.hostParticipates) {
        setHostParticipantPath(null);
        setShowHostReveal(false);
        try {
          window.sessionStorage.removeItem(storageKeyForHostParticipant(eventId));
        } catch {
          // Ignore storage error
        }
      }
      if (isInitial || !budgetDirtyRef.current) {
        setFinalMin(
          String(
            res.event.finalMinBudget !== null
              ? res.event.finalMinBudget
              : res.event.suggestedMinBudget
          )
        );
        setFinalMax(
          String(
            res.event.finalMaxBudget !== null
              ? res.event.finalMaxBudget
              : res.event.suggestedMaxBudget
          )
        );
      }
    },
    [eventId]
  );

  const { initialLoading, syncRetrying, markLocalMutation } =
    useSmartSync<HostDashboardData>({
      fetcher: () => fetchHostDashboard(eventId, hostToken),
      onData: applyDashboardSnapshot,
      onFatalError: (err) => {
        setError(
          err instanceof Error
            ? err.message
            : 'Unable to load host dashboard. Verify your host link or sign in with the host email.'
        );
      },
      intervalMs: 3500,
      hasInitialData: Boolean(initialSeed),
    });

  useEffect(() => {
    budgetDirtyRef.current = false;
    setShowHostReveal(false);
    try {
      const cached = window.sessionStorage.getItem(
        storageKeyForHostParticipant(eventId)
      );
      setHostParticipantPath(cached || null);
    } catch {
      setHostParticipantPath(null);
    }
  }, [eventId, hostToken]);

  const ensureHostParticipantToken = useCallback(async (): Promise<string> => {
    const existing = extractParticipantToken(hostParticipantPath);
    if (existing) return existing;
    const res = await setHostParticipation(eventId, true, hostToken);
    if (!res.hostParticipantPath) {
      throw new Error('Could not load your participant session.');
    }
    setHostParticipantPath(res.hostParticipantPath);
    try {
      window.sessionStorage.setItem(
        storageKeyForHostParticipant(eventId),
        res.hostParticipantPath
      );
    } catch {
      // Ignore storage error
    }
    const token = extractParticipantToken(res.hostParticipantPath);
    if (!token) throw new Error('Could not load your participant session.');
    return token;
  }, [eventId, hostParticipantPath, hostToken]);

  const handleSaveFinalBudget = async (e: React.FormEvent) => {
    e.preventDefault();
    if (savingBudget) return;
    setError(null);
    setActionMsg(null);
    const minNum = Number(finalMin);
    const maxNum = Number(finalMax);
    if (
      Number.isNaN(minNum) ||
      Number.isNaN(maxNum) ||
      minNum < 0 ||
      maxNum < minNum
    ) {
      setError('Final maximum budget must be greater than or equal to minimum.');
      return;
    }

    setSavingBudget(true);
    try {
      const updated = await finalizeEventBudget(
        eventId,
        { finalMinBudget: minNum, finalMaxBudget: maxNum },
        hostToken
      );
      budgetDirtyRef.current = false;
      markLocalMutation(updated);
      setData(updated);
      setActionMsg(
        'Gift budget updated and synced with all participants.'
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update budget.');
    } finally {
      setSavingBudget(false);
    }
  };

  const handleToggleHostParticipation = async (participate: boolean) => {
    if (updatingParticipation) return;
    setError(null);
    setActionMsg(null);
    setUpdatingParticipation(true);
    try {
      const res = await setHostParticipation(eventId, participate, hostToken);
      markLocalMutation(res.dashboard);
      setData(res.dashboard);
      setHostParticipantPath(res.hostParticipantPath);
      if (!participate) {
        setShowHostReveal(false);
      }
      try {
        const key = storageKeyForHostParticipant(eventId);
        if (res.hostParticipantPath) {
          window.sessionStorage.setItem(key, res.hostParticipantPath);
        } else {
          window.sessionStorage.removeItem(key);
        }
      } catch {
        // Ignore storage error
      }

      setActionMsg(
        participate
          ? 'You are now participating in this Secret Santa event.'
          : 'Updated to organiser-only mode.'
      );
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Could not update host participation.'
      );
    } finally {
      setUpdatingParticipation(false);
    }
  };

  const handleHostRevealDone = async () => {
    setError(null);
    const pToken = await ensureHostParticipantToken();
    await markRevealDone(eventId, pToken);
    const refreshed = await fetchHostDashboard(eventId, hostToken);
    markLocalMutation(refreshed);
    setData(refreshed);
  };

  const handleStartDraw = async () => {
    if (runningDraw) return;
    setRunningDraw(true);
    setError(null);
    setActionMsg(null);
    try {
      const updated = await startSecretSantaDraw(eventId, hostToken);
      markLocalMutation(updated);
      setData(updated);
      setConfirmDrawOpen(false);
      setActionMsg(
        'Secret Santa draw complete! Participants can now open their private reveal cards.'
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Draw failed.');
      setConfirmDrawOpen(false);
    } finally {
      setRunningDraw(false);
    }
  };

  const handleDeleteEvent = async () => {
    setDeleting(true);
    setError(null);
    try {
      await deleteEvent(eventId, hostToken);
      setConfirmDeleteOpen(false);
      navigate('/');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not delete event.');
      setDeleting(false);
    }
  };

  const handleDownloadReport = () => {
    if (!data) return;
    const lines: string[] = [];
    lines.push(['Event ID', escapeCsvCell(data.event.eventId)].join(','));
    lines.push(['Event Name', escapeCsvCell(data.event.eventName)].join(','));
    lines.push(['Host Name', escapeCsvCell(data.event.hostName)].join(','));
    lines.push(
      ['Exchange Date', escapeCsvCell(data.event.exchangeDate)].join(',')
    );
    lines.push(['Status', escapeCsvCell(data.event.status)].join(','));
    lines.push(
      [
        'Final Budget',
        escapeCsvCell(
          formatBudgetRange(
            data.event.finalMinBudget ?? data.event.suggestedMinBudget,
            data.event.finalMaxBudget ?? data.event.suggestedMaxBudget,
            data.event.currency
          )
        ),
      ].join(',')
    );
    lines.push('');

    lines.push(
      [
        'Participant Name',
        'Role',
        'Assigned Recipient',
        'Reveal Completed',
        'Reveal Completed At',
      ].join(',')
    );

    const assignmentMap = new Map(
      data.assignments.map((a) => [a.giverId, a])
    );

    for (const p of data.participants) {
      const assignment = assignmentMap.get(p.participantId);
      lines.push(
        [
          escapeCsvCell(p.fullName),
          escapeCsvCell(p.isHost ? 'Host Participant' : 'Participant'),
          escapeCsvCell(assignment?.recipientName || 'Pending Draw'),
          escapeCsvCell(p.revealCompleted ? 'Yes' : 'No'),
          escapeCsvCell(p.revealCompletedAt || ''),
        ].join(',')
      );
    }

    const blob = new Blob([lines.join('\n')], {
      type: 'text/csv;charset=utf-8;',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `secret-santa-report-${data.event.eventId.toLowerCase()}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleDownloadSummaryPng = () => {
    if (!data) return;
    const participantMap = new Map(
      data.participants.map((p) => [p.participantId, p])
    );
    downloadHostSummaryCardPng({
      eventName: data.event.eventName,
      eventType: data.event.eventType,
      hostName: data.event.hostName,
      exchangeDate: data.event.exchangeDate,
      minBudget: data.event.finalMinBudget ?? data.event.suggestedMinBudget,
      maxBudget: data.event.finalMaxBudget ?? data.event.suggestedMaxBudget,
      currency: data.event.currency,
      totalParticipants: data.participants.length,
      revealedCount: data.participants.filter((p) => p.revealCompleted).length,
      pairings: data.assignments.map((a) => ({
        giverName: a.giverName,
        recipientName: a.recipientName,
        revealCompleted: Boolean(
          participantMap.get(a.giverId)?.revealCompleted ?? a.revealCompleted
        ),
      })),
    });
  };

  if (initialLoading) {
    return (
      <div className="max-w-[1060px] mx-auto px-4 sm:px-6 py-12 space-y-6 animate-pulse">
        <div className="h-40 w-full bg-zinc-200 rounded-xl" />
        <div className="h-64 w-full bg-zinc-100 rounded-xl" />
      </div>
    );
  }

  if (error && !data) {
    return (
      <div className="max-w-[680px] mx-auto px-4 sm:px-6 py-12">
        <div className="bg-white border border-zinc-200 rounded-xl p-6 space-y-3">
          <h1 className="font-display text-2xl font-bold text-zinc-900">
            Host Access Required
          </h1>
          <p className="text-sm text-[#A31621]">{error}</p>
          <p className="text-xs text-zinc-600">
            Open your saved Host Dashboard link or sign in under My Events.
          </p>
          <button
            type="button"
            onClick={() => navigate('/my-events')}
            className="min-h-[40px] px-4 py-2 text-sm font-medium text-white bg-[#1B4332] rounded-lg cursor-pointer"
          >
            Go to My Events
          </button>
        </div>
      </div>
    );
  }

  if (!data) return null;

  const inviteUrl = `${window.location.origin}/join/${encodeURIComponent(data.event.eventId)}`;
  const whatsappText = encodeURIComponent(
    `Join "${data.event.eventName}" Secret Santa!\nExchange Date: ${data.event.exchangeDate}\nJoin with your name only:\n${inviteUrl}`
  );
  const canDraw =
    data.event.status === 'OPEN' && data.participants.length >= 3;
  const totalParticipants = data.participants.length;
  const revealedCount = data.participants.filter((p) => p.revealCompleted).length;
  const pendingRevealCount = Math.max(0, totalParticipants - revealedCount);
  const allRevealsComplete =
    data.event.status === 'DRAWN' &&
    totalParticipants > 0 &&
    revealedCount === totalParticipants;
  const hostParticipant = data.participants.find((p) => p.isHost) || null;
  const hostAssignment = hostParticipant
    ? data.assignments.find((a) => a.giverId === hostParticipant.participantId) ||
      null
    : null;
  const activeMin = data.event.budgetFinalized
    ? data.event.finalMinBudget
    : data.event.suggestedMinBudget;
  const activeMax = data.event.budgetFinalized
    ? data.event.finalMaxBudget
    : data.event.suggestedMaxBudget;

  return (
    <div className="max-w-[1060px] mx-auto px-4 sm:px-6 py-8 sm:py-10 space-y-6">
      {/* Banner Header */}
      <div className="relative rounded-xl overflow-hidden border border-zinc-200 bg-[#10281E] text-[#FAFAF8]">
        {!bannerImgFailed && (
          <img
            src="/src/assets/images/host_atelier_banner_1796664201774.jpg"
            alt="Gift wrapping linen tags, twine, and kraft parcels on dark walnut wood"
            referrerPolicy="no-referrer"
            onError={() => setBannerImgFailed(true)}
            className="absolute inset-0 w-full h-full object-cover opacity-30"
          />
        )}
        <div className="relative z-10 p-6 sm:p-8 flex flex-col lg:flex-row lg:items-end justify-between gap-5 bg-gradient-to-t from-[#10281E]/95 via-[#10281E]/75 to-transparent">
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center gap-2 text-xs text-zinc-300">
              <span className="font-mono">{data.event.eventId}</span>
              <span aria-hidden="true">·</span>
              <span>{data.event.eventType}</span>
              <span aria-hidden="true">·</span>
              <span>
                {data.event.status === 'DRAWN'
                  ? 'Draw Complete'
                  : 'Open for Registration'}
              </span>
            </div>
            <h1 className="font-display text-3xl sm:text-4xl font-bold">
              {data.event.eventName}
            </h1>
            <p className="text-sm text-zinc-200">
              Host: {data.event.hostName} · Exchange Date:{' '}
              {data.event.exchangeDate}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={handleDownloadReport}
              className="inline-flex items-center gap-1.5 min-h-[40px] px-3.5 py-2 text-xs font-medium text-white bg-white/10 border border-white/25 rounded-lg hover:bg-white/20 whitespace-nowrap cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Export CSV</span>
            </button>
            <button
              type="button"
              onClick={() => setConfirmDeleteOpen(true)}
              className="inline-flex items-center gap-1.5 min-h-[40px] px-3.5 py-2 text-xs font-medium text-red-100 bg-red-900/50 border border-red-400/40 rounded-lg hover:bg-red-900/80 whitespace-nowrap cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>Delete Event</span>
            </button>
          </div>
        </div>
      </div>

      {syncRetrying && (
        <div
          className="bg-amber-50 border border-amber-200 text-amber-900 text-xs font-medium rounded-lg px-4 py-2.5"
          role="status"
        >
          Reconnecting automatically...
        </div>
      )}

      {actionMsg && (
        <div
          className="bg-emerald-50 border border-emerald-200 text-[#166534] text-sm font-medium rounded-lg px-4 py-3"
          role="status"
        >
          {actionMsg}
        </div>
      )}
      {error && (
        <div
          className="bg-red-50 border border-red-200 text-[#A31621] text-sm font-medium rounded-lg px-4 py-3"
          role="alert"
        >
          {error}
        </div>
      )}

      {/* Complete Host Summary Card (shown once all participants finish reveal) */}
      {allRevealsComplete && (
        <motion.section
          initial={{ opacity: 0, y: 12, scale: 0.98 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          transition={{ duration: 0.45, ease: [0.16, 1, 0.3, 1] }}
          className="relative overflow-hidden rounded-2xl bg-gradient-to-br from-[#10281E] via-[#1B4332] to-[#10281E] text-[#FAFAF8] border-2 border-[#E9C46A]/80 p-6 sm:p-8 shadow-xl space-y-6"
        >
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-5">
            <div className="space-y-2 max-w-2xl">
              <div className="inline-flex items-center gap-2 text-xs font-bold uppercase tracking-widest text-[#E9C46A]">
                <Sparkles className="w-4 h-4" />
                <span>All Reveals Confirmed · Host Summary</span>
              </div>
              <h2 className="font-display text-2xl sm:text-3xl font-bold text-balance">
                Everyone has completed the reveal!
              </h2>
              <p className="text-sm text-zinc-200">
                All{' '}
                <strong className="text-white tabular-nums">
                  {totalParticipants}/{totalParticipants}
                </strong>{' '}
                participants have unwrapped and confirmed their match. Save the
                complete Secret Santa pairing summary below.
              </p>
              <div className="pt-1 flex flex-wrap gap-x-6 gap-y-1.5 text-xs text-zinc-300">
                <span>
                  Exchange Date:{' '}
                  <strong className="text-white tabular-nums">
                    {data.event.exchangeDate}
                  </strong>
                </span>
                <span>
                  Gift Budget:{' '}
                  <strong className="text-[#E9C46A] tabular-nums">
                    {formatBudgetRange(
                      data.event.finalMinBudget ?? data.event.suggestedMinBudget,
                      data.event.finalMaxBudget ?? data.event.suggestedMaxBudget,
                      data.event.currency
                    )}
                  </strong>
                </span>
              </div>
            </div>

            <div className="flex flex-col sm:flex-row lg:flex-col xl:flex-row items-stretch sm:items-center gap-2.5 shrink-0">
              <button
                type="button"
                onClick={handleDownloadSummaryPng}
                className="inline-flex items-center justify-center gap-2 min-h-[44px] px-5 py-2.5 text-sm font-bold text-[#10281E] bg-[#E9C46A] rounded-xl hover:bg-[#f3d68b] transition-colors whitespace-nowrap cursor-pointer"
              >
                <Download className="w-4 h-4" />
                <span>Save Summary Card (PNG)</span>
              </button>
              <button
                type="button"
                onClick={handleDownloadReport}
                className="inline-flex items-center justify-center gap-2 min-h-[44px] px-4 py-2.5 text-sm font-semibold text-white bg-white/10 border border-white/25 rounded-xl hover:bg-white/20 transition-colors whitespace-nowrap cursor-pointer"
              >
                <Download className="w-4 h-4" />
                <span>Download CSV</span>
              </button>
            </div>
          </div>

          {/* Complete Participants & Secret Pairings Recap */}
          <div className="bg-[#FAFAF8] text-zinc-900 rounded-xl border border-[#E9C46A]/60 overflow-hidden">
            <div className="px-4 sm:px-5 py-3 bg-[#10281E]/5 border-b border-zinc-200 flex items-center justify-between text-xs font-semibold text-zinc-600">
              <span>Complete Secret Santa Pairings</span>
              <span className="text-[#166534]">
                {totalParticipants} Pairs Confirmed
              </span>
            </div>
            <div className="divide-y divide-zinc-200">
              {data.assignments.map((a) => (
                <div
                  key={a.giverId}
                  className="px-4 sm:px-5 py-3 flex flex-wrap items-center justify-between gap-2 text-sm"
                >
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-semibold text-zinc-900">
                      {a.giverName}
                    </span>
                    <span className="text-zinc-400" aria-hidden="true">
                      →
                    </span>
                    <span className="font-bold text-[#1B4332]">
                      {a.recipientName}
                    </span>
                  </div>
                  <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#166534]">
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    <span>Confirmed</span>
                  </span>
                </div>
              ))}
            </div>
          </div>
        </motion.section>
      )}

      {/* KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-white border border-zinc-200 rounded-xl p-5">
          <p className="text-xs font-medium text-zinc-500">Participants</p>
          <p className="text-2xl font-bold text-zinc-900 mt-1 tabular-nums">
            {totalParticipants}
          </p>
          <p className="text-xs text-zinc-500 mt-0.5">Minimum 3 to draw</p>
        </div>

        <div className="bg-white border border-zinc-200 rounded-xl p-5">
          <p className="text-xs font-medium text-zinc-500">Gift Budget</p>
          <p className="text-xl font-bold text-zinc-900 mt-1 tabular-nums">
            {formatBudgetRange(
              data.event.finalMinBudget ?? data.event.suggestedMinBudget,
              data.event.finalMaxBudget ?? data.event.suggestedMaxBudget,
              data.event.currency
            )}
          </p>
          <p className="text-xs text-zinc-500 mt-0.5">Host-defined range</p>
        </div>

        <div
          className={`border rounded-xl p-5 ${
            allRevealsComplete
              ? 'bg-emerald-50 border-emerald-200'
              : 'bg-white border-zinc-200'
          }`}
        >
          <p className="text-xs font-medium text-zinc-500">Reveal Progress</p>
          <p className="text-2xl font-bold text-zinc-900 mt-1 tabular-nums">
            {data.event.status === 'DRAWN'
              ? `${revealedCount}/${totalParticipants}`
              : 'Not Drawn'}
          </p>
          <p className="text-xs text-zinc-600 mt-0.5 tabular-nums">
            {data.event.status === 'DRAWN'
              ? `${revealedCount} completed · ${pendingRevealCount} pending`
              : 'Waiting to draw'}
          </p>
        </div>
      </div>

      {/* Share Invite Link */}
      <div className="bg-white border border-zinc-200 rounded-xl p-5 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="space-y-1 min-w-0">
          <h2 className="text-sm font-semibold text-zinc-900">
            Invitation Link
          </h2>
          <p className="text-xs text-zinc-500 font-mono truncate">
            {inviteUrl}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={async () => {
              await navigator.clipboard.writeText(inviteUrl);
              setCopiedInvite(true);
              setTimeout(() => setCopiedInvite(false), 2000);
            }}
            className="inline-flex items-center gap-2 min-h-[40px] px-4 py-2 text-sm font-semibold text-zinc-900 bg-white border border-zinc-300 rounded-lg hover:bg-zinc-50 cursor-pointer"
          >
            {copiedInvite ? (
              <>
                <Check className="w-4 h-4 text-[#166534]" />
                <span>Copied</span>
              </>
            ) : (
              <>
                <Copy className="w-4 h-4" />
                <span>Copy Link</span>
              </>
            )}
          </button>
          <a
            href={`https://wa.me/?text=${whatsappText}`}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-2 min-h-[40px] px-4 py-2 text-sm font-semibold text-white bg-[#15803D] rounded-lg hover:bg-[#166534]"
          >
            <MessageCircle className="w-4 h-4" />
            <span>WhatsApp Share</span>
          </a>
        </div>
      </div>

      {/* Host Participation Prompt (Inline Status & Inline Reveal) */}
      <section className="bg-white border border-zinc-200 rounded-xl p-5 space-y-4">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="space-y-0.5">
            <h2 className="text-sm font-semibold text-zinc-900">
              Would you like to participate in this Secret Santa event?
            </h2>
            <p className="text-xs text-zinc-500">
              {data.event.status === 'OPEN'
                ? 'Choose Yes to join the gift draw yourself, or No to manage only.'
                : data.event.hostParticipates
                  ? 'You are participating in this draw.'
                  : 'You are managing this event without participating.'}
            </p>
          </div>

          {data.event.status === 'OPEN' && (
            <div
              className="inline-flex items-center gap-1 p-1 bg-zinc-100 rounded-lg shrink-0"
              role="group"
              aria-label="Would you like to participate in this Secret Santa event?"
            >
              <button
                type="button"
                disabled={updatingParticipation}
                onClick={() => handleToggleHostParticipation(true)}
                className={`min-h-[40px] px-5 py-2 text-sm font-semibold rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                  data.event.hostParticipates
                    ? 'bg-[#1B4332] text-white shadow-sm'
                    : 'text-zinc-700 hover:text-zinc-900'
                }`}
              >
                Yes
              </button>
              <button
                type="button"
                disabled={updatingParticipation}
                onClick={() => handleToggleHostParticipation(false)}
                className={`min-h-[40px] px-5 py-2 text-sm font-semibold rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                  !data.event.hostParticipates
                    ? 'bg-[#A31621] text-white shadow-sm'
                    : 'text-zinc-700 hover:text-zinc-900'
                }`}
              >
                No
              </button>
            </div>
          )}
        </div>

        {data.event.hostParticipates && (
          <div className="pt-4 border-t border-zinc-200 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <p className="text-xs font-medium text-[#166534] flex items-center gap-1.5">
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span>Participating as {data.event.hostName}</span>
              </p>

              {data.event.status === 'DRAWN' && hostAssignment && (
                <button
                  type="button"
                  onClick={() => setShowHostReveal((prev) => !prev)}
                  className="inline-flex items-center justify-center gap-2 min-h-[40px] px-4 py-2 text-xs sm:text-sm font-semibold text-white bg-[#A31621] rounded-lg hover:bg-[#85111A] cursor-pointer whitespace-nowrap shrink-0"
                >
                  {showHostReveal ? (
                    <>
                      <EyeOff className="w-4 h-4" />
                      <span>Hide My Secret Santa Reveal</span>
                    </>
                  ) : (
                    <>
                      <Gift className="w-4 h-4" />
                      <span>
                        {hostParticipant?.revealCompleted
                          ? 'View My Secret Santa Reveal'
                          : 'Open My Secret Santa Reveal'}
                      </span>
                    </>
                  )}
                </button>
              )}
            </div>

            {data.event.status === 'OPEN' && (
              <p className="text-xs text-zinc-600 bg-zinc-50 border border-zinc-200 rounded-lg px-3.5 py-2.5">
                You are included in the draw. Start the Secret Santa draw below
                when everyone has joined, then open your match right here.
              </p>
            )}

            {/* Inline Secret Santa Reveal Card (Post-Draw, right below on the same page) */}
            {data.event.status === 'DRAWN' &&
              showHostReveal &&
              hostParticipant &&
              hostAssignment && (
                <div className="pt-2">
                  <SecretSantaRevealCard
                    eventName={data.event.eventName}
                    eventType={data.event.eventType}
                    participantName={hostParticipant.fullName}
                    recipientName={hostAssignment.recipientName}
                    exchangeDate={data.event.exchangeDate}
                    minBudget={activeMin}
                    maxBudget={activeMax}
                    currency={data.event.currency}
                    revealCompleted={hostParticipant.revealCompleted}
                    revealCompletedAt={hostParticipant.revealCompletedAt}
                    onConfirmDone={handleHostRevealDone}
                  />
                </div>
              )}
          </div>
        )}
      </section>

      {/* Host-Only Gift Budget & Draw Control */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <section className="lg:col-span-7 bg-white border border-zinc-200 rounded-xl p-6 flex flex-col justify-between space-y-5">
          <div>
            <h2 className="text-base font-semibold text-zinc-900">
              Gift Budget
            </h2>
            <p className="text-xs text-zinc-500 mt-0.5">
              Only the host can set or update the minimum and maximum gift
              budget. Participants see this range as read-only.
            </p>
          </div>

          <div className="bg-zinc-50 border border-zinc-200 rounded-lg px-4 py-3 flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-medium text-zinc-600">
              Current Participant Display
            </span>
            <span className="text-sm font-bold text-zinc-900 tabular-nums">
              {formatBudgetRange(
                activeMin,
                activeMax,
                data.event.currency
              )}
            </span>
          </div>

          <form
            onSubmit={handleSaveFinalBudget}
            className="pt-2 space-y-4"
          >
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label
                  htmlFor="final-min"
                  className="block text-xs font-semibold text-zinc-700 mb-1.5"
                >
                  Minimum Budget ({data.event.currency})
                </label>
                <input
                  id="final-min"
                  type="number"
                  min={0}
                  step={1}
                  disabled={data.event.status === 'DRAWN'}
                  value={finalMin}
                  onChange={(e) => {
                    budgetDirtyRef.current = true;
                    setFinalMin(e.target.value);
                  }}
                  className="w-full min-h-[44px] px-3.5 py-2 text-sm font-mono tabular-nums bg-white border border-zinc-300 rounded-lg disabled:bg-zinc-100"
                />
              </div>
              <div>
                <label
                  htmlFor="final-max"
                  className="block text-xs font-semibold text-zinc-700 mb-1.5"
                >
                  Maximum Budget ({data.event.currency})
                </label>
                <input
                  id="final-max"
                  type="number"
                  min={0}
                  step={1}
                  disabled={data.event.status === 'DRAWN'}
                  value={finalMax}
                  onChange={(e) => {
                    budgetDirtyRef.current = true;
                    setFinalMax(e.target.value);
                  }}
                  className="w-full min-h-[44px] px-3.5 py-2 text-sm font-mono tabular-nums bg-white border border-zinc-300 rounded-lg disabled:bg-zinc-100"
                />
              </div>
            </div>

            {data.event.status === 'OPEN' ? (
              <div className="flex flex-wrap items-center justify-between gap-3">
                <button
                  type="submit"
                  disabled={savingBudget}
                  className="min-h-[44px] px-5 py-2.5 text-sm font-semibold text-white bg-[#1B4332] rounded-lg hover:bg-[#10281E] disabled:opacity-50 cursor-pointer"
                >
                  {savingBudget ? 'Saving...' : 'Save Gift Budget'}
                </button>
                <span className="text-xs text-zinc-500">
                  Changes sync automatically to all participants
                </span>
              </div>
            ) : (
              <p className="text-xs text-zinc-500">
                Budget locked after draw.
              </p>
            )}
          </form>
        </section>

        {/* Draw Control */}
        <section className="lg:col-span-5 bg-white border border-zinc-200 rounded-xl p-6 flex flex-col justify-between space-y-5">
          <div className="space-y-2.5">
            <h2 className="text-base font-semibold text-zinc-900">
              Secret Santa Draw
            </h2>
            {data.event.status === 'OPEN' ? (
              <p className="text-sm text-zinc-600 leading-relaxed">
                Start the draw once everyone has joined. Each person receives
                one secret recipient with no self-matches.
              </p>
            ) : (
              <div className="bg-emerald-50 border border-emerald-200 rounded-lg p-4 space-y-1.5">
                <p className="text-sm font-semibold text-[#166534] flex items-center gap-2">
                  <Lock className="w-4 h-4" />
                  <span>Draw Completed</span>
                </p>
                <p className="text-xs text-emerald-900">
                  {data.event.drawnAt
                    ? `Drawn on ${new Date(data.event.drawnAt).toLocaleString()}`
                    : 'Assignments locked'}
                </p>
              </div>
            )}
          </div>

          {data.event.status === 'OPEN' && (
            <div className="space-y-2.5">
              {totalParticipants < 3 && (
                <p className="text-xs font-medium text-[#A31621]">
                  Need {3 - totalParticipants} more participant
                  {3 - totalParticipants === 1 ? '' : 's'} (minimum 3).
                </p>
              )}
              <button
                type="button"
                disabled={!canDraw || runningDraw}
                onClick={() => setConfirmDrawOpen(true)}
                className="w-full inline-flex items-center justify-center gap-2 min-h-[44px] px-6 py-3 text-sm font-semibold text-white bg-[#A31621] rounded-lg hover:bg-[#85111A] disabled:opacity-45 disabled:cursor-not-allowed transition-colors cursor-pointer"
              >
                <Play className="w-4 h-4" />
                <span>Start Secret Santa Draw</span>
              </button>
            </div>
          )}
        </section>
      </div>

      {/* Participants Table */}
      <section className="bg-white border border-zinc-200 rounded-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-zinc-200 flex items-center justify-between">
          <h2 className="text-base font-semibold text-zinc-900">
            Participants ({totalParticipants})
          </h2>
        </div>

        {totalParticipants === 0 ? (
          <div className="p-8 text-center text-sm text-zinc-500">
            No participants yet. Share the invitation link above.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="border-b border-zinc-200 bg-zinc-50 text-xs text-zinc-600">
                  <th className="py-3 px-6 font-semibold">Name</th>
                  <th className="py-3 px-4 font-semibold">Role</th>
                  <th className="py-3 px-6 font-semibold text-right">
                    Reveal Status
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-200">
                {data.participants.map((p) => (
                  <tr key={p.participantId} className="hover:bg-zinc-50/70">
                    <td className="py-3 px-6 font-medium text-zinc-900">
                      {p.fullName}
                    </td>
                    <td className="py-3 px-4 text-zinc-600">
                      {p.isHost ? 'Host' : 'Participant'}
                    </td>
                    <td className="py-3 px-6 text-right">
                      {data.event.status === 'OPEN' ? (
                        <span className="text-zinc-500">Waiting for draw</span>
                      ) : p.revealCompleted ? (
                        <span className="font-semibold text-[#166534]">
                          Done
                        </span>
                      ) : (
                        <span className="text-amber-700 font-medium">
                          Pending
                        </span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Host-Only Assignment Mapping (compact, no duplicate Reveal Status) */}
      {data.event.status === 'DRAWN' && (
        <section className="bg-white border border-zinc-200 rounded-xl overflow-hidden">
          <div className="px-6 py-4 border-b border-zinc-200 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-semibold text-zinc-900">
                Secret Santa Pairings
              </h2>
              <span className="text-xs text-zinc-500">Visible to host only</span>
            </div>
            <button
              type="button"
              onClick={handleDownloadSummaryPng}
              className="inline-flex items-center gap-1.5 min-h-[36px] px-3.5 py-1.5 text-xs font-semibold text-[#10281E] bg-[#E9C46A]/35 border border-[#C59B27]/50 rounded-lg hover:bg-[#E9C46A]/55 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Save Summary Card (PNG)</span>
            </button>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="border-b border-zinc-200 bg-zinc-50 text-xs text-zinc-600">
                  <th className="py-3 px-6 font-semibold">Secret Santa</th>
                  <th className="py-3 px-6 font-semibold">Assigned Recipient</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-200">
                {data.assignments.map((a) => (
                  <tr key={a.giverId} className="hover:bg-zinc-50/70">
                    <td className="py-3 px-6 font-medium text-zinc-900">
                      {a.giverName}
                    </td>
                    <td className="py-3 px-6 font-semibold text-[#1B4332]">
                      {a.recipientName}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* Draw Confirmation Modal */}
      {confirmDrawOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="confirm-draw-title"
          className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4"
        >
          <div className="bg-white rounded-xl border border-zinc-200 max-w-md w-full p-6 space-y-5">
            <div className="space-y-2">
              <h3
                id="confirm-draw-title"
                className="font-display text-2xl font-bold text-zinc-900"
              >
                Start Secret Santa Draw?
              </h3>
              <p className="text-sm text-zinc-600 leading-relaxed">
                This will pair all{' '}
                <strong>{totalParticipants} participants</strong> and lock
                registration.
              </p>
            </div>
            <div className="flex items-center justify-end gap-3">
              <button
                type="button"
                disabled={runningDraw}
                onClick={() => setConfirmDrawOpen(false)}
                className="min-h-[40px] px-4 py-2 text-sm font-medium text-zinc-700 bg-white border border-zinc-300 rounded-lg hover:bg-zinc-50 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={runningDraw}
                onClick={handleStartDraw}
                className="min-h-[40px] px-5 py-2 text-sm font-semibold text-white bg-[#A31621] rounded-lg hover:bg-[#85111A] disabled:opacity-50 cursor-pointer"
              >
                {runningDraw ? 'Drawing...' : 'Confirm & Draw'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Delete Confirmation Modal */}
      {confirmDeleteOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="confirm-delete-title"
          className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4"
        >
          <div className="bg-white rounded-xl border border-zinc-200 max-w-md w-full p-6 space-y-5">
            <div className="flex items-start gap-3">
              <AlertTriangle className="w-6 h-6 text-[#A31621] shrink-0 mt-0.5" />
              <div className="space-y-1.5">
                <h3
                  id="confirm-delete-title"
                  className="font-display text-xl font-bold text-zinc-900"
                >
                  Delete {data.event.eventName}?
                </h3>
                <p className="text-sm text-zinc-600 leading-relaxed">
                  This permanently deletes the event and all participant data.
                </p>
              </div>
            </div>
            <div className="flex items-center justify-end gap-3">
              <button
                type="button"
                disabled={deleting}
                onClick={() => setConfirmDeleteOpen(false)}
                className="min-h-[40px] px-4 py-2 text-sm font-medium text-zinc-700 bg-white border border-zinc-300 rounded-lg hover:bg-zinc-50 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={deleting}
                onClick={handleDeleteEvent}
                className="min-h-[40px] px-5 py-2 text-sm font-semibold text-white bg-[#A31621] rounded-lg hover:bg-[#85111A] disabled:opacity-50 cursor-pointer"
              >
                {deleting ? 'Deleting...' : 'Delete Permanently'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
