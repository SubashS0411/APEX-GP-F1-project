interface LoadingScreenProps {
  progress: number;
  stage: string;
}

export function LoadingScreen({ progress, stage }: LoadingScreenProps) {
  const pct = Math.round(Math.min(1, Math.max(0, progress)) * 100);
  return (
    <div
      className="fixed inset-0 z-50 flex flex-col items-center justify-center bg-[#0E1116] text-white"
      role="status"
      aria-label="Loading Apex Grand Prix"
    >
      <div className="w-[min(420px,86vw)]">
        <svg viewBox="0 0 360 56" className="w-full h-14 mb-6" aria-hidden="true">
          <path d="M8 46 L48 10 L108 10 L68 46 Z" fill="#FF2A2A" />
          <path d="M78 46 L118 10 L144 10 L104 46 Z" fill="#00E5FF" />
          <text
            x="156"
            y="40"
            fill="#F4F6F9"
            fontSize="36"
            fontWeight="800"
            letterSpacing="3"
            fontFamily="Bahnschrift, Segoe UI, sans-serif"
          >
            APEX GP
          </text>
        </svg>

        <div className="h-1.5 w-full bg-[#1E242E] overflow-hidden mb-3">
          <div
            className="h-full bg-[#00E5FF] transition-transform duration-150 ease-out origin-left"
            style={{ transform: `scaleX(${Math.max(0.04, progress)})` }}
          />
        </div>

        <div className="flex items-center justify-between text-xs tracking-wider uppercase text-slate-300 gp-num">
          <span>{stage}</span>
          <span className="text-[#00E5FF] font-semibold">{pct}%</span>
        </div>
      </div>
    </div>
  );
}
