import { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  CheckCircle2,
  Download,
  Eye,
  EyeOff,
  Gift,
  Heart,
  Sparkles,
} from 'lucide-react';
import { downloadRevealCardPng } from '../lib/revealCardExport';
import {
  formatBudgetRange,
  getRevealCopy,
} from '../shared/secretSantaCore';
import { EventType } from '../shared/types';

interface SecretSantaRevealCardProps {
  eventName: string;
  eventType?: EventType;
  participantName: string;
  recipientName: string;
  exchangeDate: string;
  minBudget: number | null;
  maxBudget: number | null;
  currency: string;
  revealCompleted: boolean;
  revealCompletedAt: string | null;
  onConfirmDone: () => Promise<void>;
}

const SNOWFLAKES = [
  { id: 1, left: '6%', size: 12, delay: 0, duration: 7.5, drift: 12 },
  { id: 2, left: '16%', size: 9, delay: 1.4, duration: 9.2, drift: -10 },
  { id: 3, left: '27%', size: 14, delay: 0.7, duration: 8.1, drift: 14 },
  { id: 4, left: '38%', size: 10, delay: 2.3, duration: 10.4, drift: -12 },
  { id: 5, left: '51%', size: 13, delay: 0.4, duration: 7.8, drift: 10 },
  { id: 6, left: '64%', size: 8, delay: 1.9, duration: 9.5, drift: -14 },
  { id: 7, left: '76%', size: 14, delay: 1.1, duration: 8.4, drift: 11 },
  { id: 8, left: '88%', size: 10, delay: 2.8, duration: 9.0, drift: -10 },
  { id: 9, left: '94%', size: 11, delay: 0.9, duration: 7.9, drift: 8 },
];

const FAIRY_LIGHTS = [
  '#E9C46A',
  '#E63946',
  '#52B788',
  '#F4A261',
  '#E9C46A',
  '#E63946',
  '#52B788',
  '#F4A261',
  '#E9C46A',
  '#E63946',
];

function FestiveBackdropLayer() {
  return (
    <div
      className="pointer-events-none absolute inset-0 overflow-hidden"
      aria-hidden="true"
    >
      {/* Top warm fairy lights */}
      <div className="absolute top-0 inset-x-0 flex items-start justify-around px-4 pt-1">
        {FAIRY_LIGHTS.map((color, idx) => (
          <motion.div
            key={idx}
            initial={{ opacity: 0.55, scale: 0.92 }}
            animate={{ opacity: [0.45, 1, 0.45], scale: [0.92, 1.08, 0.92] }}
            transition={{
              duration: 2.4 + (idx % 3) * 0.5,
              repeat: Infinity,
              delay: idx * 0.22,
              ease: 'easeInOut',
            }}
            className="flex flex-col items-center"
          >
            <div className="w-[1px] h-3 bg-[#C59B27]/40" />
            <div
              className="w-2.5 h-3 rounded-full"
              style={{
                backgroundColor: color,
                boxShadow: `0 0 12px ${color}`,
              }}
            />
          </motion.div>
        ))}
      </div>

      {/* Falling snowflakes (compositor transform + opacity only) */}
      {SNOWFLAKES.map((flake) => (
        <motion.svg
          key={flake.id}
          viewBox="0 0 24 24"
          width={flake.size}
          height={flake.size}
          className="absolute -top-6 text-white/30"
          style={{ left: flake.left }}
          initial={{ y: -20, x: 0, opacity: 0, rotate: 0 }}
          animate={{
            y: [0, 560],
            x: [0, flake.drift, -flake.drift / 2, flake.drift / 2],
            opacity: [0, 0.65, 0.45, 0],
            rotate: [0, 180],
          }}
          transition={{
            duration: flake.duration,
            repeat: Infinity,
            delay: flake.delay,
            ease: 'linear',
          }}
        >
          <path
            fill="currentColor"
            d="M11 2h2v4.17l2.59-2.58L17 5l-4 4v2h2l4-4 1.41 1.41L17.83 11H22v2h-4.17l2.58 2.59L19 17l-4-4h-2v2l4 4-1.41 1.41L13 17.83V22h-2v-4.17l-2.59 2.58L7 19l4-4v-2H9l-4 4-1.41-1.41L6.17 13H2v-2h4.17L3.59 8.41 5 7l4 4h2V9L7 5l1.41-1.41L11 6.17V2z"
          />
        </motion.svg>
      ))}
    </div>
  );
}

