import { useEffect, useRef, useState } from 'react';
import { CONFIG } from '../game/config';
import { GameEngine } from '../game/GameEngine';
import type { GraphicsQuality, HudSnapshot } from '../game/types';
import { FinishScreen } from './FinishScreen';
import { HUD } from './HUD';
import { IntroScreen } from './IntroScreen';
import { LoadingScreen } from './LoadingScreen';
import { PauseMenu } from './PauseMenu';
import './styles.css';

const INITIAL_HUD: HudSnapshot = {
  phase: 'loading',
  loadingProgress: 0,
  loadingStage: 'Initializing',
  speedKmh: 0,
  gear: 1,
  rpm: CONFIG.vehicle.minRpm,
  maxRpm: CONFIG.vehicle.maxRpm,
  rpmRatio: 0,
  boostEnergy: 1,
  isBoosting: false,
  isHandbraking: false,
  isDrsActive: false,
  surface: 'asphalt',
  countdownLights: 0,
  showGo: false,
  position: CONFIG.race.playerGridSlot,
  totalCars: CONFIG.drivers.length,
  lap: 1,
  totalLaps: CONFIG.race.totalLaps,
  totalTime: 0,
  currentLapTime: 0,
  lastLapTime: null,
  bestLapTime: null,
  lapDelta: null,
  sectorStates: ['none', 'none', 'none'],
  activeSector: 0,
  standings: [],
  wrongWay: false,
  offTrack: false,
  bannerText: null,
  bannerTone: null,
  cameraMode: 'chase',
  graphicsQuality: 'high',
  muted: false,
  minimapCars: [],
  results: [],
};

export function GameApp() {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<GameEngine | null>(null);
  const [hud, setHud] = useState<HudSnapshot>(INITIAL_HUD);
  const [trackPoints, setTrackPoints] = useState<{ x: number; z: number }[]>([]);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const engine = new GameEngine(container, (snapshot) => {
      setHud(snapshot);
      if (snapshot.loadingProgress >= 1 && engine.getTrackPoints().length > 0) {
        setTrackPoints((prev) => (prev.length > 0 ? prev : engine.getTrackPoints()));
      }
    });
    engineRef.current = engine;

    return () => {
      engine.dispose();
      engineRef.current = null;
    };
  }, []);

  const handleStart = () => {
    (document.activeElement as HTMLElement | null)?.blur();
    engineRef.current?.startRace();
  };

  const handleRestart = () => {
    (document.activeElement as HTMLElement | null)?.blur();
    engineRef.current?.restartRace();
  };

  const handlePause = () => engineRef.current?.togglePause();
  const handleMainMenu = () => engineRef.current?.goToMainMenu();
  const handleToggleCamera = () => engineRef.current?.toggleCamera();
  const handleToggleMute = () => engineRef.current?.toggleMute();
  const handleResetCar = () => engineRef.current?.resetPlayerToTrack();
  const handleChangeQuality = (q: GraphicsQuality) => engineRef.current?.setGraphicsQuality(q);

  return (
    <div className="relative w-screen h-screen overflow-hidden bg-[#0E1116]">
      {/* Isolated WebGL canvas mount — never torn down by React HUD updates */}
      <div
        ref={mountRef}
        data-testid="game-canvas-container"
        className="fixed inset-0 z-0 w-full h-full"
      />

      {hud.phase === 'loading' && (
        <LoadingScreen progress={hud.loadingProgress} stage={hud.loadingStage} />
      )}

      {hud.phase === 'title' && <IntroScreen onStart={handleStart} />}

      {(hud.phase === 'countdown' || hud.phase === 'racing' || hud.phase === 'paused') && (
        <HUD
          hud={hud}
          trackPoints={trackPoints}
          onPause={handlePause}
          onToggleCamera={handleToggleCamera}
          onToggleMute={handleToggleMute}
          onResetCar={handleResetCar}
        />
      )}

      {hud.phase === 'paused' && (
        <PauseMenu
          graphicsQuality={hud.graphicsQuality}
          muted={hud.muted}
          onResume={handlePause}
          onRestart={handleRestart}
          onMainMenu={handleMainMenu}
          onToggleMute={handleToggleMute}
          onChangeQuality={handleChangeQuality}
        />
      )}

      {hud.phase === 'finished' && (
        <FinishScreen
          results={hud.results}
          onRaceAgain={handleRestart}
          onMainMenu={handleMainMenu}
        />
      )}
    </div>
  );
}
export default GameApp;
