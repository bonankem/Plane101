import { AircraftId, LandingEvaluation } from '../types/flight';

const KEY = 'aerohorizon_progress_v1';

export interface PilotStats {
  /** Landings on a runway */
  landings: number;
  /** Runway landings graded Butter or Smooth */
  smooth: number;
  charters: number;
  races: number;
  podiums: number;
  dogfights: number;
  kills: number;
}

export interface Progress {
  xp: number;
  credits: number;
  unlocked: AircraftId[];
  flights: number;
  tutorialDone: boolean;
  /** Date key (YYYY-MM-DD) of the last completed daily challenge. */
  dailyDone: string;
  stats: PilotStats;
}

export const EMPTY_STATS: PilotStats = { landings: 0, smooth: 0, charters: 0, races: 0, podiums: 0, dogfights: 0, kills: 0 };

export interface Milestone {
  stat: keyof PilotStats;
  target: number;
  label: string;
}

export interface PilotGrade {
  grade: number;
  name: string;
  blurb: string;
  aircraft: AircraftId;
  /** Milestones to complete to EARN this grade (grade 1 is free). */
  milestones: Milestone[];
}

/** Each grade unlocks one aircraft that is bigger or faster than the last. */
export const GRADES: PilotGrade[] = [
  { grade: 1, name: 'Student Pilot', blurb: 'Learn the basics in the Skyhawk trainer.', aircraft: 'skyhawk', milestones: [] },
  {
    grade: 2,
    name: 'Private Pilot',
    blurb: 'Twin-engine power and a bigger cabin.',
    aircraft: 'baron',
    milestones: [
      { stat: 'landings', target: 3, label: 'Land on a runway 3 times' },
      { stat: 'smooth', target: 1, label: 'Make 1 smooth landing' },
    ],
  },
  {
    grade: 3,
    name: 'Commercial Pilot',
    blurb: 'Jet-age capacity: carry a full airliner cabin.',
    aircraft: 'airliner',
    milestones: [
      { stat: 'charters', target: 1, label: 'Complete a passenger charter' },
      { stat: 'smooth', target: 5, label: 'Make 5 smooth landings' },
      { stat: 'races', target: 1, label: 'Finish a sky race' },
    ],
  },
  {
    grade: 4,
    name: 'Fighter Pilot',
    blurb: 'Supersonic speed and a full weapons suite.',
    aircraft: 'falcon',
    milestones: [
      { stat: 'dogfights', target: 1, label: 'Win a dogfight' },
      { stat: 'kills', target: 5, label: 'Shoot down 5 bandits' },
      { stat: 'podiums', target: 1, label: 'Podium in a sky race' },
    ],
  },
  {
    grade: 5,
    name: 'Ace',
    blurb: 'The fastest airframe in the fleet.',
    aircraft: 'cyberjet',
    milestones: [
      { stat: 'dogfights', target: 3, label: 'Win 3 dogfights' },
      { stat: 'kills', target: 20, label: 'Shoot down 20 bandits' },
      { stat: 'smooth', target: 10, label: 'Make 10 smooth landings' },
      { stat: 'podiums', target: 3, label: 'Podium in 3 sky races' },
    ],
  },
];

export function milestoneDone(stats: PilotStats, m: Milestone): boolean {
  return stats[m.stat] >= m.target;
}

/** Highest grade whose milestones (and all earlier grades') are complete. */
export function pilotGrade(stats: PilotStats): number {
  let g = 1;
  for (const gr of GRADES) {
    if (gr.grade === 1) continue;
    if (gr.milestones.every((m) => milestoneDone(stats, m))) g = gr.grade;
    else break;
  }
  return g;
}

export function gradeInfo(grade: number): PilotGrade {
  return GRADES[Math.min(GRADES.length, Math.max(1, grade)) - 1];
}

/** Aircraft available at a grade. */
export function unlockedForGrade(grade: number): AircraftId[] {
  return GRADES.filter((g) => g.grade <= grade).map((g) => g.aircraft);
}

export function applyGrade(p: Progress): Progress {
  return { ...p, unlocked: unlockedForGrade(pilotGrade(p.stats)) };
}

const RANKS: Array<{ name: string; xp: number }> = [
  { name: 'Cadet', xp: 0 },
  { name: 'Student Pilot', xp: 300 },
  { name: 'Private Pilot', xp: 800 },
  { name: 'Commercial Pilot', xp: 1800 },
  { name: 'Captain', xp: 3500 },
  { name: 'Ace', xp: 6000 },
];

export const DEFAULT_PROGRESS: Progress = {
  xp: 0,
  credits: 0,
  unlocked: ['skyhawk'],
  flights: 0,
  tutorialDone: false,
  dailyDone: '',
  stats: { ...EMPTY_STATS },
};

export function loadProgress(): Progress {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return applyGrade({ ...DEFAULT_PROGRESS, stats: { ...EMPTY_STATS } });
    const saved = JSON.parse(raw) as Partial<Progress>;
    const merged: Progress = {
      ...DEFAULT_PROGRESS,
      ...saved,
      stats: { ...EMPTY_STATS, ...(saved.stats ?? {}) },
    };
    return applyGrade(merged);
  } catch {
    return applyGrade({ ...DEFAULT_PROGRESS, stats: { ...EMPTY_STATS } });
  }
}

export function saveProgress(p: Progress): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(p));
  } catch {
    // ignore storage quota issues
  }
}

export function rankFor(xp: number) {
  let idx = 0;
  for (let i = 0; i < RANKS.length; i++) if (xp >= RANKS[i].xp) idx = i;
  const cur = RANKS[idx];
  const next = RANKS[idx + 1] ?? null;
  const pct = next ? (xp - cur.xp) / (next.xp - cur.xp) : 1;
  return { name: cur.name, next: next?.name ?? null, nextXp: next?.xp ?? cur.xp, pct };
}

export function landingReward(ev: LandingEvaluation): number {
  if (!ev.onRunway) return 0;
  const base = { Butter: 150, Smooth: 100, Firm: 50, Hard: 15, Bounce: 0 }[ev.grade];
  return base;
}

export function raceReward(rank: number): number {
  return [500, 300, 150][rank - 1] ?? 50;
}

export const PASSENGER_REWARD = 400;
