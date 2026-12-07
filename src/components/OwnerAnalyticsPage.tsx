import { useCallback, useEffect, useState } from 'react';
import { Check, Copy, Lock, RefreshCw, ShieldCheck } from 'lucide-react';
import {
  OwnerGasConfigResponse,
  SystemCapabilities,
  fetchOwnerAnalytics,
  fetchOwnerGasConfig,
  loginOwnerAnalytics,
  saveOwnerGasConfig,
  setupOwnerPassphrase,
} from '../lib/api';
import { OwnerAnalyticsOverview } from '../shared/types';
import { navigate } from '../lib/router';

interface OwnerAnalyticsPageProps {
  capabilities: SystemCapabilities | null;
  onCapabilitiesRefresh: () => void;
}

export function OwnerAnalyticsPage({
  capabilities,
  onCapabilitiesRefresh,
}: OwnerAnalyticsPageProps) {
  // Kept strictly in React memory
  const [ownerToken, setOwnerToken] = useState<string | null>(null);
  const [passphrase, setPassphrase] = useState('');
  const [confirmPassphrase, setConfirmPassphrase] = useState('');
  const [authLoading, setAuthLoading] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  const [periodView, setPeriodView] = useState<'daily' | 'monthly'>('daily');
  const [overview, setOverview] = useState<OwnerAnalyticsOverview | null>(null);
  const [loadingData, setLoadingData] = useState(false);

  const [gasConfig, setGasConfig] = useState<OwnerGasConfigResponse | null>(null);
  const [gasUrlInput, setGasUrlInput] = useState('');
  const [gasSaving, setGasSaving] = useState(false);
  const [gasStatusMsg, setGasStatusMsg] = useState<string | null>(null);
  const [gasErrorMsg, setGasErrorMsg] = useState<string | null>(null);
  const [copiedItem, setCopiedItem] = useState<string | null>(null);

  const loadAnalytics = useCallback(async (token: string) => {
    setLoadingData(true);
    try {
      const [res, gasRes] = await Promise.all([
        fetchOwnerAnalytics(token),
        fetchOwnerGasConfig(token),
      ]);
      setOverview(res);
      setGasConfig(gasRes);
      setGasUrlInput(gasRes.gasUrl || '');
    } catch (err) {
      setAuthError(
        err instanceof Error ? err.message : 'Unable to fetch analytics.'
      );
      setOwnerToken(null);
    } finally {
      setLoadingData(false);
    }
  }, []);

  useEffect(() => {
    if (ownerToken) {
      loadAnalytics(ownerToken);
    }
  }, [ownerToken, loadAnalytics]);

  const handleAuthSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);

    const needsSetup = Boolean(capabilities?.ownerSetupRequired);
    if (needsSetup) {
      if (passphrase.length < 8) {
        setAuthError('Owner passphrase must be at least 8 characters.');
        return;
      }
      if (passphrase !== confirmPassphrase) {
        setAuthError('Passphrases do not match.');
        return;
      }
    }

    setAuthLoading(true);
    try {
      const res = needsSetup
        ? await setupOwnerPassphrase(passphrase)
        : await loginOwnerAnalytics(passphrase);
      setOwnerToken(res.ownerToken);
      setPassphrase('');
      setConfirmPassphrase('');
      if (needsSetup) {
        onCapabilitiesRefresh();
      }
    } catch (err) {
      setAuthError(
        err instanceof Error ? err.message : 'Authentication failed.'
      );
    } finally {
      setAuthLoading(false);
    }
  };

  const handleSaveGasUrl = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!ownerToken) return;
    setGasSaving(true);
    setGasErrorMsg(null);
    setGasStatusMsg(null);
    try {
      const res = await saveOwnerGasConfig(ownerToken, gasUrlInput.trim());
      onCapabilitiesRefresh();
      await loadAnalytics(ownerToken);
      setGasStatusMsg(
        res.connected
          ? 'Connected to your central Google Spreadsheet and MailApp OTP service.'
          : 'Disconnected Google Apps Script bridge. Using built-in server storage.'
      );
    } catch (err) {
      setGasErrorMsg(
        err instanceof Error
          ? err.message
          : 'Could not verify the Google Apps Script Web App URL.'
      );
    } finally {
      setGasSaving(false);
    }
  };

  const copyToClipboard = async (key: string, text: string) => {
    await navigator.clipboard.writeText(text);
    setCopiedItem(key);
    setTimeout(() => setCopiedItem(null), 2000);
  };

  if (!ownerToken) {
    const needsSetup = Boolean(capabilities?.ownerSetupRequired);

    return (
      <div className="max-w-[540px] mx-auto px-4 sm:px-6 py-12 space-y-6">
        <div className="bg-white border border-zinc-200 rounded-xl p-6 sm:p-8 space-y-5">
          <div className="space-y-1.5">
            <div className="flex items-center gap-2 text-xs font-semibold text-[#A31621]">
              <Lock className="w-4 h-4" />
              <span>Owner-Only Dashboard</span>
            </div>
            <h1 className="font-display text-2xl sm:text-3xl font-bold text-zinc-900">
              {needsSetup
                ? 'Claim Owner Analytics Access'
                : 'Owner Analytics Sign-In'}
            </h1>
            <p className="text-sm text-zinc-600 leading-relaxed">
              {needsSetup
                ? 'No owner passphrase is set in environment variables yet. Set a one-time owner passphrase (minimum 8 characters) to lock this dashboard.'
                : 'Enter the owner analytics passphrase to view aggregate platform metrics. Private event names, emails, and pairings are never exposed here.'}
            </p>
          </div>

          <form onSubmit={handleAuthSubmit} className="space-y-4">
            <div>
              <label
                htmlFor="owner-passphrase"
                className="block text-xs font-semibold text-zinc-700 mb-1.5"
              >
                Owner Passphrase
              </label>
              <input
                id="owner-passphrase"
                type="password"
                required
                value={passphrase}
                onChange={(e) => setPassphrase(e.target.value)}
                placeholder="Enter passphrase"
                className="w-full min-h-[44px] px-3.5 py-2 text-sm bg-white border border-zinc-300 rounded-lg"
              />
            </div>

            {needsSetup && (
              <div>
                <label
                  htmlFor="owner-passphrase-confirm"
                  className="block text-xs font-semibold text-zinc-700 mb-1.5"
                >
                  Confirm Passphrase
                </label>
                <input
                  id="owner-passphrase-confirm"
                  type="password"
                  required
                  value={confirmPassphrase}
                  onChange={(e) => setConfirmPassphrase(e.target.value)}
                  placeholder="Re-enter passphrase"
                  className="w-full min-h-[44px] px-3.5 py-2 text-sm bg-white border border-zinc-300 rounded-lg"
                />
              </div>
            )}

            {authError && (
              <p className="text-xs font-medium text-[#A31621]" role="alert">
                {authError}
              </p>
            )}

            <button
              type="submit"
              disabled={authLoading}
              className="w-full min-h-[44px] px-5 py-2.5 text-sm font-semibold text-white bg-[#1B4332] rounded-lg hover:bg-[#10281E] disabled:opacity-50 cursor-pointer"
            >
              {authLoading
                ? 'Verifying...'
                : needsSetup
                  ? 'Set Owner Passphrase & Open'
                  : 'Unlock Analytics'}
            </button>
          </form>
        </div>
      </div>
    );
  }

  const rows =
    periodView === 'daily'
      ? overview?.daily.map((d) => ({
          period: d.date,
          visitors: d.visitors,
          uniqueVisitors: d.uniqueVisitors,
          eventsCreated: d.eventsCreated,
          participantsJoined: d.participantsJoined,
          drawsCompleted: d.drawsCompleted,
        })) ?? []
      : overview?.monthly.map((m) => ({
          period: m.month,
          visitors: m.visitors,
          uniqueVisitors: m.uniqueVisitors,
          eventsCreated: m.eventsCreated,
          participantsJoined: m.participantsJoined,
          drawsCompleted: m.drawsCompleted,
        })) ?? [];

  return (
    <div className="max-w-[1100px] mx-auto px-4 sm:px-6 py-10 space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-zinc-200 pb-6">
        <div className="space-y-1">
          <p className="text-xs font-semibold text-[#166534] flex items-center gap-1.5">
            <ShieldCheck className="w-4 h-4" />
            <span>Aggregate Telemetry Only · Zero Private Event Data</span>
          </p>
          <h1 className="font-display text-3xl sm:text-4xl font-bold text-zinc-900">
            Owner Analytics &amp; Google Sheets Bridge
          </h1>
        </div>

        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => loadAnalytics(ownerToken)}
            className="inline-flex items-center gap-1.5 min-h-[40px] px-3.5 py-2 text-xs font-medium text-zinc-700 bg-white border border-zinc-300 rounded-lg hover:bg-zinc-50 cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>Refresh</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setOwnerToken(null);
              setOverview(null);
            }}
            className="min-h-[40px] px-3.5 py-2 text-xs font-medium text-zinc-700 bg-zinc-100 rounded-lg hover:bg-zinc-200 cursor-pointer"
          >
            Lock Dashboard
          </button>
        </div>
      </div>

      {loadingData && !overview ? (
        <div className="h-48 bg-zinc-100 rounded-xl animate-pulse" />
      ) : overview ? (
        <>
          <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-4">
            <div className="bg-white border border-zinc-200 rounded-xl p-4">
              <p className="text-xs text-zinc-500">Total Visits</p>
              <p className="text-2xl font-bold text-zinc-900 mt-1 tabular-nums">
                {overview.totals.visitors}
              </p>
            </div>
            <div className="bg-white border border-zinc-200 rounded-xl p-4">
              <p className="text-xs text-zinc-500">Unique Visitors</p>
              <p className="text-2xl font-bold text-zinc-900 mt-1 tabular-nums">
                {overview.totals.uniqueVisitors}
              </p>
            </div>
            <div className="bg-white border border-zinc-200 rounded-xl p-4">
              <p className="text-xs text-zinc-500">Events Created</p>
              <p className="text-2xl font-bold text-zinc-900 mt-1 tabular-nums">
                {overview.totals.eventsCreated}
              </p>
            </div>
            <div className="bg-white border border-zinc-200 rounded-xl p-4">
              <p className="text-xs text-zinc-500">Active Events</p>
              <p className="text-2xl font-bold text-zinc-900 mt-1 tabular-nums">
                {overview.totals.activeEvents}
              </p>
            </div>
            <div className="bg-white border border-zinc-200 rounded-xl p-4">
              <p className="text-xs text-zinc-500">Participants Joined</p>
              <p className="text-2xl font-bold text-zinc-900 mt-1 tabular-nums">
                {overview.totals.participantsJoined}
              </p>
            </div>
            <div className="bg-white border border-zinc-200 rounded-xl p-4">
              <p className="text-xs text-zinc-500">Draws Completed</p>
              <p className="text-2xl font-bold text-zinc-900 mt-1 tabular-nums">
                {overview.totals.completedDraws}
              </p>
            </div>
          </div>

          <section className="bg-white border border-zinc-200 rounded-xl overflow-hidden">
            <div className="px-6 py-4 border-b border-zinc-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <h2 className="text-base font-semibold text-zinc-900">
                Activity Breakdown
              </h2>
              <div className="inline-flex items-center gap-1 p-1 bg-zinc-100 rounded-lg self-start">
                <button
                  type="button"
                  onClick={() => setPeriodView('daily')}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                    periodView === 'daily'
                      ? 'bg-white text-zinc-900 shadow-sm'
                      : 'text-zinc-600 hover:text-zinc-900'
                  }`}
                >
                  Daily
                </button>
                <button
                  type="button"
                  onClick={() => setPeriodView('monthly')}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                    periodView === 'monthly'
                      ? 'bg-white text-zinc-900 shadow-sm'
                      : 'text-zinc-600 hover:text-zinc-900'
                  }`}
                >
                  Monthly
                </button>
              </div>
            </div>

            {rows.length === 0 ? (
              <div className="p-8 text-center text-sm text-zinc-500">
                No activity recorded yet.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-sm">
                  <thead>
                    <tr className="border-b border-zinc-200 bg-zinc-50 text-xs text-zinc-600">
                      <th className="py-3 px-6 font-semibold">Period</th>
                      <th className="py-3 px-4 font-semibold text-right">
                        Visitors
                      </th>
                      <th className="py-3 px-4 font-semibold text-right">
                        Unique Visitors
                      </th>
                      <th className="py-3 px-4 font-semibold text-right">
                        Events Created
                      </th>
                      <th className="py-3 px-4 font-semibold text-right">
                        Participants Joined
                      </th>
                      <th className="py-3 px-6 font-semibold text-right">
                        Draws Completed
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-zinc-200 font-mono text-xs tabular-nums">
                    {rows.map((r) => (
                      <tr key={r.period} className="hover:bg-zinc-50">
                        <td className="py-3 px-6 font-medium text-zinc-900">
                          {r.period}
                        </td>
                        <td className="py-3 px-4 text-right text-zinc-700">
                          {r.visitors}
                        </td>
                        <td className="py-3 px-4 text-right text-zinc-700">
                          {r.uniqueVisitors}
                        </td>
                        <td className="py-3 px-4 text-right text-zinc-700">
                          {r.eventsCreated}
                        </td>
                        <td className="py-3 px-4 text-right text-zinc-700">
                          {r.participantsJoined}
                        </td>
                        <td className="py-3 px-6 text-right text-zinc-700">
                          {r.drawsCompleted}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          {/* One-Click Central Google Sheet + MailApp OTP Connection */}
          {gasConfig && (
            <section className="bg-white border border-zinc-200 rounded-xl p-6 space-y-5">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div>
                  <h2 className="text-lg font-semibold text-zinc-900">
                    Central Google Spreadsheet &amp; MailApp OTP Connection
                  </h2>
                  <p className="text-sm text-zinc-600">
                    Status:{' '}
                    <strong
                      className={
                        gasConfig.connected
                          ? 'text-[#166534]'
                          : 'text-zinc-900'
                      }
                    >
                      {gasConfig.connected
                        ? 'Connected to Google Sheets & MailApp'
                        : 'Using Built-In Server Database'}
                    </strong>
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => navigate('/guide')}
                  className="text-xs font-medium text-[#1B4332] hover:underline whitespace-nowrap cursor-pointer"
                >
                  View Setup Instructions
                </button>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 bg-zinc-50 border border-zinc-200 rounded-lg p-4">
                <div className="space-y-1.5">
                  <p className="text-xs font-semibold text-zinc-700">
                    Auto-Generated Shared Secret (for Apps Script Properties)
                  </p>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      readOnly
                      value={gasConfig.sharedSecret}
                      aria-label="Auto-generated GAS Shared Secret"
                      className="flex-1 min-h-[40px] px-3 py-1.5 text-xs font-mono bg-white border border-zinc-300 rounded-lg"
                    />
                    <button
                      type="button"
                      onClick={() =>
                        copyToClipboard('secret', gasConfig.sharedSecret)
                      }
                      className="inline-flex items-center gap-1.5 min-h-[40px] px-3.5 py-1.5 text-xs font-semibold text-zinc-900 bg-white border border-zinc-300 rounded-lg hover:bg-zinc-100 cursor-pointer"
                    >
                      {copiedItem === 'secret' ? (
                        <>
                          <Check className="w-3.5 h-3.5 text-[#166534]" />
                          <span>Copied</span>
                        </>
                      ) : (
                        <>
                          <Copy className="w-3.5 h-3.5" />
                          <span>Copy Secret</span>
                        </>
                      )}
                    </button>
                  </div>
                </div>

                <div className="space-y-1.5">
                  <p className="text-xs font-semibold text-zinc-700">
                    Complete Google Apps Script Code (Ready to Paste)
                  </p>
                  <button
                    type="button"
                    onClick={() =>
                      copyToClipboard('code', gasConfig.appsScriptSource)
                    }
                    className="w-full inline-flex items-center justify-center gap-2 min-h-[40px] px-4 py-1.5 text-xs font-semibold text-zinc-900 bg-white border border-zinc-300 rounded-lg hover:bg-zinc-100 cursor-pointer"
                  >
                    {copiedItem === 'code' ? (
                      <>
                        <Check className="w-3.5 h-3.5 text-[#166534]" />
                        <span>Copied Complete Code.gs</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-3.5 h-3.5" />
                        <span>Copy Apps Script Code.gs</span>
                      </>
                    )}
                  </button>
                </div>
              </div>

              <form onSubmit={handleSaveGasUrl} className="space-y-3">
                <label
                  htmlFor="gas-webapp-url"
                  className="block text-xs font-semibold text-zinc-700"
                >
                  Apps Script Web App URL (https://script.google.com/macros/s/.../exec)
                </label>
                <div className="flex flex-col sm:flex-row gap-2">
                  <input
                    id="gas-webapp-url"
                    type="url"
                    value={gasUrlInput}
                    onChange={(e) => setGasUrlInput(e.target.value)}
                    placeholder="https://script.google.com/macros/s/.../exec"
                    className="flex-1 min-h-[44px] px-3.5 py-2 text-sm font-mono bg-white border border-zinc-300 rounded-lg"
                  />
                  <button
                    type="submit"
                    disabled={gasSaving}
                    className="min-h-[44px] px-5 py-2 text-sm font-semibold text-white bg-[#1B4332] rounded-lg hover:bg-[#10281E] disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    {gasSaving ? 'Testing Connection...' : 'Verify & Connect'}
                  </button>
                </div>
                {gasStatusMsg && (
                  <p className="text-xs font-medium text-[#166534]" role="status">
                    {gasStatusMsg}
                  </p>
                )}
                {gasErrorMsg && (
                  <p className="text-xs font-medium text-[#A31621]" role="alert">
                    {gasErrorMsg}
                  </p>
                )}
              </form>
            </section>
          )}
        </>
      ) : null}
    </div>
  );
}
