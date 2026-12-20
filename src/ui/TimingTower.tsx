import { useState } from 'react';
import type { StandingEntry } from '../game/types';
import { formatGap } from './formatTime';

interface TimingTowerProps {
  standings: StandingEntry[];
  lap: number;
  totalLaps: number;
}

const COMPOUND_COLORS = {
  S: '#FF2A2A',
  M: '#FFD000',
  H: '#F4F6F9',
  W: '#38BDF8',
} as const;

export function TimingTower({ standings, lap, totalLaps }: TimingTowerProps) {
  const [gapMode, setGapMode] = useState<'interval' | 'leader'>('interval');

  return (
    <div className="gp-panel pointer-events-auto overflow-hidden">
      <div className="gp-broadcast-header flex items-center justify-between px-2.5 py-1.5 border-b border-white/10">
        <div className="flex items-center gap-1.5">
          <span className="inline-block w-1.5 h-3.5 bg-[#E11D2E] -skew-x-12" />
          <span className="text-[11px] font-black italic tracking-[0.18em] uppercase text-white">RACE</span>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            tabIndex={-1}
            title="Switch between Interval and Gap to Leader"
            onClick={(e) => {
              e.currentTarget.blur();
              setGapMode((m) => (m === 'interval' ? 'leader' : 'interval'));
            }}
            className="text-[9px] font-bold tracking-[0.14em] uppercase px-1.5 py-0.5 bg-white/5 border border-white/15 text-[#00E5FF] hover:bg-white/10 cursor-pointer"
          >
            {gapMode === 'interval' ? 'INT' : 'GAP'}
          </button>
          <span className="text-[11px] font-bold tracking-wider text-slate-300 gp-num">
            L<span className="text-white text-xs">{lap}</span>/{totalLaps}
          </span>
        </div>
      </div>

      <div className="divide-y divide-white/5">
        {standings.map((entry) => {
          const isFastest = entry.hasFastestLap;
          const rowBg = isFastest
            ? 'bg-[#B026FF]/28'
            : entry.isPlayer
              ? 'bg-[#00E5FF]/16'
              : 'bg-transparent';

          const delta = entry.positionDelta;
          const gapText =
            entry.position === 1
              ? 'LEAD'
              : entry.lapsDown > 0
                ? `+${entry.lapsDown}L`
                : formatGap(gapMode === 'interval' ? entry.intervalSeconds : entry.gapSeconds);

          return (
            <div
              key={entry.id}
              className={`flex items-center justify-between px-2 py-1 text-[11px] gp-num ${rowBg}`}
            >
              <div className="flex items-center gap-1.5 min-w-0">
                <span className="w-3 text-center font-bold text-slate-200">{entry.position}</span>
                <span className="w-1 h-3.5 shrink-0" style={{ backgroundColor: entry.primaryColor }} />
                <span className={`font-bold tracking-wide truncate ${entry.isPlayer ? 'text-[#00E5FF]' : 'text-white'}`}>
                  {entry.code}
                </span>
                <span className="text-[9px] text-slate-400 font-semibold hidden sm:inline">
                  {entry.number}
                </span>
                {delta > 0 && (
                  <span className="text-[9px] font-black text-[#22C55E]" title={`Gained ${delta}`}>
                    ▲
                  </span>
                )}
                {delta < 0 && (
                  <span className="text-[9px] font-black text-[#FF2A2A]" title={`Lost ${Math.abs(delta)}`}>
                    ▼
                  </span>
                )}
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                {entry.isInPit && (
                  <span className="px-1 py-0 bg-[#F59E0B] text-[#0E1116] text-[8px] font-black tracking-wide leading-tight">
                    PIT
                  </span>
                )}
                {entry.penaltySeconds > 0 && (
                  <span className="px-1 py-0 bg-[#FF2A2A]/90 text-white text-[8px] font-black tracking-wide leading-tight">
                    +{entry.penaltySeconds.toFixed(0)}s
                  </span>
                )}
                <span
                  className="w-3.5 h-3.5 flex items-center justify-center rounded-full border text-[8px] font-black"
                  style={{
                    borderColor: COMPOUND_COLORS[entry.compound],
                    color: COMPOUND_COLORS[entry.compound],
                  }}
                >
                  {entry.compound}
                </span>
                <span className={`w-[50px] text-right font-semibold ${entry.position === 1 ? 'text-slate-300' : 'text-slate-100'}`}>
                  {entry.isInPit ? 'IN PIT' : gapText}
                </span>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
