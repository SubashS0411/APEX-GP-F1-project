import { useState } from 'react';
import { Check, Lock, Sparkles, Unlock, X } from 'lucide-react';
import {
  CAR_CATALOG,
  getCarById,
  getCarUnlockStatus,
  type UnlockableCar,
} from '../game/progression/Cars';
import { saveProfile, type PlayerProfile } from '../game/progression/Profile';

interface CarSelectionModalProps {
  profile: PlayerProfile;
  onUpdateProfile: (next: PlayerProfile) => void;
  onClose: () => void;
}

/** Vivid full-color side-profile Formula 1 car SVG graphic with livery gradients & glow. */
function F1CarGraphic({ car, large = false }: { car: UnlockableCar; large?: boolean }) {
  const gradId = `carGrad-${car.id}-${large ? 'lg' : 'sm'}`;
  const glowId = `carGlow-${car.id}-${large ? 'lg' : 'sm'}`;
  return (
    <svg
      viewBox="0 0 360 118"
      className={large ? 'w-full max-w-[460px] h-auto drop-shadow-[0_12px_28px_rgba(0,0,0,0.65)]' : 'w-full h-auto'}
      aria-label={`${car.name} livery graphic`}
    >
      <defs>
        <linearGradient id={gradId} x1="0%" y1="0%" x2="100%" y2="25%">
          <stop offset="0%" stopColor={car.primaryColor} />
          <stop offset="55%" stopColor={car.primaryColor} />
          <stop offset="100%" stopColor={car.secondaryColor} />
        </linearGradient>
        <radialGradient id={glowId} cx="50%" cy="85%" r="55%">
          <stop offset="0%" stopColor={car.primaryColor} stopOpacity="0.45" />
          <stop offset="100%" stopColor={car.primaryColor} stopOpacity="0" />
        </radialGradient>
      </defs>

      {/* Colored floor reflection aura */}
      <ellipse cx="182" cy="96" rx="145" ry="14" fill={`url(#${glowId})`} />

      {/* Floor plank / diffuser */}
      <rect x="64" y="80" width="218" height="7" rx="2" fill="#0B0F17" />
      <rect x="52" y="74" width="22" height="10" rx="1" fill="#1E293B" />

      {/* Rear wing */}
      <path d="M24 24 L58 24 L62 66 L36 74 L24 44 Z" fill={car.secondaryColor} stroke={car.accentColor} strokeWidth="2" />
      <rect x="20" y="20" width="42" height="9" rx="2" fill={car.primaryColor} />
      <rect x="22" y="34" width="38" height="4" fill={car.accentColor} />

      {/* Engine cover / shark fin / sculpted sidepod */}
      <path
        d="M60 66 L96 42 L152 38 L178 46 L232 54 L288 64 L322 72 L322 79 L246 82 L106 82 L60 76 Z"
        fill={`url(#${gradId})`}
        stroke={car.secondaryColor}
        strokeWidth="1.5"
      />
      {/* Airbox / intake */}
      <path d="M148 38 L164 26 L186 26 L192 46 Z" fill={car.secondaryColor} stroke={car.accentColor} strokeWidth="1.5" />
      <circle cx="168" cy="33" r="4" fill="#0B0F17" />

      {/* Bright racing accent stripes */}
      <path d="M84 62 L198 54 L298 69 L292 73 L192 61 L88 69 Z" fill={car.accentColor} opacity="0.95" />
      <path d="M114 74 L218 70 L256 76 L114 78 Z" fill={car.secondaryColor} opacity="0.4" />

      {/* Front wing */}
      <path d="M312 68 L346 76 L346 84 L306 83 Z" fill={car.secondaryColor} stroke={car.accentColor} strokeWidth="1.5" />
      <rect x="316" y="79" width="32" height="4" rx="1" fill={car.accentColor} />

      {/* Halo & cockpit */}
      <path d="M180 46 Q204 34 228 49" fill="none" stroke="#1E293B" strokeWidth="5.5" strokeLinecap="round" />
      <path d="M180 46 Q204 34 228 49" fill="none" stroke={car.accentColor} strokeWidth="1.5" strokeLinecap="round" />

      {/* Driver Helmet */}
      <circle cx="198" cy="43" r="9.5" fill={car.helmetColor} stroke="#0E1116" strokeWidth="1.5" />
      <path d="M198 39 L207 41 L206 46 L197 44 Z" fill="#0E1116" />

      {/* Racing Number on sidepod */}
      <text
        x="130"
        y="61"
        fill={car.secondaryColor}
        stroke="#0E1116"
        strokeWidth="2.5"
        paintOrder="stroke"
        fontSize="18"
        fontWeight="900"
        fontFamily="ui-monospace, monospace"
        fontStyle="italic"
      >
        {car.number}
      </text>

      {/* Rear wheel with glowing compound sidewall */}
      <g transform="translate(88, 76)">
        <circle r="24" fill="#111827" stroke="#020617" strokeWidth="2" />
        <circle r="19" fill="none" stroke={car.tyreAccent} strokeWidth="3.5" strokeDasharray="36 8" />
        <circle r="11" fill="#1F2937" stroke={car.accentColor} strokeWidth="1.5" />
        <circle r="4" fill={car.primaryColor} />
      </g>

      {/* Front wheel with glowing compound sidewall */}
      <g transform="translate(280, 76)">
        <circle r="22" fill="#111827" stroke="#020617" strokeWidth="2" />
        <circle r="17" fill="none" stroke={car.tyreAccent} strokeWidth="3.5" strokeDasharray="32 8" />
        <circle r="10" fill="#1F2937" stroke={car.accentColor} strokeWidth="1.5" />
        <circle r="3.5" fill={car.primaryColor} />
      </g>
    </svg>
  );
}

