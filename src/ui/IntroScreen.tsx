import { useState } from 'react';
import { Keyboard, Play, X } from 'lucide-react';

interface IntroScreenProps {
  onStart: () => void;
}

const CONTROLS = [
  { keys: 'W / Up', action: 'Accelerate' },
  { keys: 'S / Down', action: 'Brake / Reverse' },
  { keys: 'A / D or Left / Right', action: 'Steer' },
  { keys: 'Space', action: 'Handbrake / Drift' },
  { keys: 'Shift', action: 'Boost / ERS' },
  { keys: 'C', action: 'Toggle Chase / Cockpit Cam' },
  { keys: 'R', action: 'Reset Car to Track' },
  { keys: 'P / Esc', action: 'Pause' },
  { keys: 'M', action: 'Mute / Unmute Audio' },
];

export function IntroScreen({ onStart }: IntroScreenProps) {
  const [showControls, setShowControls] = useState(false);

  return (
    <div className="fixed inset-0 z-30 flex flex-col justify-between pointer-events-none">
      {/* Subtle side scrim so live sunlit circuit stays vibrant and legible */}
      <div
        className="absolute inset-0 pointer-events-none"
        style={{
          background:
            'linear-gradient(105deg, rgba(14,17,22,0.82) 0%, rgba(14,17,22,0.46) 44%, rgba(14,17,22,0.08) 76%, rgba(14,17,22,0.28) 100%)',
        }}
      />

      {/* Top-left title lockup & primary CTA over calm negative space */}
      <main className="relative z-10 flex flex-1 items-center px-8 md:px-16">
        <div className="max-w-lg pointer-events-auto">
          <svg
            viewBox="0 0 460 112"
            className="w-[min(430px,82vw)] h-auto mb-4"
            role="img"
            aria-label="Apex Grand Prix"
          >
            <path d="M4 34 L36 8 L108 8 L76 34 Z" fill="#FF2A2A" />
            <path d="M84 34 L116 8 L142 8 L110 34 Z" fill="#00E5FF" />
            <text
              x="4"
              y="88"
              fill="#FFFFFF"
              fontSize="58"
              fontWeight="900"
              letterSpacing="4"
              fontFamily="Bahnschrift, Segoe UI, sans-serif"
            >
              APEX GP
            </text>
            <rect x="4" y="100" width="210" height="4" fill="#00E5FF" />
          </svg>

          <p className="text-sm md:text-base text-slate-200 tracking-wide mb-7 max-w-md">
            Three laps. Four open-wheel contenders. Full-throttle circuit racing built procedurally in real time.
          </p>

          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              data-start="true"
              onClick={onStart}
              className="gp-btn-primary inline-flex items-center gap-2.5 px-7 py-3.5 text-sm font-bold tracking-[0.16em] uppercase whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Play className="w-4 h-4 fill-current" />
              <span>Start Race</span>
            </button>

            <button
              type="button"
              onClick={() => setShowControls((v) => !v)}
              className="gp-btn-secondary inline-flex items-center gap-2 px-5 py-3.5 text-sm font-semibold tracking-[0.12em] uppercase whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Keyboard className="w-4 h-4 text-[#00E5FF]" />
              <span>Controls</span>
            </button>
          </div>
        </div>
      </main>

      {/* Optional Controls overlay panel */}
      {showControls && (
        <div
          className="fixed right-6 md:right-12 top-1/2 -translate-y-1/2 z-40 gp-panel w-[min(340px,90vw)] p-5 pointer-events-auto"
          role="dialog"
          aria-label="Driving Controls"
        >
          <div className="flex items-center justify-between mb-4 pb-2 border-b border-white/10">
            <h2 className="text-sm font-bold tracking-[0.14em] uppercase text-[#00E5FF]">
              Controls Guide
            </h2>
            <button
              type="button"
              aria-label="Close controls guide"
              onClick={() => setShowControls(false)}
              className="p-1 text-slate-300 hover:text-white cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
          <dl className="space-y-2.5 text-xs">
            {CONTROLS.map((c) => (
              <div key={c.keys} className="flex items-center justify-between gap-3">
                <dt className="text-slate-300">{c.action}</dt>
                <dd className="px-2 py-0.5 bg-[#0E1116] border border-white/15 font-mono text-[11px] text-white whitespace-nowrap">
                  {c.keys}
                </dd>
              </div>
            ))}
          </dl>
        </div>
      )}

      {/* Flat single-line control hint in bottom safe margin */}
      <footer className="relative z-10 px-8 md:px-16 pb-5 text-xs tracking-wider text-slate-200/90">
        W/↑ Accelerate · S/↓ Brake · A/D Steer · Space Drift · Shift Boost · C Camera · P Pause · R Reset
      </footer>
    </div>
  );
}
