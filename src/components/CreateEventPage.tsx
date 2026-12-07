import { useEffect, useState } from 'react';
import {
  Check,
  Copy,
  ExternalLink,
  MessageCircle,
  ShieldAlert,
} from 'lucide-react';
import {
  CreateEventResponse,
  SystemCapabilities,
  createEvent,
  seedHostDashboard,
} from '../lib/api';
import { navigate } from '../lib/router';
import {
  deriveDefaultEventName,
  formatBudgetRange,
} from '../shared/secretSantaCore';
import { EventType, HostSessionUser } from '../shared/types';
import { HostAuthPanel, SelectedAuthChoice } from './HostAuthPanel';

interface CreateEventPageProps {
  capabilities: SystemCapabilities | null;
  hostSession: HostSessionUser | null;
}

const EVENT_TYPES: EventType[] = [
  'Family',
  'Friends',
  'Office / Team',
  'Community / Club',
  'Other',
];

const CURRENCIES: Array<{ code: string; label: string }> = [
  { code: 'INR', label: 'INR (₹)' },
  { code: 'USD', label: 'USD ($)' },
  { code: 'EUR', label: 'EUR (€)' },
  { code: 'GBP', label: 'GBP (£)' },
  { code: 'CAD', label: 'CAD (CA$)' },
  { code: 'AUD', label: 'AUD (A$)' },
];