function StatBar({ label, value, color }: { label: string; value: number; color: string }) {
  return (
    <div className="flex items-center gap-2 text-[10px] font-mono">
      <span className="w-16 text-slate-300 uppercase tracking-wider">{label}</span>
      <div className="flex-1 h-2 bg-black/50 border border-white/10 overflow-hidden rounded-sm">
        <div
          className="h-full transition-all duration-300"
          style={{ width: `${Math.max(0, Math.min(100, value))}%`, background: `linear-gradient(90deg, ${color}AA, ${color})` }}
        />
      </div>
      <span className="w-7 text-right font-black text-white">{value}</span>
    </div>
  );
}

export function CarSelectionModal({ profile, onUpdateProfile, onClose }: CarSelectionModalProps) {
  const [previewId, setPreviewId] = useState<string>(profile.equippedCarId || CAR_CATALOG[0].id);
  const [feedback, setFeedback] = useState<{ text: string; tone: 'cyan' | 'green' | 'amber' } | null>(null);

  const previewCar = getCarById(previewId);
  const previewStatus = getCarUnlockStatus(profile.unlockedCars, profile.credits, previewCar.id);
  const isEquipped = profile.equippedCarId === previewCar.id;
  const unlockedCount = profile.unlockedCars.filter((id) => CAR_CATALOG.some((c) => c.id === id)).length;

  const handleEquip = (car: UnlockableCar) => {
    const next: PlayerProfile = {
      ...profile,
      equippedCarId: car.id,
      unlockedCars: [...profile.unlockedCars],
    };
    saveProfile(next);
    onUpdateProfile(next);
    setFeedback({ text: `${car.name} equipped for your next race!`, tone: 'cyan' });
  };

  const handleUnlock = (car: UnlockableCar) => {
    const st = getCarUnlockStatus(profile.unlockedCars, profile.credits, car.id);
    if (st.unlocked) {
      handleEquip(car);
      return;
    }
    if (!st.previousUnlocked) {
      setFeedback({ text: `Unlock ${st.previousCarName} first to unlock cars in order!`, tone: 'amber' });
      return;
    }
    if (profile.credits < car.unlockCost) {
      setFeedback({ text: `Need ${st.pointsNeeded} more PTS to unlock ${car.name}.`, tone: 'amber' });
      return;
    }
    const next: PlayerProfile = {
      ...profile,
      credits: profile.credits - car.unlockCost,
      unlockedCars: [...profile.unlockedCars, car.id],
      equippedCarId: car.id,
    };
    saveProfile(next);
    onUpdateProfile(next);
    setFeedback({ text: `UNLOCKED & EQUIPPED ${car.name}!`, tone: 'green' });
  };

  return (
    <div
      className="fixed inset-0 z-[55] flex items-center justify-center bg-[#06090F]/88 p-4 pointer-events-auto"
      role="dialog"
      aria-label="Car Selection Showroom"
    >
      <div
        className="gp-panel w-full max-w-5xl max-h-[92vh] overflow-y-auto border-t-4 p-5 shadow-2xl"
        style={{
          borderTopColor: previewCar.primaryColor,
          backgroundImage: `radial-gradient(ellipse at 50% 0%, ${previewCar.primaryColor}2E 0%, rgba(14,17,22,0.97) 58%)`,
        }}
      >
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-3 pb-3 mb-4 border-b border-white/10">
          <div>
            <div className="flex items-center gap-2 text-[10px] font-black uppercase tracking-[0.22em] text-[#00E5FF]">
              <Sparkles className="w-3.5 h-3.5 text-[#FFD000]" />
              <span>Formula Showroom · Sequential Unlocks</span>
            </div>
            <h2 className="text-xl md:text-2xl font-black italic uppercase tracking-[0.1em] text-white">
              Car Selection
            </h2>
          </div>

          <div className="flex items-center gap-3">
            <div className="px-3 py-1.5 bg-[#0A0D12]/90 border border-[#FFD000]/50 font-mono text-xs flex items-center gap-2">
              <span className="text-slate-400">POINTS</span>
              <span className="text-base font-black text-[#FFD000]">{profile.credits.toLocaleString()} PTS</span>
            </div>
            <div className="px-3 py-1.5 bg-[#0A0D12]/90 border border-[#00E5FF]/40 font-mono text-xs">
              <span className="text-[#00E5FF] font-black">{unlockedCount}/{CAR_CATALOG.length}</span>{' '}
              <span className="text-slate-400">UNLOCKED</span>
            </div>
            <button
              type="button"
              aria-label="Close car selection"
              onClick={onClose}
              className="p-1.5 text-slate-300 hover:text-white cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Sequential Unlock Progress Chain (#1 -> #6) */}
        <div className="flex items-center justify-between gap-1 mb-4 px-2 py-2 bg-[#090C12]/80 border border-white/10">
          {CAR_CATALOG.map((car, idx) => {
            const owned = profile.unlockedCars.includes(car.id);
            const active = previewCar.id === car.id;
            return (
              <div key={car.id} className="flex-1 flex items-center">
                <button
                  type="button"
                  onClick={() => setPreviewId(car.id)}
                  className="flex flex-col items-center gap-1 mx-auto cursor-pointer group"
                >
                  <div
                    className={`w-7 h-7 rounded-full flex items-center justify-center text-[10px] font-black font-mono border-2 transition-transform ${
                      active ? 'scale-115' : 'group-hover:scale-105'
                    }`}
                    style={{
                      backgroundColor: owned ? car.primaryColor : '#111827',
                      borderColor: active ? '#FFFFFF' : owned ? car.accentColor : '#334155',
                      color: owned ? '#FFFFFF' : '#64748B',
                    }}
                  >
                    {owned ? car.tier : <Lock className="w-3 h-3" />}
                  </div>
                  <span className="text-[8px] font-mono uppercase hidden sm:block truncate max-w-[78px]" style={{ color: active ? '#FFFFFF' : owned ? car.accentColor : '#64748B' }}>
                    {car.unlockCost === 0 ? 'FREE' : `${car.unlockCost} PTS`}
                  </span>
                </button>
                {idx < CAR_CATALOG.length - 1 && (
                  <div
                    className="h-0.5 flex-1 mx-1 rounded-full"
                    style={{ backgroundColor: owned ? car.primaryColor : '#1E293B' }}
                  />
                )}
              </div>
            );
          })}
        </div>

        {/* Large Color Hero Preview */}
        <div
          className="grid grid-cols-1 md:grid-cols-[1.35fr_1fr] gap-5 p-4 mb-5 border border-white/15 relative overflow-hidden"
          style={{
            background: `linear-gradient(135deg, ${previewCar.primaryColor}33 0%, #0A0E17 50%, ${previewCar.accentColor}22 100%)`,
          }}
        >
          <div className="flex flex-col items-center justify-center">
            <div className="flex items-center gap-2 mb-1">
              <span
                className="px-2 py-0.5 text-[9px] font-black uppercase tracking-widest text-[#0E1116]"
                style={{ backgroundColor: previewCar.accentColor }}
              >
                Tier {previewCar.tier} · {previewCar.tag}
              </span>
              <span className="text-[11px] font-mono text-slate-300">{previewCar.team}</span>
            </div>
            <h3 className="text-2xl md:text-3xl font-black italic uppercase tracking-wide text-white mb-2">
              #{previewCar.number} {previewCar.name}
            </h3>
            <F1CarGraphic car={previewCar} large />

            {/* Color Swatches */}
            <div className="flex items-center gap-3 mt-2 text-[9px] font-mono uppercase text-slate-300">
              {[
                ['Body', previewCar.primaryColor],
                ['Trim', previewCar.secondaryColor],
                ['Accent', previewCar.accentColor],
                ['Helmet', previewCar.helmetColor],
              ].map(([lbl, hex]) => (
                <span key={lbl} className="inline-flex items-center gap-1">
                  <span className="w-3 h-3 rounded-full border border-white/40" style={{ backgroundColor: hex }} />
                  {lbl}
                </span>
              ))}
            </div>
          </div>

          <div className="flex flex-col justify-between gap-3">
            <div className="space-y-2.5 bg-[#080B12]/75 border border-white/10 p-3.5">
              <div className="text-[10px] font-black uppercase tracking-[0.18em] text-[#00E5FF] mb-1">
                Performance Specs
              </div>
              <StatBar label="Speed" value={previewCar.stats.speed} color="#00E5FF" />
              <StatBar label="Handling" value={previewCar.stats.handling} color="#22C55E" />
              <StatBar label="Aero" value={previewCar.stats.aero} color="#A855F7" />
              <StatBar label="Brakes" value={previewCar.stats.brakes} color="#F59E0B" />
            </div>

            {feedback && (
              <div
                className="px-3 py-1.5 text-[11px] font-bold font-mono border"
                style={{
                  borderColor:
                    feedback.tone === 'green' ? '#22C55E' : feedback.tone === 'cyan' ? '#00E5FF' : '#F59E0B',
                  backgroundColor:
                    feedback.tone === 'green'
                      ? 'rgba(34,197,94,0.15)'
                      : feedback.tone === 'cyan'
                        ? 'rgba(0,229,255,0.12)'
                        : 'rgba(245,158,11,0.15)',
                  color:
                    feedback.tone === 'green' ? '#4ADE80' : feedback.tone === 'cyan' ? '#67E8F9' : '#FBBF24',
                }}
              >
                {feedback.text}
              </div>
            )}

            <div>
              {isEquipped ? (
                <div className="w-full py-3 bg-[#00E5FF]/20 border border-[#00E5FF] text-[#00E5FF] text-xs font-black uppercase tracking-[0.16em] flex items-center justify-center gap-2">
                  <Check className="w-4 h-4" />
                  Currently Equipped
                </div>
              ) : previewStatus.unlocked ? (
                <button
                  type="button"
                  onClick={() => handleEquip(previewCar)}
                  className="gp-btn-primary w-full py-3 text-xs font-black uppercase tracking-[0.16em] cursor-pointer"
                >
                  Select Car
                </button>
              ) : previewStatus.canUnlock ? (
                <button
                  type="button"
                  onClick={() => handleUnlock(previewCar)}
                  className="w-full py-3 bg-gradient-to-r from-[#F59E0B] via-[#FFD000] to-[#F59E0B] text-[#0E1116] text-xs font-black uppercase tracking-[0.16em] flex items-center justify-center gap-2 cursor-pointer hover:brightness-110"
                >
                  <Unlock className="w-4 h-4" />
                  Unlock Car · {previewCar.unlockCost.toLocaleString()} PTS
                </button>
              ) : (
                <div className="w-full py-3 bg-[#111827] border border-white/15 text-slate-400 text-[11px] font-bold uppercase tracking-wider flex items-center justify-center gap-2">
                  <Lock className="w-3.5 h-3.5 text-[#F59E0B]" />
                  {!previewStatus.previousUnlocked
                    ? `Unlock ${previewStatus.previousCarName} First`
                    : `Need ${previewStatus.pointsNeeded.toLocaleString()} More PTS`}
                </div>
              )}
            </div>
          </div>
        </div>

        {/* All 6 Color Car Cards */}
        <div className="grid grid-cols-2 md:grid-cols-3 gap-3 mb-4">
          {CAR_CATALOG.map((car) => {
            const st = getCarUnlockStatus(profile.unlockedCars, profile.credits, car.id);
            const selected = previewCar.id === car.id;
            const equipped = profile.equippedCarId === car.id;
            return (
              <button
                key={car.id}
                type="button"
                onClick={() => setPreviewId(car.id)}
                className={`p-3 border text-left transition-all cursor-pointer relative overflow-hidden ${
                  selected ? 'scale-[1.01] border-white shadow-lg' : 'border-white/15 hover:border-white/40'
                }`}
                style={{
                  background: `linear-gradient(155deg, ${car.primaryColor}${st.unlocked ? '44' : '1E'} 0%, #0A0E16 70%)`,
                }}
              >
                <div className="flex items-center justify-between gap-1 mb-1">
                  <span className="text-[10px] font-mono font-black" style={{ color: car.accentColor }}>
                    #{car.tier} · {car.tag.toUpperCase()}
                  </span>
                  {equipped ? (
                    <span className="px-1.5 py-0.5 bg-[#00E5FF] text-[#0E1116] text-[8px] font-black uppercase">
                      Active
                    </span>
                  ) : st.canUnlock ? (
                    <span className="px-1.5 py-0.5 bg-[#FFD000] text-[#0E1116] text-[8px] font-black uppercase">
                      Unlock!
                    </span>
                  ) : !st.unlocked ? (
                    <Lock className="w-3 h-3 text-slate-400" />
                  ) : null}
                </div>

                <div className="text-sm font-black italic text-white truncate">{car.name}</div>
                <div className={st.unlocked ? '' : 'opacity-65 grayscale-[35%]'}>
                  <F1CarGraphic car={car} />
                </div>

                <div className="flex items-center justify-between mt-1 text-[10px] font-mono">
                  <span className="text-slate-300">{car.team}</span>
                  <span
                    className="font-black"
                    style={{
                      color: st.unlocked ? '#4ADE80' : st.canUnlock ? '#FFD000' : '#94A3B8',
                    }}
                  >
                    {st.unlocked ? 'OWNED' : `${car.unlockCost.toLocaleString()} PTS`}
                  </span>
                </div>
              </button>
            );
          })}
        </div>

        <div className="flex items-center justify-between text-[11px] text-slate-400 pt-2 border-t border-white/10">
          <span>Earn points from races, podiums, overtakes, clean laps, Daily Challenges, and Achievements.</span>
          <button
            type="button"
            onClick={onClose}
            className="gp-btn-secondary px-5 py-2 text-xs font-bold uppercase tracking-wider cursor-pointer"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
}
