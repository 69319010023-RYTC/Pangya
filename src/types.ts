export type SurfaceType = 'tee' | 'fairway' | 'rough' | 'bunker' | 'green' | 'water' | 'ob';

export type ClubId = '1W' | '3W' | '3I' | '5I' | '7I' | '9I' | 'PW' | 'SW' | 'PT';

export interface ClubSpec {
  id: ClubId;
  name: string;
  maxYards: number;
  launchDeg: number;
  backspinBase: number;
  isPutter?: boolean;
}

export type SpecialShotType = 'normal' | 'tomahawk' | 'cobra' | 'spike';

export type SwingPhase = 'idle' | 'power' | 'accuracy';

export type GamePhase = 'aiming' | 'swinging' | 'flight' | 'rolling' | 'penalty' | 'holed';

export interface SpinInput {
  /** -1 = draw/hook left curve, +1 = fade/slice right curve */
  x: number;
  /** -1 = backspin, +1 = topspin */
  y: number;
}

export interface WindState {
  speedMps: number;
  /** Radians in world XZ plane (0 = blowing toward -Z / toward pin) */
  angleRad: number;
}

export interface ShotResult {
  powerRatio: number;
  accuracyError: number; // -1..+1 (0 = dead center Pangya)
  isPangya: boolean;
  special: SpecialShotType;
}
