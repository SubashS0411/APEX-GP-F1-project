import { Camera, Pause, RotateCcw, Volume2, VolumeX } from 'lucide-react';
import type { HudSnapshot } from '../game/types';
import { formatGap, formatRaceTime } from './formatTime';
import { Minimap } from './Minimap';

interface HUDProps {
  hud: HudSnapshot;
  trackPoints: { x: number; z: number }[];
  onPause: () => void;
  onToggleCamera: () => void;
  onToggleMute: () => void;
  onResetCar: () => void;
}

const COMPOUND_COLORS = {
  S: '#FF2A2A',
  M: '#FFD000',
  H: '#F4F6F9',
} as const;

const SECTOR_COLORS = {
  none: 'bg-white/15',
  green: 'bg-[#22C55E]',
  purple: 'bg-[#B026FF]',
  yellow: 'bg-[#F59E0B]',
} as const;

export function HUD({ hud, trackPoints, onPause, onToggleCamera, onToggleMute, onResetCar }: HUDProps) {
  const shiftLights = 14;
  const activeLights = Math.round(hud.rpmRatio * shiftLights);
  const boostPct = Math.round(hud.boostEnergy * 100);
  const vignetteOpacity = hud.phase === 'racing' ? Math.max(0, (hud.speedKmh - 210) / 140) * (hud.isBoosting ? 0.95 : 0.65) : 0;

  return (
    <div className="fixed inset-0 z-20 pointer-events-none overflow-hidden">
      {/* High-speed subtle vignette */}
      <div className="fixed inset-0 gp-speed-vignette" style={{ opacity: vignetteOpacity }} />

      {/* Top-Left: Broadcast Race Tower (matches attached F1 reference layout) */}
      <div className="fixed top-3.5 left-3.5 w-[214px] md:w-[238px] gp-panel">
        <div className="flex items-center justify-between px-3 py-1.5 bg-[#0E1116] border-b border-white/10">
          <div className="flex items-center gap-2">
            <span className="inline-block w-3 h-3 bg-[#FF2A2A]" />
            <span className="text-xs font-black tracking-[0.18em] uppercase text-white">RACE</span>
          </div>
          <span className="text-xs font-bold tracking-wider text-slate-300 gp-num">
            LAP <span className="text-white text-sm">{hud.lap}</span>/{hud.totalLaps}
          </span>
        </div>

        <div className="divide-y divide-white/5">
          {hud.standings.map((entry) => {
            const isFastest = entry.hasFastestLap;
            const rowBg = isFastest
              ? 'bg-[#B026FF]/28'
              : entry.isPlayer
                ? 'bg-[#00E5FF]/16'
                : 'bg-transparent';
            return (
              <div
                key={entry.id}
                className={`flex items-center justify-between px-2.5 py-1 text-[11px] md:text-xs gp-num ${rowBg}`}
              >
                <div className="flex items-center gap-1.5 min-w-0">
                  <span className="w-3.5 text-center font-bold text-slate-200">{entry.position}</span>
                  <span className="w-1 h-3.5 shrink-0" style={{ backgroundColor: entry.primaryColor }} />
                  <span className={`font-bold truncate ${entry.isPlayer ? 'text-[#00E5FF]' : 'text-white'}`}>
                    {entry.code}
                  </span>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <span
                    className="w-3.5 h-3.5 flex items-center justify-center rounded-full border text-[8px] font-black"
                    style={{
                      borderColor: COMPOUND_COLORS[entry.compound],
                      color: COMPOUND_COLORS[entry.compound],
                    }}
                  >
                    {entry.compound}
                  </span>
                  <span className={`w-[58px] text-right font-semibold ${entry.position === 1 ? 'text-slate-300' : 'text-slate-200'}`}>
                    {entry.position === 1 ? 'LEAD' : formatGap(entry.gapSeconds)}
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Top-Right: Position, Lap Timing, Sectors & Utility Icons */}
      <div className="fixed top-3.5 right-3.5 flex flex-col items-end gap-2">
        <div className="flex items-center gap-1.5 pointer-events-auto">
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

        <div className="gp-panel w-[212px] md:w-[232px] px-3 py-2">
          {/* Sector strip */}
          <div className="grid grid-cols-3 gap-1 mb-2">
            {[0, 1, 2].map((s) => (
              <div key={s} className="flex flex-col gap-0.5">
                <div className={`h-1 w-full ${SECTOR_COLORS[hud.sectorStates[s] ?? 'none']}`} />
                <span className={`text-[9px] text-center font-bold ${hud.activeSector === s ? 'text-[#00E5FF]' : 'text-slate-400'}`}>
                  S{s + 1}
                </span>
              </div>
            ))}
          </div>

          <div className="flex items-baseline justify-between border-b border-white/10 pb-1.5 mb-1.5">
            <div className="gp-num">
              <span className="text-[10px] uppercase tracking-widest text-slate-400 mr-1.5">POS</span>
              <span className="text-2xl font-black text-white">P{hud.position}</span>
              <span className="text-xs text-slate-400">/{hud.totalCars}</span>
            </div>
            <div className="text-right gp-num">
              <div className="text-[10px] uppercase tracking-widest text-slate-400">CUR</div>
              <div className="text-base font-bold text-[#00E5FF] leading-tight">
                {formatRaceTime(hud.currentLapTime)}
              </div>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-x-2 gap-y-0.5 text-[11px] gp-num">
            <span className="text-slate-400">TOTAL</span>
            <span className="text-right text-slate-200 font-semibold">{formatRaceTime(hud.totalTime)}</span>
            <span className="text-slate-400">LAST</span>
            <span className="text-right text-slate-200 font-semibold">{formatRaceTime(hud.lastLapTime)}</span>
            <span className="text-slate-400">BEST</span>
            <span className="text-right text-[#D88BFF] font-bold">{formatRaceTime(hud.bestLapTime)}</span>
            {hud.lapDelta !== null && (
              <>
                <span className="text-slate-400">DELTA</span>
                <span className={`text-right font-bold ${hud.lapDelta <= 0 ? 'text-[#22C55E]' : 'text-[#FF2A2A]'}`}>
                  {hud.lapDelta <= 0 ? '' : '+'}{hud.lapDelta.toFixed(3)}
                </span>
              </>
            )}
          </div>
        </div>
      </div>

      {/* Center Overlays: Countdown Lights, GO, Warnings, Banners */}
      <div className="fixed inset-x-0 top-[20%] flex flex-col items-center gap-3 pointer-events-none">
        {hud.phase === 'countdown' && (
          <div className="gp-panel px-5 py-3 flex items-center gap-3" aria-label="Race Start Lights">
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
          <div className="px-8 py-2 bg-[#22C55E] text-[#0E1116] text-3xl md:text-4xl font-black tracking-[0.22em] uppercase shadow-lg">
            GO!
          </div>
        )}

        {hud.wrongWay && (
          <div className="px-6 py-2 bg-[#FF2A2A] text-white text-xl font-black tracking-[0.2em] uppercase shadow-lg">
            WRONG WAY
          </div>
        )}

        {!hud.wrongWay && hud.offTrack && (
          <div className="px-4 py-1 bg-[#F59E0B] text-[#0E1116] text-xs font-black tracking-[0.18em] uppercase">
            OFF TRACK
          </div>
        )}

        {!hud.wrongWay && hud.bannerText && (
          <div
            className="px-5 py-1.5 text-sm md:text-base font-black tracking-[0.18em] uppercase text-white shadow-lg"
            style={{
              backgroundColor:
                hud.bannerTone === 'purple'
                  ? '#8E1CD6'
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
      </div>

      {/* Bottom-Left: Circuit Minimap */}
      <div className="fixed bottom-3.5 left-3.5">
        <Minimap points={trackPoints} cars={hud.minimapCars} />
      </div>

      {/* Bottom-Center: Compact Telemetry Cluster (inspired by attached F1 screenshot 1) */}
      <div className="fixed bottom-3.5 left-1/2 -translate-x-1/2 gp-panel px-4 py-2.5 flex flex-col gap-1.5 min-w-[290px] md:min-w-[340px]">
        {/* Segmented LED RPM Shift Lights */}
        <div className="grid grid-cols-[repeat(14,minmax(0,1fr))] gap-1" aria-hidden="true">
          {Array.from({ length: shiftLights }).map((_, i) => {
            const on = i < activeLights;
            const color = i < 6 ? '#00E5FF' : i < 10 ? '#22C55E' : '#FF2A2A';
            return (
              <div
                key={i}
                className="h-1.5 transition-opacity duration-75"
                style={{
                  backgroundColor: on ? color : 'rgba(255,255,255,0.12)',
                }}
              />
            );
          })}
        </div>

        <div className="flex items-center justify-between gap-4">
          {/* Boost / ERS energy meter */}
          <div className="w-[82px]">
            <div className="flex items-center justify-between text-[10px] font-bold tracking-wider mb-0.5 gp-num">
              <span className={hud.isBoosting ? 'text-[#00E5FF]' : 'text-slate-300'}>ERS</span>
              <span className="text-white">{boostPct}%</span>
            </div>
            <div className="h-2 w-full bg-white/10 overflow-hidden">
              <div
                className="h-full origin-left transition-transform duration-75"
                style={{
                  transform: `scaleX(${hud.boostEnergy})`,
                  backgroundColor: hud.isBoosting ? '#00E5FF' : '#22C55E',
                }}
              />
            </div>
          </div>

          {/* Center Gear readout */}
          <div className="flex flex-col items-center justify-center px-3 border-x border-white/10">
            <span className="text-[9px] tracking-[0.2em] text-slate-400">GEAR</span>
            <span className="text-3xl md:text-4xl font-black leading-none text-white gp-num">
              {hud.gear}
            </span>
          </div>

          {/* Speed & RPM */}
          <div className="w-[96px] text-right gp-num">
            <div className="flex items-baseline justify-end gap-1">
              <span className="text-2xl md:text-3xl font-black leading-none text-white">
                {hud.speedKmh}
              </span>
              <span className="text-[10px] font-bold text-[#00E5FF]">KM/H</span>
            </div>
            <div className="text-[10px] text-slate-300 mt-0.5">
              {hud.rpm} RPM
            </div>
          </div>
        </div>

        {/* Compact Status Indicators */}
        <div className="flex items-center justify-center gap-4 text-[10px] font-bold tracking-[0.16em] pt-0.5 border-t border-white/5">
          <span className={hud.isDrsActive ? 'text-[#22C55E]' : 'text-slate-500'}>DRS</span>
          <span className={hud.isBoosting ? 'text-[#00E5FF]' : 'text-slate-500'}>BOOST</span>
          <span className={hud.isHandbraking ? 'text-[#FF2A2A]' : 'text-slate-500'}>BRK</span>
          <span className="text-slate-400 uppercase">{hud.cameraMode}</span>
        </div>
      </div>
    </div>
  );
}
