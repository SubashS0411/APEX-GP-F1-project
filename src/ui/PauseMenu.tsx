import { Home, Play, RotateCcw, Volume2, VolumeX } from 'lucide-react';
import type { GraphicsQuality, TimeOfDay } from '../game/types';

interface PauseMenuProps {
  graphicsQuality: GraphicsQuality;
  timeOfDay: TimeOfDay;
  muted: boolean;
  onResume: () => void;
  onRestart: () => void;
  onMainMenu: () => void;
  onToggleMute: () => void;
  onChangeQuality: (q: GraphicsQuality) => void;
  onChangeTimeOfDay: (tod: TimeOfDay) => void;
}

const QUALITY_LEVELS: GraphicsQuality[] = ['low', 'medium', 'high', 'ultra'];
const TIME_LEVELS: { id: TimeOfDay; label: string }[] = [
  { id: 'midday', label: 'Midday' },
  { id: 'golden', label: 'Golden' },
  { id: 'sunset', label: 'Sunset' },
  { id: 'night', label: 'Night' },
];

export function PauseMenu({
  graphicsQuality,
  timeOfDay,
  muted,
  onResume,
  onRestart,
  onMainMenu,
  onToggleMute,
  onChangeQuality,
  onChangeTimeOfDay,
}: PauseMenuProps) {
  return (
    <div
      className="fixed inset-0 z-40 flex items-center justify-center bg-black/60"
      role="dialog"
      aria-label="Race Paused"
    >
      <div className="gp-panel w-[min(400px,92vw)] p-6">
        <div className="flex items-center justify-between border-b border-white/10 pb-3 mb-5">
          <h2 className="text-xl font-black tracking-[0.18em] uppercase text-white">Paused</h2>
          <button
            type="button"
            aria-label={muted ? 'Unmute audio' : 'Mute audio'}
            onClick={onToggleMute}
            className="gp-btn-secondary p-2 cursor-pointer"
          >
            {muted ? <VolumeX className="w-4 h-4 text-[#FF2A2A]" /> : <Volume2 className="w-4 h-4 text-[#00E5FF]" />}
          </button>
        </div>

        <div className="mb-4">
          <div className="text-[11px] font-bold tracking-[0.14em] uppercase text-slate-400 mb-2">
            Time of Day
          </div>
          <div className="grid grid-cols-4 gap-1.5">
            {TIME_LEVELS.map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => onChangeTimeOfDay(opt.id)}
                className={`py-2 text-[10px] font-bold tracking-wider uppercase cursor-pointer border ${
                  timeOfDay === opt.id
                    ? 'bg-[#00E5FF] text-[#0E1116] border-[#00E5FF]'
                    : 'bg-[#0E1116] text-slate-300 border-white/15 hover:border-white/35'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        <div className="mb-5">
          <div className="text-[11px] font-bold tracking-[0.14em] uppercase text-slate-400 mb-2">
            Graphics Quality
          </div>
          <div className="grid grid-cols-4 gap-1.5">
            {QUALITY_LEVELS.map((q) => (
              <button
                key={q}
                type="button"
                onClick={() => onChangeQuality(q)}
                className={`py-2 text-[10px] font-bold tracking-wider uppercase cursor-pointer border ${
                  graphicsQuality === q
                    ? 'bg-[#00E5FF] text-[#0E1116] border-[#00E5FF]'
                    : 'bg-[#0E1116] text-slate-300 border-white/15 hover:border-white/35'
                }`}
              >
                {q}
              </button>
            ))}
          </div>
        </div>

        <div className="flex flex-col gap-2.5">
          <button
            type="button"
            onClick={onResume}
            className="gp-btn-primary w-full py-3 flex items-center justify-center gap-2 text-sm font-bold tracking-[0.14em] uppercase cursor-pointer"
          >
            <Play className="w-4 h-4 fill-current" />
            <span>Resume</span>
          </button>
          <button
            type="button"
            onClick={onRestart}
            className="gp-btn-secondary w-full py-3 flex items-center justify-center gap-2 text-sm font-semibold tracking-[0.14em] uppercase cursor-pointer"
          >
            <RotateCcw className="w-4 h-4 text-[#00E5FF]" />
            <span>Restart Race</span>
          </button>
          <button
            type="button"
            onClick={onMainMenu}
            className="gp-btn-secondary w-full py-3 flex items-center justify-center gap-2 text-sm font-semibold tracking-[0.14em] uppercase cursor-pointer"
          >
            <Home className="w-4 h-4" />
            <span>Main Menu</span>
          </button>
        </div>
      </div>
    </div>
  );
}
