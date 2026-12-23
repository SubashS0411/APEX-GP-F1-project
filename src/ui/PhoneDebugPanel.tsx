import { X } from 'lucide-react';
import type { ClientDiagnostics } from '../game/ClientRaceEngine';
import type { ConnectionState } from '../game/party/protocol';

interface PhoneDebugPanelProps {
  roleLabel: string;
  connState: ConnectionState;
  initReceived: boolean;
  slot: number | null;
  roomCode: string | null;
  lastError: string | null;
  diag: ClientDiagnostics | null;
  onClose: () => void;
}

export function PhoneDebugPanel({
  roleLabel,
  connState,
  initReceived,
  slot,
  roomCode,
  lastError,
  diag,
  onClose,
}: PhoneDebugPanelProps) {
  const errText = lastError || diag?.lastError || 'none';
  const rows: [string, string, string?][] = [
    ['Role / Mode', roleLabel, '#00E5FF'],
    ['Room / Slot', `${roomCode ?? '-'} / ${slot !== null ? `S${slot}` : '-'}`, '#E2E8F0'],
    ['Socket', connState, connState === 'connected' ? '#22C55E' : connState === 'lost' ? '#FF2A2A' : '#F59E0B'],
    ['Init Received', initReceived ? 'yes' : 'no', initReceived ? '#22C55E' : '#F59E0B'],
    ['World Build', diag ? `${diag.worldStatus} (${Math.round(diag.worldProgress * 100)}%)` : 'not started'],
    ['Snapshots / s', diag ? `${diag.snapshotsPerSec.toFixed(1)}/s` : '0.0/s', diag && diag.snapshotsPerSec >= 20 ? '#22C55E' : '#F59E0B'],
    ['Last Snap Age', diag && diag.lastSnapshotAgeMs !== null ? `${diag.lastSnapshotAgeMs} ms` : 'none'],
    ['Own Car ID', diag ? `${diag.ownCarId} (in snap: ${diag.ownCarInSnapshot ? 'yes' : 'no'})` : 'none', diag?.ownCarInSnapshot ? '#22C55E' : '#F59E0B'],
    ['WebGL', diag ? `${diag.webglAvailable ? 'yes' : 'no'} (${diag.webglVersion})` : 'n/a', diag?.webglAvailable ? '#22C55E' : '#FF2A2A'],
    ['Renderer Size', diag ? `${diag.rendererWidth}x${diag.rendererHeight}` : '0x0'],
    ['Canvas CSS', diag ? `${diag.cssWidth}x${diag.cssHeight}` : '0x0'],
    ['Pixel Ratio', diag ? String(diag.devicePixelRatio) : String(window.devicePixelRatio || 1)],
    ['Max Tex Size', diag ? String(diag.maxTextureSize) : 'n/a'],
    ['FPS', diag ? String(diag.fps) : '0'],
    ['Quality', diag ? diag.qualityPreset : 'controller'],
  ];

  return (
    <div
      data-testid="phone-debug-panel"
      className="fixed top-12 left-2 right-2 max-w-[340px] z-[70] bg-[#0B0F17]/92 border border-[#00E5FF]/60 p-2.5 text-[10px] font-mono text-slate-100 shadow-2xl pointer-events-auto"
    >
      <div className="flex items-center justify-between pb-1.5 mb-1.5 border-b border-white/15">
        <span className="font-black uppercase tracking-[0.14em] text-[#00E5FF]">
          Phone Diagnostics
        </span>
        <button
          type="button"
          aria-label="Close debug panel"
          onClick={onClose}
          className="p-0.5 text-slate-300 hover:text-white"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>

      <div className="grid grid-cols-[105px_1fr] gap-y-0.5 gap-x-2">
        {rows.map(([label, val, color]) => (
          <div key={label} className="contents">
            <span className="text-slate-400">{label}</span>
            <span className="truncate font-semibold" style={{ color: color ?? '#F1F5F9' }}>
              {val}
            </span>
          </div>
        ))}
      </div>

      <div className="mt-1.5 pt-1.5 border-t border-white/15">
        <div className="text-slate-400">Last Error</div>
        <div
          className={`break-words leading-tight ${errText === 'none' ? 'text-slate-500' : 'text-[#FF6B6B] font-bold'}`}
        >
          {errText}
        </div>
      </div>
    </div>
  );
}
