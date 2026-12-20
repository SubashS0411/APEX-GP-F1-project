import { useState } from 'react';
import { Keyboard, Play, X } from 'lucide-react';
import { AI_CONFIG } from '../game/ai/aiConfig';
import type { TyreCompound } from '../game/config';
import type { WeatherMode } from '../game/effects/WeatherSystem';
import type { DifficultyLevel, GraphicsQuality, GridPreference, TimeOfDay } from '../game/types';

interface IntroScreenProps {
  timeOfDay: TimeOfDay;
  graphicsQuality: GraphicsQuality;
  difficulty: DifficultyLevel;
  totalLaps: number;
  gridPreference: GridPreference;
  weatherMode: WeatherMode;
  startingCompound: TyreCompound;
  onChangeTimeOfDay: (tod: TimeOfDay) => void;
  onChangeQuality: (q: GraphicsQuality) => void;
  onChangeDifficulty: (d: DifficultyLevel) => void;
  onChangeLaps: (laps: number) => void;
  onChangeGrid: (grid: GridPreference) => void;
  onChangeWeather: (w: WeatherMode) => void;
  onChangeCompound: (c: TyreCompound) => void;
  onStart: () => void;
}

const TIME_OPTIONS: { id: TimeOfDay; label: string }[] = [
  { id: 'midday', label: 'Midday' },
  { id: 'golden', label: 'Golden' },
  { id: 'sunset', label: 'Sunset' },
  { id: 'night', label: 'Night' },
];

const QUALITY_OPTIONS: { id: GraphicsQuality; label: string }[] = [
  { id: 'low', label: 'Low' },
  { id: 'medium', label: 'Medium' },
  { id: 'high', label: 'High' },
  { id: 'ultra', label: 'Ultra' },
];

const DIFFICULTY_OPTIONS: { id: DifficultyLevel; label: string }[] = [
  { id: 'rookie', label: 'Rookie' },
  { id: 'pro', label: 'Pro' },
  { id: 'legend', label: 'Legend' },
];

const GRID_OPTIONS: { id: GridPreference; label: string }[] = [
  { id: 'front', label: 'Front (P2)' },
  { id: 'middle', label: 'Mid (P4)' },
  { id: 'back', label: 'Back (P8)' },
];

const WEATHER_OPTIONS: { id: WeatherMode; label: string }[] = [
  { id: 'clear', label: 'Clear' },
  { id: 'dynamic', label: 'Dynamic' },
  { id: 'rain', label: 'Rain' },
];

const COMPOUND_OPTIONS: { id: TyreCompound; label: string; color: string }[] = [
  { id: 'S', label: 'Soft', color: '#FF2A2A' },
  { id: 'M', label: 'Med', color: '#FFD000' },
  { id: 'H', label: 'Hard', color: '#F4F6F9' },
  { id: 'W', label: 'Wet', color: '#38BDF8' },
];

const CONTROLS = [
  { keys: 'W / Up', action: 'Accelerate' },
  { keys: 'S / Down', action: 'Brake / Reverse' },
  { keys: 'A / D or Left / Right', action: 'Steer' },
  { keys: 'Space', action: 'Handbrake / Drift' },
  { keys: 'Shift', action: 'Boost / ERS' },
  { keys: 'B', action: 'Box / Request Pit Stop' },
  { keys: 'T', action: 'Cycle Next Tyre Compound' },
  { keys: 'C', action: 'Toggle Chase / Cockpit Cam' },
  { keys: 'R', action: 'Reset Car to Track' },
  { keys: 'P / Esc', action: 'Pause' },
  { keys: 'M', action: 'Mute / Unmute Audio' },
  { keys: 'F3', action: 'Toggle FPS / Perf Overlay' },
  { keys: 'F4', action: 'Toggle AI Racing Line Debug' },
];

