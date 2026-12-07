import { navigate } from '../lib/router';

export function Footer() {
  return (
    <footer className="border-t border-zinc-200 bg-white mt-16">
      <div className="max-w-[1200px] mx-auto px-4 sm:px-6 py-8 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
        <div>
          <p className="font-display text-base font-bold text-zinc-900">
            Secret Santa – Spread the Surprise
          </p>
          <p className="text-xs text-zinc-500 mt-0.5">
            Festive gift exchanges made easy for family, friends, and teams.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-6 text-sm text-zinc-600">
          <button
            type="button"
            onClick={() => navigate('/create')}
            className="hover:text-zinc-900 transition-colors cursor-pointer"
          >
            Create Event
          </button>
          <button
            type="button"
            onClick={() => navigate('/join')}
            className="hover:text-zinc-900 transition-colors cursor-pointer"
          >
            Join Event
          </button>
          <button
            type="button"
            onClick={() => navigate('/my-events')}
            className="hover:text-zinc-900 transition-colors cursor-pointer"
          >
            My Events
          </button>
        </div>
      </div>
    </footer>
  );
}
