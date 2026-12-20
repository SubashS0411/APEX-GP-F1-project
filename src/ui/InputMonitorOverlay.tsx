import { Activity, X } from 'lucide-react';
import type { InputMonitorRow } from '../game/types';

interface InputMonitorOverlayProps {
  rows: InputMonitorRow[];
  onClose: () => void;
}

function fmt(v: number): string {
  return v.toFixed(2);
}

export function InputMonitorOverlay({ rows, onClose }: InputMonitorOverlayProps) {
  return (
    <div
      data-testid="input-monitor"
      className="fixed bottom-3 left-1/2 -translate-x-1/2 z-[60] w-[min(96vw,820px)] gp-panel border-t-2 border-t-[#00E5FF] p-3 text-slate-100 pointer-events-auto shadow-2xl"
      role="region"
      aria-label="Host Controller Input Monitor"
    >
      <div className="flex items-center justify-between gap-2 pb-2 mb-2 border-b border-white/10">
        <div className="flex items-center gap-2">
          <Activity className="w-4 h-4 text-[#00E5FF]" />
          <span className="text-[11px] font-black italic uppercase tracking-[0.16em] text-white">
            Input Monitor (F5)
          </span>
          <span className="text-[10px] font-mono text-slate-400">
            Slots 0–3 · Per-player RemoteInputSource
          </span>
        </div>
        <button
          type="button"
          aria-label="Close input monitor"
          onClick={onClose}
          className="p-1 text-slate-400 hover:text-white cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full text-[11px] font-mono border-collapse">
          <thead>
            <tr className="text-[9px] uppercase tracking-[0.12em] text-slate-400 border-b border-white/10">
              <th className="text-left py-1 pr-2">Slot / Car</th>
              <th className="text-left py-1 pr-2">Player</th>
              <th className="text-left py-1 pr-2">State</th>
              <th className="text-right py-1 pr-2">RTT</th>
              <th className="text-right py-1 pr-2">Seq</th>
              <th className="text-center py-1 px-2">Steer</th>
              <th className="text-right py-1 pr-2">Thr</th>
              <th className="text-right py-1 pr-2">Brk</th>
              <th className="text-center py-1 px-1">HB</th>
              <th className="text-center py-1 pl-1">ERS</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => {
              const stateColor =
                row.connectionState === 'connected'
                  ? '#22C55E'
                  : row.connectionState === 'disconnected'
                    ? '#F59E0B'
                    : '#64748B';
              const stateLabel =
                row.connectionState === 'connected'
                  ? 'Connected'
                  : row.connectionState === 'disconnected'
                    ? 'Disconnected'
                    : row.slot === 0
                      ? 'Local KB'
                      : 'AI';
              const steerPct = Math.max(0, Math.min(100, 50 - row.steer * 50));

              return (
                <tr
                  key={row.slot}
                  data-slot={row.slot}
                  className="border-b border-white/5 last:border-b-0"
                >
                  <td className="py-1.5 pr-2 whitespace-nowrap">
                    <span className="font-black text-[#00E5FF]">S{row.slot}</span>
                    <span className="text-slate-400 ml-1.5">{row.carCode}</span>
                  </td>
                  <td className="py-1.5 pr-2 max-w-[140px] truncate">
                    {row.name ? (
                      <span className="text-white font-semibold" title={row.playerId ?? undefined}>
                        {row.name}
                      </span>
                    ) : (
                      <span className="text-slate-500">—</span>
                    )}
                  </td>
                  <td className="py-1.5 pr-2 whitespace-nowrap">
                    <span className="inline-flex items-center gap-1.5">
                      <span className="w-1.5 h-1.5 rounded-full" style={{ backgroundColor: stateColor }} />
                      <span style={{ color: stateColor }}>{stateLabel}</span>
                    </span>
                  </td>
                  <td className="py-1.5 pr-2 text-right whitespace-nowrap text-slate-300">
                    {row.latencyMs !== null ? `${row.latencyMs}ms` : '--'}
                  </td>
                  <td className="py-1.5 pr-2 text-right whitespace-nowrap text-slate-300">
                    {row.lastSeq >= 0 ? row.lastSeq : '--'}
                  </td>
                  <td className="py-1.5 px-2 whitespace-nowrap">
                    <div className="flex items-center justify-center gap-1.5">
                      <div className="w-16 h-2 bg-[#0A0D12] border border-white/15 relative overflow-hidden">
                        <div className="absolute top-0 bottom-0 left-1/2 w-px bg-white/25" />
                        <div
                          className="absolute top-0 bottom-0 w-1.5 bg-[#00E5FF] -translate-x-1/2"
                          style={{ left: `${steerPct}%` }}
                        />
                      </div>
                      <span className="w-11 text-right text-slate-200">{fmt(row.steer)}</span>
                    </div>
                  </td>
                  <td className="py-1.5 pr-2 text-right whitespace-nowrap text-[#22C55E]">
                    {fmt(row.throttle)}
                  </td>
                  <td className="py-1.5 pr-2 text-right whitespace-nowrap text-[#FF5A5A]">
                    {fmt(row.brake)}
                  </td>
                  <td className="py-1.5 px-1 text-center">
                    <span
                      className={`px-1 py-0.5 text-[9px] font-bold ${
                        row.handbrake ? 'bg-[#F59E0B] text-[#0E1116]' : 'bg-white/5 text-slate-600'
                      }`}
                    >
                      HB
                    </span>
                  </td>
                  <td className="py-1.5 pl-1 text-center">
                    <span
                      className={`px-1 py-0.5 text-[9px] font-bold ${
                        row.boost ? 'bg-[#00E5FF] text-[#0E1116]' : 'bg-white/5 text-slate-600'
                      }`}
                    >
                      ERS
                    </span>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}

