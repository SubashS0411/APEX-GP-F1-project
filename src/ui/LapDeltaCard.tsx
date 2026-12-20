import type { HudSnapshot } from '../game/types';
import { formatRaceTime } from './formatTime';

interface LapDeltaCardProps {
  hud: HudSnapshot;
}

const SECTOR_FILL: Record<'none' | 'green' | 'purple' | 'yellow', { bg: string; text: string }> = {
  none: { bg: '#1F2631', text: '#94A3B8' },
  green: { bg: '#22C55E', text: '#0A160E' },
  purple: { bg: '#9333EA', text: '#FFFFFF' },
  yellow: { bg: '#FACC15', text: '#1A1402' },
};

export function LapDeltaCard({ hud }: LapDeltaCardProps) {
  const delta = hud.lapDelta;
  const hasDelta = delta !== null;
  const isFaster = hasDelta && delta <= 0;
  const deltaBg = !hasDelta
    ? 'bg-[#171C24]/92'
    : isFaster
      ? 'bg-[#16A34A]/95'
      : 'bg-[#B91C2C]/95';

  const deltaLabel = !hasDelta
    ? '--.---'
    : `${delta <= 0 ? '' : '+'}${delta.toFixed(3)}`;

  return (
    <div className="w-[238px] md:w-[272px] shadow-[0_12px_28px_rgba(0,0,0,0.55)] pointer-events-none select-none overflow-hidden border border-white/15">
      {/* Header: Lap & Position */}
      <div className="gp-broadcast-header flex items-center justify-between px-3 py-1.5 border-b border-white/10">
        <div className="flex items-baseline gap-1 gp-num">
          <span className="text-[11px] font-bold tracking-[0.18em] text-slate-400">POS</span>
          <span className="text-lg font-black italic leading-none text-white">P{hud.position}</span>
          <span className="text-[11px] text-slate-400">/{hud.totalCars}</span>
        </div>

        <div className="text-center gp-num">
          <span className="text-base font-black italic tracking-[0.14em] text-white">
            L {hud.lap}
          </span>
          <span className="text-[11px] font-bold text-slate-400">/{hud.totalLaps}</span>
        </div>

        <div className="text-right gp-num">
          <span className="text-[10px] font-bold tracking-wider text-slate-300">
            {formatRaceTime(hud.totalTime)}
          </span>
        </div>
      </div>

      {/* Main Split: Current Lap vs Best Lap */}
      <div className="bg-[#0B0E13]/92 grid grid-cols-[1fr_1px_1fr] items-center px-3 py-2 gp-num">
        <div className="pr-2">
          <div className="text-[10px] font-bold tracking-[0.14em] text-slate-300 uppercase">
            Current
          </div>
          <div className="text-[17px] font-black italic leading-tight text-white">
            {formatRaceTime(hud.currentLapTime)}
          </div>
        </div>

        <div className="h-8 bg-white/25" />

        <div className="pl-2 text-right">
          <div className="text-[10px] font-bold tracking-[0.14em] text-slate-300 uppercase">
            Best
          </div>
          <div className="text-[17px] font-black italic leading-tight text-[#E3AEFF]">
            {formatRaceTime(hud.bestLapTime)}
          </div>
        </div>
      </div>

      {/* 3-Column Color-Blocked Sector Strip */}
      <div className="grid grid-cols-3 border-t border-black/40">
        {[0, 1, 2].map((s) => {
          const state = hud.sectorStates[s] ?? 'none';
          const active = hud.activeSector === s && state === 'none';
          const style = active
            ? { bg: '#0E7490', text: '#ECFEFF' }
            : SECTOR_FILL[state];
          return (
            <div
              key={s}
              className="py-[3px] text-center text-[10px] font-black tracking-[0.16em] border-r last:border-r-0 border-black/40"
              style={{ backgroundColor: style.bg, color: style.text }}
            >
              S{s + 1}
            </div>
          );
        })}
      </div>

      {/* Full-Width Live Delta Strip */}
      <div className={`${deltaBg} flex items-center justify-between px-3 py-1 gp-num border-t border-black/35`}>
        <span className={`text-[13px] font-black italic tracking-wide ${hasDelta ? 'text-white' : 'text-slate-400'}`}>
          {deltaLabel}
        </span>
        <span className="text-[11px] font-bold tracking-[0.14em] text-white/90 uppercase">
          Delta
        </span>
      </div>

      {/* Track Limits / Penalty Row (shown only when non-zero) */}
      {(hud.trackWarnings > 0 || hud.penaltySeconds > 0) && (
        <div className="bg-[#0B0E13]/96 px-3 py-1 border-t border-white/10 flex items-center justify-between text-[10px] font-black tracking-wider gp-num">
          <span className={hud.trackWarnings > 0 ? 'text-[#F59E0B]' : 'text-slate-500'}>
            TRACK LIMITS {hud.trackWarnings}/3
          </span>
          {hud.penaltySeconds > 0 && (
            <span className="px-1.5 py-0.5 bg-[#FF2A2A] text-white">
              +{hud.penaltySeconds.toFixed(0)}s PEN
            </span>
          )}
        </div>
      )}
    </div>
  );
}
