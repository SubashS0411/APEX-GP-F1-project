import { useEffect, useState } from 'react';
import { Car, ChevronLeft, ChevronRight, Keyboard, Play, Smartphone, Trophy, User, X } from 'lucide-react';
import { AI_CONFIG } from '../game/ai/aiConfig';
import type { TyreCompound } from '../game/config';
import type { WeatherMode } from '../game/effects/WeatherSystem';
import type { ArcadeRulesConfig, GameModeId } from '../game/modes/types';
import { CIRCUIT_LIST, type CircuitId } from '../game/track/circuits';
import type { DifficultyLevel, GraphicsQuality, GridPreference, TimeOfDay } from '../game/types';

interface IntroScreenProps {
  timeOfDay: TimeOfDay;
  graphicsQuality: GraphicsQuality;
  difficulty: DifficultyLevel;
  totalLaps: number;
  gridPreference: GridPreference;
  weatherMode: WeatherMode;
  startingCompound: TyreCompound;
  circuitId?: CircuitId;
  gameMode?: GameModeId;
  arcadeRules?: ArcadeRulesConfig;
  dailyTitle?: string | null;
  playerLevel?: number;
  playerCredits?: number;
  equippedCarColor?: string;
  equippedCarName?: string;
  onChangeTimeOfDay: (tod: TimeOfDay) => void;
  onChangeQuality: (q: GraphicsQuality) => void;
  onChangeDifficulty: (d: DifficultyLevel) => void;
  onChangeLaps: (laps: number) => void;
  onChangeGrid: (grid: GridPreference) => void;
  onChangeWeather: (w: WeatherMode) => void;
  onChangeCompound: (c: TyreCompound) => void;
  onChangeCircuit?: (id: CircuitId) => void;
  onChangeGameMode?: (mode: GameModeId) => void;
  onChangeArcadeRules?: (rules: ArcadeRulesConfig) => void;
  onOpenCarSelect?: () => void;
  onOpenChampionship?: () => void;
  onOpenProfile?: () => void;
  onStart: () => void;
  onOpenParty?: () => void;
}

type SetupStepId = 'difficulty' | 'grid' | 'laps' | 'weather' | 'compound' | 'tod' | 'quality';

const SETUP_STEPS: { id: SetupStepId; title: string; subtitle: string }[] = [
  { id: 'difficulty', title: 'AI Difficulty', subtitle: 'Choose how hard the field pushes through every stint.' },
  { id: 'grid', title: 'Starting Grid', subtitle: 'Pick your launch slot on the starting straight.' },
  { id: 'laps', title: 'Race Distance', subtitle: 'Select how many laps decide the Grand Prix.' },
  { id: 'weather', title: 'Weather Forecast', subtitle: 'Set dry pace, changing skies, or full wet conditions.' },
  { id: 'compound', title: 'Starting Tyre', subtitle: 'Balance early grip against stint durability.' },
  { id: 'tod', title: 'Time of Day', subtitle: 'Preview live circuit lighting before lights out.' },
  { id: 'quality', title: 'Graphics Quality', subtitle: 'Tune shadows, reflections, and post-processing detail.' },
];

const TIME_OPTIONS: { id: TimeOfDay; label: string; desc: string }[] = [
  { id: 'midday', label: 'Midday', desc: 'Bright crisp daylight' },
  { id: 'golden', label: 'Golden', desc: 'Warm low afternoon sun' },
  { id: 'sunset', label: 'Sunset', desc: 'Dusk glow & track lights' },
  { id: 'night', label: 'Night', desc: 'Floodlights & glare' },
];

const QUALITY_OPTIONS: { id: GraphicsQuality; label: string; desc: string }[] = [
  { id: 'low', label: 'Low', desc: 'Fastest frame rate' },
  { id: 'medium', label: 'Medium', desc: 'Balanced speed & detail' },
  { id: 'high', label: 'High', desc: 'Sharp shadows & reflections' },
  { id: 'ultra', label: 'Ultra', desc: 'Maximum visual fidelity' },
];

