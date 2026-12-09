import React from 'react';
import { GraduationCap, X } from 'lucide-react';
import { FlightTelemetry } from '../types/flight';

interface Step {
  title: string;
  hint: string;
  done: (t: FlightTelemetry, rotateKts: number) => boolean;
}

const STEPS: Step[] = [
  {
    title: 'Apply takeoff thrust',
    hint: 'Hold SHIFT (or press SPACE) to push the throttle up.',
    done: (t) => t.throttlePct >= 70 || t.airspeedKts > 15,
  },
  {
    title: 'Accelerate down the runway',
    hint: 'Keep the nose straight with A / D or Q / E. Wait for rotation speed.',
    done: (t, r) => t.airspeedKts >= r,
  },
  {
    title: 'Rotate',
    hint: 'Pull back gently with S or the DOWN arrow.',
    done: (t) => !t.onGround && t.aglFt > 15,
  },
  {
    title: 'Climb and retract the gear',
    hint: 'Press G once you have a positive climb.',
    done: (t) => !t.gearDown && t.aglFt > 80,
  },
  {
    title: 'Level off at 1,000 ft',
    hint: 'Ease the nose down with W as you approach 1,000 ft AGL, then trim throttle.',
    done: (t) => t.aglFt > 900 && Math.abs(t.verticalSpeedFpm) < 350,
  },
  {
    title: 'Free flight',
    hint: 'Press V to change camera, M for the map, and H for all controls. Land on a runway for credits.',
    done: () => false,
  },
];

interface TutorialCoachProps {
  telemetry: FlightTelemetry;
  rotateKts: number;
  step: number;
  onAdvance: () => void;
  onDismiss: () => void;
}

export const TutorialCoach: React.FC<TutorialCoachProps> = ({
  telemetry,
  rotateKts,
  step,
  onAdvance,
  onDismiss,
}) => {
  const cur = STEPS[Math.min(step, STEPS.length - 1)];
  const isLast = step >= STEPS.length - 1;

  React.useEffect(() => {
    if (!isLast && cur.done(telemetry, rotateKts)) onAdvance();
  }, [telemetry, rotateKts, cur, isLast, onAdvance]);

  if (telemetry.crashed) return null;

  const text = cur.hint.replace('rotation speed', `${rotateKts} kt`);

  return (
    <div className="pointer-events-auto absolute top-44 left-1/2 z-20 w-[min(92vw,460px)] -translate-x-1/2">
      <div className="game-panel border border-emerald-400/50 bg-slate-950/92 px-4 py-3 shadow-xl">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 font-display text-[10px] font-bold tracking-widest text-emerald-300 uppercase">
            <GraduationCap className="h-3.5 w-3.5" />
            First flight · step {Math.min(step + 1, STEPS.length)}/{STEPS.length}
          </div>
          <button
            type="button"
            onClick={onDismiss}
            aria-label="Skip tutorial"
            className="text-slate-400 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        <div className="mt-1 font-display text-sm font-bold tracking-wide text-white uppercase">{cur.title}</div>
        <p className="mt-0.5 text-xs leading-relaxed text-slate-300">{text}</p>
        <div className="mt-2 flex gap-1">
          {STEPS.map((_, i) => (
            <span key={i} className={`h-1 flex-1 ${i <= step ? 'bg-emerald-400' : 'bg-slate-700'}`} />
          ))}
        </div>
        {isLast && (
          <button
            type="button"
            onClick={onDismiss}
            className="game-btn mt-2 bg-emerald-500 px-3 py-1 font-display text-[10px] font-bold tracking-widest text-slate-950 uppercase hover:bg-emerald-400"
          >
            Got it
          </button>
        )}
      </div>
    </div>
  );
};
