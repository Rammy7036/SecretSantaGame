import { useEffect, useState } from 'react';

export type AppRoute =
  | { page: 'home' }
  | { page: 'create' }
  | { page: 'join'; eventId?: string }
  | { page: 'participant'; eventId: string; participantToken: string }
  | { page: 'host'; eventId: string; hostToken?: string }
  | { page: 'my-events' }
  | { page: 'owner' }
  | { page: 'guide' }
  | { page: 'not-found' };

export function parseRoute(pathname: string): AppRoute {
  const clean = pathname.replace(/\/+$/, '') || '/';
  const parts = clean.split('/').filter(Boolean);

  if (parts.length === 0) return { page: 'home' };
  if (parts[0] === 'create' && parts.length === 1) return { page: 'create' };
  if (parts[0] === 'join') {
    return { page: 'join', eventId: parts[1] ? decodeURIComponent(parts[1]) : undefined };
  }
  if (parts[0] === 'p' && parts.length === 3) {
    return {
      page: 'participant',
      eventId: decodeURIComponent(parts[1]),
      participantToken: decodeURIComponent(parts[2]),
    };
  }
  if (parts[0] === 'host' && (parts.length === 2 || parts.length === 3)) {
    return {
      page: 'host',
      eventId: decodeURIComponent(parts[1]),
      hostToken: parts[2] ? decodeURIComponent(parts[2]) : undefined,
    };
  }
  if (parts[0] === 'my-events' && parts.length === 1) return { page: 'my-events' };
  if (parts[0] === 'owner' && parts.length === 1) return { page: 'owner' };
  if (parts[0] === 'guide' && parts.length === 1) return { page: 'guide' };

  return { page: 'not-found' };
}

export function navigate(path: string): void {
  if (window.location.pathname === path) return;
  window.history.pushState({}, '', path);
  window.dispatchEvent(new PopStateEvent('popstate'));
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

export function useRouter(): AppRoute {
  const [route, setRoute] = useState<AppRoute>(() =>
    parseRoute(window.location.pathname)
  );

  useEffect(() => {
    const onPop = () => setRoute(parseRoute(window.location.pathname));
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  return route;
}