const DIFFICULTY_OPTIONS: { id: DifficultyLevel; label: string; desc: string }[] = [
  { id: 'rookie', label: 'Rookie', desc: 'Forgiving AI pace & braking' },
  { id: 'pro', label: 'Pro', desc: 'Competitive pack battles' },
  { id: 'legend', label: 'Legend', desc: 'Full pace, zero rubber-band' },
];

const GRID_OPTIONS: { id: GridPreference; label: string; desc: string }[] = [
  { id: 'front', label: 'Front (P2)', desc: 'Challenge for Turn 1 lead' },
  { id: 'middle', label: 'Midfield (P4)', desc: 'Action on both sides' },
  { id: 'back', label: 'Back (P8)', desc: 'Charge through the whole pack' },
];

const WEATHER_OPTIONS: { id: WeatherMode; label: string; desc: string }[] = [
  { id: 'clear', label: 'Clear', desc: 'Dry asphalt all race' },
  { id: 'dynamic', label: 'Dynamic', desc: 'Dry, clouds, rain & drying' },
  { id: 'rain', label: 'Rain', desc: 'Wet track from Lap 1' },
];

const COMPOUND_OPTIONS: { id: TyreCompound; label: string; desc: string; color: string }[] = [
  { id: 'S', label: 'Soft (S)', desc: 'Peak grip, fast wear', color: '#FF2A2A' },
  { id: 'M', label: 'Medium (M)', desc: 'Balanced pace & life', color: '#FFD000' },
  { id: 'H', label: 'Hard (H)', desc: 'Long-stint durability', color: '#F4F6F9' },
  { id: 'W', label: 'Wet (W)', desc: 'Built for heavy rain', color: '#38BDF8' },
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

function lapDesc(laps: number): string {
  if (laps <= 3) return 'Quick sprint race';
  if (laps <= 5) return 'Standard strategy run';
  return 'Extended endurance GP';
}

export function IntroScreen({
  timeOfDay,
  graphicsQuality,
  difficulty,
  totalLaps,
  gridPreference,
  weatherMode,
  startingCompound,
  circuitId = 'apex_gp',
  gameMode = 'quick_race',
  arcadeRules,
  dailyTitle,
  playerLevel = 1,
  playerCredits = 0,
  equippedCarColor = '#E11D48',
  equippedCarName,
  onChangeTimeOfDay,
  onChangeQuality,
  onChangeDifficulty,
  onChangeLaps,
  onChangeGrid,
  onChangeWeather,
  onChangeCompound,
  onChangeCircuit,
  onChangeGameMode,
  onChangeArcadeRules,
  onOpenCarSelect,
  onOpenChampionship,
  onOpenProfile,
  onStart,
  onOpenParty,
}: IntroScreenProps) {
  const [showControls, setShowControls] = useState(false);
  /** -1 = clean landing home screen, 0..SETUP_STEPS.length-1 = single-question setup step */
  const [stepIndex, setStepIndex] = useState<number>(-1);

  const isWizardOpen = stepIndex >= 0;
  const isLastStep = stepIndex === SETUP_STEPS.length - 1;
  const activeStep = isWizardOpen ? SETUP_STEPS[stepIndex] : null;

  useEffect(() => {
    if (!isWizardOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        setStepIndex((prev) => (prev <= 0 ? -1 : prev - 1));
      } else if (e.key === 'Enter') {
        e.preventDefault();
        if (stepIndex >= SETUP_STEPS.length - 1) {
          onStart();
        } else {
          setStepIndex((prev) => prev + 1);
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isWizardOpen, stepIndex, onStart]);

  const handleNext = () => {
    if (isLastStep) {
      onStart();
    } else {
      setStepIndex((prev) => Math.min(SETUP_STEPS.length - 1, prev + 1));
    }
  };

  const handleBack = () => {
    setStepIndex((prev) => (prev <= 0 ? -1 : prev - 1));
  };

  return (
    <div className="fixed inset-0 z-30 flex flex-col justify-between pointer-events-none">
      <div
        className="absolute inset-0 pointer-events-none"
        style={{
          background:
            'linear-gradient(105deg, rgba(14,17,22,0.82) 0%, rgba(14,17,22,0.44) 44%, rgba(14,17,22,0.08) 76%, rgba(14,17,22,0.28) 100%)',
        }}
      />

      <main className="relative z-10 flex flex-1 items-center px-8 md:px-16">
        <div className="max-w-2xl w-full pointer-events-auto">
          <svg
            viewBox="0 0 460 112"
            className={`${isWizardOpen ? 'w-[min(280px,62vw)] mb-3' : 'w-[min(430px,82vw)] mb-4'} h-auto transition-all`}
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

          {!isWizardOpen ? (
            <>
              <p className="text-sm md:text-base text-slate-200 tracking-wide mb-4 max-w-lg">
                Six themed circuits, living ambient worlds, six game modes, broadcast overlays, and full driver progression.
              </p>

              {/* Mode Selector */}
              {onChangeGameMode && (
                <div className="flex flex-wrap gap-1.5 mb-3">
                  {([
                    ['quick_race', 'Quick Race'],
                    ['championship', 'Championship'],
                    ['time_trial', 'Time Trial'],
                    ['elimination', 'Elimination'],
                    ['drift_challenge', 'Drift'],
                    ['daily_challenge', 'Daily'],
                  ] as [GameModeId, string][]).map(([id, label]) => (
                    <button
                      key={id}
                      type="button"
                      onClick={() => onChangeGameMode(id)}
                      className={`px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider border cursor-pointer ${
                        gameMode === id
                          ? 'bg-[#00E5FF] text-[#0E1116] border-[#00E5FF]'
                          : 'bg-[#0E1116]/80 text-slate-300 border-white/15 hover:border-white/40'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              )}

              {/* Circuit Selector */}
              {onChangeCircuit && (
                <div className="flex flex-wrap gap-1.5 mb-3">
                  {CIRCUIT_LIST.map((c) => (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => onChangeCircuit(c.id)}
                      className={`px-2.5 py-1 text-[10px] font-mono uppercase border cursor-pointer ${
                        circuitId === c.id
                          ? 'bg-white text-[#0E1116] border-white font-black'
                          : 'bg-[#0E1116]/70 text-slate-300 border-white/15 hover:border-white/40'
                      }`}
                    >
                      {c.name}
                    </button>
                  ))}
                </div>
              )}

              {/* Arcade Toggle & Daily Hint */}
              <div className="flex flex-wrap items-center gap-3 mb-5 text-[11px] font-mono">
                {arcadeRules && onChangeArcadeRules && (
                  <button
                    type="button"
                    onClick={() => onChangeArcadeRules({ ...arcadeRules, enabled: !arcadeRules.enabled })}
                    className={`px-2.5 py-1 border text-[10px] font-bold uppercase cursor-pointer ${
                      arcadeRules.enabled
                        ? 'bg-[#FFD000] text-[#0E1116] border-[#FFD000]'
                        : 'bg-[#0E1116]/70 text-slate-300 border-white/20'
                    }`}
                  >
                    Rules: {arcadeRules.enabled ? 'Arcade (Turbo+Bonus)' : 'Simulation'}
                  </button>
                )}
                {gameMode === 'daily_challenge' && dailyTitle && (
                  <span className="px-2.5 py-1 bg-[#A855F7]/20 border border-[#A855F7]/60 text-[#E9D5FF] text-[10px]">
                    Daily: {dailyTitle}
                  </span>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  data-start="true"
                  onClick={() => setStepIndex(0)}
                  className="gp-btn-primary inline-flex items-center gap-2.5 px-7 py-3.5 text-sm font-bold tracking-[0.16em] uppercase whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Play className="w-4 h-4 fill-current" />
                  <span>Start Race</span>
                </button>

                {onOpenParty && (
                  <button
                    type="button"
                    data-party="true"
                    onClick={onOpenParty}
                    className="gp-btn-secondary inline-flex items-center gap-2 px-5 py-3.5 text-sm font-semibold tracking-[0.12em] uppercase whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <Smartphone className="w-4 h-4 text-[#00E5FF]" />
                    <span>Party Mode</span>
                  </button>
                )}

                {onOpenCarSelect && (
                  <button
                    type="button"
                    data-car-select="true"
                    onClick={onOpenCarSelect}
                    className="gp-btn-secondary inline-flex items-center gap-2 px-4 py-3.5 text-sm font-semibold tracking-[0.12em] uppercase whitespace-nowrap shrink-0 cursor-pointer"
                    style={{ borderColor: `${equippedCarColor}99` }}
                  >
                    <span
                      className="w-2.5 h-2.5 rounded-full shrink-0"
                      style={{ backgroundColor: equippedCarColor, boxShadow: `0 0 8px ${equippedCarColor}` }}
                    />
                    <Car className="w-4 h-4" style={{ color: equippedCarColor }} />
                    <span>Car Selection{equippedCarName ? ` · ${equippedCarName}` : ''}</span>
                  </button>
                )}

                {onOpenChampionship && (
                  <button
                    type="button"
                    onClick={onOpenChampionship}
                    className="gp-btn-secondary inline-flex items-center gap-2 px-4 py-3.5 text-sm font-semibold tracking-[0.12em] uppercase whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <Trophy className="w-4 h-4 text-[#FFD000]" />
                    <span>Season</span>
                  </button>
                )}

                {onOpenProfile && (
                  <button
                    type="button"
                    onClick={onOpenProfile}
                    className="gp-btn-secondary inline-flex items-center gap-2 px-4 py-3.5 text-sm font-semibold tracking-[0.12em] uppercase whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <User className="w-4 h-4 text-[#4ADE80]" />
                    <span>Lv{playerLevel} · {playerCredits} CR</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => setShowControls((v) => !v)}
                  className="gp-btn-secondary inline-flex items-center gap-2 px-5 py-3.5 text-sm font-semibold tracking-[0.12em] uppercase whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Keyboard className="w-4 h-4 text-[#00E5FF]" />
                  <span>Controls</span>
                </button>
              </div>
            </>
          ) : (
            <section
              className="gp-panel p-5 md:p-6 max-w-md border-t-2 border-t-[#00E5FF]"
              aria-label={`Race setup step ${stepIndex + 1} of ${SETUP_STEPS.length}: ${activeStep?.title}`}
            >
              {/* Header & Step Progress Segments */}
              <div className="flex items-center justify-between gap-2 mb-3">
                <span className="text-[10px] font-black tracking-[0.2em] uppercase text-[#00E5FF] font-mono">
                  Setup {String(stepIndex + 1).padStart(2, '0')} / {String(SETUP_STEPS.length).padStart(2, '0')}
                </span>
                <button
                  type="button"
                  onClick={onStart}
                  className="text-[10px] font-bold tracking-[0.16em] uppercase text-slate-400 hover:text-white cursor-pointer"
                >
                  Skip Setup
                </button>
              </div>

              <div className="grid grid-cols-7 gap-1 mb-5" role="tablist" aria-label="Setup progress">
                {SETUP_STEPS.map((st, idx) => (
                  <button
                    key={st.id}
                    type="button"
                    aria-label={`Go to ${st.title}`}
                    aria-selected={idx === stepIndex}
                    onClick={() => setStepIndex(idx)}
                    className={`h-1 cursor-pointer transition-colors ${
                      idx === stepIndex
                        ? 'bg-[#00E5FF]'
                        : idx < stepIndex
                          ? 'bg-[#FF2A2A]'
                          : 'bg-white/15 hover:bg-white/30'
                    }`}
                  />
                ))}
              </div>

              {/* Single Active Question */}
              <h2 className="text-xl font-black italic uppercase tracking-[0.08em] text-white">
                {activeStep?.title}
              </h2>
              <p className="text-xs text-slate-300 mt-1 mb-5">
                {activeStep?.subtitle}
              </p>

              {/* Active Step Options */}
              {activeStep?.id === 'difficulty' && (
                <div className="flex flex-col gap-2 mb-6">
                  {DIFFICULTY_OPTIONS.map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      data-difficulty={opt.id}
                      onClick={() => onChangeDifficulty(opt.id)}
                      className={`w-full text-left px-4 py-3 border transition-colors cursor-pointer flex items-center justify-between gap-3 ${
                        difficulty === opt.id
                          ? 'bg-[#00E5FF] text-[#0E1116] border-[#00E5FF]'
                          : 'bg-[#0E1116]/90 text-slate-100 border-white/15 hover:border-white/40'
                      }`}
                    >
                      <span className="text-sm font-black uppercase tracking-[0.1em]">{opt.label}</span>
                      <span className={`text-[11px] ${difficulty === opt.id ? 'text-[#0E1116]/80 font-semibold' : 'text-slate-400'}`}>
                        {opt.desc}
                      </span>
                    </button>
                  ))}
                </div>
              )}

              {activeStep?.id === 'grid' && (
                <div className="flex flex-col gap-2 mb-6">
                  {GRID_OPTIONS.map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      data-grid={opt.id}
                      onClick={() => onChangeGrid(opt.id)}
                      className={`w-full text-left px-4 py-3 border transition-colors cursor-pointer flex items-center justify-between gap-3 ${
                        gridPreference === opt.id
                          ? 'bg-[#00E5FF] text-[#0E1116] border-[#00E5FF]'
                          : 'bg-[#0E1116]/90 text-slate-100 border-white/15 hover:border-white/40'
                      }`}
                    >
                      <span className="text-sm font-black uppercase tracking-[0.1em]">{opt.label}</span>
                      <span className={`text-[11px] ${gridPreference === opt.id ? 'text-[#0E1116]/80 font-semibold' : 'text-slate-400'}`}>
                        {opt.desc}
                      </span>
                    </button>
                  ))}
                </div>
              )}

              {activeStep?.id === 'laps' && (
                <div className="flex flex-col gap-2 mb-6">
                  {AI_CONFIG.lapOptions.map((laps) => (
                    <button
                      key={laps}
                      type="button"
                      data-laps={laps}
                      onClick={() => onChangeLaps(laps)}
                      className={`w-full text-left px-4 py-3 border transition-colors cursor-pointer flex items-center justify-between gap-3 ${
                        totalLaps === laps
                          ? 'bg-[#00E5FF] text-[#0E1116] border-[#00E5FF]'
                          : 'bg-[#0E1116]/90 text-slate-100 border-white/15 hover:border-white/40'
                      }`}
                    >
                      <span className="text-sm font-black uppercase tracking-[0.1em]">{laps} Laps</span>
                      <span className={`text-[11px] ${totalLaps === laps ? 'text-[#0E1116]/80 font-semibold' : 'text-slate-400'}`}>
                        {lapDesc(laps)}
                      </span>
                    </button>
                  ))}
                </div>
              )}

              {activeStep?.id === 'weather' && (
                <div className="flex flex-col gap-2 mb-6">
                  {WEATHER_OPTIONS.map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      data-weather={opt.id}
                      onClick={() => onChangeWeather(opt.id)}
                      className={`w-full text-left px-4 py-3 border transition-colors cursor-pointer flex items-center justify-between gap-3 ${
                        weatherMode === opt.id
                          ? 'bg-[#00E5FF] text-[#0E1116] border-[#00E5FF]'
                          : 'bg-[#0E1116]/90 text-slate-100 border-white/15 hover:border-white/40'
                      }`}
                    >
                      <span className="text-sm font-black uppercase tracking-[0.1em]">{opt.label}</span>
                      <span className={`text-[11px] ${weatherMode === opt.id ? 'text-[#0E1116]/80 font-semibold' : 'text-slate-400'}`}>
                        {opt.desc}
                      </span>
                    </button>
                  ))}
                </div>
              )}

              {activeStep?.id === 'compound' && (
                <div className="grid grid-cols-2 gap-2 mb-6">
                  {COMPOUND_OPTIONS.map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      data-compound={opt.id}
                      onClick={() => onChangeCompound(opt.id)}
                      className={`text-left px-3.5 py-3 border transition-colors cursor-pointer flex flex-col gap-0.5 ${
                        startingCompound === opt.id
                          ? 'bg-[#00E5FF] text-[#0E1116] border-[#00E5FF]'
                          : 'bg-[#0E1116]/90 text-slate-100 border-white/15 hover:border-white/40'
                      }`}
                    >
                      <span className="text-sm font-black uppercase tracking-[0.08em] flex items-center gap-1.5">
                        <span
                          className="w-2.5 h-2.5 rounded-full inline-block shrink-0"
                          style={{
                            backgroundColor: opt.color,
                            border: startingCompound === opt.id ? '1px solid rgba(14,17,22,0.5)' : 'none',
                          }}
                        />
                        {opt.label}
                      </span>
                      <span className={`text-[11px] ${startingCompound === opt.id ? 'text-[#0E1116]/80 font-semibold' : 'text-slate-400'}`}>
                        {opt.desc}
                      </span>
                    </button>
                  ))}
                </div>
              )}

              {activeStep?.id === 'tod' && (
                <div className="grid grid-cols-2 gap-2 mb-6">
                  {TIME_OPTIONS.map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      data-tod={opt.id}
                      onClick={() => onChangeTimeOfDay(opt.id)}
                      className={`text-left px-3.5 py-3 border transition-colors cursor-pointer flex flex-col gap-0.5 ${
                        timeOfDay === opt.id
                          ? 'bg-[#00E5FF] text-[#0E1116] border-[#00E5FF]'
                          : 'bg-[#0E1116]/90 text-slate-100 border-white/15 hover:border-white/40'
                      }`}
                    >
                      <span className="text-sm font-black uppercase tracking-[0.08em]">{opt.label}</span>
                      <span className={`text-[11px] ${timeOfDay === opt.id ? 'text-[#0E1116]/80 font-semibold' : 'text-slate-400'}`}>
                        {opt.desc}
                      </span>
                    </button>
                  ))}
                </div>
              )}

              {activeStep?.id === 'quality' && (
                <div className="grid grid-cols-2 gap-2 mb-6">
                  {QUALITY_OPTIONS.map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      data-quality={opt.id}
                      onClick={() => onChangeQuality(opt.id)}
                      className={`text-left px-3.5 py-3 border transition-colors cursor-pointer flex flex-col gap-0.5 ${
                        graphicsQuality === opt.id
                          ? 'bg-[#00E5FF] text-[#0E1116] border-[#00E5FF]'
                          : 'bg-[#0E1116]/90 text-slate-100 border-white/15 hover:border-white/40'
                      }`}
                    >
                      <span className="text-sm font-black uppercase tracking-[0.08em]">{opt.label}</span>
                      <span className={`text-[11px] ${graphicsQuality === opt.id ? 'text-[#0E1116]/80 font-semibold' : 'text-slate-400'}`}>
                        {opt.desc}
                      </span>
                    </button>
                  ))}
                </div>
              )}

              {/* Navigation Footer */}
              <div className="flex items-center justify-between gap-3 pt-3 border-t border-white/10">
                <button
                  type="button"
                  onClick={handleBack}
                  className="gp-btn-secondary inline-flex items-center gap-1.5 px-4 py-2.5 text-xs font-bold tracking-[0.12em] uppercase cursor-pointer"
                >
                  <ChevronLeft className="w-4 h-4" />
                  <span>{stepIndex === 0 ? 'Home' : 'Back'}</span>
                </button>

                <button
                  type="button"
                  data-next-step={isLastStep ? 'start' : 'next'}
                  onClick={handleNext}
                  className="gp-btn-primary inline-flex items-center gap-2 px-6 py-2.5 text-xs font-bold tracking-[0.15em] uppercase cursor-pointer"
                >
                  {isLastStep ? (
                    <>
                      <Play className="w-3.5 h-3.5 fill-current" />
                      <span>Start Race</span>
                    </>
                  ) : (
                    <>
                      <span>Next</span>
                      <ChevronRight className="w-4 h-4" />
                    </>
                  )}
                </button>
              </div>
            </section>
          )}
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