export function IntroScreen({
  timeOfDay,
  graphicsQuality,
  difficulty,
  totalLaps,
  gridPreference,
  weatherMode,
  startingCompound,
  onChangeTimeOfDay,
  onChangeQuality,
  onChangeDifficulty,
  onChangeLaps,
  onChangeGrid,
  onChangeWeather,
  onChangeCompound,
  onStart,
}: IntroScreenProps) {
  const [showControls, setShowControls] = useState(false);

  return (
    <div className="fixed inset-0 z-30 flex flex-col justify-between pointer-events-none">
      <div
        className="absolute inset-0 pointer-events-none"
        style={{
          background:
            'linear-gradient(105deg, rgba(14,17,22,0.82) 0%, rgba(14,17,22,0.46) 44%, rgba(14,17,22,0.08) 76%, rgba(14,17,22,0.28) 100%)',
        }}
      />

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

          <p className="text-sm md:text-base text-slate-200 tracking-wide mb-4 max-w-md">
            Eight open-wheel contenders. Strategic AI racing, slipstream battles, and procedural circuit physics.
          </p>

          {/* Race Settings & Visual Selectors */}
          <div className="flex flex-col gap-2.5 mb-5 max-w-sm">
            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <div className="text-[10px] font-bold tracking-[0.16em] uppercase text-slate-300 mb-1">
                  Difficulty
                </div>
                <div className="grid grid-cols-3 gap-1">
                  {DIFFICULTY_OPTIONS.map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      data-difficulty={opt.id}
                      onClick={() => onChangeDifficulty(opt.id)}
                      className={`py-1.5 text-[10px] font-bold tracking-wider uppercase cursor-pointer border transition-colors ${
                        difficulty === opt.id
                          ? 'bg-[#00E5FF] text-[#0E1116] border-[#00E5FF]'
                          : 'bg-[#0E1116]/90 text-slate-200 border-white/15 hover:border-white/40'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <div className="text-[10px] font-bold tracking-[0.16em] uppercase text-slate-300 mb-1">
                  Race Laps
                </div>
                <div className="grid grid-cols-3 gap-1">
                  {AI_CONFIG.lapOptions.map((laps) => (
                    <button
                      key={laps}
                      type="button"
                      data-laps={laps}
                      onClick={() => onChangeLaps(laps)}
                      className={`py-1.5 text-[10px] font-bold tracking-wider uppercase cursor-pointer border transition-colors ${
                        totalLaps === laps
                          ? 'bg-[#00E5FF] text-[#0E1116] border-[#00E5FF]'
                          : 'bg-[#0E1116]/90 text-slate-200 border-white/15 hover:border-white/40'
                      }`}
                    >
                      {laps}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div>
              <div className="text-[10px] font-bold tracking-[0.16em] uppercase text-slate-300 mb-1">
                Starting Grid
              </div>
              <div className="grid grid-cols-3 gap-1.5">
                {GRID_OPTIONS.map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    data-grid={opt.id}
                    onClick={() => onChangeGrid(opt.id)}
                    className={`py-1.5 text-[10px] font-bold tracking-wider uppercase cursor-pointer border transition-colors ${
                      gridPreference === opt.id
                        ? 'bg-[#00E5FF] text-[#0E1116] border-[#00E5FF]'
                        : 'bg-[#0E1116]/90 text-slate-200 border-white/15 hover:border-white/40'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <div className="text-[10px] font-bold tracking-[0.16em] uppercase text-slate-300 mb-1">
                  Weather
                </div>
                <div className="grid grid-cols-3 gap-1">
                  {WEATHER_OPTIONS.map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      data-weather={opt.id}
                      onClick={() => onChangeWeather(opt.id)}
                      className={`py-1.5 text-[10px] font-bold tracking-wider uppercase cursor-pointer border transition-colors ${
                        weatherMode === opt.id
                          ? 'bg-[#00E5FF] text-[#0E1116] border-[#00E5FF]'
                          : 'bg-[#0E1116]/90 text-slate-200 border-white/15 hover:border-white/40'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <div className="text-[10px] font-bold tracking-[0.16em] uppercase text-slate-300 mb-1">
                  Starting Tyre
                </div>
                <div className="grid grid-cols-4 gap-1">
                  {COMPOUND_OPTIONS.map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      data-compound={opt.id}
                      onClick={() => onChangeCompound(opt.id)}
                      className={`py-1.5 text-[10px] font-black tracking-wider uppercase cursor-pointer border transition-colors ${
                        startingCompound === opt.id
                          ? 'bg-[#00E5FF] text-[#0E1116] border-[#00E5FF]'
                          : 'bg-[#0E1116]/90 text-slate-200 border-white/15 hover:border-white/40'
                      }`}
                    >
                      {startingCompound !== opt.id && (
                        <span className="mr-0.5" style={{ color: opt.color }}>●</span>
                      )}
                      {opt.id}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div>
              <div className="text-[10px] font-bold tracking-[0.16em] uppercase text-slate-300 mb-1">
                Time of Day
              </div>
              <div className="grid grid-cols-4 gap-1.5">
                {TIME_OPTIONS.map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    data-tod={opt.id}
                    onClick={() => onChangeTimeOfDay(opt.id)}
                    className={`py-1.5 text-[10px] font-bold tracking-wider uppercase cursor-pointer border transition-colors ${
                      timeOfDay === opt.id
                        ? 'bg-[#00E5FF] text-[#0E1116] border-[#00E5FF]'
                        : 'bg-[#0E1116]/90 text-slate-200 border-white/15 hover:border-white/40'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <div className="text-[10px] font-bold tracking-[0.16em] uppercase text-slate-300 mb-1">
                Graphics Quality
              </div>
              <div className="grid grid-cols-4 gap-1.5">
                {QUALITY_OPTIONS.map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    data-quality={opt.id}
                    onClick={() => onChangeQuality(opt.id)}
                    className={`py-1.5 text-[10px] font-bold tracking-wider uppercase cursor-pointer border transition-colors ${
                      graphicsQuality === opt.id
                        ? 'bg-[#00E5FF] text-[#0E1116] border-[#00E5FF]'
                        : 'bg-[#0E1116]/90 text-slate-200 border-white/15 hover:border-white/40'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>
          </div>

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

      <footer className="relative z-10 px-8 md:px-16 pb-5 text-xs tracking-wider text-slate-200/90">
        W/↑ Gas · S/↓ Brake · A/D Steer · Space Drift · Shift ERS · B Box · T Tyre · C Cam · P Pause · F3 Perf · F4 AI
      </footer>
    </div>
  );
}
