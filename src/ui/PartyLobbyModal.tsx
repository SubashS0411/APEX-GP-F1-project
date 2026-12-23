import { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { Car, Copy, Check, MonitorPlay, Play, Smartphone, Wifi, WifiOff, X } from 'lucide-react';
import type { ConnectionState, LanInfo, PartyControllerMember, PartyMode } from '../game/party/protocol';

interface PartyLobbyModalProps {
  connState: ConnectionState;
  latencyMs: number | null;
  roomCode: string | null;
  members: PartyControllerMember[];
  partyMode: PartyMode;
  relayUnavailable: boolean;
  equippedCarColor?: string;
  onOpenCarSelect?: () => void;
  onChangeMode: (mode: PartyMode) => void;
  onKick: (playerId: string) => void;
  onClose: () => void;
  onStartRace: () => void;
}

const STATE_META: Record<ConnectionState, { label: string; color: string }> = {
  connecting: { label: 'Connecting', color: '#F59E0B' },
  connected: { label: 'Connected', color: '#22C55E' },
  reconnecting: { label: 'Reconnecting', color: '#F59E0B' },
  lost: { label: 'Lost', color: '#FF2A2A' },
};

export function PartyLobbyModal({
  connState,
  latencyMs,
  roomCode,
  members,
  partyMode,
  relayUnavailable,
  equippedCarColor = '#E11D48',
  onOpenCarSelect,
  onChangeMode,
  onKick,
  onClose,
  onStartRace,
}: PartyLobbyModalProps) {
  const [lanInfo, setLanInfo] = useState<LanInfo | null>(null);
  const [selectedUrlIndex, setSelectedUrlIndex] = useState(0);
  const [qrDataUrl, setQrDataUrl] = useState<string>('');
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    let active = true;
    fetch('/api/lan-info', { cache: 'no-store' })
      .then((res) => {
        const ct = res.headers.get('content-type') || '';
        return res.ok && ct.includes('application/json') ? res.json() : null;
      })
      .then((data: LanInfo | null) => {
        if (!active || !data || !Array.isArray(data.urls)) return;
        setLanInfo(data);
        setSelectedUrlIndex(0);
      })
      .catch(() => {
        // Relay server isn't running (e.g., plain vite dev preview)
      });
    return () => {
      active = false;
    };
  }, []);

  const baseLanUrl =
    lanInfo && lanInfo.urls.length > 0
      ? lanInfo.urls[selectedUrlIndex] ?? lanInfo.urls[0]
      : null;

  const joinUrl =
    baseLanUrl && roomCode
      ? `${baseLanUrl}/?role=controller&room=${encodeURIComponent(roomCode)}&mode=${partyMode}`
      : null;

  useEffect(() => {
    let active = true;
    if (!joinUrl) {
      setQrDataUrl('');
      return;
    }
    QRCode.toDataURL(joinUrl, {
      width: 240,
      margin: 2,
      color: { dark: '#0E1116', light: '#FFFFFF' },
    })
      .then((url) => {
        if (active) setQrDataUrl(url);
      })
      .catch(() => {
        if (active) setQrDataUrl('');
      });
    return () => {
      active = false;
    };
  }, [joinUrl]);

  const handleCopy = async () => {
    if (!joinUrl) return;
    try {
      await navigator.clipboard.writeText(joinUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard unavailable on insecure context
    }
  };

  const stateMeta = STATE_META[connState];
  const slots = [0, 1, 2, 3].map((slotIdx) => members.find((m) => m.slot === slotIdx) ?? null);
  const connectedCount = members.filter((m) => m.connected).length;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#0E1116]/85 pointer-events-auto"
      role="dialog"
      aria-label="Local Wi-Fi Party Lobby"
    >
      <div className="gp-panel w-full max-w-3xl border-t-2 border-t-[#00E5FF] p-5 md:p-6">
        <div className="flex items-center justify-between gap-4 pb-3 mb-5 border-b border-white/10">
          <div className="flex items-center gap-3">
            <Smartphone className="w-5 h-5 text-[#00E5FF]" />
            <div>
              <h2 className="text-lg font-black italic uppercase tracking-[0.12em] text-white">
                Party Mode — Local Wi-Fi
              </h2>
              <p className="text-[11px] text-slate-400">
                Phones join directly over your Wi-Fi network via HTTPS WebSocket relay.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-[0.12em] font-mono">
              <span className="w-2 h-2 rounded-full" style={{ backgroundColor: stateMeta.color }} />
              <span style={{ color: stateMeta.color }}>{stateMeta.label}</span>
              {latencyMs !== null && connState === 'connected' && (
                <span className="text-slate-400 ml-1">{latencyMs}ms</span>
              )}
            </span>
            <button
              type="button"
              aria-label="Close party lobby"
              onClick={onClose}
              className="p-1.5 text-slate-300 hover:text-white cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {relayUnavailable ? (
          <div className="p-4 border border-[#F59E0B]/40 bg-[#F59E0B]/10 text-sm text-slate-200 mb-5 flex items-start gap-3">
            <WifiOff className="w-5 h-5 text-[#F59E0B] shrink-0 mt-0.5" />
            <div>
              <div className="font-bold text-[#FBBF24] uppercase text-xs tracking-wider mb-1">
                Local relay server not detected
              </div>
              <p className="text-xs text-slate-300 leading-relaxed">
                Start the HTTPS WebSocket relay on the host laptop with{' '}
                <code className="px-1.5 py-0.5 bg-[#0E1116] border border-white/15 font-mono text-white">
                  npm run party
                </code>{' '}
                and open the printed URL. Phones will then scan the QR code to join.
              </p>
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-[248px_1fr] gap-6 mb-5">
            {/* Left: Room Code & LAN QR Code */}
            <div className="flex flex-col items-center gap-3 bg-[#0A0D12] border border-white/10 p-4">
              <div className="text-[10px] font-bold tracking-[0.2em] uppercase text-slate-400">
                Room Code
              </div>
              <div
                className="text-4xl font-black font-mono tracking-[0.24em] text-[#00E5FF] pl-2"
                data-room-code={roomCode || ''}
              >
                {roomCode ?? '----'}
              </div>

              <div className="w-[196px] h-[196px] bg-white p-2 flex items-center justify-center">
                {qrDataUrl ? (
                  <img src={qrDataUrl} alt={`Scan to join room ${roomCode}`} className="w-full h-full object-contain" />
                ) : (
                  <span className="text-[11px] font-mono text-slate-600 text-center px-3">
                    {lanInfo && lanInfo.urls.length === 0
                      ? 'Connect laptop to Wi-Fi to generate LAN QR'
                      : 'Generating QR...'}
                  </span>
                )}
              </div>

              {lanInfo && lanInfo.urls.length > 1 && (
                <select
                  aria-label="Select LAN interface"
                  value={selectedUrlIndex}
                  onChange={(e) => setSelectedUrlIndex(Number(e.target.value))}
                  className="w-full bg-[#0E1116] border border-white/15 text-[10px] font-mono text-slate-200 px-2 py-1.5"
                >
                  {lanInfo.urls.map((u, idx) => (
                    <option key={u} value={idx}>
                      {u}
                    </option>
                  ))}
                </select>
              )}

              {joinUrl && (
                <button
                  type="button"
                  onClick={handleCopy}
                  className="w-full inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 bg-[#0E1116] border border-white/15 text-[10px] font-mono text-slate-200 hover:border-[#00E5FF] cursor-pointer"
                >
                  {copied ? <Check className="w-3.5 h-3.5 text-[#22C55E]" /> : <Copy className="w-3.5 h-3.5" />}
                  <span className="truncate">{copied ? 'Copied URL' : joinUrl}</span>
                </button>
              )}
            </div>

            {/* Right: Mode Toggle + 4 Controller Slots */}
            <div className="flex flex-col justify-between gap-4">
              <div className="bg-[#0A0D12] border border-white/10 p-2 flex items-center justify-between gap-2">
                <span className="text-[10px] font-bold tracking-[0.16em] uppercase text-slate-400 px-1">
                  Display Mode
                </span>
                <div className="grid grid-cols-2 gap-1.5">
                  <button
                    type="button"
                    onClick={() => onChangeMode('phone_screens')}
                    className={`px-3 py-1.5 text-[10px] font-black uppercase tracking-wider border inline-flex items-center gap-1.5 cursor-pointer ${
                      partyMode === 'phone_screens'
                        ? 'bg-[#00E5FF] text-[#0E1116] border-[#00E5FF]'
                        : 'bg-[#0E1116] text-slate-300 border-white/15 hover:border-white/40'
                    }`}
                  >
                    <MonitorPlay className="w-3.5 h-3.5" />
                    Phone Screens
                  </button>
                  <button
                    type="button"
                    onClick={() => onChangeMode('controller')}
                    className={`px-3 py-1.5 text-[10px] font-black uppercase tracking-wider border inline-flex items-center gap-1.5 cursor-pointer ${
                      partyMode === 'controller'
                        ? 'bg-[#00E5FF] text-[#0E1116] border-[#00E5FF]'
                        : 'bg-[#0E1116] text-slate-300 border-white/15 hover:border-white/40'
                    }`}
                  >
                    <Smartphone className="w-3.5 h-3.5" />
                    Controller Only
                  </button>
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between mb-2">
                  <span className="text-[10px] font-bold tracking-[0.18em] uppercase text-slate-300 flex items-center gap-1.5">
                    <Wifi className="w-3.5 h-3.5 text-[#00E5FF]" />
                    Connected Controllers ({connectedCount}/4)
                  </span>
                  <span className="text-[10px] text-slate-400">Slots P1–P4 each drive their own car</span>
                </div>

                <div className="space-y-2">
                  {slots.map((member, slotIdx) => (
                    <div
                      key={slotIdx}
                      className={`px-4 py-3 border flex items-center justify-between gap-3 ${
                        member
                          ? member.connected
                            ? 'bg-[#0E1116] border-[#00E5FF]/50'
                            : 'bg-[#0E1116]/60 border-[#F59E0B]/50'
                          : 'bg-[#0E1116]/40 border-white/10 border-dashed'
                      }`}
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <span className="w-8 text-xs font-black font-mono text-[#00E5FF]">
                          P{slotIdx + 1}
                        </span>
                        {member ? (
                          <div className="min-w-0">
                            <div className="text-sm font-bold text-white truncate">{member.name}</div>
                            <div className="text-[10px] font-mono uppercase tracking-wider text-slate-400">
                              {member.connected ? 'Ready' : 'Disconnected (can rejoin)'}
                            </div>
                          </div>
                        ) : (
                          <span className="text-xs text-slate-500">Waiting for phone…</span>
                        )}
                      </div>

                      {member && (
                        <div className="flex items-center gap-3 shrink-0">
                          <span
                            className={`text-xs font-mono font-bold ${
                              member.latencyMs === null
                                ? 'text-slate-500'
                                : member.latencyMs < 35
                                  ? 'text-[#22C55E]'
                                  : member.latencyMs < 80
                                    ? 'text-[#F59E0B]'
                                    : 'text-[#FF2A2A]'
                            }`}
                          >
                            {member.latencyMs !== null ? `${member.latencyMs} ms` : '-- ms'}
                          </span>
                          <button
                            type="button"
                            onClick={() => onKick(member.playerId)}
                            className="px-2 py-1 text-[10px] font-bold uppercase border border-white/15 text-slate-300 hover:border-[#FF2A2A] hover:text-[#FF2A2A] cursor-pointer"
                          >
                            Kick
                          </button>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              </div>

              <div className="text-[11px] text-slate-400 leading-relaxed bg-[#0A0D12] border border-white/10 p-3">
                Phones must be on the <strong className="text-slate-200">same Wi-Fi network</strong> and accept the local
                HTTPS certificate once so tilt steering (DeviceOrientation) is allowed by iOS/Android browsers.
              </div>
            </div>
          </div>
        )}

        <div className="flex items-center justify-between gap-3 pt-3 border-t border-white/10">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="gp-btn-secondary px-5 py-2.5 text-xs font-bold tracking-[0.14em] uppercase cursor-pointer"
            >
              Back
            </button>
            {onOpenCarSelect && (
              <button
                type="button"
                onClick={onOpenCarSelect}
                className="gp-btn-secondary px-4 py-2.5 text-xs font-bold tracking-[0.14em] uppercase inline-flex items-center gap-2 cursor-pointer"
                style={{ borderColor: `${equippedCarColor}99` }}
              >
                <Car className="w-4 h-4" style={{ color: equippedCarColor }} />
                <span>Car Selection</span>
              </button>
            )}
          </div>

          <button
            type="button"
            onClick={onStartRace}
            className="gp-btn-primary inline-flex items-center gap-2 px-6 py-2.5 text-xs font-bold tracking-[0.16em] uppercase cursor-pointer"
          >
            <Play className="w-4 h-4 fill-current" />
            <span>Start Race</span>
          </button>
        </div>
      </div>
    </div>
  );
}
