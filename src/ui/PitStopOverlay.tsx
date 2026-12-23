import type { PitSequenceSnapshot, WheelCornerState } from '../game/race/PitStopSystem';
import { COMPOUND_SPECS } from '../game/vehicle/TyreModel';

interface PitStopOverlayProps {
  pit: PitSequenceSnapshot;
}

const CORNER_LABELS = ['FL', 'FR', 'RL', 'RR'] as const;

function cornerBadge(state: WheelCornerState, oldColor: string, newColor: string): {
  label: string;
  color: string;
} {
  if (state === 'old') return { label: 'OLD', color: oldColor };
  if (state === 'removing') return { label: 'OFF', color: '#F59E0B' };
  if (state === 'fitting') return { label: 'FIT', color: newColor };
  return { label: 'OK ✓', color: '#22C55E' };
}

export function PitStopOverlay({ pit }: PitStopOverlayProps) {
  const prevSpec = COMPOUND_SPECS[pit.previousCompound];
  const nextSpec = COMPOUND_SPECS[pit.targetCompound];

  const displayTime =
    pit.phase === 'box_stop'
      ? pit.stationaryTime
      : pit.lastStationaryTime ?? pit.stationaryTime;

  const timerColor =
    pit.stopRating === 'blistering' || (pit.phase === 'box_stop' && displayTime < 2.2)
      ? '#D88BFF'
      : pit.stopRating === 'clean' || (pit.phase === 'box_stop' && displayTime < 2.75)
        ? '#22C55E'
        : '#F59E0B';

  // Entry / Exit Limiter Bar
  if (pit.phase === 'entry' || pit.phase === 'exit' || pit.phase === 'none') {
    const pct = Math.max(0, Math.min(100, pit.laneProgress * 100));
    return (
      <div className="gp-panel px-4 py-2 min-w-[270px] border-t-2 border-t-[#00E5FF] text-center">
        <div className="flex items-center justify-between text-[10px] font-black tracking-[0.16em] uppercase mb-1">
          <span className={pit.limiterActive ? 'text-[#22C55E]' : 'text-[#00E5FF]'}>
            {pit.phase === 'entry'
              ? 'PIT ENTRY · LIMITER 80 KM/H'
              : pit.phase === 'exit'
                ? 'PIT EXIT · LIMITER 80 KM/H'
                : 'PIT LIMITER OFF · FULL POWER'}
          </span>
          {pit.lastStationaryTime !== null && (
            <span className="font-mono text-sm font-black" style={{ color: timerColor }}>
              {pit.lastStationaryTime.toFixed(2)}s
            </span>
          )}
        </div>
        <div className="h-1.5 w-full bg-white/15 overflow-hidden mb-1">
          <div
            className="h-full origin-left bg-[#00E5FF]"
            style={{ transform: `scaleX(${Math.max(0, Math.min(1, pct / 100))})` }}
          />
        </div>
        <div className="flex items-center justify-between text-[9px] font-mono text-slate-300">
          <span>
            <span style={{ color: prevSpec.color }}>{prevSpec.id}</span> →{' '}
            <span style={{ color: nextSpec.color }}>{nextSpec.id} ({nextSpec.label})</span>
          </span>
          {pit.releaseGrade !== 'none' && (
            <span
              className={`font-black uppercase ${
                pit.releaseGrade === 'perfect'
                  ? 'text-[#D88BFF]'
                  : pit.releaseGrade === 'good'
                    ? 'text-[#4ADE80]'
                    : 'text-[#FBBF24]'
              }`}
            >
              {pit.releaseGrade === 'perfect'
                ? 'BLISTERING RELEASE'
                : pit.releaseGrade === 'good'
                  ? 'CLEAN RELEASE'
                  : pit.releaseGrade === 'early'
                    ? 'EARLY HOLD'
                    : 'AUTO RELEASE'}
            </span>
          )}
        </div>
      </div>
    );
  }

  // Iconic F1 Broadcast Pit Box View
  return (
    <div
      data-testid="f1-pit-overlay"
      className="gp-panel px-5 py-3 min-w-[310px] border-t-2 border-t-[#FF2A2A] shadow-2xl"
    >
      {/* Header: Title + Live Stopwatch */}
      <div className="flex items-center justify-between gap-4 pb-2 mb-2 border-b border-white/10">
        <div>
          <div className="text-[9px] font-black uppercase tracking-[0.2em] text-[#00E5FF]">
            Box · Pit Service
          </div>
          <div className="text-[11px] font-mono text-slate-200">
            <span style={{ color: prevSpec.color }}>{prevSpec.label}</span> →{' '}
            <strong style={{ color: nextSpec.color }}>{nextSpec.label}</strong>
          </div>
        </div>
        <div className="text-right font-mono">
          <div className="text-2xl font-black leading-none" style={{ color: timerColor }}>
            {displayTime.toFixed(2)}s
          </div>
          <div className="text-[9px] uppercase tracking-wider text-slate-400">
            Jack: {pit.jackState.toUpperCase()}
          </div>
        </div>
      </div>

      {/* Overhead 4-Corner Wheel-Gun Status */}
      <div className="grid grid-cols-[1fr_auto_1fr] gap-2 items-center mb-2.5">
        {/* Left side wheels: FL, RL */}
        <div className="flex flex-col gap-2">
          {[0, 2].map((idx) => {
            const b = cornerBadge(pit.corners[idx], prevSpec.color, nextSpec.color);
            return (
              <div key={idx} className="bg-[#0A0D12] border border-white/15 px-2 py-1 text-[9px] font-mono">
                <div className="flex justify-between font-black">
                  <span className="text-slate-400">{CORNER_LABELS[idx]}</span>
                  <span style={{ color: b.color }}>{b.label}</span>
                </div>
                <div className="h-1 bg-white/10 mt-0.5 overflow-hidden">
                  <div
                    className="h-full origin-left"
                    style={{
                      transform: `scaleX(${pit.cornerProgress[idx]})`,
                      backgroundColor: b.color,
                    }}
                  />
                </div>
              </div>
            );
          })}
        </div>

        {/* Center Top-Down F1 Car Silhouette */}
        <svg viewBox="0 0 44 76" className="w-10 h-16 shrink-0">
          <path
            d="M22 2 L27 18 L29 40 L33 56 L29 72 L15 72 L11 56 L15 40 L17 18 Z"
            fill="#1E293B"
            stroke="#94A3B8"
            strokeWidth="1.5"
          />
          <rect x="6" y="10" width="32" height="5" fill="#D91A22" rx="1" />
          <rect x="10" y="66" width="24" height="5" fill="#D91A22" rx="1" />
          <circle cx="22" cy="37" r="4" fill="#00E5FF" opacity="0.85" />
        </svg>

        {/* Right side wheels: FR, RR */}
        <div className="flex flex-col gap-2">
          {[1, 3].map((idx) => {
            const b = cornerBadge(pit.corners[idx], prevSpec.color, nextSpec.color);
            return (
              <div key={idx} className="bg-[#0A0D12] border border-white/15 px-2 py-1 text-[9px] font-mono">
                <div className="flex justify-between font-black">
                  <span className="text-slate-400">{CORNER_LABELS[idx]}</span>
                  <span style={{ color: b.color }}>{b.label}</span>
                </div>
                <div className="h-1 bg-white/10 mt-0.5 overflow-hidden">
                  <div
                    className="h-full origin-left"
                    style={{
                      transform: `scaleX(${pit.cornerProgress[idx]})`,
                      backgroundColor: b.color,
                    }}
                  />
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* 5-Light Overhead Gantry Release Mini-Game */}
      <div className="bg-[#0A0D12] border border-white/15 px-3 py-2 text-center">
        <div className="flex items-center justify-center gap-2 mb-1.5">
          {[0, 1, 2, 3, 4].map((n) => {
            const bg =
              pit.gantryLight === 'green'
                ? '#22C55E'
                : pit.gantryLight === 'amber'
                  ? '#F59E0B'
                  : '#FF2A2A';
            return (
              <span
                key={n}
                className="w-4 h-4 rounded-full border border-white/25"
                style={{
                  backgroundColor: bg,
                  boxShadow: `0 0 10px ${bg}`,
                }}
              />
            );
          })}
        </div>
        <div
          className={`text-[10px] font-black uppercase tracking-[0.16em] ${
            pit.gantryLight === 'green'
              ? 'text-[#4ADE80]'
              : pit.gantryLight === 'amber'
                ? 'text-[#FBBF24]'
                : 'text-slate-300'
          }`}
        >
          {pit.gantryLight === 'green'
            ? 'GREEN LIGHT — PRESS [W] / [SPACE] TO LAUNCH!'
            : pit.gantryLight === 'amber'
              ? 'HOLD — FITTING TYRES...'
              : 'SERVICING — JACKS UP'}
        </div>
      </div>
    </div>
  );
}