function FestiveGiftIllustration({ opening }: { opening?: boolean }) {
  return (
    <div className="relative w-32 h-32 mx-auto flex items-center justify-center">
      {/* Soft warm lantern halo */}
      <motion.div
        animate={
          opening
            ? { scale: [1, 1.45, 1.2], opacity: [0.35, 0.85, 0.5] }
            : { scale: [1, 1.08, 1], opacity: [0.25, 0.45, 0.25] }
        }
        transition={{ duration: opening ? 0.8 : 3, repeat: opening ? 0 : Infinity }}
        className="absolute inset-2 rounded-full bg-[#E9C46A]/25 blur-xl"
      />
      <svg
        viewBox="0 0 128 128"
        className="relative w-28 h-28 drop-shadow-lg"
        aria-hidden="true"
      >
        {/* Gift Box Base */}
        <rect
          x="24"
          y="54"
          width="80"
          height="56"
          rx="8"
          fill="#A31621"
          stroke="#E9C46A"
          strokeWidth="2.5"
        />
        {/* Vertical Gold Ribbon */}
        <rect x="57" y="54" width="14" height="56" fill="#E9C46A" />
        {/* Horizontal Gold Ribbon */}
        <rect x="24" y="76" width="80" height="10" fill="#E9C46A" opacity="0.9" />

        {/* Gift Box Lid (animates open) */}
        <motion.g
          animate={
            opening
              ? { y: -26, rotate: -14, opacity: 0.9 }
              : { y: 0, rotate: 0, opacity: 1 }
          }
          transition={{ duration: 0.65, ease: [0.16, 1, 0.3, 1] }}
          style={{ originX: '24px', originY: '54px' }}
        >
          <rect
            x="18"
            y="40"
            width="92"
            height="18"
            rx="5"
            fill="#C11A28"
            stroke="#E9C46A"
            strokeWidth="2.5"
          />
          <rect x="57" y="40" width="14" height="18" fill="#E9C46A" />
          {/* Ribbon Bow */}
          <path
            d="M64 40 C48 20, 32 28, 44 40 Z"
            fill="#E9C46A"
            stroke="#C59B27"
            strokeWidth="1.5"
          />
          <path
            d="M64 40 C80 20, 96 28, 84 40 Z"
            fill="#E9C46A"
            stroke="#C59B27"
            strokeWidth="1.5"
          />
          <circle cx="64" cy="39" r="5" fill="#FAFAF8" stroke="#C59B27" strokeWidth="2" />
        </motion.g>
      </svg>
    </div>
  );
}

const SPARKLE_BURST = [
  { x: -72, y: -56, delay: 0.05, size: 10 },
  { x: 68, y: -62, delay: 0.08, size: 12 },
  { x: -40, y: -88, delay: 0.12, size: 9 },
  { x: 38, y: -92, delay: 0.15, size: 11 },
  { x: 0, y: -102, delay: 0.1, size: 13 },
];

