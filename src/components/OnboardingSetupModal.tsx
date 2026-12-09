import React, { useEffect, useMemo, useState } from 'react';
import {
  Users,
  Compass,
  Trophy,
  Swords,
  Sun,
  Sunset,
  Moon,
  ArrowRight,
  ArrowLeft,
  CheckCircle2,
  Zap,
  Lock,
  Coins,
  Check,
  Wind,
  Thermometer,
  Plane,
} from 'lucide-react';
import { GRADES, Progress, gradeInfo, milestoneDone, pilotGrade, rankFor } from '../sim/progression';
import { Challenge } from '../sim/challenges';
import { AIRCRAFT_LIST } from '../data/aircraft';
import { SCENE_LIST } from '../data/scenes';
import { WEATHER_PRESETS } from '../data/weather';
import { AircraftId, FlightMode, SceneId, TimeOfDay, WeatherId } from '../types/flight';

interface Props {
  flightMode: FlightMode;
  onSelectFlightMode: (mode: FlightMode) => void;
  sceneId: SceneId;
  onSelectScene: (id: SceneId) => void;
  timeOfDay: TimeOfDay;
  onSelectTimeOfDay: (time: TimeOfDay) => void;
  weatherId: WeatherId;
  onSelectWeather: (id: WeatherId) => void;
  aircraftId: AircraftId;
  onSelectAircraft: (id: AircraftId) => void;
  onLaunchFlight: () => void;
  canResume: boolean;
  onResume: () => void;
  onQuickFly: () => void;
  progress: Progress;
  hudMinimal: boolean;
  onToggleHudMinimal: () => void;
  challenge: Challenge;
  challengeDone: boolean;
}

type Icon = React.ComponentType<{ className?: string }>;

interface Option {
  id: string;
  title: string;
  subtitle: string;
  description: string;
  Icon?: Icon;
  /** Preview image under /previews */
  image: string;
  bullets?: string[];
  locked?: boolean;
  lockNote?: string;
}

const MODES: Array<Option & { id: FlightMode }> = [
  {
    id: 'passenger',
    title: 'Passenger Charter',
    subtitle: 'Gate boarding & airport run',
    description: 'Taxi to the terminal, board your passengers, then fly them to the destination airport and land.',
    Icon: Users,
    image: 'mode-passenger',
    bullets: ['Start at Terminal Gate A1', 'Board 8 passengers', 'Takeoff, cruise, land at the destination'],
  },
  {
    id: 'cruise',
    title: 'Free Cruise',
    subtitle: 'Open sky, no pressure',
    description: 'Fly anywhere alongside live traffic, weave between towers and practise approaches and landings.',
    Icon: Compass,
    image: 'mode-cruise',
    bullets: ['Starts airborne', 'Ambient air traffic', 'Best place to practise landings'],
  },
  {
    id: 'race',
    title: 'Sky Circuit Race',
    subtitle: 'Four planes · eight gates',
    description: 'Battle three rival pilots through illuminated sky gates with live standings and a finish podium.',
    Icon: Trophy,
    image: 'mode-race',
    bullets: ['8 glowing gates', 'Live race standings', 'Top 3 counts as a podium'],
  },
  {
    id: 'dogfight',
    title: 'Dogfight',
    subtitle: 'Air combat · 2 waves · 7 bandits',
    description: 'Hunt hostile fighters with a lock-on cannon and missiles. A fighter jet is assigned for this mission.',
    Icon: Swords,
    image: 'mode-dogfight',
    bullets: ['Auto-lock follows jets', 'Hold X to fire, Z for missiles', 'Hull is repaired between waves'],
  },
];

const THEATERS: Option[] = SCENE_LIST.map((s) => ({
  id: s.id,
  title: s.name,
  subtitle: s.subtitle,
  description: s.description,
  image: `scene-${s.id}`,
  bullets: [`Home: ${s.airportName}`, `Destination: ${s.destAirportName}`],
}));

const WEATHERS: Option[] = WEATHER_PRESETS.map((w) => ({
  id: w.id,
  title: w.name,
  subtitle: `${w.windSpeedKts} kt wind · ${w.ambientTempC}°C`,
  description: w.summary,
  image: `weather-${w.id}`,
  bullets: [
    w.precipitation === 'none' ? 'No precipitation' : w.precipitation === 'rain' ? 'Rain' : 'Snow',
    w.turbulence > 0.4 ? 'Heavy turbulence' : w.turbulence > 0.15 ? 'Light turbulence' : 'Smooth air',
    w.lightning ? 'Lightning' : 'Good visibility',
  ],
}));

