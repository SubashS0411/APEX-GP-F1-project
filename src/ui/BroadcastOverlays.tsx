import { useEffect, useState } from 'react';
import { Radio, Tv } from 'lucide-react';
import type { BroadcastBanner, OvertakeReplayFrame, RadioMessage } from '../game/broadcast/BroadcastManager';

interface BroadcastOverlaysProps {
  banner: BroadcastBanner | null;
  radio: RadioMessage | null;
  replayFrames: OvertakeReplayFrame[];
  gapAheadSec: number | null;
  gapBehindSec: number | null;
  inBattle: boolean;
}

const TONE_COLOR: Record<BroadcastBanner['tone'], string> = {
  purple: '#9333EA',
  cyan: '#00A8C6',
  amber: '#D97706',
  red: '#D91A22',
  green: '#16A34A',
};

export function BroadcastOverlays({
  banner,
  radio,
  replayFrames,
  gapAheadSec,
  gapBehindSec,
  inBattle,
}: BroadcastOverlaysProps) {
  const [replayIdx, setReplayIdx] = useState(0);

  useEffect(() => {
    if (replayFrames.length < 2) return;
    setReplayIdx(0);
    const id = window.setInterval(() => {
      setReplayIdx((prev) => (prev + 1) % replayFrames.length);
    }, 120);
    return () => window.clearInterval(id);
  }, [replayFrames]);

  const activeFrame = replayFrames.length > 0 ? replayFrames[replayIdx % replayFrames.length] : null;

  return (
    <>
      {/* Top-Center Battle / Gap Pill (positioned cleanly below top FPS meter) */}
      {(inBattle || gapAheadSec !== null || gapBehindSec !== null) && (
        <div className="fixed top-10 left-1/2 -translate-x-1/2 z-20 pointer-events-none flex items-center gap-2">
          {inBattle && (
            <span className="px-2 py-0.5 bg-[#FF2A2A] text-white text-[10px] font-black italic uppercase tracking-[0.16em]">
              Battle For Position
            </span>
          )}
          <div className="gp-panel px-2.5 py-0.5 text-[10px] font-mono text-slate-200 flex items-center gap-3">
            <span>
              AHEAD:{' '}
              <strong className="text-[#00E5FF]">
                {gapAheadSec !== null ? `-${gapAheadSec.toFixed(2)}s` : '--'}
              </strong>
            </span>
            <span>
              BEHIND:{' '}
              <strong className="text-[#F59E0B]">
                {gapBehindSec !== null ? `+${gapBehindSec.toFixed(2)}s` : '--'}
              </strong>
            </span>
          </div>
        </div>
      )}

      {/* Lower-Third TV Banner */}
      {banner && (
        <div className="fixed bottom-[122px] left-1/2 -translate-x-1/2 z-20 pointer-events-none">
          <div className="gp-panel flex items-stretch overflow-hidden border border-white/15 shadow-xl min-w-[260px]">
            <div
              className="px-3 py-1.5 flex items-center justify-center text-[10px] font-black italic uppercase tracking-[0.16em] text-white whitespace-nowrap"
              style={{ backgroundColor: TONE_COLOR[banner.tone] }}
            >
              {banner.tag}
            </div>
            <div className="px-3 py-1.5">
              <div className="text-xs font-black uppercase text-white leading-tight">{banner.title}</div>
              <div className="text-[10px] text-slate-300 leading-tight">{banner.subtitle}</div>
            </div>
          </div>
        </div>
      )}

      {/* Engineer / Rival Radio Strip */}
      {radio && (
        <div className="fixed top-[204px] right-3 z-20 pointer-events-none max-w-[260px]">
          <div className="gp-panel px-3 py-2 border-l-2 border-l-[#00E5FF]">
            <div className="flex items-center gap-1.5 text-[9px] font-black uppercase tracking-[0.16em] text-[#00E5FF] mb-0.5">
              <Radio className="w-3 h-3" />
              <span>{radio.speaker === 'ENGINEER' ? 'Race Engineer' : 'Rival Team Radio'}</span>
            </div>
            <div className="text-[11px] font-semibold text-white leading-snug">{radio.text}</div>
          </div>
        </div>
      )}

      {/* Schematic Last-Overtake LED Replay (reuses compact positions, no video) */}
      {activeFrame && banner?.tag === 'OVERTAKE' && (
        <div className="fixed bottom-[184px] right-3 z-20 pointer-events-none gp-panel p-1.5 w-[156px]">
          <div className="flex items-center gap-1 text-[8px] font-black uppercase tracking-[0.14em] text-[#00E5FF] mb-1">
            <Tv className="w-2.5 h-2.5" />
            <span>LED Replay · Overtake</span>
          </div>
          <svg viewBox="-40 -40 80 80" className="w-full h-[68px] bg-[#080C14] border border-white/10">
            {(() => {
              const focus = activeFrame.cars.find((c) => c.isFocus) ?? activeFrame.cars[0];
              if (!focus) return null;
              return activeFrame.cars.map((c) => (
                <circle
                  key={c.id}
                  cx={(c.x - focus.x) * 0.9}
                  cy={(c.z - focus.z) * 0.9}
                  r={c.isFocus ? 4.2 : 3.2}
                  fill={c.color}
                  stroke={c.isFocus ? '#00E5FF' : '#0E1116'}
                  strokeWidth={c.isFocus ? 1.5 : 0.8}
                />
              ));
            })()}
          </svg>
        </div>
      )}
    </>
  );
}
