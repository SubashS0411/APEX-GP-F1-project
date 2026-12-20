import { Timer } from 'lucide-react';
import type { StandingEntry } from '../game/types';
import { formatRaceTime } from './formatTime';

interface FastestLapBannerProps {
  standings: StandingEntry[];
}

export function FastestLapBanner({ standings }: FastestLapBannerProps) {
  const fastest = standings.find((s) => s.hasFastestLap && s.bestLapTime !== null);

  return (
    <div className="gp-fastest-banner flex items-stretch overflow-hidden select-none pointer-events-none">
      {/* Purple Stopwatch Icon Cap */}
      <div
        className={`w-8 flex items-center justify-center shrink-0 ${
          fastest ? 'bg-[#9333EA]' : 'bg-[#6B21A8]/85'
        }`}
      >
        <Timer className="w-4 h-4 text-white stroke-[2.5]" />
      </div>

      <div className="flex items-center justify-between gap-2.5 px-2.5 py-1 flex-1 min-w-0">
        <span
          className={`text-[10px] font-black italic tracking-[0.16em] uppercase whitespace-nowrap ${
            fastest ? 'text-[#E879F9]' : 'text-[#D8B4FE]'
          }`}
        >
          Fastest Lap
        </span>

        {fastest ? (
          <div className="flex items-center gap-2 min-w-0 gp-num">
            <span className="text-[11px] font-black text-white tracking-wider truncate">
              {fastest.code}
            </span>
            <span className="text-[12px] font-black italic text-white whitespace-nowrap">
              {formatRaceTime(fastest.bestLapTime)}
            </span>
          </div>
        ) : (
          <span className="text-[11px] font-bold text-slate-300/80 gp-num whitespace-nowrap">
            --:--.---
          </span>
        )}
      </div>
    </div>
  );
}