const TIMES: Array<Option & { id: TimeOfDay }> = [
  { id: 'day', title: 'Daylight', subtitle: 'Full sun, long visibility', description: 'Best for learning: easy to read the terrain and the runway.', Icon: Sun, image: 'time-day' },
  { id: 'dusk', title: 'Golden Dusk', subtitle: 'Low sun, warm light', description: 'Long shadows and a glowing horizon. City windows start to light up.', Icon: Sunset, image: 'time-dusk' },
  { id: 'night', title: 'Night Ops', subtitle: 'Lit runway & skyline', description: 'Follow the runway lights and the glowing skyline. Harder to judge height.', Icon: Moon, image: 'time-night' },
];

const STEPS = ['Mission', 'Theater', 'Weather', 'Time', 'Aircraft', 'Launch'] as const;

const img = (name: string) => `${import.meta.env.BASE_URL}previews/${name}.jpg`;

/** Full-width preview strip, flush against the top edge of the dock. */
const PreviewStrip: React.FC<{ option: Option | undefined; extra?: React.ReactNode; side?: React.ReactNode }> = ({ option, extra, side }) => {
  const [failed, setFailed] = useState<Record<string, boolean>>({});
  if (!option) return null;
  return (
    <div className="relative h-[clamp(190px,30vh,300px)] w-full overflow-hidden border-x border-t border-cyan-400/40 bg-slate-950">
      {/* keyed so every new option plays the entrance */}
      <div key={option.image} className="absolute inset-0">
        {!failed[option.image] && (
          <img
            src={img(option.image)}
            alt=""
            onError={() => setFailed((f) => ({ ...f, [option.image]: true }))}
            className="preview-in absolute inset-0 h-full w-full object-cover"
          />
        )}
        <div className="absolute inset-0 bg-gradient-to-br from-slate-800/40 via-transparent to-slate-950/40" />
        <div className="preview-scan pointer-events-none absolute inset-y-0 w-1/3 bg-gradient-to-r from-transparent via-cyan-200/25 to-transparent" />
      </div>
      <div className="absolute inset-0 bg-gradient-to-r from-slate-950 via-slate-950/70 to-transparent" />
      <div className="absolute inset-x-0 bottom-0 h-1/2 bg-gradient-to-t from-slate-900 to-transparent" />
      <div key={option.id + option.title} className="rise-in absolute inset-0 flex items-end justify-between gap-6 p-5 sm:p-6">
        <div className="max-w-xl">
          <div className="flex items-center gap-2 font-mono-hud text-[11px] font-bold tracking-widest text-amber-300 uppercase">
            {option.Icon && <option.Icon className="h-4 w-4" />}
            {option.subtitle}
          </div>
          <div className="mt-1 font-display text-2xl font-extrabold tracking-wider text-white uppercase drop-shadow sm:text-4xl">{option.title}</div>
          <p className="mt-1.5 text-sm leading-relaxed text-slate-200 line-clamp-3">{option.description}</p>
          {option.bullets && (
            <ul className="mt-2 flex flex-wrap gap-x-4 gap-y-1">
              {option.bullets.map((b) => (
                <li key={b} className="flex items-center gap-1.5 text-xs text-cyan-100">
                  <Check className="h-3 w-3 shrink-0 text-cyan-300" /> {b}
                </li>
              ))}
            </ul>
          )}
          {extra}
        </div>
        {side}
      </div>
      {option.locked && (
        <div className="absolute right-4 top-4 flex items-center gap-2 border border-amber-400/60 bg-slate-950/80 px-3 py-1.5 font-display text-xs font-bold tracking-widest text-amber-300 uppercase">
          <Lock className="h-4 w-4" /> Locked
        </div>
      )}
    </div>
  );
};

