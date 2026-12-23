import { AlertTriangle, Camera, Pause, RotateCcw, Volume2, VolumeX } from 'lucide-react';
import { PIT_STOP_DURATION } from '../game/race/PitStopSystem';
import type { GraphicsQuality, HudSnapshot } from '../game/types';
import { BroadcastOverlays } from './BroadcastOverlays';
import { FastestLapBanner } from './FastestLapBanner';
import { HaloTelemetryPod } from './HaloTelemetryPod';
import { LapDeltaCard } from './LapDeltaCard';
import { Minimap } from './Minimap';
import { PenaltyToast } from './PenaltyToast';
import { PitStopOverlay } from './PitStopOverlay';
import { StrategyStrip } from './StrategyStrip';
import { TelemetryPanel } from './TelemetryPanel';
import { TimingTower } from './TimingTower';

interface HUDProps {
  hud: HudSnapshot;
  trackPoints: { x: number; z: number }[];
  onPause: () => void;
  onToggleCamera: () => void;
  onToggleMute: () => void;
  onResetCar: () => void;
  onChangeQuality: (q: GraphicsQuality) => void;
  onDismissQualitySuggestion: () => void;
  onTogglePit: () => void;
  onCycleTyre: () => void;
}

function nextLowerQuality(q: GraphicsQuality): GraphicsQuality {
  if (q === 'ultra') return 'high';
  if (q === 'high') return 'medium';
  return 'low';
}

