import { useEffect, useMemo, useRef, useState } from 'react';
import { LocateFixed, Map as MapIcon } from 'lucide-react';
import { CONFIG } from '../game/config';
import type { CompactCarState } from '../game/party/protocol';
import { TrackGenerator } from '../game/track/TrackGenerator';

interface MobileRaceViewProps {
  cars?: CompactCarState[];
  carIdx?: number;
  phase: string;
  speedKmh: number;
  gear: number;
  lap: number;
  totalLaps: number;
  boostPct: number;
}

interface SmoothCar {
  idx: number;
  x: number;
  z: number;
  heading: number;
}

function lerpAngle(a: number, b: number, t: number): number {
  let diff = ((b - a + Math.PI) % (Math.PI * 2)) - Math.PI;
  if (diff < -Math.PI) diff += Math.PI * 2;
  return a + diff * t;
}

export function MobileRaceView({
  cars,
  carIdx,
  phase,
  speedKmh,
  gear,
  lap,
  totalLaps,
  boostPct,
}: MobileRaceViewProps) {
  const [viewMode, setViewMode] = useState<'follow' | 'track'>('follow');
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const targetCarsRef = useRef<CompactCarState[]>([]);
  const smoothCarsRef = useRef<Map<number, SmoothCar>>(new Map());
  const carIdxRef = useRef<number | undefined>(carIdx);
  const viewModeRef = useRef<'follow' | 'track'>(viewMode);

  // Build deterministic circuit spline once (zero WebGL, zero extra network bandwidth)
  const track = useMemo(() => new TrackGenerator(240), []);

  useEffect(() => {
    targetCarsRef.current = cars ?? [];
  }, [cars]);

  useEffect(() => {
    carIdxRef.current = carIdx;
  }, [carIdx]);

  useEffect(() => {
    viewModeRef.current = viewMode;
  }, [viewMode]);

  useEffect(() => {
    let rafId = 0;
    let lastMs = performance.now();

    const draw = (nowMs: number) => {
      rafId = requestAnimationFrame(draw);
      const dt = Math.min(0.1, Math.max(0.001, (nowMs - lastMs) / 1000));
      lastMs = nowMs;

      const canvas = canvasRef.current;
      if (!canvas) return;
      const rect = canvas.getBoundingClientRect();
      const width = Math.max(120, Math.floor(rect.width));
      const height = Math.max(90, Math.floor(rect.height));
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      const targetW = Math.floor(width * dpr);
      const targetH = Math.floor(height * dpr);
      if (canvas.width !== targetW || canvas.height !== targetH) {
        canvas.width = targetW;
        canvas.height = targetH;
      }

      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      // Smoothly interpolate each car between 10 Hz relay updates
      const smoothMap = smoothCarsRef.current;
      const alpha = 1 - Math.exp(-12 * dt);
      const activeIds = new Set<number>();
      for (const [idx, tx, tz, th] of targetCarsRef.current) {
        activeIds.add(idx);
        const existing = smoothMap.get(idx);
        if (!existing) {
          smoothMap.set(idx, { idx, x: tx, z: tz, heading: th });
        } else {
          existing.x += (tx - existing.x) * alpha;
          existing.z += (tz - existing.z) * alpha;
          existing.heading = lerpAngle(existing.heading, th, alpha);
        }
      }
      for (const key of Array.from(smoothMap.keys())) {
        if (!activeIds.has(key)) smoothMap.delete(key);
      }

      ctx.save();
      ctx.scale(dpr, dpr);

      // Background
      const bg = ctx.createLinearGradient(0, 0, 0, height);
      bg.addColorStop(0, '#0B1220');
      bg.addColorStop(1, '#080C14');
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, width, height);

      // Subtle tactical grid
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.06)';
      ctx.lineWidth = 1;
      for (let gx = 0; gx < width; gx += 28) {
        ctx.beginPath();
        ctx.moveTo(gx, 0);
        ctx.lineTo(gx, height);
        ctx.stroke();
      }
      for (let gy = 0; gy < height; gy += 28) {
        ctx.beginPath();
        ctx.moveTo(0, gy);
        ctx.lineTo(width, gy);
        ctx.stroke();
      }

      const myIdx = carIdxRef.current;
      const myCar = myIdx !== undefined ? smoothMap.get(myIdx) : undefined;
      const useFollow = viewModeRef.current === 'follow' && myCar !== undefined;

      // World -> Canvas transform
      ctx.save();
      if (useFollow && myCar) {
        const scale = Math.min(width, height) / 145;
        // Center player car in lower third looking forward along nose direction
        ctx.translate(width * 0.5, height * 0.66);
        // Heading convention: forward = (sin(h), cos(h)). Rotate so forward points UP (0, -1).
        ctx.rotate(myCar.heading - Math.PI);
        ctx.scale(scale, scale);
        ctx.translate(-myCar.x, -myCar.z);
      } else {
        const { minX, maxX, minZ, maxZ } = track.bounds;
        const pad = 26;
        const spanX = Math.max(1, maxX - minX);
        const spanZ = Math.max(1, maxZ - minZ);
        const scale = Math.min((width - pad * 2) / spanX, (height - pad * 2) / spanZ);
        const cx = (minX + maxX) * 0.5;
        const cz = (minZ + maxZ) * 0.5;
        ctx.translate(width * 0.5, height * 0.5);
        ctx.scale(scale, scale);
        ctx.translate(-cx, -cz);
      }

      const pts = track.samples;
      const drawTrackPath = () => {
        ctx.beginPath();
        for (let i = 0; i < pts.length; i++) {
          const p = pts[i];
          if (i === 0) ctx.moveTo(p.x, p.z);
          else ctx.lineTo(p.x, p.z);
        }
        ctx.closePath();
      };

      // Outer runoff / grass border
      drawTrackPath();
      ctx.lineJoin = 'round';
      ctx.lineCap = 'round';
      ctx.strokeStyle = 'rgba(0, 229, 255, 0.14)';
      ctx.lineWidth = useFollow ? CONFIG.track.roadWidth + 8 : 26;
      ctx.stroke();

      // Asphalt ribbon
      drawTrackPath();
      ctx.strokeStyle = '#1E293B';
      ctx.lineWidth = useFollow ? CONFIG.track.roadWidth : 18;
      ctx.stroke();

      // Centerline dashed racing line
      drawTrackPath();
      ctx.strokeStyle = 'rgba(226, 232, 240, 0.25)';
      ctx.lineWidth = useFollow ? 0.65 : 2.2;
      ctx.setLineDash(useFollow ? [4, 5] : [10, 12]);
      ctx.stroke();
      ctx.setLineDash([]);

      // Start / Finish line
      const sf = pts[0];
      const sfHalf = useFollow ? CONFIG.track.roadWidth * 0.55 : 13;
      ctx.strokeStyle = '#FFFFFF';
      ctx.lineWidth = useFollow ? 2.4 : 4;
      ctx.beginPath();
      ctx.moveTo(sf.x - sf.rx * sfHalf, sf.z - sf.rz * sfHalf);
      ctx.lineTo(sf.x + sf.rx * sfHalf, sf.z + sf.rz * sfHalf);
      ctx.stroke();

      // Draw rival cars first, then player's own car on top
      const drawCar = (car: SmoothCar, isSelf: boolean) => {
        const driver = CONFIG.drivers[car.idx];
        const color = driver?.primaryColor ?? '#E2E8F0';
        const code = driver?.code ?? `C${car.idx}`;
        const carLen = useFollow ? 5.6 : 16;
        const carWid = useFollow ? 3.2 : 10;

        ctx.save();
        ctx.translate(car.x, car.z);
        // Local +Y is forward (matches forward = (sin(h), cos(h)))
        ctx.rotate(-car.heading);

        if (isSelf) {
          // Outer cyan beacon ring
          ctx.beginPath();
          ctx.arc(0, 0, useFollow ? 6.8 : 22, 0, Math.PI * 2);
          ctx.fillStyle = 'rgba(0, 229, 255, 0.20)';
          ctx.fill();
          ctx.lineWidth = useFollow ? 1.1 : 3.2;
          ctx.strokeStyle = '#00E5FF';
          ctx.stroke();
        }

        // Sleek directional arrow / car silhouette
        ctx.beginPath();
        ctx.moveTo(0, carLen * 0.85);
        ctx.lineTo(carWid * 0.68, -carLen * 0.65);
        ctx.lineTo(0, -carLen * 0.32);
        ctx.lineTo(-carWid * 0.68, -carLen * 0.65);
        ctx.closePath();
        ctx.fillStyle = color;
        ctx.fill();
        ctx.lineWidth = isSelf ? (useFollow ? 0.9 : 2.8) : useFollow ? 0.6 : 1.8;
        ctx.strokeStyle = isSelf ? '#FFFFFF' : '#0B0F18';
        ctx.stroke();
        ctx.restore();

        // Crisp upright label badge in Follow or for self in Track mode
        if (isSelf || useFollow) {
          ctx.save();
          ctx.translate(car.x, car.z);
          if (useFollow && myCar) {
            ctx.rotate(-(myCar.heading - Math.PI));
          }
          const offsetY = useFollow ? -10 : -28;
          ctx.font = `bold ${useFollow ? 4.4 : 16}px ui-monospace, monospace`;
          ctx.textAlign = 'center';
          ctx.textBaseline = 'bottom';
          ctx.fillStyle = isSelf ? '#00E5FF' : 'rgba(226, 232, 240, 0.85)';
          ctx.fillText(code, 0, offsetY);
          ctx.restore();
        }
      };

      for (const car of smoothMap.values()) {
        if (car.idx !== myIdx) drawCar(car, false);
      }
      if (myCar) {
        drawCar(myCar, true);
      }

      ctx.restore();

      // Subtle vignette border
      ctx.strokeStyle = 'rgba(0, 229, 255, 0.28)';
      ctx.lineWidth = 1;
      ctx.strokeRect(0.5, 0.5, width - 1, height - 1);

      ctx.restore();
    };

    rafId = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(rafId);
  }, [track]);

  const phaseLabel =
    phase === 'racing'
      ? 'LIVE'
      : phase === 'countdown'
        ? 'LIGHTS'
        : phase === 'paused'
          ? 'PAUSED'
          : phase === 'finished'
            ? 'FINISH'
            : 'LOBBY';

  const phaseColor =
    phase === 'racing'
      ? '#22C55E'
      : phase === 'countdown'
        ? '#FF3B3B'
        : phase === 'paused'
          ? '#F59E0B'
          : '#00E5FF';

  return (
    <div className="relative w-full h-full min-h-[128px] bg-[#080C14] border border-white/15 overflow-hidden select-none">
      <canvas ref={canvasRef} className="w-full h-full block" />

      {/* Top-Left: Live Phase + Lap */}
      <div className="absolute top-2 left-2 flex items-center gap-1.5 pointer-events-none">
        <span className="inline-flex items-center gap-1 px-1.5 py-0.5 bg-[#0E1116]/85 border border-white/15 text-[9px] font-mono font-black tracking-[0.14em]">
          <span
            className={`w-1.5 h-1.5 rounded-full ${phase === 'racing' ? 'animate-pulse' : ''}`}
            style={{ backgroundColor: phaseColor }}
          />
          <span style={{ color: phaseColor }}>{phaseLabel}</span>
        </span>
        <span className="px-1.5 py-0.5 bg-[#0E1116]/85 border border-white/15 text-[9px] font-mono font-bold text-slate-200">
          LAP {lap}/{totalLaps}
        </span>
      </div>

      {/* Top-Right: Follow / Full Track Toggle */}
      <button
        type="button"
        onClick={() => setViewMode((m) => (m === 'follow' ? 'track' : 'follow'))}
        className="absolute top-2 right-2 px-2 py-1 bg-[#0E1116]/90 border border-white/20 text-[9px] font-mono font-bold uppercase tracking-wider text-slate-100 inline-flex items-center gap-1 active:bg-[#00E5FF] active:text-[#0E1116]"
      >
        {viewMode === 'follow' ? (
          <>
            <LocateFixed className="w-3 h-3 text-[#00E5FF]" />
            Follow
          </>
        ) : (
          <>
            <MapIcon className="w-3 h-3 text-[#00E5FF]" />
            Track
          </>
        )}
      </button>

      {/* Bottom-Left: Speed / Gear Readout overlay */}
      <div className="absolute bottom-2 left-2 flex items-baseline gap-1.5 px-2 py-0.5 bg-[#0E1116]/80 border border-white/10 pointer-events-none font-mono">
        <span className="text-lg font-black leading-none text-white">{speedKmh}</span>
        <span className="text-[9px] text-slate-400">KM/H</span>
        <span className="text-sm font-black text-[#00E5FF] ml-1">G{gear}</span>
      </div>

      {/* Bottom-Right: ERS Boost Bar */}
      <div className="absolute bottom-2 right-2 flex items-center gap-1.5 px-2 py-1 bg-[#0E1116]/80 border border-white/10 pointer-events-none font-mono">
        <span className="text-[9px] font-bold text-[#00E5FF]">ERS</span>
        <div className="w-12 h-1.5 bg-white/10 overflow-hidden">
          <div
            className="h-full bg-[#00E5FF] origin-left"
            style={{ transform: `scaleX(${Math.max(0, Math.min(1, boostPct / 100))})` }}
          />
        </div>
        <span className="text-[9px] text-slate-200 w-7 text-right">{boostPct}%</span>
      </div>

      {(!cars || cars.length === 0) && (
        <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
          <span className="px-2.5 py-1 bg-[#0E1116]/85 border border-white/15 text-[10px] font-mono text-slate-300 uppercase tracking-wider">
            Waiting for live track feed…
          </span>
        </div>
      )}
    </div>
  );
}
