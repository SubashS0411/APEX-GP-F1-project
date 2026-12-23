import { Home, RotateCcw, Trophy } from 'lucide-react';
import type { RaceRewardSummary } from '../game/progression/Profile';
import type { StandingEntry } from '../game/types';
import { formatGap, formatRaceTime } from './formatTime';
import { Podium } from './Podium';

interface FinishScreenProps {
  results: StandingEntry[];
  loggedCollisionCount?: number;
  rewards?: RaceRewardSummary | null;
  championshipActionLabel?: string | null;
  onChampionshipAction?: () => void;
  onRaceAgain: () => void;
  onMainMenu: () => void;
}

export function FinishScreen({
  results,
  loggedCollisionCount = 0,
  rewards = null,
  championshipActionLabel = null,
  onChampionshipAction,
  onRaceAgain,
  onMainMenu,
}: FinishScreenProps) {
  const player = results.find((r) => r.isPlayer);
  const pos = player?.position ?? (results.length || 8);

  return (
    <div
      className="fixed inset-0 z-40 flex items-center justify-center bg-black/55 p-4"
      role="dialog"
      aria-label="Race Results"
    >
      <div className="gp-panel w-[min(760px,96vw)] max-h-[92vh] overflow-y-auto p-6">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-white/10 pb-4 mb-5">
          <div className="flex items-center gap-3">
            <div className="w-12 h-12 bg-[#FF2A2A] flex items-center justify-center">
              <Trophy className="w-6 h-6 text-white" />
            </div>
            <div>
              <div className="text-[11px] font-bold tracking-[0.18em] uppercase text-[#00E5FF]">
                Checkered Flag
              </div>
              <h2 className="text-3xl font-black tracking-[0.08em] uppercase text-white gp-num">
                Finished P{pos}
              </h2>
            </div>
          </div>

          <div className="text-right gp-num">
            <div className="text-[10px] tracking-[0.18em] uppercase text-slate-400">Total Time</div>
            <div className="text-xl font-black text-white">{formatRaceTime(player?.totalTime ?? null)}</div>
            <div className="text-xs text-[#D88BFF] font-bold">
              Best {formatRaceTime(player?.bestLapTime ?? null)}
            </div>
          </div>
        </div>

        {/* Top-3 Podium & Rewards Celebration */}
        <Podium results={results} rewards={rewards} />

        {/* Player Per-Lap Times */}
        {player && player.lapTimes.length > 0 && (
          <div className="grid grid-cols-3 sm:grid-cols-4 gap-2 mb-5 gp-num">
            {player.lapTimes.map((t, idx) => {
              const isBest = player.bestLapTime === t;
              return (
                <div
                  key={idx}
                  className={`px-3 py-2 border ${
                    isBest ? 'bg-[#B026FF]/20 border-[#B026FF]' : 'bg-[#0E1116] border-white/10'
                  }`}
                >
                  <div className="text-[10px] tracking-widest uppercase text-slate-400">Lap {idx + 1}</div>
                  <div className={`text-sm font-bold ${isBest ? 'text-[#E3AEFF]' : 'text-white'}`}>
                    {formatRaceTime(t)}
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {/* Final Standings Table */}
        <div className="border border-white/10 mb-6 overflow-x-auto">
          <table className="w-full text-xs md:text-sm gp-num">
            <thead>
              <tr className="bg-[#0E1116] text-slate-400 text-[10px] tracking-[0.16em] uppercase">
                <th className="py-2 px-3 text-left">Pos</th>
                <th className="py-2 px-3 text-left">Driver</th>
                <th className="py-2 px-3 text-left hidden sm:table-cell">Team</th>
                <th className="py-2 px-2 text-right">Ovt.</th>
                <th className="py-2 px-2 text-right">Col.</th>
                <th className="py-2 px-2 text-right">Pits</th>
                <th className="py-2 px-2 text-right">Pen.</th>
                <th className="py-2 px-3 text-right">Gap</th>
                <th className="py-2 px-3 text-right">Best Lap</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/5">
              {results.map((entry) => (
                <tr key={entry.id} className={entry.isPlayer ? 'bg-[#00E5FF]/15' : ''}>
                  <td className="py-2 px-3 font-black text-white">P{entry.position}</td>
                  <td className="py-2 px-3">
                    <div className="flex items-center gap-2">
                      <span className="w-1.5 h-4 shrink-0" style={{ backgroundColor: entry.primaryColor }} />
                      <span className={`font-bold ${entry.isPlayer ? 'text-[#00E5FF]' : 'text-white'}`}>
                        {entry.name}
                      </span>
                    </div>
                  </td>
                  <td className="py-2 px-3 text-slate-400 hidden sm:table-cell">{entry.team}</td>
                  <td className="py-2 px-2 text-right text-slate-300">{entry.overtakes}</td>
                  <td className={`py-2 px-2 text-right ${entry.collisions > 0 ? 'text-[#F59E0B] font-semibold' : 'text-slate-500'}`}>
                    {entry.collisions > 0 ? entry.collisions : '--'}
                  </td>
                  <td className="py-2 px-2 text-right text-slate-300">{entry.pitStops}</td>
                  <td className={`py-2 px-2 text-right font-bold ${entry.penaltySeconds > 0 ? 'text-[#FF4D4D]' : 'text-slate-500'}`}>
                    {entry.penaltySeconds > 0 ? `+${entry.penaltySeconds.toFixed(0)}s` : '--'}
                  </td>
                  <td className="py-2 px-3 text-right text-slate-200">
                    {entry.position === 1 ? formatRaceTime(entry.totalTime) : formatGap(entry.gapSeconds)}
                  </td>
                  <td
                    className={`py-2 px-3 text-right font-semibold ${
                      entry.hasFastestLap ? 'text-[#D88BFF]' : 'text-slate-300'
                    }`}
                  >
                    {formatRaceTime(entry.bestLapTime)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="flex items-center justify-between text-[11px] text-slate-400 mb-4 gp-num">
          <span>Logged collisions: {loggedCollisionCount}</span>
          <span>
            {player && player.penaltySeconds > 0
              ? `Your penalties applied: +${player.penaltySeconds.toFixed(0)}s`
              : 'Clean race · No player penalties'}
          </span>
        </div>

        <div className="flex flex-wrap gap-3">
          {championshipActionLabel && onChampionshipAction && (
            <button
              type="button"
              onClick={onChampionshipAction}
              className="gp-btn-primary flex-1 py-3 flex items-center justify-center gap-2 text-sm font-bold tracking-[0.14em] uppercase whitespace-nowrap cursor-pointer"
            >
              <Trophy className="w-4 h-4" />
              <span>{championshipActionLabel}</span>
            </button>
          )}
          <button
            type="button"
            data-start="true"
            onClick={onRaceAgain}
            className={`${championshipActionLabel ? 'gp-btn-secondary' : 'gp-btn-primary'} flex-1 py-3 flex items-center justify-center gap-2 text-sm font-bold tracking-[0.14em] uppercase whitespace-nowrap cursor-pointer`}
          >
            <RotateCcw className="w-4 h-4" />
            <span>Race Again</span>
          </button>
          <button
            type="button"
            onClick={onMainMenu}
            className="gp-btn-secondary flex-1 py-3 flex items-center justify-center gap-2 text-sm font-semibold tracking-[0.14em] uppercase whitespace-nowrap cursor-pointer"
          >
            <Home className="w-4 h-4" />
            <span>Main Menu</span>
          </button>
        </div>
      </div>
    </div>
  );
}