export function HUD({
  hud,
  trackPoints,
  onPause,
  onToggleCamera,
  onToggleMute,
  onResetCar,
  onChangeQuality,
  onDismissQualitySuggestion,
  onTogglePit,
  onCycleTyre,
}: HUDProps) {
  const vignetteOpacity =
    hud.phase === 'racing'
      ? Math.max(0, (hud.speedKmh - 210) / 140) * (hud.isBoosting ? 0.95 : 0.65)
      : 0;

  return (
    <div className="fixed inset-0 z-20 pointer-events-none overflow-hidden">
      <div className="fixed inset-0 gp-speed-vignette" style={{ opacity: vignetteOpacity }} />

      {/* Top-Left: Purple Fastest Lap Banner + Broadcast Race Timing Tower */}
      <div className="fixed top-3 left-3 w-[230px] md:w-[254px] flex flex-col gap-1.5">
        <FastestLapBanner standings={hud.standings} />
        <TimingTower standings={hud.standings} lap={hud.lap} totalLaps={hud.totalLaps} />

        {/* Optional F3 Performance Overlay */}
        {hud.perf.showOverlay && (
          <div className="gp-panel px-2.5 py-2 text-[10px] font-mono text-slate-200 space-y-0.5">
            <div className="flex justify-between">
              <span className="text-slate-400">FPS</span>
              <span
                className={
                  hud.perf.fps >= 50
                    ? 'text-[#22C55E] font-bold'
                    : hud.perf.fps >= 35
                      ? 'text-[#F59E0B] font-bold'
                      : 'text-[#FF2A2A] font-bold'
                }
              >
                {hud.perf.fps}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-400">FRAME</span>
              <span>{(hud.perf.frameMs ?? 16.7).toFixed(1)} ms</span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-400">CALLS</span>
              <span>{hud.perf.drawCalls}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-400">TRIS</span>
              <span>{hud.perf.triangles.toLocaleString()}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-400">QUAL</span>
              <span className="uppercase text-[#00E5FF]">{hud.graphicsQuality}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-400">ACTORS</span>
              <span className="text-[#4ADE80] font-bold">{hud.perf.ambientActors ?? 0}</span>
            </div>
            {hud.perf.gpuName && (
              <div className="pt-1 mt-1 border-t border-white/10 text-[9px] text-slate-300 truncate" title={hud.perf.gpuName}>
                <span className={hud.perf.gpuTier === 'dedicated' ? 'text-[#4ADE80] font-bold' : hud.perf.gpuTier === 'software' ? 'text-[#FF4D4D] font-bold' : 'text-[#F59E0B] font-bold'}>
                  {hud.perf.gpuTier === 'dedicated' ? 'dGPU' : hud.perf.gpuTier === 'software' ? 'SW' : 'GPU'}
                </span>{' '}
                {hud.perf.gpuName}
              </div>
            )}
          </div>
        )}

        {/* Mode-specific compact badges (Drift / Elimination / Arcade Slipstream / Time Trial) */}
        {hud.gameMode === 'drift_challenge' && (
          <div className="gp-panel px-2.5 py-1.5 text-[10px] font-mono text-white space-y-0.5 border-l-2 border-l-[#FFD000]">
            <div className="flex justify-between">
              <span className="text-slate-400">DRIFT</span>
              <span className="text-[#FFD000] font-black">{hud.driftScore.toLocaleString()}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-400">COMBO</span>
              <span className="text-[#00E5FF] font-bold">x{hud.driftCombo} ({hud.driftAngleDeg}°)</span>
            </div>
          </div>
        )}
        {hud.gameMode === 'elimination' && hud.eliminatedIds.length > 0 && (
          <div className="gp-panel px-2.5 py-1 text-[10px] font-mono text-[#FF6B6B] border-l-2 border-l-[#FF2A2A]">
            ELIMINATED: {hud.eliminatedIds.length}
          </div>
        )}
        {hud.arcadeRules.enabled && (
          <div className="gp-panel px-2.5 py-1 text-[10px] font-mono text-slate-200">
            <div className="flex justify-between mb-0.5">
              <span className="text-[#00E5FF] font-bold">SLIPSTREAM</span>
              <span>{Math.round(hud.slipstreamMeter * 100)}%</span>
            </div>
            <div className="w-full h-1 bg-white/15 overflow-hidden">
              <div
                className="h-full bg-[#00E5FF] origin-left"
                style={{ transform: `scaleX(${Math.max(0, Math.min(1, hud.slipstreamMeter))})` }}
              />
            </div>
          </div>
        )}
      </div>

      <BroadcastOverlays
        banner={hud.broadcastBanner}
        radio={hud.broadcastRadio}
        replayFrames={hud.overtakeReplayFrames}
        gapAheadSec={hud.gapAheadSec}
        gapBehindSec={hud.gapBehindSec}
        inBattle={hud.inBattle}
      />

      {/* Top-Right: Utility Icon Controls */}
      <div className="fixed top-3 right-3 flex items-center gap-1.5 pointer-events-auto">
        <button
          type="button"
          tabIndex={-1}
          aria-label="Toggle camera"
          onClick={(e) => {
            e.currentTarget.blur();
            onToggleCamera();
          }}
          className="gp-panel p-2 text-slate-200 hover:text-[#00E5FF] cursor-pointer"
        >
          <Camera className="w-4 h-4" />
        </button>
        <button
          type="button"
          tabIndex={-1}
          aria-label="Reset car to track"
          onClick={(e) => {
            e.currentTarget.blur();
            onResetCar();
          }}
          className="gp-panel p-2 text-slate-200 hover:text-[#00E5FF] cursor-pointer"
        >
          <RotateCcw className="w-4 h-4" />
        </button>
        <button
          type="button"
          tabIndex={-1}
          aria-label={hud.muted ? 'Unmute audio' : 'Mute audio'}
          onClick={(e) => {
            e.currentTarget.blur();
            onToggleMute();
          }}
          className="gp-panel p-2 text-slate-200 hover:text-[#00E5FF] cursor-pointer"
        >
          {hud.muted ? <VolumeX className="w-4 h-4 text-[#FF2A2A]" /> : <Volume2 className="w-4 h-4" />}
        </button>
        <button
          type="button"
          tabIndex={-1}
          aria-label="Pause race"
          onClick={(e) => {
            e.currentTarget.blur();
            onPause();
          }}
          className="gp-panel p-2 text-slate-200 hover:text-[#00E5FF] cursor-pointer"
        >
          <Pause className="w-4 h-4" />
        </button>
      </div>

      {/* Mid-Right: Broadcast Lap / Best / Sector / Delta Card */}
      <div className="fixed right-3 top-[58px] md:top-[64px]">
        <LapDeltaCard hud={hud} />
      </div>

      {/* Center Overlays: Countdown Lights, GO, Warnings, Banners, Toasts */}
      <div className="fixed inset-x-0 top-[18%] flex flex-col items-center gap-2.5 pointer-events-none">
        {hud.phase === 'countdown' && (
          <div className="gp-panel px-5 py-3 flex items-center gap-3 border-t-2 border-t-[#FF2A2A]" aria-label="Race Start Lights">
            {[1, 2, 3, 4, 5].map((n) => (
              <div
                key={n}
                className={`w-7 h-7 md:w-9 md:h-9 rounded-full border border-white/20 ${
                  hud.countdownLights >= n ? 'gp-start-light-on' : 'bg-[#260D0D]'
                }`}
              />
            ))}
          </div>
        )}

        {hud.showGo && (
          <div className="px-9 py-2 bg-[#22C55E] text-[#0A160E] text-3xl md:text-4xl font-black italic tracking-[0.22em] uppercase shadow-lg">
            GO!
          </div>
        )}

        {hud.wrongWay && (
          <div className="px-6 py-2 bg-[#FF2A2A] text-white text-xl font-black italic tracking-[0.2em] uppercase shadow-lg">
            WRONG WAY
          </div>
        )}

        {!hud.wrongWay && hud.offTrack && (
          <div className="px-4 py-1 bg-[#F59E0B] text-[#0E1116] text-xs font-black italic tracking-[0.18em] uppercase">
            OFF TRACK
          </div>
        )}

        {!hud.wrongWay && hud.bannerText && (
          <div
            className="px-5 py-1.5 text-sm md:text-base font-black italic tracking-[0.18em] uppercase text-white shadow-lg"
            style={{
              backgroundColor:
                hud.bannerTone === 'purple'
                  ? '#9333EA'
                  : hud.bannerTone === 'red'
                    ? '#D91A22'
                    : hud.bannerTone === 'amber'
                      ? '#D97706'
                      : '#00A8C6',
            }}
          >
            {hud.bannerText}
          </div>
        )}

        {!hud.wrongWay && hud.pitSequence ? (
          <PitStopOverlay pit={hud.pitSequence} />
        ) : (
          !hud.wrongWay && hud.pitTimer > 0 && (
            <div className="gp-panel px-5 py-2.5 min-w-[230px] border-t-2 border-t-[#F59E0B] text-center">
              <div className="text-xs font-black italic tracking-[0.2em] uppercase text-[#FBBF24]">
                Pit Service · {hud.pitTimer.toFixed(1)}s
              </div>
              <div className="text-[10px] font-bold text-slate-200 mt-0.5 mb-1.5">
                Fitting {hud.targetCompound} · Refueling 100%
              </div>
              <div className="h-2 w-full bg-white/15 overflow-hidden">
                <div
                  className="h-full origin-left bg-[#F59E0B]"
                  style={{
                    transform: `scaleX(${Math.max(0, Math.min(1, 1 - hud.pitTimer / PIT_STOP_DURATION))})`,
                  }}
                />
              </div>
            </div>
          )
        )}

        <PenaltyToast toasts={hud.toasts} />

        {hud.perf.suggestLowerQuality && (
          <div className="gp-panel px-4 py-2 flex items-center gap-3 pointer-events-auto border border-[#F59E0B]/60">
            <AlertTriangle className="w-4 h-4 text-[#F59E0B] shrink-0" />
            <span className="text-xs text-slate-100">Low FPS detected. Switch to lower graphics?</span>
            <button
              type="button"
              onClick={() => onChangeQuality(nextLowerQuality(hud.graphicsQuality))}
              className="px-2.5 py-1 bg-[#F59E0B] text-[#0E1116] text-[10px] font-black uppercase cursor-pointer"
            >
              Switch
            </button>
            <button
              type="button"
              onClick={onDismissQualitySuggestion}
              className="px-2 py-1 text-[10px] text-slate-300 hover:text-white uppercase cursor-pointer"
            >
              Dismiss
            </button>
          </div>
        )}
      </div>

      {/* Bottom-Left: Strategy Strip + Circuit Minimap */}
      <div className="fixed bottom-3 left-3 flex flex-col gap-1.5 items-start">
        <StrategyStrip hud={hud} onTogglePit={onTogglePit} onCycleTyre={onCycleTyre} />
        <Minimap points={trackPoints} cars={hud.minimapCars} />
      </div>

      {/* Bottom-Center: Broadcast Halo Telemetry Pod (+ optional F4 legend) */}
      <div className="fixed bottom-3 left-1/2 -translate-x-1/2 flex flex-col items-center gap-1.5">
        {hud.aiDebugEnabled && (
          <div
            className="gp-panel px-2.5 py-1 flex flex-wrap items-center justify-center gap-x-2.5 gap-y-0.5 text-[9px] font-bold tracking-[0.11em] uppercase text-slate-200 select-none"
            aria-label="AI Debug Legend"
          >
            <span className="flex items-center gap-1">
              <span className="w-2.5 h-0.5 bg-[#00E5FF] inline-block" />Line
            </span>
            <span className="flex items-center gap-1">
              <span className="w-2.5 h-0.5 bg-[#FF2A2A] inline-block" />Brake
            </span>
            <span className="flex items-center gap-1">
              <span className="w-2.5 h-0.5 bg-[#F59E0B] inline-block" />Alt
            </span>
            <span className="flex items-center gap-1">
              <span className="w-2 h-2 bg-[#FFD000] inline-block" />Target
            </span>
            <span className="flex items-center gap-1">
              <span className="w-2.5 h-0.5 bg-[#38BDF8] inline-block" />Slip
            </span>
            <span className="flex items-center gap-1">
              <span className="w-2.5 h-0.5 bg-[#22C55E] inline-block" />Ovt
            </span>
            <span className="flex items-center gap-1">
              <span className="w-2.5 h-0.5 bg-[#FF4D2A] inline-block" />Brk Vec
            </span>
          </div>
        )}
        <HaloTelemetryPod hud={hud} />
      </div>

      {/* Bottom-Right: Collapsible Recharts Telemetry Graphs */}
      <div className="fixed bottom-3 right-3 hidden sm:block">
        <TelemetryPanel
          samples={hud.telemetry}
          speedKmh={hud.speedKmh}
          throttlePct={hud.throttlePct}
          brakePct={hud.brakePct}
        />
      </div>
    </div>
  );
}
