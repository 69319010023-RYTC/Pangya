import { ClubId, ClubSpec, SurfaceType } from '../types';

export const CLUBS: ClubSpec[] = [
  { id: '1W', name: 'Driver', maxYards: 245, launchDeg: 18, backspinBase: 0.15 },
  { id: '3W', name: '3 Wood', maxYards: 220, launchDeg: 21, backspinBase: 0.22 },
  { id: '3I', name: '3 Iron', maxYards: 195, launchDeg: 24, backspinBase: 0.30 },
  { id: '5I', name: '5 Iron', maxYards: 175, launchDeg: 28, backspinBase: 0.38 },
  { id: '7I', name: '7 Iron', maxYards: 150, launchDeg: 33, backspinBase: 0.48 },
  { id: '9I', name: '9 Iron', maxYards: 125, launchDeg: 39, backspinBase: 0.60 },
  { id: 'PW', name: 'Pitching Wedge', maxYards: 100, launchDeg: 45, backspinBase: 0.75 },
  { id: 'SW', name: 'Sand Wedge', maxYards: 75, launchDeg: 52, backspinBase: 0.85 },
  { id: 'PT', name: 'Putter', maxYards: 40, launchDeg: 0, backspinBase: 0, isPutter: true }
];

export function getClubIndex(id: ClubId): number {
  return CLUBS.findIndex((c) => c.id === id);
}

export function surfacePowerMultiplier(surface: SurfaceType, club: ClubSpec): number {
  if (club.isPutter) return 1.0;
  switch (surface) {
    case 'tee':
    case 'fairway':
    case 'green':
      return 1.0;
    case 'rough':
      return 0.82;
    case 'bunker':
      return club.id === 'SW' ? 0.78 : 0.65;
    case 'water':
    case 'ob':
      return 1.0;
  }
}

export function pickRecommendedClubIndex(distanceYards: number, surface: SurfaceType): number {
  if (surface === 'green') {
    return getClubIndex('PT');
  }
  if (surface === 'bunker') {
    return getClubIndex('SW');
  }
  for (let i = CLUBS.length - 2; i >= 0; i--) {
    if (CLUBS[i].maxYards >= distanceYards * 0.96) {
      return i;
    }
  }
  return 0;
}
