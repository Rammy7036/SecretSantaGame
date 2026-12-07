import { useState } from 'react';
import { Gift, Menu, X } from 'lucide-react';
import { HostSessionUser } from '../shared/types';
import { navigate, AppRoute } from '../lib/router';

interface NavbarProps {
  route: AppRoute;
  hostSession: HostSessionUser | null;
  onSignOut: () => void;
}

export function Navbar({ route, hostSession, onSignOut }: NavbarProps) {
  const [mobileOpen, setMobileOpen] = useState(false);

  const handleNav = (path: string) => {
    setMobileOpen(false);
    navigate(path);
  };

  const navLinkClass = (active: boolean) =>
    `text-sm font-medium transition-colors duration-150 whitespace-nowrap shrink-0 cursor-pointer ${
      active
        ? 'text-[#A31621] underline underline-offset-8 decoration-2'
        : 'text-zinc-600 hover:text-zinc-900'
    }`;

  return (
    <header className="sticky top-0 z-40 bg-[#FAFAF8]/95 backdrop-blur-sm border-b border-zinc-200/80">
      <div className="max-w-[1200px] mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-8">
        {/* Zone 1: Single-element brand wordmark */}
        <a
          href="/"
          onClick={(e) => {
            e.preventDefault();
            handleNav('/');
          }}
          className="inline-flex items-center gap-2 font-display text-xl font-bold tracking-tight text-zinc-900 whitespace-nowrap shrink-0"
        >
          <Gift className="w-5 h-5 text-[#A31621] shrink-0" />
          <span>Secret Santa</span>
        </a>

        {/* Zone 2: Concise single-line navigation links */}
        <nav aria-label="Primary" className="hidden md:flex items-center gap-6">
          <button
            type="button"
            onClick={() => handleNav('/')}
            className={navLinkClass(route.page === 'home')}
          >
            Home
          </button>
          <button
            type="button"
            onClick={() => handleNav('/create')}
            className={navLinkClass(route.page === 'create')}
          >
            Create Event
          </button>
          <button
            type="button"
            onClick={() => handleNav('/join')}
            className={navLinkClass(route.page === 'join')}
          >
            Join Event
          </button>
          <button
            type="button"
            onClick={() => handleNav('/my-events')}
            className={navLinkClass(route.page === 'my-events')}
          >
            My Events
          </button>
        </nav>

        {/* Zone 3: Primary action */}
        <div className="flex items-center gap-3 shrink-0">
          {hostSession ? (
            <button
              type="button"
              onClick={onSignOut}
              className="hidden md:inline-flex items-center justify-center px-4 py-2 text-sm font-medium text-zinc-700 bg-white border border-zinc-300 rounded-lg hover:bg-zinc-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Sign Out
            </button>
          ) : (
            <button
              type="button"
              onClick={() => handleNav('/create')}
              className="hidden md:inline-flex items-center justify-center px-4 py-2 text-sm font-medium text-white bg-[#A31621] rounded-lg hover:bg-[#85111A] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Create Event
            </button>
          )}

          <button
            type="button"
            onClick={() => setMobileOpen((prev) => !prev)}
            aria-label={mobileOpen ? 'Close navigation menu' : 'Open navigation menu'}
            aria-expanded={mobileOpen}
            className="md:hidden inline-flex items-center justify-center w-11 h-11 rounded-lg text-zinc-700 hover:bg-zinc-100 transition-colors cursor-pointer"
          >
            {mobileOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
          </button>
        </div>
      </div>

      {mobileOpen && (
        <div className="md:hidden border-t border-zinc-200 bg-[#FAFAF8] px-4 py-4 space-y-2">
          <button
            type="button"
            onClick={() => handleNav('/')}
            className="block w-full text-left px-3 py-2.5 text-sm font-medium text-zinc-800 rounded-lg hover:bg-zinc-100"
          >
            Home
          </button>
          <button
            type="button"
            onClick={() => handleNav('/create')}
            className="block w-full text-left px-3 py-2.5 text-sm font-medium text-zinc-800 rounded-lg hover:bg-zinc-100"
          >
            Create Event
          </button>
          <button
            type="button"
            onClick={() => handleNav('/join')}
            className="block w-full text-left px-3 py-2.5 text-sm font-medium text-zinc-800 rounded-lg hover:bg-zinc-100"
          >
            Join Event
          </button>
          <button
            type="button"
            onClick={() => handleNav('/my-events')}
            className="block w-full text-left px-3 py-2.5 text-sm font-medium text-zinc-800 rounded-lg hover:bg-zinc-100"
          >
            My Events
          </button>
          {hostSession && (
            <button
              type="button"
              onClick={() => {
                setMobileOpen(false);
                onSignOut();
              }}
              className="block w-full text-left px-3 py-2.5 text-sm font-medium text-[#A31621] rounded-lg hover:bg-zinc-100"
            >
              Sign Out ({hostSession.email})
            </button>
          )}
        </div>
      )}
    </header>
  );
}
