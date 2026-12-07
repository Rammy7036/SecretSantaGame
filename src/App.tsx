import { useCallback, useEffect, useState } from 'react';
import {
  SystemCapabilities,
  fetchCapabilities,
  getHostSession,
  setHostSession,
  subscribeHostSession,
  trackVisit,
} from './lib/api';
import { signOutFirebase } from './lib/firebaseAuth';
import { navigate, useRouter } from './lib/router';
import { HostSessionUser } from './shared/types';
import { BackendGuidePage } from './components/BackendGuidePage';
import { CreateEventPage } from './components/CreateEventPage';
import { Footer } from './components/Footer';
import { HomePage } from './components/HomePage';
import { HostDashboardPage } from './components/HostDashboardPage';
import { HostEventsPage } from './components/HostEventsPage';
import { JoinEventPage } from './components/JoinEventPage';
import { Navbar } from './components/Navbar';
import { OwnerAnalyticsPage } from './components/OwnerAnalyticsPage';
import { ParticipantHubPage } from './components/ParticipantHubPage';

function getAnonymousVisitorId(): string {
  // Strictly non-auth anonymous visitor ID for unique visitor count
  const key = 'ss_visitor_id';
  try {
    let existing = window.localStorage.getItem(key);
    if (!existing) {
      existing =
        typeof crypto !== 'undefined' && crypto.randomUUID
          ? crypto.randomUUID()
          : `${Date.now()}-${Math.random().toString(36).slice(2)}`;
      window.localStorage.setItem(key, existing);
    }
    return existing;
  } catch {
    return `${Date.now()}-${Math.random().toString(36).slice(2)}`;
  }
}

export default function App() {
  const route = useRouter();
  const [capabilities, setCapabilities] = useState<SystemCapabilities | null>(
    null
  );
  const [hostSession, setHostSessionState] = useState<HostSessionUser | null>(
    () => getHostSession()
  );

  const loadCapabilities = useCallback(() => {
    fetchCapabilities()
      .then(setCapabilities)
      .catch(() => {
        // Non-fatal fallback
      });
  }, []);

  useEffect(() => {
    loadCapabilities();
    const unsub = subscribeHostSession(setHostSessionState);
    const visitorId = getAnonymousVisitorId();
    trackVisit(visitorId).catch(() => {
      // Non-fatal analytics ping
    });
    return unsub;
  }, [loadCapabilities]);

  return (
    <div className="min-h-screen flex flex-col bg-[#FAFAF8] text-zinc-900">
      <Navbar
        route={route}
        hostSession={hostSession}
        onSignOut={() => {
          signOutFirebase();
          setHostSession(null);
          navigate('/');
        }}
      />

      <main className="flex-1">
        {route.page === 'home' && <HomePage />}
        {route.page === 'create' && (
          <CreateEventPage
            capabilities={capabilities}
            hostSession={hostSession}
          />
        )}
        {route.page === 'join' && (
          <JoinEventPage initialEventId={route.eventId} />
        )}
        {route.page === 'participant' && (
          <ParticipantHubPage
            eventId={route.eventId}
            participantToken={route.participantToken}
          />
        )}
        {route.page === 'host' && (
          <HostDashboardPage
            eventId={route.eventId}
            hostToken={route.hostToken}
          />
        )}
        {route.page === 'my-events' && (
          <HostEventsPage
            capabilities={capabilities}
            hostSession={hostSession}
          />
        )}
        {route.page === 'owner' && (
          <OwnerAnalyticsPage
            capabilities={capabilities}
            onCapabilitiesRefresh={loadCapabilities}
          />
        )}
        {route.page === 'guide' && (
          <BackendGuidePage capabilities={capabilities} />
        )}
        {route.page === 'not-found' && (
          <div className="max-w-[680px] mx-auto px-4 sm:px-6 py-20 text-center space-y-4">
            <h1 className="font-display text-3xl font-bold text-zinc-900">
              Page Not Found
            </h1>
            <p className="text-sm text-zinc-600">
              Check your Secret Santa invitation or management link and try
              again.
            </p>
            <button
              type="button"
              onClick={() => navigate('/')}
              className="min-h-[44px] px-5 py-2.5 text-sm font-semibold text-white bg-[#A31621] rounded-lg cursor-pointer"
            >
              Return Home
            </button>
          </div>
        )}
      </main>

      <Footer />
    </div>
  );
}
