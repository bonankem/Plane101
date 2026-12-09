import { LandingEvaluation } from '../types/flight';

export type ChallengeKind = 'smooth_landing' | 'charter' | 'race_podium' | 'engine_out_landing' | 'dogfight_win';

export interface Challenge {
  kind: ChallengeKind;
  title: string;
  description: string;
  reward: number;
}

const POOL: Challenge[] = [
  {
    kind: 'smooth_landing',
    title: 'Soft Touch',
    description: 'Land on a runway with a Smooth or Butter grade.',
    reward: 300,
  },
  {
    kind: 'charter',
    title: 'Scheduled Service',
    description: 'Complete a Passenger Charter from gate to gate.',
    reward: 400,
  },
  {
    kind: 'race_podium',
    title: 'Podium Finish',
    description: 'Finish the Sky Circuit Race in 1st or 2nd place.',
    reward: 450,
  },
  {
    kind: 'dogfight_win',
    title: 'Ace in a Day',
    description: 'Shoot down every bandit in a Dogfight mission.',
    reward: 500,
  },
  {
    kind: 'engine_out_landing',
    title: 'Dead Stick',
    description: 'Land safely on a runway after an engine failure. (Failures strike at random in charter and cruise flights.)',
    reward: 600,
  },
];

export function todayKey(d = new Date()): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export function dailyChallenge(key = todayKey()): Challenge {
  let h = 0;
  for (let i = 0; i < key.length; i++) h = (h * 31 + key.charCodeAt(i)) >>> 0;
  return POOL[h % POOL.length];
}

export function landingMeetsChallenge(c: Challenge, ev: LandingEvaluation, engineFailed: boolean): boolean {
  if (!ev.onRunway) return false;
  if (c.kind === 'smooth_landing') return ev.grade === 'Butter' || ev.grade === 'Smooth';
  if (c.kind === 'engine_out_landing') return engineFailed && ev.grade !== 'Bounce' && ev.grade !== 'Hard';
  return false;
}
