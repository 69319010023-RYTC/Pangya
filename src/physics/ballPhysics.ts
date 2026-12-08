import * as THREE from 'three';
import {
  getHeightAt,
  getSurfaceAt,
  getSurfaceNormal,
  HOLE_RADIUS,
  METERS_PER_YARD,
  PIN_POS,
  WATER_LEVEL
} from '../course/heightmap';
import { ClubSpec, ShotResult, SpinInput, SurfaceType, WindState } from '../types';
import { surfacePowerMultiplier } from '../gameplay/clubs';

export interface BallPhysicsState {
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  inFlight: boolean;
  rolling: boolean;
  holed: boolean;
  hitHazard: boolean;
  firstBounceDone: boolean;
  spin: SpinInput;
  special: ShotResult['special'];
}

const GRAVITY = 9.81;
const BALL_RADIUS = 0.14;

export function createInitialBallState(x: number, z: number): BallPhysicsState {
  return {
    pos: new THREE.Vector3(x, getHeightAt(x, z) + BALL_RADIUS, z),
    vel: new THREE.Vector3(),
    inFlight: false,
    rolling: false,
    holed: false,
    hitHazard: false,
    firstBounceDone: false,
    spin: { x: 0, y: 0 },
    special: 'normal'
  };
}

export function launchBall(
  state: BallPhysicsState,
  club: ClubSpec,
  aimAngleRad: number,
  shot: ShotResult,
  spin: SpinInput,
  surface: SurfaceType
): void {
  const lieMult = surfacePowerMultiplier(surface, club);
  const effectiveYards = club.maxYards * shot.powerRatio * lieMult;
  const targetMeters = effectiveYards * METERS_PER_YARD;

  const errorAngle = shot.isPangya ? 0 : shot.accuracyError * 0.032;
  const finalAngle = aimAngleRad + errorAngle;
  const dirX = Math.sin(finalAngle);
  const dirZ = -Math.cos(finalAngle);

  state.spin = { ...spin };
  state.special = shot.special;
  state.holed = false;
  state.hitHazard = false;
  state.firstBounceDone = false;

  if (club.isPutter) {
    const puttSpeed = Math.sqrt(2 * 1.45 * targetMeters);
    state.vel.set(dirX * puttSpeed, 0, dirZ * puttSpeed);
    state.inFlight = false;
    state.rolling = true;
    return;
  }

  let launchDeg = club.launchDeg;
  let rangeScale = 0.88;

  if (shot.special === 'tomahawk') {
    launchDeg = Math.min(58, club.launchDeg + 16);
    rangeScale = 0.98;
  } else if (shot.special === 'cobra') {
    launchDeg = Math.max(10, club.launchDeg - 10);
    rangeScale = 0.84;
  } else if (shot.special === 'spike') {
    launchDeg = Math.min(50, club.launchDeg + 8);
    rangeScale = 1.03;
  }

  const launchRad = (launchDeg * Math.PI) / 180;
  const carryMeters = Math.max(4, targetMeters * rangeScale);
  const sin2 = Math.max(0.25, Math.sin(2 * launchRad));
  const speed = Math.sqrt((carryMeters * GRAVITY) / sin2);

  const horizSpeed = speed * Math.cos(launchRad);
  const vertSpeed = speed * Math.sin(launchRad);

  state.vel.set(dirX * horizSpeed, vertSpeed, dirZ * horizSpeed);
  state.inFlight = true;
  state.rolling = false;
}

