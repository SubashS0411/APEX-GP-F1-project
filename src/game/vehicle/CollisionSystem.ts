import { AI_CONFIG } from '../ai/aiConfig';
import type { CollisionEvent } from '../types';
import type { VehiclePhysicsState } from './VehiclePhysics';

interface ObbHitResult {
  collided: boolean;
  strength: number;
  closingSpeed: number;
  cx: number;
  cz: number;
  nx: number;
  nz: number;
  aggressorSide: -1 | 0 | 1; // -1 = A hit B from behind, +1 = B hit A from behind
}

const _hitScratch: ObbHitResult = {
  collided: false,
  strength: 0,
  closingSpeed: 0,
  cx: 0,
  cz: 0,
  nx: 0,
  nz: 0,
  aggressorSide: 0,
};

function projectExtent(
  axisX: number,
  axisZ: number,
  rx: number,
  rz: number,
  fx: number,
  fz: number,
  halfW: number,
  halfL: number
): number {
  return (
    Math.abs(axisX * rx + axisZ * rz) * halfW +
    Math.abs(axisX * fx + axisZ * fz) * halfL
  );
}

/**
 * Exact 2D Oriented Bounding Box (SAT) car-to-car collision with impulse,
 * tangential friction, angular spin torque, and CollisionLog recording.
 */
export class CollisionSystem {
  readonly log: CollisionEvent[] = [];

  reset(): void {
    this.log.length = 0;
  }

  /**
   * Resolves OBB collision between two vehicle physics states without allocations.
   */
  resolvePair(
    a: VehiclePhysicsState,
    b: VehiclePhysicsState,
    aId: string,
    bId: string,
    raceTime: number,
    recordLog: boolean
  ): ObbHitResult {
    const cfg = AI_CONFIG.collision;
    const dx = b.x - a.x;
    const dz = b.z - a.z;

    // Fast broad-phase circle reject (diagonal ~ 2 * hypot(hw, hl))
    const maxDiag = Math.hypot(cfg.halfWidth, cfg.halfLength) * 2;
    if (dx * dx + dz * dz >= maxDiag * maxDiag) {
      _hitScratch.collided = false;
      _hitScratch.strength = 0;
      return _hitScratch;
    }

    const afx = Math.sin(a.heading);
    const afz = Math.cos(a.heading);
    const arx = Math.cos(a.heading);
    const arz = -Math.sin(a.heading);

    const bfx = Math.sin(b.heading);
    const bfz = Math.cos(b.heading);
    const brx = Math.cos(b.heading);
    const brz = -Math.sin(b.heading);

    // 4 SAT axes: A right, A forward, B right, B forward
    let minOverlap = Infinity;
    let bestNx = 0;
    let bestNz = 1;

    const testAxis = (ax: number, az: number): boolean => {
      const dist = Math.abs(dx * ax + dz * az);
      const extA = projectExtent(ax, az, arx, arz, afx, afz, cfg.halfWidth, cfg.halfLength);
      const extB = projectExtent(ax, az, brx, brz, bfx, bfz, cfg.halfWidth, cfg.halfLength);
      const overlap = extA + extB - dist;
      if (overlap <= 0) return false;
      if (overlap < minOverlap) {
        minOverlap = overlap;
        const sign = dx * ax + dz * az >= 0 ? 1 : -1;
        bestNx = ax * sign;
        bestNz = az * sign;
      }
      return true;
    };

    if (
      !testAxis(arx, arz) ||
      !testAxis(afx, afz) ||
      !testAxis(brx, brz) ||
      !testAxis(bfx, bfz)
    ) {
      _hitScratch.collided = false;
      _hitScratch.strength = 0;
      return _hitScratch;
    }

    // Separate along MTV evenly with tiny bias against sticking
    const sep = minOverlap * 0.54;
    a.x -= bestNx * sep;
    a.z -= bestNz * sep;
    b.x += bestNx * sep;
    b.z += bestNz * sep;

    const cx = (a.x + b.x) * 0.5;
    const cz = (a.z + b.z) * 0.5;

    const rvx = b.vx - a.vx;
    const rvz = b.vz - a.vz;
    const velAlongNormal = rvx * bestNx + rvz * bestNz;

    let strength = 0;
    let closingSpeed = 0;
    let aggressorSide: -1 | 0 | 1 = 0;

    if (velAlongNormal < 0) {
      closingSpeed = -velAlongNormal;
      const impulseMag = -(1 + cfg.restitution) * velAlongNormal * 0.5;

      // Apply normal separation impulse
      a.vx -= bestNx * impulseMag;
      a.vz -= bestNz * impulseMag;
      b.vx += bestNx * impulseMag;
      b.vz += bestNz * impulseMag;

      // Tangential friction impulse
      const tx = -bestNz;
      const tz = bestNx;
      const vt = rvx * tx + rvz * tz;
      const frictionMag = Math.max(-impulseMag * cfg.tangentialFriction, Math.min(impulseMag * cfg.tangentialFriction, -vt * 0.25));
      a.vx -= tx * frictionMag;
      a.vz -= tz * frictionMag;
      b.vx += tx * frictionMag;
      b.vz += tz * frictionMag;

      // Mild speed retention loss
      a.vx *= cfg.speedRetention;
      a.vz *= cfg.speedRetention;
      b.vx *= cfg.speedRetention;
      b.vz *= cfg.speedRetention;

      // Angular spin kick proportional to contact lever arm (2D cross product)
      const rAx = cx - a.x;
      const rAz = cz - a.z;
      const rBx = cx - b.x;
      const rBz = cz - b.z;
      const crossA = rAx * (-bestNz * impulseMag) - rAz * (-bestNx * impulseMag);
      const crossB = rBx * (bestNz * impulseMag) - rBz * (bestNx * impulseMag);
      const spinScale = 0.045;
      a.angularVelocity = Math.max(
        -cfg.maxAngularImpulse,
        Math.min(cfg.maxAngularImpulse, a.angularVelocity + crossA * spinScale)
      );
      b.angularVelocity = Math.max(
        -cfg.maxAngularImpulse,
        Math.min(cfg.maxAngularImpulse, b.angularVelocity + crossB * spinScale)
      );

      strength = Math.min(1, closingSpeed / 18);

      // Infer rear-end aggressor if closing fast nose-to-tail
      const aFwdDot = (b.x - a.x) * afx + (b.z - a.z) * afz;
      const bFwdDot = (a.x - b.x) * bfx + (a.z - b.z) * bfz;
      if (closingSpeed >= cfg.penaltyClosingSpeed) {
        if (aFwdDot > 1.8 && bFwdDot < -1.0) {
          aggressorSide = -1; // A ran into rear of B
        } else if (bFwdDot > 1.8 && aFwdDot < -1.0) {
          aggressorSide = 1; // B ran into rear of A
        }
      }

      if (recordLog && closingSpeed >= cfg.minLogClosingSpeed) {
        this.log.push({
          aId,
          bId,
          time: raceTime,
          severity: strength,
          closingSpeed,
          aggressorId: aggressorSide === -1 ? aId : aggressorSide === 1 ? bId : null,
        });
      }
    }

    _hitScratch.collided = true;
    _hitScratch.strength = strength;
    _hitScratch.closingSpeed = closingSpeed;
    _hitScratch.cx = cx;
    _hitScratch.cz = cz;
    _hitScratch.nx = bestNx;
    _hitScratch.nz = bestNz;
    _hitScratch.aggressorSide = aggressorSide;
    return _hitScratch;
  }
}
