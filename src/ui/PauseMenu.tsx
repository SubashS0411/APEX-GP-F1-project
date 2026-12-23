import { Home, Play, RotateCcw, Volume2, VolumeX } from 'lucide-react';
import { AMBIENT_ACTIVITY_LABELS, type AmbientSettings } from '../game/ambient/types';
import type { CircuitTheme } from '../game/track/circuits';
import type { GraphicsQuality, TimeOfDay } from '../game/types';

interface PauseMenuProps {
  graphicsQuality: GraphicsQuality;
  timeOfDay: TimeOfDay;
  muted: boolean;
  ambientVolume?: number;
  paMuted?: boolean;
  ambientSettings?: AmbientSettings;
  circuitTheme?: CircuitTheme;
  onResume: () => void;
  onRestart: () => void;
  onMainMenu: () => void;
  onToggleMute: () => void;
  onChangeQuality: (q: GraphicsQuality) => void;
  onChangeTimeOfDay: (tod: TimeOfDay) => void;
  onChangeAmbientVolume?: (v: number) => void;
  onTogglePaMute?: () => void;
  onChangeAmbientSettings?: (s: AmbientSettings) => void;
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
  ambientVolume = 0.45,
  paMuted = true,
  ambientSettings,
  onResume,
  onRestart,
  onMainMenu,
  onToggleMute,
  onChangeQuality,
  onChangeTimeOfDay,
  onChangeAmbientVolume,
  onTogglePaMute,
  onChangeAmbientSettings,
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

        <div className="mb-4">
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

        {(onChangeAmbientVolume || onTogglePaMute || (ambientSettings && onChangeAmbientSettings)) && (
          <div className="mb-5 space-y-2.5 border-t border-white/10 pt-3">
            {onChangeAmbientVolume && (
              <div className="flex items-center justify-between gap-3 text-[10px] font-bold uppercase text-slate-300">
                <span>Ambient Vol</span>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.05}
                  value={ambientVolume}
                  onChange={(e) => onChangeAmbientVolume(Number(e.target.value))}
                  className="w-32 accent-[#00E5FF]"
                />
                <span className="font-mono w-8 text-right">{Math.round(ambientVolume * 100)}%</span>
              </div>
            )}
            <div className="flex items-center gap-2">
              {onTogglePaMute && (
                <button
                  type="button"
                  onClick={onTogglePaMute}
                  className={`flex-1 py-1.5 text-[10px] font-bold uppercase border cursor-pointer ${
                    !paMuted
                      ? 'bg-[#00E5FF] text-[#0E1116] border-[#00E5FF]'
                      : 'bg-[#0E1116] text-slate-300 border-white/15'
                  }`}
                >
                  PA Voice: {paMuted ? 'Off' : 'On'}
                </button>
              )}
              {ambientSettings && onChangeAmbientSettings && (
                <button
                  type="button"
                  onClick={() =>
                    onChangeAmbientSettings({ ...ambientSettings, enabled: !ambientSettings.enabled })
                  }
                  className={`flex-1 py-1.5 text-[10px] font-bold uppercase border cursor-pointer ${
                    ambientSettings.enabled
                      ? 'bg-[#22C55E] text-[#0A160E] border-[#22C55E]'
                      : 'bg-[#0E1116] text-slate-300 border-white/15'
                  }`}
                >
                  Living World: {ambientSettings.enabled ? 'On' : 'Off'}
                </button>
              )}
            </div>
            {ambientSettings && ambientSettings.enabled && onChangeAmbientSettings && (
              <div className="grid grid-cols-2 gap-1 max-h-24 overflow-y-auto pr-1">
                {(Object.keys(AMBIENT_ACTIVITY_LABELS) as (keyof typeof AMBIENT_ACTIVITY_LABELS)[]).map((id) => (
                  <label key={id} className="flex items-center gap-1.5 text-[9px] text-slate-300 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={Boolean(ambientSettings.toggles[id])}
                      onChange={(e) =>
                        onChangeAmbientSettings({
                          ...ambientSettings,
                          toggles: { ...ambientSettings.toggles, [id]: e.target.checked },
                        })
                      }
                      className="accent-[#00E5FF]"
                    />
                    <span className="truncate">{AMBIENT_ACTIVITY_LABELS[id]}</span>
                  </label>
                ))}
              </div>
            )}
          </div>
        )}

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
