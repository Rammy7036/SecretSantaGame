import { CheckCircle2, Clock } from 'lucide-react';
import { SystemCapabilities } from '../lib/api';

interface BackendGuidePageProps {
  capabilities: SystemCapabilities | null;
}

export function BackendGuidePage({ capabilities }: BackendGuidePageProps) {
  return (
    <div className="max-w-[900px] mx-auto px-4 sm:px-6 py-10 sm:py-12 space-y-8">
      <div className="space-y-2">
        <p className="text-sm font-medium text-[#A31621]">
          Architecture &amp; Free-Tier Setup
        </p>
        <h1 className="font-display text-3xl sm:text-4xl font-bold text-zinc-900">
          Google Sheets, Apps Script &amp; Hosting Status
        </h1>
        <p className="text-sm sm:text-base text-zinc-600 leading-relaxed">
          Everything runs on free-tier quotas (₹0 target) with zero paid email
          providers or database subscriptions.
        </p>
      </div>

      <section className="bg-white border border-zinc-200 rounded-xl p-6 space-y-4">
        <h2 className="text-lg font-semibold text-zinc-900">
          Live Integration Checklist
        </h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm">
          <div className="border border-zinc-200 rounded-lg p-4 flex items-start gap-3">
            <CheckCircle2 className="w-5 h-5 text-[#166534] shrink-0 mt-0.5" />
            <div>
              <p className="text-xs text-zinc-500">Google Sign-In</p>
              <p className="font-semibold text-zinc-900 mt-0.5">
                {capabilities?.firebaseAuthEnabled
                  ? 'Active (Firebase Google Authentication)'
                  : 'Pending Configuration'}
              </p>
            </div>
          </div>

          <div className="border border-zinc-200 rounded-lg p-4 flex items-start gap-3">
            <CheckCircle2 className="w-5 h-5 text-[#166534] shrink-0 mt-0.5" />
            <div>
              <p className="text-xs text-zinc-500">
                Core Engine &amp; Auto-Secrets
              </p>
              <p className="font-semibold text-zinc-900 mt-0.5">
                Active (SESSION_SECRET &amp; GAS_SHARED_SECRET auto-generated)
              </p>
            </div>
          </div>

          <div className="border border-zinc-200 rounded-lg p-4 flex items-start gap-3">
            {capabilities?.gasConfigured ? (
              <CheckCircle2 className="w-5 h-5 text-[#166534] shrink-0 mt-0.5" />
            ) : (
              <Clock className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
            )}
            <div>
              <p className="text-xs text-zinc-500">Central Google Sheet</p>
              <p className="font-semibold text-zinc-900 mt-0.5">
                {capabilities?.gasConfigured
                  ? 'Connected (Google Apps Script)'
                  : 'Using built-in 7-tab store until Web App URL is linked'}
              </p>
            </div>
          </div>

          <div className="border border-zinc-200 rounded-lg p-4 flex items-start gap-3">
            {capabilities?.emailOtpConfigured ? (
              <CheckCircle2 className="w-5 h-5 text-[#166534] shrink-0 mt-0.5" />
            ) : (
              <Clock className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
            )}
            <div>
              <p className="text-xs text-zinc-500">
                Email OTP (Apps Script MailApp)
              </p>
              <p className="font-semibold text-zinc-900 mt-0.5">
                {capabilities?.emailOtpConfigured
                  ? 'Active (~100 free emails/day)'
                  : 'Activates automatically when Apps Script URL is linked'}
              </p>
            </div>
          </div>
        </div>
      </section>

      <section className="bg-white border border-zinc-200 rounded-xl p-6 space-y-4">
        <h2 className="text-lg font-semibold text-zinc-900">
          Connect Your Central Google Spreadsheet (No Coding Needed)
        </h2>
        <ol className="list-decimal pl-5 space-y-2.5 text-sm text-zinc-700 leading-relaxed">
          <li>
            Open <strong>Analytics</strong> in the top menu and set your Owner
            Passphrase to unlock the dashboard.
          </li>
          <li>
            Click <strong>Copy Secret</strong> and{' '}
            <strong>Copy Apps Script Code.gs</strong>.
          </li>
          <li>
            Create one blank spreadsheet at{' '}
            <span className="font-mono text-xs">sheets.new</span>, open{' '}
            <strong>Extensions → Apps Script</strong>, paste the code, and
            save.
          </li>
          <li>
            In <strong>Project Settings → Script Properties</strong>, add{' '}
            <span className="font-mono text-xs">GAS_SHARED_SECRET</span> with
            the secret you copied.
          </li>
          <li>
            Click <strong>Deploy → New deployment → Web app</strong> (Execute as{' '}
            <strong>Me</strong>, Who has access: <strong>Anyone</strong>), copy
            the Web App URL, paste it in your app&apos;s{' '}
            <strong>Analytics</strong> page, and click{' '}
            <strong>Verify &amp; Connect</strong>. All 7 tabs create
            automatically.
          </li>
        </ol>
      </section>
    </div>
  );
}
