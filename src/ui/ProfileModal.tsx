import { useRef, useState } from 'react';
import { Award, Download, Upload, User, Wrench, X } from 'lucide-react';
import { ACHIEVEMENTS } from '../game/progression/Achievements';
import {
  exportProfileJson,
  HELMET_CATALOG,
  importProfileJson,
  LIVERY_CATALOG,
  NUMBER_STYLES,
  saveProfile,
  UPGRADE_COSTS,
  type PlayerProfile,
  type UpgradeKey,
} from '../game/progression/Profile';

interface ProfileModalProps {
  profile: PlayerProfile;
  onUpdateProfile: (next: PlayerProfile) => void;
  onClose: () => void;
}

const UPGRADE_LABELS: { key: UpgradeKey; label: string; desc: string }[] = [
  { key: 'engine', label: 'Engine', desc: '+1.8% pace / lvl' },
  { key: 'aero', label: 'Aero', desc: '+2.0% grip / lvl' },
  { key: 'brakes', label: 'Brakes', desc: '+2.2% braking / lvl' },
  { key: 'cooling', label: 'Cooling', desc: '-4% tyre wear / lvl' },
];

export function ProfileModal({ profile, onUpdateProfile, onClose }: ProfileModalProps) {
  const [tab, setTab] = useState<'garage' | 'achievements' | 'stats'>('garage');
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement | null>(null);

  const cloneAndSave = (mut: (p: PlayerProfile) => void) => {
    const next: PlayerProfile = {
      ...profile,
      upgrades: { ...profile.upgrades },
      unlockedLiveries: [...profile.unlockedLiveries],
      unlockedHelmets: [...profile.unlockedHelmets],
      unlockedNumberStyles: [...profile.unlockedNumberStyles],
      unlockedAchievements: [...profile.unlockedAchievements],
      stats: { ...profile.stats, bestLapByCircuit: { ...profile.stats.bestLapByCircuit } },
    };
    mut(next);
    saveProfile(next);
    onUpdateProfile(next);
  };

  const handleBuyUpgrade = (key: UpgradeKey) => {
    const lvl = profile.upgrades[key];
    if (lvl >= 3) return;
    const cost = UPGRADE_COSTS[lvl];
    if (profile.credits < cost) {
      setStatusMsg(`Need ${cost} CR for ${key} Lv ${lvl + 1}`);
      return;
    }
    cloneAndSave((p) => {
      p.credits -= cost;
      p.upgrades[key] = lvl + 1;
    });
    setStatusMsg(`Upgraded ${key} to Lv ${lvl + 1}`);
  };

  const handleBuyOrEquipLivery = (id: string, cost: number) => {
    if (profile.unlockedLiveries.includes(id)) {
      cloneAndSave((p) => {
        p.equippedLivery = id;
      });
      return;
    }
    if (profile.credits < cost) {
      setStatusMsg(`Need ${cost} CR`);
      return;
    }
    cloneAndSave((p) => {
      p.credits -= cost;
      p.unlockedLiveries.push(id);
      p.equippedLivery = id;
    });
  };

  const handleBuyOrEquipHelmet = (id: string, cost: number) => {
    if (profile.unlockedHelmets.includes(id)) {
      cloneAndSave((p) => {
        p.equippedHelmet = id;
      });
      return;
    }
    if (profile.credits < cost) {
      setStatusMsg(`Need ${cost} CR`);
      return;
    }
    cloneAndSave((p) => {
      p.credits -= cost;
      p.unlockedHelmets.push(id);
      p.equippedHelmet = id;
    });
  };

  const handleExport = () => {
    const blob = new Blob([exportProfileJson(profile)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `apex-gp-profile-${profile.level}.json`;
    a.click();
    URL.revokeObjectURL(url);
    setStatusMsg('Profile exported as JSON');
  };

  const handleImportFile = (file: File | undefined) => {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const imported = importProfileJson(String(reader.result || ''));
      if (imported) {
        onUpdateProfile(imported);
        setStatusMsg('Profile imported successfully');
      } else {
        setStatusMsg('Invalid profile JSON file');
      }
    };
    reader.readAsText(file);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#0E1116]/85 p-4 pointer-events-auto"
      role="dialog"
      aria-label="Driver Profile & Garage"
    >
      <div className="gp-panel w-full max-w-3xl max-h-[90vh] overflow-y-auto border-t-2 border-t-[#00E5FF] p-5">
        <div className="flex flex-wrap items-center justify-between gap-3 pb-3 mb-4 border-b border-white/10">
          <div className="flex items-center gap-3">
            <User className="w-5 h-5 text-[#00E5FF]" />
            <div>
              <h2 className="text-lg font-black italic uppercase tracking-[0.12em] text-white">
                {profile.driverName} · Level {profile.level}
              </h2>
              <div className="text-[11px] font-mono text-slate-300">
                <span className="text-[#4ADE80] font-bold">{profile.credits} CR</span> ·{' '}
                <span className="text-[#00E5FF]">{profile.xp} XP</span> ·{' '}
                <span>{profile.unlockedAchievements.length}/{ACHIEVEMENTS.length} Achievements</span>
              </div>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleExport}
              className="gp-btn-secondary px-2.5 py-1.5 text-[10px] font-bold uppercase inline-flex items-center gap-1 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" /> Export
            </button>
            <button
              type="button"
              onClick={() => fileRef.current?.click()}
              className="gp-btn-secondary px-2.5 py-1.5 text-[10px] font-bold uppercase inline-flex items-center gap-1 cursor-pointer"
            >
              <Upload className="w-3.5 h-3.5" /> Import
            </button>
            <input
              ref={fileRef}
              type="file"
              accept="application/json"
              className="hidden"
              onChange={(e) => handleImportFile(e.target.files?.[0])}
            />
            <button type="button" onClick={onClose} className="p-1 text-slate-400 hover:text-white cursor-pointer">
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        <div className="flex gap-2 mb-4">
          {(['garage', 'achievements', 'stats'] as const).map((t) => (
            <button
              key={t}
              type="button"
              onClick={() => setTab(t)}
              className={`px-3 py-1.5 text-xs font-bold uppercase border cursor-pointer ${
                tab === t
                  ? 'bg-[#00E5FF] text-[#0E1116] border-[#00E5FF]'
                  : 'bg-[#0E1116] text-slate-300 border-white/15'
              }`}
            >
              {t === 'garage' && <Wrench className="w-3.5 h-3.5 inline mr-1" />}
              {t === 'achievements' && <Award className="w-3.5 h-3.5 inline mr-1" />}
              {t}
            </button>
          ))}
        </div>

        {statusMsg && (
          <div className="mb-3 px-3 py-1.5 text-xs font-mono bg-[#00E5FF]/15 border border-[#00E5FF]/40 text-[#00E5FF]">
            {statusMsg}
          </div>
        )}

        {tab === 'garage' && (
          <div className="space-y-4">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {UPGRADE_LABELS.map((u) => {
                const lvl = profile.upgrades[u.key];
                const maxed = lvl >= 3;
                const cost = maxed ? 0 : UPGRADE_COSTS[lvl];
                return (
                  <div key={u.key} className="p-3 bg-[#0A0D12] border border-white/10">
                    <div className="text-xs font-black uppercase text-white">{u.label}</div>
                    <div className="text-[10px] text-slate-400">{u.desc}</div>
                    <div className="my-2 text-xs font-mono text-[#00E5FF]">Lv {lvl} / 3</div>
                    <button
                      type="button"
                      disabled={maxed}
                      onClick={() => handleBuyUpgrade(u.key)}
                      className={`w-full py-1.5 text-[10px] font-bold uppercase border cursor-pointer ${
                        maxed
                          ? 'bg-white/5 text-slate-500 border-white/10 cursor-default'
                          : 'bg-[#0E1116] text-white border-[#00E5FF]/60 hover:bg-[#00E5FF] hover:text-[#0E1116]'
                      }`}
                    >
                      {maxed ? 'Maxed' : `Buy ${cost} CR`}
                    </button>
                  </div>
                );
              })}
            </div>
            <p className="text-[10px] text-slate-400">
              Note: Car upgrades apply in solo modes and are automatically disabled in Party races unless every player shares the same setup.
            </p>

            <div>
              <div className="text-[10px] font-bold uppercase tracking-[0.16em] text-slate-400 mb-2">Liveries</div>
              <div className="grid grid-cols-3 sm:grid-cols-6 gap-2">
                {LIVERY_CATALOG.map((item) => {
                  const owned = profile.unlockedLiveries.includes(item.id);
                  const equipped = profile.equippedLivery === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => handleBuyOrEquipLivery(item.id, item.cost)}
                      className={`p-2 border text-[10px] font-bold cursor-pointer ${
                        equipped ? 'border-[#00E5FF] bg-[#00E5FF]/15' : 'border-white/15 bg-[#0A0D12]'
                      }`}
                    >
                      <div className="h-4 w-full mb-1" style={{ backgroundColor: item.color }} />
                      <div className="truncate text-white">{item.label}</div>
                      <div className="text-[9px] text-slate-400">
                        {equipped ? 'Equipped' : owned ? 'Equip' : `${item.cost} CR`}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            <div>
              <div className="text-[10px] font-bold uppercase tracking-[0.16em] text-slate-400 mb-2">Helmets</div>
              <div className="grid grid-cols-3 sm:grid-cols-6 gap-2">
                {HELMET_CATALOG.map((item) => {
                  const owned = profile.unlockedHelmets.includes(item.id);
                  const equipped = profile.equippedHelmet === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => handleBuyOrEquipHelmet(item.id, item.cost)}
                      className={`p-2 border text-[10px] font-bold cursor-pointer ${
                        equipped ? 'border-[#00E5FF] bg-[#00E5FF]/15' : 'border-white/15 bg-[#0A0D12]'
                      }`}
                    >
                      <div className="w-5 h-5 rounded-full mx-auto mb-1" style={{ backgroundColor: item.color }} />
                      <div className="truncate text-white">{item.label}</div>
                      <div className="text-[9px] text-slate-400">
                        {equipped ? 'Equipped' : owned ? 'Equip' : `${item.cost} CR`}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            <div>
              <div className="text-[10px] font-bold uppercase tracking-[0.16em] text-slate-400 mb-2">Number Style</div>
              <div className="flex flex-wrap gap-2">
                {NUMBER_STYLES.map((ns) => (
                  <button
                    key={ns}
                    type="button"
                    onClick={() => cloneAndSave((p) => { p.equippedNumberStyle = ns; })}
                    className={`px-3 py-1.5 text-[10px] font-bold uppercase border cursor-pointer ${
                      profile.equippedNumberStyle === ns
                        ? 'bg-[#00E5FF] text-[#0E1116] border-[#00E5FF]'
                        : 'bg-[#0A0D12] text-slate-300 border-white/15'
                    }`}
                  >
                    {ns.replace('_', ' ')}
                  </button>
                ))}
              </div>
            </div>
          </div>
        )}

        {tab === 'achievements' && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {ACHIEVEMENTS.map((a) => {
              const unlocked = profile.unlockedAchievements.includes(a.id);
              return (
                <div
                  key={a.id}
                  className={`p-2.5 border flex items-center justify-between gap-2 ${
                    unlocked ? 'bg-[#22C55E]/10 border-[#22C55E]/50' : 'bg-[#0A0D12] border-white/10 opacity-65'
                  }`}
                >
                  <div>
                    <div className={`text-xs font-bold ${unlocked ? 'text-[#4ADE80]' : 'text-slate-200'}`}>
                      {a.title}
                    </div>
                    <div className="text-[10px] text-slate-400">{a.description}</div>
                  </div>
                  <span className="text-[10px] font-mono text-[#FFD000] shrink-0">+{a.rewardCredits}</span>
                </div>
              );
            })}
          </div>
        )}

        {tab === 'stats' && (
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-center font-mono">
            {[
              ['Races', profile.stats.races],
              ['Wins', profile.stats.wins],
              ['Podiums', profile.stats.podiums],
              ['Overtakes', profile.stats.overtakes],
              ['Fastest Laps', profile.stats.fastestLaps],
              ['Clean Races', profile.stats.cleanRaces],
              ['Best Drift', profile.stats.bestDriftScore],
              ['Level', profile.level],
            ].map(([label, val]) => (
              <div key={String(label)} className="p-3 bg-[#0A0D12] border border-white/10">
                <div className="text-[9px] uppercase text-slate-400">{label}</div>
                <div className="text-xl font-black text-white mt-0.5">{val}</div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
