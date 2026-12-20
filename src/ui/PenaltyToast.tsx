import type { RaceToast } from '../game/types';

interface PenaltyToastProps {
  toasts: RaceToast[];
}

const TONE_BORDER: Record<RaceToast['tone'], string> = {
  green: 'border-l-[#22C55E]',
  cyan: 'border-l-[#00E5FF]',
  purple: 'border-l-[#B026FF]',
  amber: 'border-l-[#F59E0B]',
  red: 'border-l-[#FF2A2A]',
};

const TONE_TEXT: Record<RaceToast['tone'], string> = {
  green: 'text-[#22C55E]',
  cyan: 'text-[#00E5FF]',
  purple: 'text-[#E3AEFF]',
  amber: 'text-[#F59E0B]',
  red: 'text-[#FF4D4D]',
};

export function PenaltyToast({ toasts }: PenaltyToastProps) {
  if (toasts.length === 0) return null;

  return (
    <div className="flex flex-col gap-1.5 items-center pointer-events-none" aria-live="polite">
      {toasts.map((t) => (
        <div
          key={t.id}
          className={`gp-panel px-3.5 py-1.5 border-l-4 ${TONE_BORDER[t.tone]} min-w-[180px] text-center shadow-lg`}
        >
          <div className={`text-xs font-black tracking-[0.14em] uppercase ${TONE_TEXT[t.tone]}`}>
            {t.text}
          </div>
          {t.subtext && (
            <div className="text-[10px] font-semibold tracking-wider text-slate-200 mt-0.5">
              {t.subtext}
            </div>
          )}
        </div>
      ))}
    </div>
  );
}
