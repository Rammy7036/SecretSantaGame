import { useEffect, useState } from 'react';
import { ArrowRight, KeyRound } from 'lucide-react';
import { SystemCapabilities, fetchMyHostEvents } from '../lib/api';
import { navigate } from '../lib/router';
import { HostSessionUser, PublicEventSummary } from '../shared/types';
import { HostAuthPanel, SelectedAuthChoice } from './HostAuthPanel';

interface HostEventsPageProps {
  capabilities: SystemCapabilities | null;
  hostSession: HostSessionUser | null;
}

export function HostEventsPage({
  capabilities,
  hostSession,
}: HostEventsPageProps) {
  const [authChoice, setAuthChoice] = useState<SelectedAuthChoice>('guest');
  const [events, setEvents] = useState<
    Array<
      PublicEventSummary & {
        hostParticipates: boolean;
        hostAuthMethod: string;
        drawnAt: string | null;
      }
    >
  >([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [guestLinkInput, setGuestLinkInput] = useState('');
  const [guestLinkError, setGuestLinkError] = useState<string | null>(null);

  useEffect(() => {
    if (!hostSession) {
      setEvents([]);
      return;
    }
    let active = true;
    setLoading(true);
    setError(null);
    fetchMyHostEvents()
      .then((res) => {
        if (active) setEvents(res.events);
      })
      .catch((err) => {
        if (active) {
          setError(
            err instanceof Error ? err.message : 'Unable to load your events.'
          );
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [hostSession]);

  const handleOpenGuestLink = (e: React.FormEvent) => {
    e.preventDefault();
    const raw = guestLinkInput.trim();
    if (!raw) {
      setGuestLinkError('Paste your private Host Management Link.');
      return;
    }

    try {
      const path =
        raw.startsWith('http://') || raw.startsWith('https://')
          ? new URL(raw).pathname
          : raw;
      if (/^\/host\/[^/]+\/[^/]+/.test(path)) {
        setGuestLinkError(null);
        navigate(path);
        return;
      }
    } catch {
      // fall through
    }
    setGuestLinkError('Enter a valid Host Management Link.');
  };

  return (
    <div className="max-w-[880px] mx-auto px-4 sm:px-6 py-10 sm:py-12 space-y-6">
      <div className="space-y-1.5">
        <p className="text-sm font-medium text-[#A31621]">Host Portal</p>
        <h1 className="font-display text-3xl sm:text-4xl font-bold text-zinc-900">
          My Hosted Events
        </h1>
        <p className="text-sm text-zinc-600">
          Sign in to manage your events or open a saved Guest Host link.
        </p>
      </div>

      {!hostSession && (
        <HostAuthPanel
          capabilities={capabilities}
          hostSession={hostSession}
          selectedChoice={authChoice}
          onSelectChoice={setAuthChoice}
          context="manage"
        />
      )}

      {hostSession && (
        <section className="space-y-4">
          <div className="flex items-center justify-between gap-3">
            <h2 className="text-base font-semibold text-zinc-900">
              {hostSession.email}
            </h2>
            <button
              type="button"
              onClick={() => navigate('/create')}
              className="min-h-[40px] px-4 py-2 text-sm font-semibold text-white bg-[#A31621] rounded-lg hover:bg-[#85111A] whitespace-nowrap cursor-pointer"
            >
              Create Event
            </button>
          </div>

          {loading ? (
            <div className="bg-white border border-zinc-200 rounded-xl p-6 animate-pulse space-y-3">
              <div className="h-5 w-48 bg-zinc-200 rounded" />
              <div className="h-12 w-full bg-zinc-100 rounded" />
            </div>
          ) : error ? (
            <p className="text-sm text-[#A31621]">{error}</p>
          ) : events.length === 0 ? (
            <div className="bg-white border border-zinc-200 rounded-xl p-8 text-center space-y-3">
              <p className="text-sm text-zinc-600">
                No Secret Santa events yet.
              </p>
              <button
                type="button"
                onClick={() => navigate('/create')}
                className="min-h-[40px] px-5 py-2 text-sm font-semibold text-white bg-[#A31621] rounded-lg cursor-pointer"
              >
                Create Your First Event
              </button>
            </div>
          ) : (
            <div className="space-y-3">
              {events.map((ev) => (
                <div
                  key={ev.eventId}
                  className="bg-white border border-zinc-200 rounded-xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                >
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2 text-xs text-zinc-500">
                      <span className="font-mono">{ev.eventId}</span>
                      <span aria-hidden="true">·</span>
                      <span>
                        {ev.status === 'DRAWN' ? 'Drawn' : 'Open'}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="tabular-nums">
                        {ev.participantCount} joined
                      </span>
                    </div>
                    <p className="text-lg font-semibold text-zinc-900">
                      {ev.eventName}
                    </p>
                    <p className="text-xs text-zinc-500">
                      Exchange Date: {ev.exchangeDate}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      navigate(`/host/${encodeURIComponent(ev.eventId)}`)
                    }
                    className="inline-flex items-center justify-center gap-2 min-h-[44px] px-5 py-2 text-sm font-semibold text-white bg-[#1B4332] rounded-lg hover:bg-[#10281E] whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <span>Open Dashboard</span>
                    <ArrowRight className="w-4 h-4" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {/* Guest Host Link Opener */}
      <form
        onSubmit={handleOpenGuestLink}
        className="bg-white border border-zinc-200 rounded-xl p-5 space-y-3"
      >
        <div className="flex items-center gap-2 text-sm font-semibold text-zinc-900">
          <KeyRound className="w-4 h-4 text-[#A31621]" />
          <span>Open Guest Host Link</span>
        </div>
        <div className="flex flex-col sm:flex-row gap-2">
          <input
            type="text"
            value={guestLinkInput}
            onChange={(e) => {
              setGuestLinkInput(e.target.value);
              if (guestLinkError) setGuestLinkError(null);
            }}
            placeholder="Paste your saved host management link"
            className="flex-1 min-h-[44px] px-3.5 py-2 text-sm font-mono bg-white border border-zinc-300 rounded-lg"
          />
          <button
            type="submit"
            className="min-h-[44px] px-5 py-2 text-sm font-semibold text-zinc-900 bg-zinc-100 border border-zinc-300 rounded-lg hover:bg-zinc-200 whitespace-nowrap shrink-0 cursor-pointer"
          >
            Open Dashboard
          </button>
        </div>
        {guestLinkError && (
          <p className="text-xs font-medium text-[#A31621]" role="alert">
            {guestLinkError}
          </p>
        )}
      </form>
    </div>
  );
}
