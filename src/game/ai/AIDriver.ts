import type { TrackGenerator } from '../track/TrackGenerator';
import type { DifficultyLevel, InputState } from '../types';
import type { Vehicle } from '../vehicle/Vehicle';
import { AIController } from './AIController';
import { RacingLine } from './RacingLine';

/**
 * Compatibility facade wrapping RacingLine + AIController so existing imports keep working cleanly.
 */
export class AIDriver {
  readonly racingLine: RacingLine;
  readonly controller: AIController;
  private readonly inputScratch: InputState = {
    throttle: false,
    brake: false,
    left: false,
    right: false,
    handbrake: false,
    boost: false,
  };

  constructor(track: TrackGenerator) {
    this.racingLine = new RacingLine(track);
    this.controller = new AIController(this.racingLine);
  }

  setDifficulty(difficulty: DifficultyLevel): void {
    this.controller.setDifficulty(difficulty);
  }

  resetAll(): void {
    this.controller.resetAll();
  }

  computeInput(
    car: Vehicle,
    allCars: Vehicle[],
    playerCar: Vehicle,
    track: TrackGenerator,
    dt: number,
    elapsedSeconds: number,
    raceTime: number,
    isCooldown = false,
    tyreGrip = 1.0
  ): { input: InputState; paceMultiplier: number; slipstreamStrength: number; drsAvailable: boolean } {
    const res = this.controller.computeInput(
      car,
      allCars,
      playerCar,
      track,
      dt,
      elapsedSeconds,
      raceTime,
      isCooldown,
      this.inputScratch,
      tyreGrip
    );
    return {
      input: this.inputScratch,
      paceMultiplier: res.paceMultiplier,
      slipstreamStrength: res.slipstreamStrength,
      drsAvailable: res.drsAvailable,
    };
  }

  checkStuckRecovery(car: Vehicle, track: TrackGenerator, dt: number): void {
    this.controller.checkStuckRecovery(car, track, dt);
  }
}