export function CreateEventPage({
  capabilities,
  hostSession,
}: CreateEventPageProps) {
  const [authChoice, setAuthChoice] = useState<SelectedAuthChoice>(
    hostSession
      ? hostSession.authMethod === 'google'
        ? 'google'
        : 'email_otp'
      : 'guest'
  );
  const [hostName, setHostName] = useState(hostSession?.name || '');

  useEffect(() => {
    if (hostSession?.name && !hostName.trim()) {
      setHostName(hostSession.name);
    }
  }, [hostSession, hostName]);

  const [eventType, setEventType] = useState<EventType>('Friends');
  const [description, setDescription] = useState('');
  const [exchangeDate, setExchangeDate] = useState('');
  const [currency, setCurrency] = useState('INR');
  const [suggestedMinBudget, setSuggestedMinBudget] = useState('500');
  const [suggestedMaxBudget, setSuggestedMaxBudget] = useState('1000');

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [created, setCreated] = useState<CreateEventResponse | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    const effectiveAuthMode =
      authChoice !== 'guest' && hostSession ? 'authenticated' : 'guest';

    if (authChoice !== 'guest' && !hostSession) {
      setError(
        'Please complete sign-in above or switch to "Continue as Guest".'
      );
      return;
    }

    const minVal = Number(suggestedMinBudget);
    const maxVal = Number(suggestedMaxBudget);
    if (
      Number.isNaN(minVal) ||
      Number.isNaN(maxVal) ||
      minVal < 0 ||
      maxVal < minVal
    ) {
      setError(
        'Suggested maximum budget must be greater than or equal to minimum.'
      );
      return;
    }

    setSubmitting(true);
    try {
      const derivedEventName = deriveDefaultEventName(hostName, eventType);
      const result = await createEvent({
        hostName: hostName.trim(),
        eventName: derivedEventName,
        eventType,
        description: description.trim(),
        exchangeDate,
        currency,
        suggestedMinBudget: minVal,
        suggestedMaxBudget: maxVal,
        hostParticipates: false,
        authMode: effectiveAuthMode,
      });
      if (!result?.event?.eventId || !result.invitePath || !result.hostManagePath) {
        throw new Error(
          'Event could not be created because the server returned an incomplete response. Please try again.'
        );
      }
      seedHostDashboard(result.event.eventId, {
        event: {
          ...result.event,
          hostEmail: effectiveAuthMode === 'authenticated' ? hostSession?.email || null : null,
          hostAuthMethod:
            effectiveAuthMode === 'authenticated'
              ? hostSession?.authMethod || 'google'
              : 'guest',
          hostParticipates: false,
          drawnAt: null,
        },
        participants: [],
        budgetSummary: {
          totalParticipants: 0,
          votedCount: 0,
          acceptCount: 0,
          suggestCount: 0,
          skipCount: 0,
          pendingCount: 0,
          suggestions: [],
        },
        assignments: [],
        recentLogs: [],
      });
      setCreated(result);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Could not create event.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  const copyText = async (label: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(label);
      setTimeout(() => setCopiedKey(null), 2000);
    } catch {
      setError('Copy failed—please copy the link manually.');
    }
  };

  if (created) {
    const origin = window.location.origin;
    const inviteUrl = `${origin}${created.invitePath}`;
    const hostUrl = `${origin}${created.hostManagePath}`;
    const formattedBudget = formatBudgetRange(
      created.event.suggestedMinBudget,
      created.event.suggestedMaxBudget,
      created.event.currency
    );

    const whatsappText = encodeURIComponent(
      `You are invited to "${created.event.eventName}" Secret Santa!\n\nExchange Date: ${created.event.exchangeDate}\nGift Budget: ${formattedBudget}\n\nJoin with your name only here:\n${inviteUrl}`
    );

    return (
      <div className="max-w-[780px] mx-auto px-4 sm:px-6 py-10 sm:py-12 space-y-6">
        <div className="space-y-1.5">
          <p className="text-sm font-medium text-[#166534]">
            Event Created · {created.event.eventId}
          </p>
          <h1 className="font-display text-3xl sm:text-4xl font-bold text-zinc-900 text-balance">
            {created.event.eventName} is ready
          </h1>
        </div>

        {/* Link 1: Participant Invitation Link */}
        <div className="bg-white border border-zinc-200 rounded-xl p-6 space-y-3">
          <div>
            <h2 className="text-base font-semibold text-zinc-900">
              1. Participant Invitation Link
            </h2>
            <p className="text-xs text-zinc-600 mt-0.5">
              Share this link with all participants so they can join the event.
            </p>
          </div>
          <div className="flex flex-col sm:flex-row gap-2">
            <input
              type="text"
              readOnly
              value={inviteUrl}
              aria-label="Participant Invitation Link"
              className="flex-1 min-h-[44px] px-3.5 py-2 text-xs sm:text-sm font-mono bg-zinc-50 border border-zinc-200 rounded-lg text-zinc-800"
            />
            <button
              type="button"
              onClick={() => copyText('invite', inviteUrl)}
              className="inline-flex items-center justify-center gap-2 min-h-[44px] px-4 py-2 text-sm font-semibold text-white bg-[#1B4332] rounded-lg hover:bg-[#10281E] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              {copiedKey === 'invite' ? (
                <>
                  <Check className="w-4 h-4" />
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
              className="inline-flex items-center justify-center gap-2 min-h-[44px] px-4 py-2 text-sm font-semibold text-white bg-[#15803D] rounded-lg hover:bg-[#166534] transition-colors whitespace-nowrap shrink-0"
            >
              <MessageCircle className="w-4 h-4" />
              <span>Share on WhatsApp</span>
            </a>
          </div>
        </div>

        {/* Link 2: Private Host Dashboard Link */}
        <div className="bg-white border border-[#A31621]/40 rounded-xl p-6 space-y-3.5">
          <div>
            <h2 className="text-base font-semibold text-[#A31621]">
              2. Private Host Dashboard Link
            </h2>
            <p className="text-xs text-zinc-600 mt-0.5">
              This link is only for the event host to manage the event.
            </p>
          </div>

          <div className="flex flex-col sm:flex-row gap-2">
            <input
              type="text"
              readOnly
              value={hostUrl}
              aria-label="Private Host Dashboard Link"
              className="flex-1 min-h-[44px] px-3.5 py-2 text-xs sm:text-sm font-mono bg-zinc-50 border border-zinc-200 rounded-lg text-zinc-800"
            />
            <button
              type="button"
              onClick={() => copyText('host', hostUrl)}
              className="inline-flex items-center justify-center gap-2 min-h-[44px] px-4 py-2 text-sm font-semibold text-zinc-900 bg-white border border-zinc-300 rounded-lg hover:bg-zinc-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              {copiedKey === 'host' ? (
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
            <button
              type="button"
              onClick={() => navigate(created.hostManagePath)}
              className="inline-flex items-center justify-center gap-2 min-h-[44px] px-5 py-2 text-sm font-semibold text-white bg-[#A31621] rounded-lg hover:bg-[#85111A] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <span>Open Host Dashboard</span>
              <ExternalLink className="w-4 h-4" />
            </button>
          </div>

          <div className="bg-amber-50 border border-amber-200 rounded-lg p-3.5 flex items-start gap-2.5 text-xs text-amber-950 leading-relaxed">
            <ShieldAlert className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
            <p>
              <strong>
                Important: Copy and save your private Host Dashboard link for
                future reference. You will need this link whenever you want to
                access and manage your Secret Santa event. Keep it confidential
                and do not share it with participants.
              </strong>
            </p>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-[780px] mx-auto px-4 sm:px-6 py-10 sm:py-12 space-y-6">
      <div className="space-y-1.5">
        <p className="text-sm font-medium text-[#A31621]">New Exchange</p>
        <h1 className="font-display text-3xl sm:text-4xl font-bold text-zinc-900 text-balance">
          Create a Secret Santa Event
        </h1>
        <p className="text-sm text-zinc-600">
          Set your exchange date and gift budget to get your invite link.
        </p>
      </div>

      <HostAuthPanel
        capabilities={capabilities}
        hostSession={hostSession}
        selectedChoice={authChoice}
        onSelectChoice={setAuthChoice}
        context="create"
      />

      <form
        onSubmit={handleSubmit}
        className="bg-white border border-zinc-200 rounded-xl p-6 sm:p-8 space-y-5"
      >
        <div className="space-y-5">
          <div>
            <label
              htmlFor="host-name"
              className="block text-xs font-semibold text-zinc-700 mb-1.5"
            >
              Host Name
            </label>
            <input
              id="host-name"
              type="text"
              required
              value={hostName}
              onChange={(e) => setHostName(e.target.value)}
              placeholder="e.g. Clara Vance"
              className="w-full min-h-[44px] px-3.5 py-2 text-sm bg-white border border-zinc-300 rounded-lg text-zinc-900 focus:outline-none focus:ring-2 focus:ring-[#A31621]/25 focus:border-[#A31621]"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
            <div>
              <label
                htmlFor="event-type"
                className="block text-xs font-semibold text-zinc-700 mb-1.5"
              >
                Event Type
              </label>
              <select
                id="event-type"
                value={eventType}
                onChange={(e) => setEventType(e.target.value as EventType)}
                className="w-full min-h-[44px] px-3.5 py-2 text-sm bg-white border border-zinc-300 rounded-lg text-zinc-900 focus:outline-none focus:ring-2 focus:ring-[#A31621]/25 focus:border-[#A31621]"
              >
                {EVENT_TYPES.map((type) => (
                  <option key={type} value={type}>
                    {type}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="exchange-date"
                className="block text-xs font-semibold text-zinc-700 mb-1.5"
              >
                Gift Exchange Date
              </label>
              <input
                id="exchange-date"
                type="date"
                required
                value={exchangeDate}
                onChange={(e) => setExchangeDate(e.target.value)}
                className="w-full min-h-[44px] px-3.5 py-2 text-sm bg-white border border-zinc-300 rounded-lg text-zinc-900 focus:outline-none focus:ring-2 focus:ring-[#A31621]/25 focus:border-[#A31621]"
              />
            </div>
          </div>
        </div>

        <div>
          <label
            htmlFor="event-description"
            className="block text-xs font-semibold text-zinc-700 mb-1.5"
          >
            Notes (Optional)
          </label>
          <textarea
            id="event-description"
            rows={2}
            maxLength={500}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Gift ideas, meetup location, or wrapping notes..."
            className="w-full px-3.5 py-2.5 text-sm bg-white border border-zinc-300 rounded-lg text-zinc-900 focus:outline-none focus:ring-2 focus:ring-[#A31621]/25 focus:border-[#A31621]"
          />
        </div>

        <div className="space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-5">
            <div>
              <label
                htmlFor="currency-select"
                className="block text-xs font-semibold text-zinc-700 mb-1.5"
              >
                Currency
              </label>
              <select
                id="currency-select"
                value={currency}
                onChange={(e) => setCurrency(e.target.value)}
                className="w-full min-h-[44px] px-3.5 py-2 text-sm bg-white border border-zinc-300 rounded-lg text-zinc-900 focus:outline-none focus:ring-2 focus:ring-[#A31621]/25 focus:border-[#A31621]"
              >
                {CURRENCIES.map((c) => (
                  <option key={c.code} value={c.code}>
                    {c.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="min-budget"
                className="block text-xs font-semibold text-zinc-700 mb-1.5"
              >
                Gift Budget Min ({currency})
              </label>
              <input
                id="min-budget"
                type="number"
                min={0}
                step={1}
                required
                value={suggestedMinBudget}
                onChange={(e) => setSuggestedMinBudget(e.target.value)}
                className="w-full min-h-[44px] px-3.5 py-2 text-sm font-mono tabular-nums bg-white border border-zinc-300 rounded-lg text-zinc-900 focus:outline-none focus:ring-2 focus:ring-[#A31621]/25 focus:border-[#A31621]"
              />
            </div>

            <div>
              <label
                htmlFor="max-budget"
                className="block text-xs font-semibold text-zinc-700 mb-1.5"
              >
                Gift Budget Max ({currency})
              </label>
              <input
                id="max-budget"
                type="number"
                min={0}
                step={1}
                required
                value={suggestedMaxBudget}
                onChange={(e) => setSuggestedMaxBudget(e.target.value)}
                className="w-full min-h-[44px] px-3.5 py-2 text-sm font-mono tabular-nums bg-white border border-zinc-300 rounded-lg text-zinc-900 focus:outline-none focus:ring-2 focus:ring-[#A31621]/25 focus:border-[#A31621]"
              />
            </div>
          </div>

          <p className="text-xs font-medium text-zinc-700 bg-zinc-50 border border-zinc-200 rounded-lg px-3.5 py-2.5 tabular-nums">
            Gift Budget:{' '}
            <strong className="text-zinc-900">
              {formatBudgetRange(
                Number.isFinite(Number(suggestedMinBudget)) && suggestedMinBudget !== ''
                  ? Number(suggestedMinBudget)
                  : null,
                Number.isFinite(Number(suggestedMaxBudget)) && suggestedMaxBudget !== ''
                  ? Number(suggestedMaxBudget)
                  : null,
                currency
              )}
            </strong>
          </p>
        </div>

        {error && (
          <p className="text-sm font-medium text-[#A31621]" role="alert">
            {error}
          </p>
        )}

        <div className="flex items-center justify-end gap-3 pt-2">
          <button
            type="button"
            onClick={() => navigate('/')}
            className="min-h-[44px] px-5 py-2.5 text-sm font-medium text-zinc-700 bg-white border border-zinc-300 rounded-lg hover:bg-zinc-50 transition-colors cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={submitting}
            className="min-h-[44px] px-6 py-2.5 text-sm font-semibold text-white bg-[#A31621] rounded-lg hover:bg-[#85111A] disabled:opacity-50 transition-colors cursor-pointer"
          >
            {submitting ? 'Creating...' : 'Create Event'}
          </button>
        </div>
      </form>
    </div>
  );
}
