import { Play, RotateCcw, Trophy, X } from 'lucide-react';
import type { ChampionshipState } from '../game/modes/Championship';
import { getCircuitById } from '../game/track/circuits';

interface ChampionshipModalProps {
  state: ChampionshipState;
  onStartRound: () => void;
  onNewSeason: () => void;
  onClose: () => void;
}

export function ChampionshipModal({
  state,
  onStartRound,
  onNewSeason,
  onClose,
}: ChampionshipModalProps) {
  const nextCircuit = getCircuitById(state.rounds[state.currentRound] ?? state.rounds[0]);
  const champion = state.completed ? state.driverStandings[0] : null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#0E1116]/85 p-4 pointer-events-auto"
      role="dialog"
      aria-label="Championship Season"
    >
      <div className="gp-panel w-full max-w-3xl max-h-[90vh] overflow-y-auto border-t-2 border-t-[#FFD000] p-5">
        <div className="flex items-center justify-between pb-3 mb-4 border-b border-white/10">
          <div className="flex items-center gap-2.5">
            <Trophy className="w-5 h-5 text-[#FFD000]" />
            <div>
              <h2 className="text-lg font-black italic uppercase tracking-[0.12em] text-white">
                Championship — Season {state.seasonNumber}
              </h2>
              <p className="text-[11px] text-slate-400">
                {state.completed
                  ? 'All 6 rounds complete!'
                  : `Round ${state.currentRound + 1} / ${state.rounds.length}: ${nextCircuit.name} (${nextCircuit.country})`}
              </p>
            </div>
          </div>
          <button type="button" onClick={onClose} className="p-1 text-slate-400 hover:text-white cursor-pointer">
            <X className="w-5 h-5" />
          </button>
        </div>

        {champion && (
          <div className="mb-4 p-4 bg-[#FFD000]/15 border border-[#FFD000] text-center">
            <div className="text-[10px] font-black uppercase tracking-[0.2em] text-[#FFD000]">
              Season Champion Trophy
            </div>
            <div className="text-2xl font-black text-white mt-1">
              {champion.name} ({champion.team}) — {champion.points} PTS
            </div>
          </div>
        )}

        {/* 6-Race Calendar */}
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 mb-4">
          {state.rounds.map((cid, idx) => {
            const c = getCircuitById(cid);
            const done = idx < state.history.length;
            const current = !state.completed && idx === state.currentRound;
            return (
              <div
                key={cid}
                className={`p-2.5 border text-xs ${
                  current
                    ? 'bg-[#00E5FF]/15 border-[#00E5FF]'
                    : done
                      ? 'bg-[#22C55E]/10 border-[#22C55E]/40'
                      : 'bg-[#0E1116] border-white/10'
                }`}
              >
                <div className="text-[9px] font-mono uppercase text-slate-400">
                  R{idx + 1} · {done ? 'Done' : current ? 'Next' : 'Pending'}
                </div>
                <div className="font-bold text-white truncate">{c.name}</div>
                <div className="text-[10px] text-slate-400">{c.country} · {c.theme}</div>
              </div>
            );
          })}
        </div>

        {/* Driver & Team Standings */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mb-5">
          <div className="border border-white/10 p-3 bg-[#0A0D12]">
            <div className="text-[10px] font-black uppercase tracking-[0.16em] text-[#00E5FF] mb-2">
              Driver Standings
            </div>
            {state.driverStandings.length === 0 ? (
              <p className="text-xs text-slate-500">Complete Round 1 to score points.</p>
            ) : (
              <div className="space-y-1 text-xs font-mono">
                {state.driverStandings.map((d, i) => (
                  <div key={d.id} className={`flex justify-between px-2 py-1 ${d.isHuman ? 'bg-[#00E5FF]/15 text-[#00E5FF]' : 'text-slate-200'}`}>
                    <span>P{i + 1} {d.code} {d.isHuman ? '(H)' : ''}</span>
                    <span className="font-black">{d.points} pts</span>
                  </div>
                ))}
              </div>
            )}
          </div>
          <div className="border border-white/10 p-3 bg-[#0A0D12]">
            <div className="text-[10px] font-black uppercase tracking-[0.16em] text-[#FFD000] mb-2">
              Team Standings
            </div>
            {state.teamStandings.length === 0 ? (
              <p className="text-xs text-slate-500">Complete Round 1 to score points.</p>
            ) : (
              <div className="space-y-1 text-xs font-mono">
                {state.teamStandings.map((t, i) => (
                  <div key={t.team} className="flex justify-between px-2 py-1 text-slate-200">
                    <span className="truncate">{i + 1}. {t.team}</span>
                    <span className="font-black">{t.points} pts</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        <div className="flex items-center justify-between gap-3 pt-3 border-t border-white/10">
          <button
            type="button"
            onClick={onNewSeason}
            className="gp-btn-secondary px-4 py-2 text-xs font-bold uppercase inline-flex items-center gap-1.5 cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            New Season
          </button>
          {!state.completed && (
            <button
              type="button"
              onClick={onStartRound}
              className="gp-btn-primary px-6 py-2.5 text-xs font-black uppercase inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Play className="w-4 h-4 fill-current" />
              Race Round {state.currentRound + 1}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
