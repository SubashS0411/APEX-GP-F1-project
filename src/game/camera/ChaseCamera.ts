import * as THREE from 'three';
import { CONFIG } from '../config';
import type { TrackGenerator } from '../track/TrackGenerator';
import type { CameraMode, GamePhase } from '../types';
import type { Vehicle } from '../vehicle/Vehicle';

// Reusable scratch vectors to guarantee zero per-frame allocations
const _desiredPos = new THREE.Vector3();
const _desiredLook = new THREE.Vector3();
const _currentLook = new THREE.Vector3(0, 1, 0);

/**
 * Smooth cinematic camera controller covering:
 * - Intro fly-through along the circuit spline
 * - Pre-race grid formation framing
 * - Active race chase camera (damped, velocity-lead, drift swing, FOV kick, shake)
 * - Cockpit / T-cam view over the halo
 * - Post-finish cool-down orbit camera
 */
export class ChaseCamera {
  readonly camera: THREE.PerspectiveCamera;
  mode: CameraMode = 'chase';
  private trauma = 0;
  private introT = 0.94;
  private orbitAngle = 0;
  private initialized = false;

  constructor(aspect: number) {
    this.camera = new THREE.PerspectiveCamera(CONFIG.camera.baseFov, aspect, 0.25, 1900);
  }

  setAspect(aspect: number): void {
    this.camera.aspect = aspect;
    this.camera.updateProjectionMatrix();
  }

  toggleMode(): CameraMode {
    this.mode = this.mode === 'chase' ? 'cockpit' : 'chase';
    return this.mode;
  }

  addTrauma(amount: number): void {
    this.trauma = Math.min(1, this.trauma + amount);
  }

  snapToGrid(player: Vehicle): void {
    const fx = Math.sin(player.physics.heading);
    const fz = Math.cos(player.physics.heading);
    this.camera.position.set(
      player.physics.x - fx * 9.5,
      player.physics.y + 3.4,
      player.physics.z - fz * 9.5
    );
    _currentLook.set(player.physics.x + fx * 12, player.physics.y + 1.2, player.physics.z + fz * 12);
    this.camera.lookAt(_currentLook);
    this.camera.fov = CONFIG.camera.baseFov;
    this.camera.updateProjectionMatrix();
    this.initialized = true;
  }