const Card: React.FC<{
  o: Option;
  index: number;
  selected: boolean;
  onPick: () => void;
  onHover: (id: string | null) => void;
}> = ({ o, index, selected, onPick, onHover }) => (
  <button
    type="button"
    onClick={onPick}
    onMouseEnter={() => onHover(o.id)}
    onFocus={() => onHover(o.id)}
    style={{ animationDelay: `${index * 70}ms` }}
    className={`dock-card card-in group relative flex min-w-[150px] flex-col overflow-hidden border text-left ${
      selected ? 'is-selected border-amber-400 bg-amber-500/10' : 'border-white/10 bg-slate-950/80 hover:border-cyan-300'
    } ${o.locked ? 'opacity-60' : ''}`}
  >
    <div className="relative h-20 overflow-hidden bg-gradient-to-br from-slate-800 to-slate-950 sm:h-24">
      <img
        src={img(o.image)}
        alt=""
        onError={(e) => (e.currentTarget.style.display = 'none')}
        className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-110"
      />
      <div className="absolute inset-0 bg-gradient-to-t from-slate-950/80 to-transparent" />
      <div className="card-shine pointer-events-none absolute inset-0" />
      {o.Icon && <o.Icon className={`absolute left-2 top-2 h-4 w-4 ${selected ? 'text-amber-300' : 'text-white/80'}`} />}
      {o.locked && <Lock className="absolute right-2 top-2 h-4 w-4 text-slate-200" />}
      {selected && !o.locked && <CheckCircle2 className="absolute right-2 top-2 h-4 w-4 text-amber-300" />}
    </div>
    <div className="p-2.5">
      <div className="truncate font-display text-[12px] font-bold tracking-wide text-white uppercase">{o.title}</div>
      <div className="truncate font-mono-hud text-[10px] text-slate-400">{o.lockNote ?? o.subtitle}</div>
    </div>
  </button>
);

const Stat: React.FC<{ label: string; pct: number; value: string; color?: string }> = ({ label, pct, value, color = 'bg-cyan-400' }) => (
  <div className="w-44">
    <div className="flex justify-between font-mono-hud text-[10px] text-slate-300">
      <span>{label}</span>
      <span className="text-white">{value}</span>
    </div>
    <div className="mt-0.5 h-1.5 w-full bg-slate-800/90">
      <div className={`stat-fill h-full ${color}`} style={{ width: `${Math.max(4, Math.min(100, pct))}%` }} />
    </div>
  </div>
);