export function stepBallPhysics(
  state: BallPhysicsState,
  dt: number,
  wind: WindState,
  treeColliders: Array<{ x: number; z: number; radius: number; maxY: number }>,
  onBounce?: (surface: SurfaceType) => void
): void {
  if (state.holed || state.hitHazard || (!state.inFlight && !state.rolling)) {
    return;
  }

  const subSteps = 4;
  const subDt = dt / subSteps;

  for (let s = 0; s < subSteps; s++) {
    if (state.inFlight) {
      state.vel.y -= GRAVITY * subDt;

      const windFactor = state.special === 'cobra' ? 0.01 : 0.035;
      const wx = Math.sin(wind.angleRad) * wind.speedMps * windFactor;
      const wz = -Math.cos(wind.angleRad) * wind.speedMps * windFactor;
      state.vel.x += wx * subDt;
      state.vel.z += wz * subDt;

      const horizSpeed = Math.hypot(state.vel.x, state.vel.z);
      if (horizSpeed > 1 && Math.abs(state.spin.x) > 0.02) {
        const perpX = -state.vel.z / horizSpeed;
        const perpZ = state.vel.x / horizSpeed;
        const curveAccel = state.spin.x * 5.2;
        state.vel.x += perpX * curveAccel * subDt;
        state.vel.z += perpZ * curveAccel * subDt;
      }

      const drag = state.special === 'cobra' ? 0.015 : 0.028;
      state.vel.multiplyScalar(1 - drag * subDt);

      state.pos.addScaledVector(state.vel, subDt);

      for (const tree of treeColliders) {
        if (state.pos.y <= tree.maxY) {
          const dx = state.pos.x - tree.x;
          const dz = state.pos.z - tree.z;
          const dist = Math.hypot(dx, dz);
          if (dist < tree.radius + BALL_RADIUS && dist > 0.001) {
            const nx = dx / dist;
            const nz = dz / dist;
            state.pos.x = tree.x + nx * (tree.radius + BALL_RADIUS);
            state.pos.z = tree.z + nz * (tree.radius + BALL_RADIUS);
            const dot = state.vel.x * nx + state.vel.z * nz;
            if (dot < 0) {
              state.vel.x = (state.vel.x - 2 * dot * nx) * 0.45;
              state.vel.z = (state.vel.z - 2 * dot * nz) * 0.45;
            }
          }
        }
      }

      if (state.pos.y <= WATER_LEVEL + 0.05 && getSurfaceAt(state.pos.x, state.pos.z) === 'water') {
        state.inFlight = false;
        state.rolling = false;
        state.hitHazard = true;
        return;
      }

      const groundY = getHeightAt(state.pos.x, state.pos.z) + BALL_RADIUS;

      const distFlightPin = Math.hypot(state.pos.x - PIN_POS.x, state.pos.z - PIN_POS.z);
      if (state.pos.y <= groundY + 0.35 && distFlightPin <= HOLE_RADIUS * 1.4) {
        state.pos.x = PIN_POS.x;
        state.pos.z = PIN_POS.z;
        state.pos.y = getHeightAt(PIN_POS.x, PIN_POS.z) - 0.08;
        state.vel.set(0, 0, 0);
        state.inFlight = false;
        state.rolling = false;
        state.holed = true;
        return;
      }

      if (state.pos.y <= groundY) {
        state.pos.y = groundY;
        const surface = getSurfaceAt(state.pos.x, state.pos.z);
        if (surface === 'water' || surface === 'ob') {
          state.inFlight = false;
          state.rolling = false;
          state.hitHazard = true;
          return;
        }

        if (onBounce) onBounce(surface);

        if (state.special === 'tomahawk') {
          state.vel.set(0, 0, 0);
          state.inFlight = false;
          state.rolling = false;
          return;
        }

        if (!state.firstBounceDone) {
          state.firstBounceDone = true;
          const spinRollFactor = 1.0 + state.spin.y * 0.45;
          state.vel.x *= spinRollFactor;
          state.vel.z *= spinRollFactor;
        }

        const restitution =
          surface === 'bunker' ? 0.12 : surface === 'rough' ? 0.25 : surface === 'green' ? 0.42 : 0.48;
        const impactVy = -state.vel.y;

        if (impactVy > 2.2 && surface !== 'bunker') {
          state.vel.y = impactVy * restitution;
          state.vel.x *= 0.72;
          state.vel.z *= 0.72;
        } else {
          state.vel.y = 0;
          state.inFlight = false;
          state.rolling = true;
        }
      }
    } else if (state.rolling) {
      const surface = getSurfaceAt(state.pos.x, state.pos.z);
      if (surface === 'water' || surface === 'ob') {
        state.rolling = false;
        state.hitHazard = true;
        return;
      }

      const norm = getSurfaceNormal(state.pos.x, state.pos.z);
      const slopeStrength = surface === 'green' ? 0.6 : 1.5;
      state.vel.x += norm.nx * slopeStrength * subDt;
      state.vel.z += norm.nz * slopeStrength * subDt;

      const friction =
        surface === 'green'
          ? 1.45
          : surface === 'fairway' || surface === 'tee'
            ? 2.8
            : surface === 'rough'
              ? 6.0
              : 10.5;

      const speed = Math.hypot(state.vel.x, state.vel.z);
      if (speed > 0.001) {
        const drop = Math.min(speed, friction * subDt);
        const scale = (speed - drop) / speed;
        state.vel.x *= scale;
        state.vel.z *= scale;
      }

      state.pos.x += state.vel.x * subDt;
      state.pos.z += state.vel.z * subDt;
      state.pos.y = getHeightAt(state.pos.x, state.pos.z) + BALL_RADIUS;

      const dxPin = PIN_POS.x - state.pos.x;
      const dzPin = PIN_POS.z - state.pos.z;
      const distToPin = Math.hypot(dxPin, dzPin);
      const currentSpeed = Math.hypot(state.vel.x, state.vel.z);

      if (distToPin <= HOLE_RADIUS * 2.8 && distToPin > HOLE_RADIUS * 1.35 && currentSpeed < 7.5) {
        const pull = 14.0 * subDt;
        state.vel.x += (dxPin / distToPin) * pull;
        state.vel.z += (dzPin / distToPin) * pull;
      }

      if (distToPin <= HOLE_RADIUS * 1.4 && currentSpeed < 12.0) {
        state.pos.x = PIN_POS.x;
        state.pos.z = PIN_POS.z;
        state.pos.y = getHeightAt(PIN_POS.x, PIN_POS.z) - 0.08;
        state.vel.set(0, 0, 0);
        state.rolling = false;
        state.holed = true;
        return;
      }

      const slopeMag = Math.hypot(norm.nx, norm.nz);
      if (currentSpeed < 0.08 && slopeMag < 0.05) {
        state.vel.set(0, 0, 0);
        state.rolling = false;
      } else if (currentSpeed < 0.04) {
        state.vel.set(0, 0, 0);
        state.rolling = false;
      }
    }
  }
}