  update(
    phase: GamePhase,
    player: Vehicle,
    track: TrackGenerator,
    dt: number,
    elapsedSeconds: number
  ): void {
    const cfg = CONFIG.camera;
    this.trauma = Math.max(0, this.trauma - dt * 1.8);

    if (phase === 'title' || phase === 'loading') {
      // Sweeping low-altitude flyover showcasing the grid, gantry, pit building & circuit
      this.introT = (this.introT + dt * 0.014) % 1;
      const camPt = track.getPointAt(this.introT, 7.5 + Math.sin(elapsedSeconds * 0.25) * 4.5, 9.5);
      const lookT = (this.introT + 0.045) % 1;
      const lookPt = track.getPointAt(lookT, 0, 1.8);

      _desiredPos.set(camPt.x, camPt.y, camPt.z);
      _desiredLook.set(lookPt.x, lookPt.y, lookPt.z);

      if (!this.initialized) {
        this.camera.position.copy(_desiredPos);
        _currentLook.copy(_desiredLook);
        this.initialized = true;
      } else {
        const k = 1 - Math.exp(-3.5 * dt);
        this.camera.position.lerp(_desiredPos, k);
        _currentLook.lerp(_desiredLook, k);
      }
      this.camera.lookAt(_currentLook);
      this.camera.fov = THREE.MathUtils.damp(this.camera.fov, 54, 4, dt);
      this.camera.updateProjectionMatrix();
      return;
    }

    if (phase === 'finished') {
      // Cinematic orbit camera around player's cool-down lap
      this.orbitAngle += dt * 0.36;
      const radius = 9.2;
      _desiredPos.set(
        player.physics.x + Math.cos(this.orbitAngle) * radius,
        player.physics.y + 3.6,
        player.physics.z + Math.sin(this.orbitAngle) * radius
      );
      _desiredLook.set(player.physics.x, player.physics.y + 0.85, player.physics.z);

      const k = 1 - Math.exp(-4.5 * dt);
      this.camera.position.lerp(_desiredPos, k);
      _currentLook.lerp(_desiredLook, k);
      this.camera.lookAt(_currentLook);
      this.camera.fov = THREE.MathUtils.damp(this.camera.fov, 52, 4, dt);
      this.camera.updateProjectionMatrix();
      return;
    }

    // Active race / countdown / paused camera
    const carPos = player.visual.root.position;
    const heading = player.visual.root.rotation.y;
    const fx = Math.sin(heading);
    const fz = Math.cos(heading);
    const rx = Math.cos(heading);
    const rz = -Math.sin(heading);

    const speedRatio = Math.min(1, player.physics.speed / CONFIG.vehicle.maxSpeed);

    if (this.mode === 'cockpit') {
      // Sleek T-cam/cockpit perspective over the halo & front slicks (matches screenshot 3!)
      _desiredPos.set(
        carPos.x + fx * cfg.cockpitOffsetForward,
        carPos.y + cfg.cockpitOffsetUp,
        carPos.z + fz * cfg.cockpitOffsetForward
      );
      _desiredLook.set(
        carPos.x + fx * cfg.cockpitLookAhead + player.physics.vx * 0.06,
        carPos.y + 0.92,
        carPos.z + fz * cfg.cockpitLookAhead + player.physics.vz * 0.06
      );
      this.camera.position.copy(_desiredPos);
      _currentLook.copy(_desiredLook);
    } else {
      // Third-person chase camera with drift swing and smooth damping
      const swing = THREE.MathUtils.clamp(-player.physics.lateralSpeed * cfg.chaseDriftSwing, -2.4, 2.4);
      const back = phase === 'countdown' ? 9.4 : cfg.chaseOffsetBack + speedRatio * 0.8;
      const up = phase === 'countdown' ? 3.55 : cfg.chaseOffsetUp + speedRatio * 0.25;

      _desiredPos.set(
        carPos.x - fx * back + rx * swing,
        carPos.y + up,
        carPos.z - fz * back + rz * swing
      );
      // Slight look ahead toward velocity vector
      _desiredLook.set(
        carPos.x + fx * cfg.chaseLookAhead + player.physics.vx * 0.08,
        carPos.y + 1.05,
        carPos.z + fz * cfg.chaseLookAhead + player.physics.vz * 0.08
      );

      const posAlpha = 1 - Math.exp(-cfg.chasePosDamping * dt);
      const lookAlpha = 1 - Math.exp(-cfg.chaseLookDamping * dt);
      this.camera.position.lerp(_desiredPos, posAlpha);
      _currentLook.lerp(_desiredLook, lookAlpha);
    }

    // Never clip under the track surface
    const minGroundY = carPos.y + 0.85;
    if (this.camera.position.y < minGroundY) {
      this.camera.position.y = minGroundY;
    }

    // Subtle high-speed, kerb, and collision camera shake
    const shakeAmt =
      this.trauma * this.trauma * 0.42 +
      player.physics.surfaceShake * 0.14 +
      Math.max(0, speedRatio - 0.72) * 0.055;
    if (shakeAmt > 0.002) {
      this.camera.position.x += Math.sin(elapsedSeconds * 53) * shakeAmt;
      this.camera.position.y += Math.cos(elapsedSeconds * 67) * shakeAmt * 0.75;
    }

    this.camera.lookAt(_currentLook);

    // Dynamic FOV widening with speed & boost
    const targetFov =
      cfg.baseFov +
      speedRatio * cfg.maxSpeedFovBonus +
      (player.physics.isBoosting ? cfg.boostFovBonus : 0);
    const nextFov = THREE.MathUtils.damp(this.camera.fov, targetFov, cfg.fovDamping, dt);
    if (Math.abs(nextFov - this.camera.fov) > 0.01) {
      this.camera.fov = nextFov;
      this.camera.updateProjectionMatrix();
    }
  }
}
