import { SurfaceType } from '../types';

export const YARDS_PER_METER = 1.0936133;
export const METERS_PER_YARD = 0.9144;

// Ice Spa — Continuous Snow & Ice Course (Hole 2 / Par 3, ~236 Yards)
export const TEE_POS = { x: 0, z: 108 };
export const PIN_POS = { x: 0, z: -108 };
export const HOLE_PAR = 3;
export const HOLE_RADIUS = 0.42; // Generous arcade cup for easier hole-in
export const WATER_LEVEL = -10.0; // No river/water on course

function distSqNorm(x: number, z: number, cx: number, cz: number, rx: number, rz: number): number {
  const dx = (x - cx) / rx;
  const dz = (z - cz) / rz;
  return dx * dx + dz * dz;
}

export function isOnLand(x: number, z: number): boolean {
  return Math.abs(x) <= 220 && Math.abs(z) <= 220;
}

export function getSurfaceAt(x: number, z: number): SurfaceType {
  if (Math.abs(x) > 135 || Math.abs(z) > 175) return 'ob';

  if (Math.abs(x - TEE_POS.x) <= 7.5 && Math.abs(z - TEE_POS.z) <= 7.5) {
    return 'tee';
  }

  if (distSqNorm(x, z, PIN_POS.x, PIN_POS.z, 17, 17) <= 1.0) {
    return 'green';
  }

  if (
    distSqNorm(x, z, 20, -98, 7.5, 9.5) <= 1.0 ||
    distSqNorm(x, z, -20, -102, 7.0, 9.0) <= 1.0
  ) {
    return 'bunker';
  }

  if (Math.abs(x) <= 24 && z >= -128 && z <= 122) {
    return 'fairway';
  }

  return 'rough';
}

export function getHeightAt(x: number, z: number): number {
  const radial = Math.hypot(x, z);
  if (radial > 140) {
    const m = Math.min(1, (radial - 140) / 55);
    return 2.0 + m * 22 + Math.sin(x * 0.06) * 5 + Math.cos(z * 0.06) * 5;
  }

  let h = 2.0;

  if (z > 60) {
    const t = Math.min(1, (z - 60) / 55);
    h += 5.5 * (t * t * (3 - 2 * t));
  }

  // Flat, forgiving green plateau so straight putts go straight
  const greenDist = Math.hypot(x - PIN_POS.x, z - PIN_POS.z);
  if (greenDist < 22) {
    const t = Math.max(0, 1 - greenDist / 22);
    const plateau = 1.7;
    h = h * (1 - t) + plateau * t;
  }

  const b1 = distSqNorm(x, z, 20, -98, 7.5, 9.5);
  if (b1 < 1.2) h -= 0.55 * Math.max(0, 1 - b1 / 1.2);
  const b2 = distSqNorm(x, z, -20, -102, 7.0, 9.0);
  if (b2 < 1.2) h -= 0.55 * Math.max(0, 1 - b2 / 1.2);

  return Math.max(0.5, h);
}

export function getSurfaceNormal(x: number, z: number): { nx: number; ny: number; nz: number } {
  const eps = 0.35;
  const hL = getHeightAt(x - eps, z);
  const hR = getHeightAt(x + eps, z);
  const hD = getHeightAt(x, z - eps);
  const hU = getHeightAt(x, z + eps);

  const dx = (hR - hL) / (2 * eps);
  const dz = (hU - hD) / (2 * eps);
  const len = Math.hypot(-dx, 1, -dz);

  return {
    nx: -dx / len,
    ny: 1 / len,
    nz: -dz / len
  };
}
