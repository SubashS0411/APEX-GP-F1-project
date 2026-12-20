import { Check, Zap } from 'lucide-react';
import type { HudSnapshot } from '../game/types';

interface HaloTelemetryPodProps {
  hud: HudSnapshot;
}

const LED_COUNT = 15;
const PEDAL_SEGMENTS = 14;

export function HaloTelemetryPod({ hud }: HaloTelemetryPodProps) {
  const activeLeds = Math.round(hud.rpmRatio * LED_COUNT);
  const boostPct = Math.round(hud.boostEnergy * 100);
  const activeBrakeSegs = Math.round((hud.brakePct / 100) * PEDAL_SEGMENTS);
  const activeThrottleSegs = Math.round((hud.throttlePct / 100) * PEDAL_SEGMENTS);
  const highRev = hud.rpmRatio >= 0.86;
  const drsClass = hud.isDrsActive
    ? 'gp-halo-drs-active'
    : hud.drsAvailable
      ? 'gp-halo-drs-avail'
      : 'gp-halo-drs-off';

  return (
    <div
      className="flex flex-col items-center select-none pointer-events-none"
      aria-label="Telemetry Cluster"
    >
      {/* Subtle active race-aid strip floating just above halo pod */}
      {(hud.slipstreamActive || hud.aiDebugEnabled || hud.isHandbraking) && (
        <div className="flex items-center gap-2 mb-1">
          {hud.slipstreamActive && (
            <span className="px-2 py-0.5 bg-[#00E5FF] text-[#0E1116] text-[10px] font-black italic tracking-[0.18em] uppercase shadow">
              Slipstream
            </span>
          )}
          {hud.isHandbraking && (
            <span className="px-2 py-0.5 bg-[#FF2A2A] text-white text-[10px] font-black italic tracking-[0.18em] uppercase shadow">
              Drift
            </span>
          )}
          {hud.aiDebugEnabled && (
            <span className="px-2 py-0.5 bg-[#FFD000] text-[#0E1116] text-[10px] font-black tracking-[0.16em] uppercase shadow">
              AI DBG
            </span>
          )}
        </div>
      )}

      {/* Main F1 Halo Broadcast Pod */}
      <div className="relative flex items-stretch h-[78px] md:h-[86px] drop-shadow-[0_12px_24px_rgba(0,0,0,0.75)]">
        {/* Left Angled Hex Gear Shield */}
        <div
          className={`gp-halo-gear-shield ${highRev ? 'gp-halo-gear-shield-hot' : ''} w-[68px] md:w-[78px] flex flex-col items-center justify-center pl-2.5 pr-1.5 border-y border-white/25`}
        >
          <span className="text-[8px] font-black tracking-[0.22em] text-white/70 uppercase -mb-1">
            Gear
          </span>
          <span className="text-[42px] md:text-[48px] font-black italic leading-none text-white gp-num drop-shadow-[0_2px_6px_rgba(0,0,0,0.6)]">
            {hud.gear}
          </span>
        </div>

        {/* Center Carbon Core: ERS Bar, 15 LEDs, KPH & RPM, Pedal Bars */}
        <div className="gp-halo-core w-[258px] md:w-[310px] px-3 py-1.5 flex flex-col justify-between">
          {/* Top Row: OVERTAKE / ERS Bar */}
          <div className="flex items-center gap-2">
            <div className="relative flex-1 h-[15px] gp-halo-ers-track overflow-hidden">
              <div
                className={`absolute inset-y-0 left-0 w-full origin-left gp-halo-ers-fill ${hud.isBoosting ? 'gp-halo-ers-fill-active' : ''}`}
                style={{ transform: `scaleX(${Math.max(0.02, hud.boostEnergy)})` }}
              />
              <span
                className={`relative z-10 flex items-center h-full pl-2 text-[9px] font-black italic tracking-[0.18em] uppercase ${
                  hud.boostEnergy > 0.35 ? 'text-[#0E1116]' : 'text-white'
                }`}
              >
                {hud.isBoosting ? 'Overtake On' : 'Overtake'}
              </span>
            </div>

            <div className="flex items-center gap-1 shrink-0 gp-num">
              <span className="text-[9px] font-bold tracking-wider text-slate-300">ERS</span>
              <span className={`text-[11px] font-black italic ${hud.isBoosting ? 'text-[#FDE047]' : 'text-white'}`}>
                {boostPct}%
              </span>
              <Zap
                className={`w-3.5 h-3.5 ${hud.isBoosting ? 'text-[#FDE047] fill-[#FDE047]' : 'text-[#FBBF24] fill-[#FBBF24]/70'}`}
              />
            </div>
          </div>

          {/* Middle Row: 15 Glossy Circular RPM Shift LEDs */}
          <div className="grid grid-cols-[repeat(15,minmax(0,1fr))] gap-[3px] md:gap-1 items-center py-0.5" aria-hidden="true">
            {Array.from({ length: LED_COUNT }).map((_, i) => {
              const on = i < activeLeds;
              const cls = !on
                ? ''
                : i < 5
                  ? 'gp-led-green'
                  : i < 10
                    ? 'gp-led-red'
                    : 'gp-led-purple';
              return <div key={i} className={`gp-led aspect-square w-full ${cls}`} />;
            })}
          </div>

          {/* Bottom Row: Speed + RPM Readout */}
          <div className="flex items-baseline justify-between px-0.5 gp-num">
            <div className="flex items-baseline gap-1">
              <span className="text-[20px] md:text-[22px] font-black italic leading-none text-white tracking-tight">
                {hud.speedKmh}
              </span>
              <span className="text-[10px] font-bold tracking-wider text-slate-300 uppercase">
                KPH
              </span>
            </div>

            <span className="text-[9px] font-bold tracking-[0.16em] text-slate-400 uppercase hidden sm:inline">
              {hud.cameraMode}
            </span>

            <div className="flex items-baseline gap-1">
              <span className="text-[17px] md:text-[19px] font-black italic leading-none text-white tracking-tight">
                {hud.rpm}
              </span>
              <span className="text-[10px] font-bold tracking-wider text-slate-300 uppercase">
                RPM
              </span>
            </div>
          </div>
        </div>

        {/* Right Angled Hex DRS Shield */}
        <div
          className={`gp-halo-drs-shield ${drsClass} w-[68px] md:w-[78px] flex flex-col items-center justify-center pl-1.5 pr-2.5 border-y border-white/25`}
        >
          <span
            className={`text-[15px] md:text-[17px] font-black italic tracking-[0.08em] leading-none ${
              hud.isDrsActive || hud.drsAvailable ? 'text-white' : 'text-slate-300'
            }`}
          >
            DRS
          </span>
          <div className="mt-1 flex items-center justify-center h-3.5">
            {hud.isDrsActive || hud.drsAvailable ? (
              <Check className="w-4 h-4 text-white stroke-[3]" />
            ) : (
              <span className="text-[8px] font-bold tracking-[0.18em] text-slate-400 uppercase">
                Closed
              </span>
            )}
          </div>
        </div>
      </div>

      {/* Lower Angled Split Brake (Red) / Throttle (Green) Hatch Meter */}
      <div className="flex items-center justify-center gap-3 bg-[#090C11]/92 border-x border-b border-white/15 px-4 py-1 w-[240px] md:w-[292px] shadow-lg">
        {/* Left: Brake segments filling outward from center (right to left) */}
        <div className="flex-1 flex items-center justify-end gap-[2.5px]">
          {Array.from({ length: PEDAL_SEGMENTS }).map((_, i) => {
            const revIdx = PEDAL_SEGMENTS - 1 - i;
            const on = revIdx < activeBrakeSegs;
            return (
              <span
                key={i}
                className="gp-pedal-bar-left h-[7px] w-[5px] md:w-[6px] transition-colors duration-75"
                style={{
                  backgroundColor: on ? '#FF2A2A' : 'rgba(255, 255, 255, 0.14)',
                  boxShadow: on ? '0 0 6px rgba(255, 42, 42, 0.7)' : 'none',
                }}
              />
            );
          })}
        </div>

        <span className="w-[1px] h-2.5 bg-white/20 shrink-0" />

        {/* Right: Throttle segments filling outward from center (left to right) */}
        <div className="flex-1 flex items-center justify-start gap-[2.5px]">
          {Array.from({ length: PEDAL_SEGMENTS }).map((_, i) => {
            const on = i < activeThrottleSegs;
            return (
              <span
                key={i}
                className="gp-pedal-bar-right h-[7px] w-[5px] md:w-[6px] transition-colors duration-75"
                style={{
                  backgroundColor: on ? '#22C55E' : 'rgba(255, 255, 255, 0.14)',
                  boxShadow: on ? '0 0 6px rgba(34, 197, 94, 0.7)' : 'none',
                }}
              />
            );
          })}
        </div>
      </div>
    </div>
  );
}