export function SecretSantaRevealCard({
  eventName,
  eventType,
  participantName,
  recipientName,
  exchangeDate,
  minBudget,
  maxBudget,
  currency,
  revealCompleted,
  revealCompletedAt,
  onConfirmDone,
}: SecretSantaRevealCardProps) {
  const [stage, setStage] = useState<'sealed' | 'opening' | 'revealed'>(
    revealCompleted ? 'revealed' : 'sealed'
  );
  const [savingDone, setSavingDone] = useState(false);
  const [showCardAfterConfirm, setShowCardAfterConfirm] = useState(false);
  const [sealImgFailed, setSealImgFailed] = useState(false);

  const copy = getRevealCopy(eventType);

  useEffect(() => {
    if (revealCompleted && stage === 'sealed') {
      setStage('revealed');
    }
  }, [revealCompleted, stage]);

  const handleOpenSecret = () => {
    if (stage !== 'sealed') return;
    setStage('opening');
    window.setTimeout(() => {
      setStage('revealed');
    }, 850);
  };

  const handleConfirmDoneClick = async () => {
    if (savingDone || revealCompleted) return;
    setSavingDone(true);
    try {
      await Promise.all([
        onConfirmDone(),
        new Promise((resolve) => window.setTimeout(resolve, 450)),
      ]);
    } finally {
      setSavingDone(false);
    }
  };

  const handleDownloadPng = () => {
    downloadRevealCardPng({
      eventName,
      eventType,
      participantName,
      recipientName,
      exchangeDate,
      minBudget,
      maxBudget,
      currency,
    });
  };

  return (
    <section className="relative overflow-hidden bg-gradient-to-b from-[#0E241B] via-[#10281E] to-[#163628] text-[#FAFAF8] rounded-2xl border border-[#C59B27]/40 p-6 sm:p-10 shadow-xl">
      <FestiveBackdropLayer />

      <div className="relative z-10">
        <AnimatePresence mode="wait">
          {/* STAGE 1: Sealed Gift (Recipient identity hidden until opened) */}
          {stage === 'sealed' && (
            <motion.div
              key="sealed"
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.96 }}
              transition={{ duration: 0.25 }}
              className="text-center space-y-6 py-4"
            >
              <div className="flex flex-col items-center gap-4">
                <div className="relative w-36 h-36 mx-auto rounded-2xl overflow-hidden border-2 border-[#E9C46A]/50 bg-[#1B4332] shadow-lg">
                  {!sealImgFailed ? (
                    <img
                      src="/src/assets/images/gift_reveal_seal_1796664201084.jpg"
                      alt="Crimson wax seal stamped with a gold snowflake on textured cotton paper"
                      referrerPolicy="no-referrer"
                      onError={() => setSealImgFailed(true)}
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <div className="w-full h-full flex items-center justify-center">
                      <Gift className="w-12 h-12 text-[#E9C46A]" />
                    </div>
                  )}
                </div>
              </div>

              <div className="space-y-2.5 max-w-md mx-auto">
                <p className="text-xs font-semibold uppercase tracking-widest text-[#E9C46A]">
                  {copy.sealedTagline}
                </p>
                <h2 className="font-display text-2xl sm:text-3xl font-bold text-balance">
                  Your Secret Santa assignment is sealed inside
                </h2>
                <p className="text-sm text-zinc-200 leading-relaxed">
                  Make sure nobody is peeking at your screen before unwrapping
                  your surprise recipient.
                </p>
              </div>

              <motion.button
                type="button"
                whileHover={{ scale: 1.02 }}
                whileTap={{ scale: 0.98 }}
                onClick={handleOpenSecret}
                className="inline-flex items-center justify-center gap-2.5 min-h-[48px] px-8 py-3 text-sm sm:text-base font-bold text-[#10281E] bg-gradient-to-r from-[#E9C46A] via-[#F4D58D] to-[#E9C46A] rounded-xl shadow-lg hover:brightness-105 transition-all cursor-pointer"
              >
                <Gift className="w-5 h-5 text-[#A31621]" />
                <span>Open Secret Assignment</span>
              </motion.button>
            </motion.div>
          )}

          {/* STAGE 2: Gift-Opening Animation */}
          {stage === 'opening' && (
            <motion.div
              key="opening"
              initial={{ opacity: 0, scale: 0.92 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 1.04 }}
              transition={{ duration: 0.35 }}
              className="relative text-center space-y-5 py-12"
            >
              <div className="relative inline-block">
                <FestiveGiftIllustration opening />
                {SPARKLE_BURST.map((sp, i) => (
                  <motion.div
                    key={i}
                    initial={{ opacity: 0, x: 0, y: 0, scale: 0.4 }}
                    animate={{
                      opacity: [0, 1, 0],
                      x: sp.x,
                      y: sp.y,
                      scale: [0.4, 1.2, 0.8],
                    }}
                    transition={{
                      duration: 0.75,
                      delay: sp.delay,
                      ease: 'easeOut',
                    }}
                    className="pointer-events-none absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 rounded-full bg-[#E9C46A]"
                    style={{
                      width: sp.size,
                      height: sp.size,
                      boxShadow: '0 0 12px #E9C46A',
                    }}
                  />
                ))}
              </div>
              <motion.div
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: 0.15 }}
                className="space-y-1.5"
              >
                <p className="font-display text-2xl font-bold text-[#E9C46A]">
                  Unwrapping your Secret Santa match...
                </p>
                <p className="text-sm text-zinc-200">{copy.sealedTagline}</p>
              </motion.div>
            </motion.div>
          )}

          {/* STAGE 3A: Saving Done Animation */}
          {stage === 'revealed' && savingDone && (
            <motion.div
              key="saving-done"
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.25 }}
              className="text-center space-y-5 py-12"
            >
              <motion.div
                animate={{ rotate: [0, -6, 6, -4, 4, 0], scale: [1, 1.06, 1] }}
                transition={{ duration: 0.9, repeat: Infinity }}
                className="w-20 h-20 mx-auto rounded-full bg-[#E9C46A]/20 border-2 border-[#E9C46A] flex items-center justify-center"
              >
                <Sparkles className="w-9 h-9 text-[#E9C46A]" />
              </motion.div>
              <div className="space-y-1.5">
                <h3 className="font-display text-2xl sm:text-3xl font-bold text-[#E9C46A]">
                  Sealing Your Confirmation...
                </h3>
                <p className="text-sm text-zinc-200">
                  Letting your host know you have received your Secret Santa
                  match!
                </p>
              </div>
            </motion.div>
          )}

          {/* STAGE 3B: Celebratory Done Success Screen */}
          {stage === 'revealed' && !savingDone && revealCompleted && (
            <motion.div
              key="confirmed-success"
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.4, ease: [0.16, 1, 0.3, 1] }}
              className="space-y-6"
            >
              <div className="bg-[#FAFAF8] text-zinc-900 rounded-2xl p-6 sm:p-10 border-2 border-[#E9C46A] text-center space-y-6 shadow-lg">
                {/* Festive Crimson Top Ribbon */}
                <div className="w-16 h-16 mx-auto rounded-full bg-[#1B4332]/10 border border-[#1B4332]/25 flex items-center justify-center">
                  <CheckCircle2 className="w-9 h-9 text-[#166534]" />
                </div>

                <div className="space-y-2 max-w-lg mx-auto">
                  <p className="text-xs font-bold uppercase tracking-widest text-[#A31621]">
                    {copy.headerLabel}
                  </p>
                  <h2 className="font-display text-3xl sm:text-4xl font-bold text-[#10281E] text-balance">
                    You&apos;ve made the magic happen!
                  </h2>
                  <p className="text-sm sm:text-base text-[#166534] font-semibold">
                    {copy.doneSubline}
                  </p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-left border-t border-zinc-200 pt-5">
                  <div>
                    <p className="text-xs text-zinc-500">Exchange Date</p>
                    <p className="text-sm font-semibold text-zinc-900 mt-0.5 tabular-nums">
                      {exchangeDate || 'To be confirmed'}
                    </p>
                  </div>
                  <div>
                    <p className="text-xs text-zinc-500">Gift Budget</p>
                    <p className="text-sm font-semibold text-zinc-900 mt-0.5 tabular-nums">
                      {formatBudgetRange(minBudget, maxBudget, currency)}
                    </p>
                  </div>
                </div>

                {revealCompletedAt && (
                  <p className="text-xs text-zinc-500 tabular-nums">
                    Confirmed on{' '}
                    {new Date(revealCompletedAt).toLocaleString()}
                  </p>
                )}

                {showCardAfterConfirm && (
                  <motion.div
                    initial={{ opacity: 0, y: 6 }}
                    animate={{ opacity: 1, y: 0 }}
                    className="py-5 px-4 bg-[#10281E]/[0.04] border border-[#C59B27]/50 rounded-xl space-y-1.5"
                  >
                    <p className="text-xs font-semibold text-[#A31621]">
                      Your Secret Recipient
                    </p>
                    <p className="font-display text-3xl font-bold text-[#10281E]">
                      {recipientName}
                    </p>
                    <p className="text-xs text-zinc-600">{copy.revealSubnote}</p>
                  </motion.div>
                )}
              </div>

              {/* Actions: Download Reveal Card PNG + Show/Hide match reminder */}
              <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
                <button
                  type="button"
                  onClick={handleDownloadPng}
                  className="inline-flex items-center justify-center gap-2 min-h-[44px] px-5 py-2.5 text-sm font-semibold text-[#10281E] bg-[#E9C46A] rounded-xl hover:bg-[#f3d68b] transition-colors cursor-pointer"
                >
                  <Download className="w-4 h-4" />
                  <span>Download Reveal Card (PNG)</span>
                </button>

                <button
                  type="button"
                  onClick={() => setShowCardAfterConfirm((prev) => !prev)}
                  className="inline-flex items-center justify-center gap-2 min-h-[44px] px-5 py-2.5 text-sm font-semibold text-white bg-white/10 border border-white/25 rounded-xl hover:bg-white/20 transition-colors cursor-pointer"
                >
                  {showCardAfterConfirm ? (
                    <>
                      <EyeOff className="w-4 h-4" />
                      <span>Hide Recipient Name</span>
                    </>
                  ) : (
                    <>
                      <Eye className="w-4 h-4" />
                      <span>View My Secret Match</span>
                    </>
                  )}
                </button>
              </div>
            </motion.div>
          )}

          {/* STAGE 3C: Revealed Recipient Card (Awaiting Done Confirmation) */}
          {stage === 'revealed' && !savingDone && !revealCompleted && (
            <motion.div
              key="revealed"
              initial={{ opacity: 0, scale: 0.97, y: 8 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              transition={{ duration: 0.25, ease: [0.16, 1, 0.3, 1] }}
              className="space-y-8"
            >
              {/* Screenshot-friendly inner festive stationery reveal card */}
              <div className="relative overflow-hidden bg-[#FAFAF8] text-zinc-900 rounded-2xl p-6 sm:p-10 border-2 border-[#E9C46A] text-center space-y-6 shadow-2xl">
                {/* Festive Crimson Top Banner Stripe */}
                <div className="absolute top-0 inset-x-0 h-2.5 bg-gradient-to-r from-[#A31621] via-[#C59B27] to-[#1B4332]" />

                <div className="pt-2 space-y-1.5">
                  <div className="flex items-center justify-center gap-2 text-xs font-bold tracking-widest text-[#A31621]">
                    <Gift className="w-4 h-4" />
                    <span>{copy.headerLabel}</span>
                  </div>
                  <p className="text-sm text-zinc-600">
                    Prepared privately for{' '}
                    <strong className="text-zinc-900">{participantName}</strong>
                  </p>
                </div>

                {/* Tailored precise message */}
                <p className="text-sm font-semibold text-[#166534]">
                  {copy.revealHeadline}
                </p>

                {/* Recipient Name Box with smooth reveal & sparkle */}
                <motion.div
                  initial={{ opacity: 0, scale: 0.94 }}
                  animate={{ opacity: 1, scale: 1 }}
                  transition={{ delay: 0.08, duration: 0.38, ease: [0.16, 1, 0.3, 1] }}
                  className="py-7 px-5 bg-gradient-to-b from-[#F9F6EE] to-[#F3EFE2] border-2 border-[#C59B27]/60 rounded-2xl space-y-2 shadow-inner"
                >
                  <p className="text-xs font-semibold uppercase tracking-wider text-[#A31621]">
                    You Are Secret Santa For
                  </p>
                  <motion.p
                    initial={{ opacity: 0, y: 8, scale: 0.96 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    transition={{ delay: 0.16, duration: 0.35, ease: [0.16, 1, 0.3, 1] }}
                    className="font-display text-3xl sm:text-5xl font-bold text-[#10281E]"
                  >
                    {recipientName}
                  </motion.p>
                  <p className="text-xs font-medium text-[#1B4332] flex items-center justify-center gap-1.5 pt-1">
                    <Heart className="w-3.5 h-3.5 text-[#A31621]" />
                    <span>{copy.revealSubnote}</span>
                  </p>
                </motion.div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-left border-t border-zinc-200 pt-5">
                  <div>
                    <p className="text-xs text-zinc-500">Exchange Date</p>
                    <p className="text-sm font-semibold text-zinc-900 mt-0.5 tabular-nums">
                      {exchangeDate || 'To be confirmed'}
                    </p>
                  </div>
                  <div>
                    <p className="text-xs text-zinc-500">Gift Budget</p>
                    <p className="text-sm font-semibold text-zinc-900 mt-0.5 tabular-nums">
                      {formatBudgetRange(minBudget, maxBudget, currency)}
                    </p>
                  </div>
                </div>
              </div>

              {/* Actions: Download PNG + Done confirmation */}
              <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
                <button
                  type="button"
                  onClick={handleDownloadPng}
                  className="inline-flex items-center justify-center gap-2 min-h-[44px] px-5 py-2.5 text-sm font-semibold text-white bg-white/10 border border-white/25 rounded-xl hover:bg-white/20 transition-colors cursor-pointer"
                >
                  <Download className="w-4 h-4" />
                  <span>Download Reveal Card (PNG)</span>
                </button>

                <button
                  type="button"
                  disabled={savingDone || revealCompleted}
                  onClick={handleConfirmDoneClick}
                  className="inline-flex items-center justify-center gap-2 min-h-[46px] px-6 py-2.5 text-sm font-bold text-[#10281E] bg-gradient-to-r from-[#E9C46A] to-[#F4D58D] rounded-xl shadow-md hover:brightness-105 disabled:opacity-50 transition-all cursor-pointer"
                >
                  <CheckCircle2 className="w-4 h-4 text-[#166534]" />
                  <span>Done — Confirm I Saw My Match</span>
                </button>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </section>
  );
}