export const OnboardingSetupModal: React.FC<Props> = (p) => {
  const [step, setStep] = useState<number>(-1); // -1 = home
  const [dir, setDir] = useState<'fwd' | 'back'>('fwd');
  const [hover, setHover] = useState<string | null>(null);
  const [leaving, setLeaving] = useState(false);
  const grade = pilotGrade(p.progress.stats);
  const rank = rankFor(p.progress.xp);

  useEffect(() => setHover(null), [step]);

  const go = (n: number) => {
    setDir(n >= step ? 'fwd' : 'back');
    setStep(Math.max(-1, Math.min(STEPS.length - 1, n)));
  };

  const engage = (fn: () => void) => {
    setLeaving(true);
    window.setTimeout(fn, 520);
  };

  const planes: Option[] = useMemo(
    () =>
      AIRCRAFT_LIST.filter((a) => a.id !== 'custom').map((a) => {
        const loaner = p.flightMode === 'dogfight' && a.id === 'falcon';
        const locked = !p.progress.unlocked.includes(a.id) && !loaner;
        return {
          id: a.id,
          title: a.name,
          subtitle: `${a.code} · ${a.category}`,
          description: a.description,
          image: `plane-${a.id}`,
          locked,
          lockNote: locked ? `Locked · grade ${a.grade}` : loaner && !p.progress.unlocked.includes(a.id) ? 'Mission loaner' : `${a.code} · ${a.category}`,
        };
      }),
    [p.progress.unlocked, p.flightMode],
  );

  const modeOpt = MODES.find((m) => m.id === p.flightMode);
  const sceneOpt = THEATERS.find((m) => m.id === p.sceneId);
  const weatherOpt = WEATHERS.find((m) => m.id === p.weatherId);
  const timeOpt = TIMES.find((m) => m.id === p.timeOfDay);
  const planeOpt = planes.find((m) => m.id === p.aircraftId);

  const pickPlane = (id: string) => {
    const o = planes.find((x) => x.id === id);
    if (o && !o.locked) p.onSelectAircraft(id as AircraftId);
  };

  const planeSide = (id: string | undefined) => {
    const a = AIRCRAFT_LIST.find((x) => x.id === id);
    if (!a) return null;
    const g = GRADES.find((x) => x.aircraft === a.id);
    const locked = !p.progress.unlocked.includes(a.id);
    return (
      <div className="hidden shrink-0 space-y-2 border border-white/10 bg-slate-950/75 p-3 backdrop-blur-sm md:block">
        <Stat label="TOP SPEED" pct={(a.maxSpeedMs / 340) * 100} value={`${Math.round(a.maxSpeedMs * 1.944)} kt`} />
        <Stat label="CAPACITY" pct={(Math.log10(a.seats + 1) / Math.log10(121)) * 100} value={`${a.seats} seat${a.seats === 1 ? '' : 's'}`} color="bg-amber-400" />
        <Stat label="POWER / WEIGHT" pct={(a.maxThrust / a.massKg / 12) * 100} value={`${(a.maxThrust / a.massKg).toFixed(1)} N/kg`} color="bg-emerald-400" />
        {locked && g && g.milestones.length > 0 && (
          <div className="mt-1 w-44 border-t border-amber-400/30 pt-2">
            <div className="font-display text-[10px] font-bold tracking-widest text-amber-300 uppercase">Grade {g.grade} · {g.name}</div>
            <ul className="mt-1 space-y-0.5">
              {g.milestones.map((m) => {
                const done = milestoneDone(p.progress.stats, m);
                return (
                  <li key={m.label} className="flex justify-between gap-2 text-[10px]">
                    <span className={done ? 'text-emerald-300' : 'text-slate-300'}>{done ? '✓' : '○'} {m.label}</span>
                    <span className="font-mono-hud text-slate-400">{Math.min(m.target, p.progress.stats[m.stat])}/{m.target}</span>
                  </li>
                );
              })}
            </ul>
          </div>
        )}
      </div>
    );
  };

  const weatherExtra = (id: string | undefined) => {
    const w = WEATHER_PRESETS.find((x) => x.id === id);
    if (!w) return null;
    return (
      <div className="mt-2 flex gap-4 font-mono-hud text-[11px] text-slate-200">
        <span className="flex items-center gap-1"><Wind className="h-3.5 w-3.5 text-cyan-300" /> {w.windSpeedKts} kt</span>
        <span className="flex items-center gap-1"><Thermometer className="h-3.5 w-3.5 text-amber-300" /> {w.ambientTempC}°C</span>
      </div>
    );
  };

  // ── what the preview strip + dock row show for the current step
  let preview: React.ReactNode = null;
  let row: React.ReactNode = null;
  let title = '';
  let hint = '';

  const cards = (list: Option[], selected: string, pick: (id: string) => void) => (
    <div className="grid auto-cols-fr grid-flow-col gap-2.5 overflow-x-auto pb-1" onMouseLeave={() => setHover(null)}>
      {list.map((o, i) => (
        <Card key={o.id} o={o} index={i} selected={o.id === selected} onPick={() => pick(o.id)} onHover={setHover} />
      ))}
    </div>
  );

  if (step === -1) {
    const nextGrade = GRADES.find((g) => g.grade === grade + 1);
    preview = (
      <div className="relative h-[clamp(190px,30vh,300px)] w-full overflow-hidden border-x border-t border-cyan-400/40 bg-gradient-to-br from-slate-900/95 to-slate-950/95 p-5 backdrop-blur-md sm:p-6">
        <div className="rise-in flex h-full flex-col">
          <div className="font-display text-xs font-bold tracking-widest text-cyan-400 uppercase">Pilot grade ladder</div>
          <ol className="mt-3 grid flex-1 grid-cols-2 gap-2 sm:grid-cols-5">
            {GRADES.map((g, i) => {
              const earned = grade >= g.grade;
              return (
                <li
                  key={g.grade}
                  style={{ animationDelay: `${i * 90}ms` }}
                  className={`card-in flex flex-col justify-between border p-3 ${earned ? 'border-emerald-400/50 bg-emerald-500/10' : 'border-white/10 bg-slate-950/60'}`}
                >
                  <div className="flex items-center justify-between">
                    <span className={`flex h-7 w-7 items-center justify-center font-display text-sm font-extrabold ${earned ? 'bg-emerald-400 text-slate-950' : 'bg-slate-800 text-slate-400'}`}>{g.grade}</span>
                    {earned ? <Check className="h-4 w-4 text-emerald-300" /> : <Lock className="h-4 w-4 text-slate-500" />}
                  </div>
                  <div>
                    <div className="font-display text-xs font-bold text-white uppercase">{g.name}</div>
                    <div className="font-mono-hud text-[10px] text-slate-400">Unlocks {AIRCRAFT_LIST.find((a) => a.id === g.aircraft)?.code}</div>
                  </div>
                </li>
              );
            })}
          </ol>
          {nextGrade && (
            <div className="mt-2 flex flex-wrap gap-x-5 gap-y-0.5 text-[11px]">
              <span className="font-display text-[10px] font-bold tracking-widest text-amber-300 uppercase">Next · {nextGrade.name}:</span>
              {nextGrade.milestones.map((m) => (
                <span key={m.label} className={milestoneDone(p.progress.stats, m) ? 'text-emerald-300' : 'text-slate-300'}>
                  {milestoneDone(p.progress.stats, m) ? '✓' : '○'} {m.label} ({Math.min(m.target, p.progress.stats[m.stat])}/{m.target})
                </span>
              ))}
            </div>
          )}
        </div>
      </div>
    );
    row = (
      <div className="grid grid-cols-1 gap-3 md:grid-cols-[1.3fr_1fr_1fr]">
        <button
          type="button"
          onClick={() => engage(p.onQuickFly)}
          autoFocus
          className="dock-card card-in group relative flex items-center justify-between gap-4 overflow-hidden border border-amber-400/70 bg-amber-500/15 p-5 text-left shadow-[0_0_30px_rgba(245,158,11,0.18)]"
        >
          <div className="card-shine pointer-events-none absolute inset-0" />
          <div>
            <div className="flex items-center gap-2 font-display text-2xl font-extrabold tracking-widest text-white uppercase">
              <Zap className="h-6 w-6 text-amber-400" /> Quick Fly
            </div>
            <p className="mt-1 text-xs text-slate-300">
              {p.progress.tutorialDone ? `${modeOpt?.title} · ${planeOpt?.title} · ${sceneOpt?.title}` : 'Guided first flight in the Cessna. About two minutes.'}
            </p>
          </div>
          <ArrowRight className="h-7 w-7 shrink-0 text-amber-400 transition-transform group-hover:translate-x-2" />
        </button>
        <button
          type="button"
          onClick={() => go(0)}
          style={{ animationDelay: '80ms' }}
          className="dock-card card-in group flex items-center justify-between gap-3 border border-cyan-400/40 bg-slate-950/80 p-5 text-left hover:border-cyan-300"
        >
          <div>
            <div className="font-display text-lg font-bold tracking-widest text-cyan-200 uppercase">Plan a mission</div>
            <p className="mt-1 text-xs text-slate-400">Mission, theater, weather, time and aircraft.</p>
          </div>
          <ArrowRight className="h-6 w-6 text-cyan-300 transition-transform group-hover:translate-x-2" />
        </button>
        <div
          style={{ animationDelay: '160ms' }}
          className={`card-in flex flex-col justify-center border px-4 py-3 text-xs ${p.challengeDone ? 'border-emerald-400/40 bg-emerald-500/10' : 'border-cyan-400/25 bg-slate-950/70'}`}
        >
          <span className="font-display text-[10px] font-bold tracking-widest text-cyan-300 uppercase">Daily challenge</span>
          <span className="mt-0.5 font-bold text-white">{p.challenge.title}</span>
          <span className="text-slate-300">{p.challenge.description}</span>
          <span className="mt-1 flex items-center gap-1 font-mono-hud font-bold text-amber-300">
            {p.challengeDone ? <><CheckCircle2 className="h-3.5 w-3.5 text-emerald-300" /> Done</> : <><Coins className="h-3.5 w-3.5" /> +{p.challenge.reward}</>}
          </span>
        </div>
      </div>
    );
  } else if (step === 0) {
    title = 'Choose your mission';
    hint = 'Hover a card to preview it.';
    preview = <PreviewStrip option={MODES.find((m) => m.id === (hover ?? p.flightMode))} />;
    row = cards(MODES, p.flightMode, (id) => p.onSelectFlightMode(id as FlightMode));
  } else if (step === 1) {
    title = 'Choose your theater';
    hint = 'Hover a location to see the landscape.';
    preview = <PreviewStrip option={THEATERS.find((m) => m.id === (hover ?? p.sceneId))} />;
    row = cards(THEATERS, p.sceneId, (id) => p.onSelectScene(id as SceneId));
  } else if (step === 2) {
    title = 'Choose the weather';
    hint = 'Hover a forecast to preview the sky.';
    const shown = WEATHERS.find((m) => m.id === (hover ?? p.weatherId));
    preview = <PreviewStrip option={shown} extra={weatherExtra(shown?.id)} />;
    row = cards(WEATHERS, p.weatherId, (id) => p.onSelectWeather(id as WeatherId));
  } else if (step === 3) {
    title = 'Choose the time of day';
    hint = 'Hover to preview the lighting.';
    preview = <PreviewStrip option={TIMES.find((m) => m.id === (hover ?? p.timeOfDay))} />;
    row = cards(TIMES, p.timeOfDay, (id) => p.onSelectTimeOfDay(id as TimeOfDay));
  } else if (step === 4) {
    title = 'Choose your aircraft';
    hint = p.flightMode === 'dogfight' ? 'Dogfights need a fighter: the F-16 is lent to you until you earn your own.' : 'Raise your pilot grade to unlock bigger, faster aircraft.';
    const shown = planes.find((m) => m.id === (hover ?? p.aircraftId));
    preview = <PreviewStrip option={shown} side={planeSide(shown?.id)} />;
    row = cards(planes, p.aircraftId, pickPlane);
  } else {
    title = 'Ready for departure';
    hint = 'Review your flight plan, then engage.';
    const rows: Array<[string, Option | undefined, number]> = [
      ['Mission', modeOpt, 0],
      ['Theater', sceneOpt, 1],
      ['Weather', weatherOpt, 2],
      ['Time', timeOpt, 3],
      ['Aircraft', planeOpt, 4],
    ];
    preview = <PreviewStrip option={hover ? rows.find(([l]) => l === hover)?.[1] : sceneOpt} />;
    row = (
      <div className="grid auto-cols-fr grid-flow-col gap-2.5 overflow-x-auto pb-1" onMouseLeave={() => setHover(null)}>
        {rows.map(([label, o, idx], i) =>
          o ? (
            <div key={label} className="relative" onMouseEnter={() => setHover(label)}>
              <span className="pointer-events-none absolute left-2 top-1 z-10 font-display text-[9px] font-bold tracking-widest text-cyan-300 uppercase drop-shadow">{label}</span>
              <Card o={o} index={i} selected={false} onPick={() => go(idx)} onHover={() => setHover(label)} />
            </div>
          ) : null,
        )}
      </div>
    );
  }

  const isLast = step === STEPS.length - 1;

  return (
    <div className={`pointer-events-none fixed inset-0 z-40 flex flex-col justify-between ${leaving ? 'dock-leave' : ''}`}>
      {/* scene stays visible behind: soft vignette only */}
      <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-slate-950/85 via-slate-950/10 to-slate-950/60" />

      {/* Top bar */}
      <header className="pointer-events-auto relative z-10 flex flex-wrap items-center justify-between gap-3 p-4 sm:px-8 sm:pt-6">
        <div className="drop-in">
          <div className="flex items-center gap-2">
            <span className="h-2.5 w-2.5 bg-amber-400 shadow-[0_0_10px_rgba(245,158,11,0.9)]" />
            <span className="font-mono-hud text-[11px] font-bold tracking-widest text-cyan-300 uppercase">Flight dock // mission setup</span>
          </div>
          <h1 className="mt-1 font-display text-3xl font-extrabold tracking-wider text-white uppercase drop-shadow-lg sm:text-4xl">AeroHorizon Flight</h1>
        </div>
        <div className="drop-in flex flex-wrap items-center gap-x-5 gap-y-1 border border-white/10 bg-slate-950/70 px-4 py-2 font-mono-hud text-[11px] text-slate-300 backdrop-blur-md">
          <span><span className="font-bold text-cyan-300">Grade {grade}</span> · {gradeInfo(grade).name}</span>
          <span>{rank.name}{rank.next && <span className="text-slate-500"> · {rank.nextXp - p.progress.xp} XP to {rank.next}</span>}</span>
          <span className="flex items-center gap-1 font-bold text-amber-300"><Coins className="h-3.5 w-3.5" /> {p.progress.credits}</span>
          <button type="button" onClick={p.onToggleHudMinimal} className="underline-offset-2 hover:text-white hover:underline">HUD: {p.hudMinimal ? 'Minimal' : 'Full'}</button>
          {p.canResume && (
            <button type="button" onClick={p.onResume} className="game-btn border border-cyan-400/40 bg-slate-800 px-3 py-1 font-display text-[11px] font-bold tracking-wider text-slate-100 uppercase hover:bg-slate-700">
              Resume sortie
            </button>
          )}
        </div>
      </header>

      {/* Bottom: preview strip flush on top of the dock */}
      <div className="dock-rise pointer-events-auto relative z-10 mx-auto flex w-full max-w-7xl flex-col px-0 sm:px-6">
        <div key={`pv-${step}`} className={dir === 'fwd' ? 'pane-in-fwd' : 'pane-in-back'}>{preview}</div>

        <section className="relative border border-cyan-400/40 bg-slate-900/92 p-4 shadow-[0_-10px_60px_rgba(6,182,212,0.18)] backdrop-blur-xl sm:p-5">
          {/* animated top edge where preview meets dock */}
          <div className="dock-edge pointer-events-none absolute inset-x-0 top-0 h-px" />

          {step >= 0 && (
            <>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <ol className="flex flex-wrap items-center gap-1.5">
                  {STEPS.map((label, i) => (
                    <li key={label} className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => go(i)}
                        className={`step-pill flex items-center gap-2 border px-3 py-1.5 font-display text-[11px] font-bold tracking-widest uppercase ${
                          i === step
                            ? 'is-active border-amber-400 bg-amber-500/20 text-amber-200'
                            : i < step
                              ? 'border-emerald-400/40 text-emerald-300 hover:bg-emerald-500/10'
                              : 'border-white/10 text-slate-400 hover:text-white'
                        }`}
                      >
                        <span className="font-mono-hud">{i < step ? '✓' : i + 1}</span> {label}
                      </button>
                      {i < STEPS.length - 1 && <span className="text-slate-600">›</span>}
                    </li>
                  ))}
                </ol>
                <p className="text-xs text-slate-400">{hint}</p>
              </div>
              <div className="mt-2 h-0.5 w-full bg-slate-800">
                <div className="h-full bg-gradient-to-r from-cyan-400 to-amber-400 transition-all duration-700 ease-out" style={{ width: `${((step + 1) / STEPS.length) * 100}%` }} />
              </div>
              <h2 key={`t-${step}`} className="rise-in mt-3 font-display text-lg font-extrabold tracking-wider text-white uppercase">
                <span className="mr-2 font-mono-hud text-cyan-400">{step + 1}/{STEPS.length}</span>
                {title}
              </h2>
            </>
          )}

          <div key={`row-${step}`} className={`mt-3 ${dir === 'fwd' ? 'pane-in-fwd' : 'pane-in-back'}`}>{row}</div>

          {step >= 0 && (
            <div className="mt-4 flex items-center justify-between">
              <button
                type="button"
                onClick={() => go(step - 1)}
                className="game-btn flex items-center gap-2 border border-white/15 bg-slate-800 px-4 py-2.5 font-display text-xs font-bold tracking-widest text-slate-200 uppercase hover:-translate-x-0.5 hover:bg-slate-700"
              >
                <ArrowLeft className="h-4 w-4" /> {step === 0 ? 'Home' : 'Back'}
              </button>
              {isLast ? (
                <button
                  type="button"
                  onClick={() => engage(p.onLaunchFlight)}
                  autoFocus
                  className="engage-btn game-btn flex items-center gap-2 bg-amber-500 px-8 py-3 font-display text-sm font-extrabold tracking-widest text-slate-950 uppercase hover:bg-amber-400"
                >
                  <Plane className="h-4 w-4" /> Engage flight
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => go(step + 1)}
                  className="game-btn group flex items-center gap-2 bg-cyan-500 px-7 py-2.5 font-display text-xs font-extrabold tracking-widest text-slate-950 uppercase hover:bg-cyan-400"
                >
                  Next <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-1" />
                </button>
              )}
            </div>
          )}
        </section>
      </div>
    </div>
  );
};
