import { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  KeyRound,
  Mail,
  UserCheck,
} from 'lucide-react';
import {
  ApiError,
  SystemCapabilities,
  requestEmailOtp,
  setHostSession,
  verifyEmailOtp,
  verifyGoogleAuth,
} from '../lib/api';
import { signInWithGooglePopup } from '../lib/firebaseAuth';
import { isValidEmail } from '../shared/secretSantaCore';
import { HostSessionUser } from '../shared/types';

declare global {
  interface Window {
    google?: {
      accounts: {
        id: {
          initialize: (config: {
            client_id: string;
            callback: (response: { credential?: string }) => void;
          }) => void;
          renderButton: (
            parent: HTMLElement,
            options: Record<string, unknown>
          ) => void;
        };
      };
    };
  }
}

export type SelectedAuthChoice = 'google' | 'email_otp' | 'guest';

interface HostAuthPanelProps {
  capabilities: SystemCapabilities | null;
  hostSession: HostSessionUser | null;
  selectedChoice: SelectedAuthChoice;
  onSelectChoice: (choice: SelectedAuthChoice) => void;
  context?: 'create' | 'manage';
}

export function HostAuthPanel({
  capabilities,
  hostSession,
  selectedChoice,
  onSelectChoice,
  context = 'create',
}: HostAuthPanelProps) {
  const [email, setEmail] = useState('');
  const [otpCode, setOtpCode] = useState('');
  const [otpSent, setOtpSent] = useState(false);
  const [otpLoading, setOtpLoading] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [googleLoading, setGoogleLoading] = useState(false);
  const googleBtnRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const clientId = capabilities?.googleClientId;
    if (
      capabilities?.firebaseAuthEnabled ||
      !clientId ||
      selectedChoice !== 'google' ||
      hostSession
    ) {
      return;
    }

    const scriptId = 'google-gsi-client';
    const initGsi = () => {
      if (!window.google?.accounts?.id || !googleBtnRef.current) return;
      window.google.accounts.id.initialize({
        client_id: clientId,
        callback: async (response) => {
          if (!response.credential) {
            setErrorMsg('Google Sign-In did not return a credential.');
            return;
          }
          setGoogleLoading(true);
          setErrorMsg(null);
          try {
            const res = await verifyGoogleAuth({ idToken: response.credential });
            setHostSession(res.user);
            setStatusMsg(`Signed in as ${res.user.email}`);
          } catch (err) {
            setErrorMsg(
              err instanceof Error ? err.message : 'Google verification failed.'
            );
          } finally {
            setGoogleLoading(false);
          }
        },
      });
      googleBtnRef.current.innerHTML = '';
      window.google.accounts.id.renderButton(googleBtnRef.current, {
        theme: 'outline',
        size: 'large',
        width: 280,
      });
    };

    if (!document.getElementById(scriptId)) {
      const script = document.createElement('script');
      script.id = scriptId;
      script.src = 'https://accounts.google.com/gsi/client';
      script.async = true;
      script.defer = true;
      script.onload = initGsi;
      document.head.appendChild(script);
    } else {
      initGsi();
    }
  }, [
    capabilities?.firebaseAuthEnabled,
    capabilities?.googleClientId,
    selectedChoice,
    hostSession,
  ]);

  const handleFirebaseGoogleSignIn = async () => {
    setErrorMsg(null);
    setStatusMsg(null);
    setGoogleLoading(true);
    try {
      const { firebaseIdToken } = await signInWithGooglePopup();
      const res = await verifyGoogleAuth({ firebaseIdToken });
      setHostSession(res.user);
      setStatusMsg(`Signed in as ${res.user.email}`);
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'Google Sign-In failed.';
      if (msg.includes('popup-closed-by-user')) {
        setErrorMsg('Sign-in popup was closed before finishing.');
      } else {
        setErrorMsg(msg);
      }
    } finally {
      setGoogleLoading(false);
    }
  };

  const handleRequestOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setStatusMsg(null);
    if (!isValidEmail(email)) {
      setErrorMsg('Enter a valid email address.');
      return;
    }
    setOtpLoading(true);
    try {
      const res = await requestEmailOtp(email.trim());
      setOtpSent(true);
      setStatusMsg(
        `A 6-digit code was sent to ${email.trim()}. Expires in ${res.expiresInMinutes} minutes.`
      );
    } catch (err) {
      if (err instanceof ApiError) {
        setErrorMsg(err.message);
      } else {
        setErrorMsg('Unable to send verification code.');
      }
    } finally {
      setOtpLoading(false);
    }
  };

  const handleVerifyOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setStatusMsg(null);
    if (!/^\d{6}$/.test(otpCode.trim())) {
      setErrorMsg('Enter the 6-digit verification code.');
      return;
    }
    setOtpLoading(true);
    try {
      const res = await verifyEmailOtp(email.trim(), otpCode.trim());
      setHostSession(res.user);
      setStatusMsg(`Signed in as ${res.user.email}`);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Invalid verification code.'
      );
    } finally {
      setOtpLoading(false);
    }
  };

  if (hostSession && selectedChoice !== 'guest') {
    return (
      <div className="bg-white border border-zinc-200 rounded-xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <CheckCircle2 className="w-5 h-5 text-[#166534] shrink-0" />
          <div>
            <p className="text-sm font-semibold text-zinc-900">
              Signed in as {hostSession.email}
            </p>
            <p className="text-xs text-zinc-500">
              {hostSession.authMethod === 'google'
                ? 'Google Sign-In'
                : 'Email Verification'}
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => setHostSession(null)}
          className="px-3.5 py-2 text-xs font-medium text-zinc-700 bg-zinc-100 rounded-lg hover:bg-zinc-200 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          Switch Account
        </button>
      </div>
    );
  }

  return (
    <div className="bg-white border border-zinc-200 rounded-xl p-6 space-y-5">
      <div className="space-y-1">
        <h2 className="text-base font-semibold text-zinc-900">
          Host Access
        </h2>
        <p className="text-xs text-zinc-500">
          Start instantly as a Guest, or sign in with Google or Email to sync
          your events across devices.
        </p>
      </div>

      {/* Segmented interactive selector: Guest-first order */}
      <div
        role="tablist"
        aria-label="Host Access Method"
        className="grid grid-cols-1 sm:grid-cols-3 gap-2 p-1.5 bg-zinc-100 rounded-lg"
      >
        <button
          type="button"
          role="tab"
          aria-selected={selectedChoice === 'guest'}
          onClick={() => {
            onSelectChoice('guest');
            setErrorMsg(null);
            setStatusMsg(null);
          }}
          className={`flex items-center justify-center gap-2 px-3 py-2.5 min-h-[44px] text-sm font-semibold rounded-md transition-colors whitespace-nowrap cursor-pointer ${
            selectedChoice === 'guest'
              ? 'bg-[#1B4332] text-white shadow-sm'
              : 'bg-white/80 text-zinc-800 border border-zinc-200 hover:bg-white'
          }`}
        >
          <KeyRound className="w-4 h-4 shrink-0" />
          <span>Continue as Guest</span>
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={selectedChoice === 'google'}
          onClick={() => {
            onSelectChoice('google');
            setErrorMsg(null);
            setStatusMsg(null);
          }}
          className={`flex items-center justify-center gap-2 px-3 py-2.5 min-h-[44px] text-sm font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
            selectedChoice === 'google'
              ? 'bg-white text-zinc-900 shadow-sm'
              : 'text-zinc-600 hover:text-zinc-900'
          }`}
        >
          <UserCheck className="w-4 h-4 shrink-0" />
          <span>Sign in with Google</span>
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={selectedChoice === 'email_otp'}
          onClick={() => {
            onSelectChoice('email_otp');
            setErrorMsg(null);
            setStatusMsg(null);
          }}
          className={`flex items-center justify-center gap-2 px-3 py-2.5 min-h-[44px] text-sm font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
            selectedChoice === 'email_otp'
              ? 'bg-white text-zinc-900 shadow-sm'
              : 'text-zinc-600 hover:text-zinc-900'
          }`}
        >
          <Mail className="w-4 h-4 shrink-0" />
          <span>Sign in with Email</span>
        </button>
      </div>

      {/* Choice 1: Continue as Guest (Default & Primary) */}
      {selectedChoice === 'guest' && (
        <div className="bg-emerald-50/70 border border-emerald-200 rounded-lg p-3.5 flex items-start gap-2.5 text-xs text-emerald-950">
          <CheckCircle2 className="w-4 h-4 text-[#166534] shrink-0 mt-0.5" />
          <div className="space-y-0.5">
            <p className="font-semibold text-[#166534]">
              Guest Access Active — No sign-in required
            </p>
            <p className="text-zinc-700 leading-relaxed">
              {context === 'create'
                ? 'Fill in your event details below to get started immediately without Gmail or an account. Remember to copy and save your private Host Dashboard link on the next screen.'
                : 'No account needed to join an event using an invitation link, or paste your saved private Host Dashboard link below to manage your event.'}
            </p>
          </div>
        </div>
      )}

      {/* Choice 1: Google Sign-In */}
      {selectedChoice === 'google' && (
        <div className="pt-1 space-y-2.5">
          {capabilities?.firebaseAuthEnabled ? (
            <button
              type="button"
              disabled={googleLoading}
              onClick={handleFirebaseGoogleSignIn}
              className="inline-flex items-center justify-center gap-3 min-h-[44px] px-5 py-2.5 bg-white border border-zinc-300 rounded-lg text-sm font-medium text-zinc-800 hover:bg-zinc-50 hover:border-zinc-400 disabled:opacity-50 transition-colors cursor-pointer"
            >
              <svg
                className="w-5 h-5 shrink-0"
                viewBox="0 0 48 48"
                aria-hidden="true"
              >
                <path
                  fill="#EA4335"
                  d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
                />
                <path
                  fill="#4285F4"
                  d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
                />
                <path
                  fill="#FBBC05"
                  d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
                />
                <path
                  fill="#34A853"
                  d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
                />
              </svg>
              <span>
                {googleLoading
                  ? 'Signing in with Google...'
                  : 'Sign in with Google'}
              </span>
            </button>
          ) : capabilities?.googleClientId ? (
            <div className="space-y-2">
              <div ref={googleBtnRef} />
              {googleLoading && (
                <p className="text-xs text-zinc-600">Signing in...</p>
              )}
            </div>
          ) : (
            <div className="bg-amber-50 border border-amber-200 rounded-lg p-3.5 flex items-start gap-2.5 text-xs text-amber-950">
              <AlertCircle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
              <span>
                Google Sign-In is currently unavailable. Please use Email + OTP
                or Continue as Guest.
              </span>
            </div>
          )}
        </div>
      )}

      {/* Choice 2: Email + Numeric OTP */}
      {selectedChoice === 'email_otp' && (
        <div className="pt-1 space-y-4">
          {!capabilities?.emailOtpConfigured && (
            <div className="bg-amber-50 border border-amber-200 rounded-lg p-3.5 flex items-start gap-2.5 text-xs text-amber-950">
              <AlertCircle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
              <span>
                Email verification codes are currently unavailable. Use Google
                Sign-In or Continue as Guest.
              </span>
            </div>
          )}

          {!otpSent ? (
            <form onSubmit={handleRequestOtp} className="space-y-2">
              <label
                htmlFor="host-otp-email"
                className="block text-xs font-medium text-zinc-700"
              >
                Host Email Address
              </label>
              <div className="flex flex-col sm:flex-row gap-2">
                <input
                  id="host-otp-email"
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="host@example.com"
                  required
                  className="flex-1 min-h-[44px] px-3.5 py-2 text-sm bg-white border border-zinc-300 rounded-lg text-zinc-900 focus:outline-none focus:ring-2 focus:ring-[#A31621]/25 focus:border-[#A31621]"
                />
                <button
                  type="submit"
                  disabled={otpLoading}
                  className="min-h-[44px] px-5 py-2 text-sm font-semibold text-white bg-[#A31621] rounded-lg hover:bg-[#85111A] disabled:opacity-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  {otpLoading ? 'Sending...' : 'Send Code'}
                </button>
              </div>
            </form>
          ) : (
            <form onSubmit={handleVerifyOtp} className="space-y-3">
              <div>
                <label
                  htmlFor="host-otp-code"
                  className="block text-xs font-medium text-zinc-700 mb-1.5"
                >
                  Enter 6-Digit Code sent to {email}
                </label>
                <div className="flex flex-col sm:flex-row gap-2">
                  <input
                    id="host-otp-code"
                    type="text"
                    inputMode="numeric"
                    maxLength={6}
                    value={otpCode}
                    onChange={(e) =>
                      setOtpCode(e.target.value.replace(/\D/g, '').slice(0, 6))
                    }
                    placeholder="123456"
                    required
                    className="flex-1 min-h-[44px] px-3.5 py-2 text-sm font-mono tracking-widest bg-white border border-zinc-300 rounded-lg text-zinc-900 focus:outline-none focus:ring-2 focus:ring-[#A31621]/25 focus:border-[#A31621]"
                  />
                  <button
                    type="submit"
                    disabled={otpLoading}
                    className="min-h-[44px] px-5 py-2 text-sm font-semibold text-white bg-[#1B4332] rounded-lg hover:bg-[#10281E] disabled:opacity-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    {otpLoading ? 'Verifying...' : 'Verify Code'}
                  </button>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  setOtpSent(false);
                  setOtpCode('');
                }}
                className="text-xs font-medium text-zinc-600 hover:text-zinc-900 underline cursor-pointer"
              >
                Use a different email
              </button>
            </form>
          )}
        </div>
      )}

      {statusMsg && (
        <p className="text-xs font-medium text-[#166534]" role="status">
          {statusMsg}
        </p>
      )}
      {errorMsg && (
        <p className="text-xs font-medium text-[#A31621]" role="alert">
          {errorMsg}
        </p>
      )}
    </div>
  );
}
