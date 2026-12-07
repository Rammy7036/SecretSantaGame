import { useState } from 'react';
import { ArrowRight, Gift } from 'lucide-react';
import { navigate } from '../lib/router';

export function HomePage() {
  const [joinInput, setJoinInput] = useState('');
  const [joinError, setJoinError] = useState<string | null>(null);
  const [heroImgFailed, setHeroImgFailed] = useState(false);

  const handleQuickJoin = (e: React.FormEvent) => {
    e.preventDefault();
    const raw = joinInput.trim();
    if (!raw) {
      setJoinError('Paste an invitation link or enter an Event ID.');
      return;
    }

    let extracted = raw;
    try {
      if (raw.startsWith('http://') || raw.startsWith('https://')) {
        const parsed = new URL(raw);
        if (parsed.pathname.startsWith('/p/')) {
          navigate(parsed.pathname);
          return;
        }
        const match = parsed.pathname.match(/\/join\/([^/?#]+)/i);
        if (match?.[1]) {
          extracted = decodeURIComponent(match[1]);
        }
      } else if (raw.startsWith('/p/')) {
        navigate(raw);
        return;
      } else if (raw.includes('/join/')) {
        const match = raw.match(/\/join\/([^/?#]+)/i);
        if (match?.[1]) {
          extracted = decodeURIComponent(match[1]);
        }
      }
    } catch {
      // Treat raw input as Event ID
    }

    setJoinError(null);
    navigate(`/join/${encodeURIComponent(extracted)}`);
  };

  return (
    <div className="max-w-[1200px] mx-auto px-4 sm:px-6 pt-8 sm:pt-12 pb-12 space-y-16">
      {/* Welcome Section */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-stretch">
        <div className="lg:col-span-6 flex flex-col justify-between py-2 space-y-8">
          <div className="space-y-4">
            <p className="text-sm font-medium text-[#A31621]">
              Holiday Gift Exchange
            </p>
            <h1 className="font-display text-4xl sm:text-5xl font-bold tracking-tight text-zinc-900 leading-[1.12] text-balance">
              Secret Santa – Spread the Surprise
            </h1>
            <p className="text-base sm:text-lg text-zinc-600 leading-relaxed max-w-xl">
              Organise a joyful Secret Santa exchange for your family, friends,
              or team. Guests join with just their name, view the gift budget,
              and unwrap their secret match.
            </p>
          </div>

          <div className="space-y-6">
            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
              <button
                type="button"
                onClick={() => navigate('/create')}
                className="inline-flex items-center justify-center gap-2 px-6 py-3.5 min-h-[44px] text-sm font-semibold text-white bg-[#A31621] rounded-lg hover:bg-[#85111A] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <span>Create Event</span>
                <ArrowRight className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => navigate('/join')}
                className="inline-flex items-center justify-center gap-2 px-6 py-3.5 min-h-[44px] text-sm font-semibold text-zinc-900 bg-white border border-zinc-300 rounded-lg hover:bg-zinc-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <span>Join Event</span>
              </button>
            </div>

            <form
              onSubmit={handleQuickJoin}
              className="pt-4 border-t border-zinc-200/80 space-y-2"
            >
              <label
                htmlFor="quick-join-input"
                className="block text-xs font-medium text-zinc-600"
              >
                Have an invitation link or Event ID?
              </label>
              <div className="flex flex-col sm:flex-row gap-2">
                <input
                  id="quick-join-input"
                  type="text"
                  value={joinInput}
                  onChange={(e) => {
                    setJoinInput(e.target.value);
                    if (joinError) setJoinError(null);
                  }}
                  placeholder="Paste invite link or Event ID (e.g. EVT-8F3A2B)"
                  className="flex-1 min-h-[44px] px-3.5 py-2 text-sm bg-white border border-zinc-300 rounded-lg text-zinc-900 placeholder:text-zinc-400 focus:outline-none focus:ring-2 focus:ring-[#A31621]/25 focus:border-[#A31621]"
                />
                <button
                  type="submit"
                  className="min-h-[44px] px-5 py-2 text-sm font-semibold text-white bg-[#1B4332] rounded-lg hover:bg-[#10281E] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  Open Event
                </button>
              </div>
              {joinError && (
                <p className="text-xs font-medium text-[#A31621]" role="alert">
                  {joinError}
                </p>
              )}
            </form>
          </div>
        </div>

        <div className="lg:col-span-6">
          <div className="h-full min-h-[280px] sm:min-h-[360px] rounded-xl overflow-hidden border border-zinc-200 bg-[#10281E] relative">
            {!heroImgFailed ? (
              <img
                src="/src/assets/images/hero_festive_exchange_1796664202438.jpg"
                alt="Wrapped holiday gifts tied with crimson velvet ribbon and pine sprigs on a wooden table"
                referrerPolicy="no-referrer"
                onError={() => setHeroImgFailed(true)}
                className="w-full h-full object-cover"
              />
            ) : (
              <div className="w-full h-full flex flex-col items-center justify-center p-8 text-center text-[#FAFAF8] bg-gradient-to-br from-[#10281E] to-[#1B4332]">
                <Gift className="w-12 h-12 text-[#E9C46A] mb-4" />
                <p className="font-display text-2xl font-bold">
                  Secret Santa Exchange
                </p>
                <p className="text-sm text-zinc-300 mt-2 max-w-xs">
                  Share an invite, set the gift budget, and unwrap your secret
                  match.
                </p>
              </div>
            )}
          </div>
        </div>
      </section>

      {/* How It Works */}
      <section className="border-t border-zinc-200 pt-12 space-y-8">
        <div className="max-w-xl space-y-1.5">
          <h2 className="font-display text-2xl sm:text-3xl font-bold text-zinc-900">
            How It Works
          </h2>
          <p className="text-sm sm:text-base text-zinc-600">
            Three simple steps from invite to gift exchange.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          <div className="bg-white border border-zinc-200 rounded-xl p-6 space-y-2.5">
            <p className="font-mono text-xs font-semibold text-[#A31621] tabular-nums">
              01. Create &amp; Invite
            </p>
            <h3 className="text-base font-semibold text-zinc-900">
              Set up your event in minutes
            </h3>
            <p className="text-sm text-zinc-600 leading-relaxed">
              Add your exchange date and suggested gift budget, then share the
              invitation link via WhatsApp or group chat.
            </p>
          </div>

          <div className="bg-white border border-zinc-200 rounded-xl p-6 space-y-2.5">
            <p className="font-mono text-xs font-semibold text-[#A31621] tabular-nums">
              02. Join &amp; Check Budget
            </p>
            <h3 className="text-base font-semibold text-zinc-900">
              Guests join with their name only
            </h3>
            <p className="text-sm text-zinc-600 leading-relaxed">
              No sign-up needed for participants. Enter your name via the invite
              link, check the gift budget, and wait for the draw.
            </p>
          </div>

          <div className="bg-white border border-zinc-200 rounded-xl p-6 space-y-2.5">
            <p className="font-mono text-xs font-semibold text-[#A31621] tabular-nums">
              03. Draw &amp; Reveal
            </p>
            <h3 className="text-base font-semibold text-zinc-900">
              Private match for every person
            </h3>
            <p className="text-sm text-zinc-600 leading-relaxed">
              Start the draw when ready. Each participant gets one secret
              recipient with zero self-matches and a downloadable reveal card.
            </p>
          </div>
        </div>
      </section>
    </div>
  );
}
