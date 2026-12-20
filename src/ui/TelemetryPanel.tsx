import { useState } from 'react';
import { Activity, ChevronDown, ChevronUp } from 'lucide-react';
import {
  Area,
  AreaChart,
  ResponsiveContainer,
  XAxis,
  YAxis,
} from 'recharts';
import type { TelemetrySample } from '../game/types';

interface TelemetryPanelProps {
  samples: TelemetrySample[];
  speedKmh: number;
  throttlePct: number;
  brakePct: number;
}

export function TelemetryPanel({
  samples,
  speedKmh,
  throttlePct,
  brakePct,
}: TelemetryPanelProps) {
  const [collapsed, setCollapsed] = useState(false);

  // Keep fixed x-window feel even during first few seconds of race
  const data = samples.length > 0 ? samples : [{ t: 0, speed: 0, throttle: 0, brake: 0 }];

  return (
    <div className="gp-panel w-[238px] md:w-[272px] pointer-events-auto select-none overflow-hidden">
      <button
        type="button"
        tabIndex={-1}
        aria-label={collapsed ? 'Expand telemetry panel' : 'Collapse telemetry panel'}
        onClick={(e) => {
          e.currentTarget.blur();
          setCollapsed((v) => !v);
        }}
        className="gp-broadcast-header w-full flex items-center justify-between px-2.5 py-1.5 border-b border-white/10 cursor-pointer hover:brightness-125"
      >
        <div className="flex items-center gap-1.5">
          <Activity className="w-3.5 h-3.5 text-[#00E5FF]" />
          <span className="text-[10px] font-black italic tracking-[0.16em] uppercase text-white">
            Telemetry
          </span>
        </div>
        {collapsed ? (
          <ChevronUp className="w-3.5 h-3.5 text-slate-300" />
        ) : (
          <ChevronDown className="w-3.5 h-3.5 text-slate-300" />
        )}
      </button>

      {!collapsed && (
        <div className="p-2 flex flex-col gap-2">
          {/* Speed graph */}
          <div>
            <div className="flex items-center justify-between text-[10px] gp-num mb-0.5">
              <span className="font-bold tracking-wider text-slate-400">SPEED</span>
              <span className="font-black text-[#00E5FF]">{speedKmh} KM/H</span>
            </div>
            <div className="h-[46px] w-full bg-[#090C11] border border-white/5">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={data} margin={{ top: 2, right: 0, bottom: 0, left: 0 }}>
                  <XAxis dataKey="t" hide />
                  <YAxis domain={[0, 360]} hide />
                  <Area
                    type="monotone"
                    dataKey="speed"
                    stroke="#00E5FF"
                    strokeWidth={1.6}
                    fill="#00E5FF"
                    fillOpacity={0.18}
                    isAnimationActive={false}
                  />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          </div>

          {/* Throttle & Brake dual graph */}
          <div>
            <div className="flex items-center justify-between text-[10px] gp-num mb-0.5">
              <span className="font-bold tracking-wider text-[#22C55E]">THR {throttlePct}%</span>
              <span className="font-bold tracking-wider text-[#FF2A2A]">BRK {brakePct}%</span>
            </div>
            <div className="h-[44px] w-full bg-[#090C11] border border-white/5">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={data} margin={{ top: 2, right: 0, bottom: 0, left: 0 }}>
                  <XAxis dataKey="t" hide />
                  <YAxis domain={[0, 100]} hide />
                  <Area
                    type="stepAfter"
                    dataKey="throttle"
                    stroke="#22C55E"
                    strokeWidth={1.4}
                    fill="#22C55E"
                    fillOpacity={0.22}
                    isAnimationActive={false}
                  />
                  <Area
                    type="stepAfter"
                    dataKey="brake"
                    stroke="#FF2A2A"
                    strokeWidth={1.4}
                    fill="#FF2A2A"
                    fillOpacity={0.26}
                    isAnimationActive={false}
                  />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
