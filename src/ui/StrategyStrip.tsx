import { CloudRain, Droplets, Fuel, Sun, Wrench } from 'lucide-react';
import type { HudSnapshot } from '../game/types';
import { COMPOUND_SPECS } from '../game/vehicle/TyreModel';

interface StrategyStripProps {
  hud: HudSnapshot;
  onTogglePit: () => void;
  onCycleTyre: () => void;
}

export function StrategyStrip({ hud, onTogglePit, onCycleTyre }: StrategyStripProps) {
  const spec = COMPOUND_SPECS[hud.tyreCompound];
  const nextSpec = COMPOUND_SPECS[hud.targetCompound];
  const wearPct = Math.max(0, Math.min(100, hud.tyreWear));
  const fuelPct = Math.max(0, Math.min(100, hud.fuel));
  const wetPct = Math.round(hud.trackWetness * 100);
  const weatherMismatch =
    (hud.trackWetness >= 0.45 && hud.tyreCompound !== 'W') ||
    (hud.trackWetness <= 0.18 && hud.tyreCompound === 'W');
  const needsPit = wearPct < 35 || fuelPct < 22 || weatherMismatch;

  const wearColor = wearPct > 55 ? '#22C55E' : wearPct > 30 ? '#F59E0B' : '#FF2A2A';
  const fuelColor = fuelPct > 40 ? '#00E5FF' : fuelPct > 18 ? '#F59E0B' : '#FF2A2A';

  return (
    <div className="gp-panel w-[178px] md:w-[196px] overflow-hidden select-none pointer-events-auto">
      {/* Weather & Track Wetness Header */}
      <div className="gp-broadcast-header flex items-center justify-between px-2 py-1 border-b border-white/10 text-[9px] font-black tracking-[0.14em] uppercase">
        <div className="flex items-center gap-1">
          {hud.rainIntensity > 0.12 ? (
            <CloudRain className="w-3 h-3 text-[#38BDF8]" />
          ) : hud.trackWetness > 0.12 ? (
            <Droplets className="w-3 h-3 text-[#38BDF8]" />
          ) : (
            <Sun className="w-3 h-3 text-[#FBBF24]" />
          )}
          <span className="text-slate-200">{hud.weatherPhase}</span>
        </div>
        <span className={`gp-num ${wetPct >= 40 ? 'text-[#38BDF8]' : 'text-slate-400'}`}>
          {wetPct}% WET
        </span>
      </div>

      {/* Tyre Health & Fuel Bars */}
      <div className="px-2 py-1.5 space-y-1.5 text-[10px] gp-num">
        <div className="flex items-center gap-1.5">
          <span
            className="w-4 h-4 flex items-center justify-center rounded-full border text-[9px] font-black shrink-0"
            style={{ borderColor: spec.color, color: spec.color }}
          >
            {spec.id}
          </span>
          <div className="flex-1 min-w-0">
            <div className="flex justify-between leading-none mb-0.5">
              <span className="font-bold text-slate-300 uppercase text-[9px]">{spec.label}</span>
              <span className="font-black" style={{ color: wearColor }}>
                {wearPct}%
              </span>
            </div>
            <div className="h-1.5 bg-white/10 overflow-hidden">
              <div
                className="h-full origin-left transition-transform duration-150"
                style={{ transform: `scaleX(${wearPct / 100})`, backgroundColor: wearColor }}
              />
            </div>
          </div>
        </div>

        <div className="flex items-center gap-1.5">
          <Fuel className="w-3.5 h-3.5 text-slate-300 shrink-0 ml-0.5" />
          <div className="flex-1 min-w-0">
            <div className="flex justify-between leading-none mb-0.5">
              <span className="font-bold text-slate-300 uppercase text-[9px]">Fuel</span>
              <span className="font-black" style={{ color: fuelColor }}>
                {fuelPct}%
              </span>
            </div>
            <div className="h-1.5 bg-white/10 overflow-hidden">
              <div
                className="h-full origin-left transition-transform duration-150"
                style={{ transform: `scaleX(${fuelPct / 100})`, backgroundColor: fuelColor }}
              />
            </div>
          </div>
        </div>
      </div>

      {/* Interactive Pit Request [B] & Next Compound [T] Controls */}
      <div className="grid grid-cols-2 border-t border-white/10 text-[9px] font-black tracking-[0.12em] uppercase">
        <button
          type="button"
          tabIndex={-1}
          onClick={(e) => {
            e.currentTarget.blur();
            onTogglePit();
          }}
          className={`flex items-center justify-center gap-1 py-1 cursor-pointer border-r border-white/10 transition-colors ${
            hud.pitRequested
              ? 'bg-[#F59E0B] text-[#0E1116]'
              : needsPit
                ? 'bg-[#FF2A2A]/85 text-white'
                : 'bg-[#0E1116]/90 text-slate-200 hover:bg-white/10'
          }`}
          title="Request Pit Stop (B)"
        >
          <Wrench className="w-2.5 h-2.5" />
          <span>{hud.pitRequested ? 'BOXING' : 'BOX [B]'}</span>
        </button>

        <button
          type="button"
          tabIndex={-1}
          onClick={(e) => {
            e.currentTarget.blur();
            onCycleTyre();
          }}
          className="flex items-center justify-center gap-1 py-1 bg-[#0E1116]/90 text-slate-200 hover:bg-white/10 cursor-pointer"
          title="Cycle Next Tyre Compound (T)"
        >
          <span style={{ color: nextSpec.color }}>●</span>
          <span>{nextSpec.id} [T]</span>
        </button>
      </div>
    </div>
  );
}
