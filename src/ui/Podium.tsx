import { Award, Trophy } from 'lucide-react';
import type { RaceRewardSummary } from '../game/progression/Profile';
import type { StandingEntry } from '../game/types';

interface PodiumProps {
  results: StandingEntry[];
  rewards: RaceRewardSummary | null;
}

export function Podium({ results, rewards }: PodiumProps) {
  const top3 = results.slice(0, 3);
  const p1 = top3[0];
  const p2 = top3[1];
  const p3 = top3[2];
  if (!p1) return null;

  const steps = [
    { entry: p2, rank: 2, height: 'h-20', bg: 'bg-slate-400/20 border-slate-300/60', accent: '#CBD5E1' },
    { entry: p1, rank: 1, height: 'h-28', bg: 'bg-[#FFD000]/20 border-[#FFD000]', accent: '#FFD000' },
    { entry: p3, rank: 3, height: 'h-14', bg: 'bg-amber-700/25 border-amber-500/70', accent: '#F59E0B' },
  ];

  return (
    <div className="mb-5 bg-[#0A0E16] border border-white/10 p-4 relative overflow-hidden">
      <div className="text-[10px] font-black uppercase tracking-[0.2em] text-[#00E5FF] text-center mb-3 flex items-center justify-center gap-1.5">
        <Trophy className="w-3.5 h-3.5 text-[#FFD000]" />
        <span>Grand Prix Podium Celebration</span>
      </div>

      <div className="grid grid-cols-3 gap-2 items-end max-w-md mx-auto">
        {steps.map(({ entry, rank, height, bg, accent }) => (
          <div key={rank} className="flex flex-col items-center">
            {entry && (
              <div className="text-center mb-1.5">
                <div
                  className="w-3 h-3 mx-auto mb-1 rounded-full"
                  style={{ backgroundColor: entry.primaryColor }}
                />
                <div className="text-xs font-black text-white truncate max-w-[110px]">
                  {entry.code}
                </div>
                <div className="text-[9px] text-slate-400 truncate max-w-[110px]">{entry.team}</div>
              </div>
            )}
            <div className={`w-full ${height} ${bg} border-t-2 flex items-center justify-center`}>
              <span className="text-2xl font-black font-mono" style={{ color: accent }}>
                P{rank}
              </span>
            </div>
          </div>
        ))}
      </div>

      {rewards && (
        <div className="mt-4 pt-3 border-t border-white/10 flex flex-wrap items-center justify-center gap-3 text-xs font-mono">
          <span className="px-2 py-0.5 bg-[#22C55E]/15 border border-[#22C55E]/40 text-[#4ADE80] font-bold">
            +{rewards.creditsEarned} CR
          </span>
          <span className="px-2 py-0.5 bg-[#00E5FF]/15 border border-[#00E5FF]/40 text-[#00E5FF] font-bold">
            +{rewards.xpEarned} XP
          </span>
          {rewards.leveledUp && (
            <span className="px-2 py-0.5 bg-[#FFD000]/20 border border-[#FFD000] text-[#FFD000] font-black uppercase">
              Level Up!
            </span>
          )}
          {rewards.newAchievements.map((a) => (
            <span
              key={a.id}
              className="inline-flex items-center gap-1 px-2 py-0.5 bg-[#A855F7]/20 border border-[#A855F7] text-[#E9D5FF] text-[10px] font-bold"
            >
              <Award className="w-3 h-3" />
              {a.title} (+{a.rewardCredits} CR)
            </span>
          ))}
        </div>
      )}
    </div>
  );
}
