import React from 'react';
import { AlertTriangle, Siren } from 'lucide-react';
import { Alarm } from '../sim/alarms';
import { FlightTelemetry } from '../types/flight';

const LEVEL_STYLE: Record<Alarm['level'], string> = {
  warning: 'border-red-500 bg-red-950/95 text-red-100 shadow-[0_0_30px_rgba(239,68,68,0.55)]',
  caution: 'border-amber-400 bg-amber-950/95 text-amber-100 shadow-[0_0_20px_rgba(245,158,11,0.35)]',
  advisory: 'border-cyan-400/60 bg-slate-950/90 text-cyan-100',
};

/** Master warning / caution display: top alarm large, the rest as small chips. */
export const AlarmPanel: React.FC<{ alarms: Alarm[]; telemetry: FlightTelemetry }> = ({ alarms, telemetry }) => {
  if (!alarms.length) return null;
  const top = alarms[0];
  const rest = alarms.slice(1, 4);
  const missile = top.id === 'missile' && telemetry.combat;
  const hasWarning = alarms.some((a) => a.level === 'warning');

  return (
    <>
      {hasWarning && <div className="alarm-vignette pointer-events-none absolute inset-0 z-10" />}
      <div className="pointer-events-none absolute top-[7.5rem] left-1/2 z-20 flex -translate-x-1/2 flex-col items-center gap-1.5">
        <div className={`${top.level === 'warning' ? 'alarm-flash' : ''} game-panel flex items-center gap-3 border px-5 py-2 ${LEVEL_STYLE[top.level]}`}>
          {missile ? <Siren className="h-6 w-6 text-red-400" /> : <AlertTriangle className="h-5 w-5" />}
          <div>
            <div className="font-display text-base font-extrabold tracking-[0.2em] uppercase">{top.text}</div>
            {top.detail && <div className="font-mono-hud text-[11px] opacity-90">{top.detail}</div>}
          </div>
          {missile && telemetry.combat && (
            <svg width="46" height="46" viewBox="-23 -23 46 46" className="shrink-0">
              <circle r="20" fill="rgba(0,0,0,0.5)" stroke="#f87171" strokeWidth="1.5" />
              <circle r="9" fill="none" stroke="#7f1d1d" strokeWidth="1" />
              <polygon points="0,-5 3,3 -3,3" fill="#38bdf8" />
              <g transform={`rotate(${telemetry.combat.threatBearingDeg})`}>
                <circle cx="0" cy="-15" r="3.5" fill="#ef4444" />
              </g>
            </svg>
          )}
        </div>
        {rest.length > 0 && (
          <div className="flex flex-wrap justify-center gap-1.5">
            {rest.map((a) => (
              <span key={a.id} className={`border px-2.5 py-0.5 font-display text-[10px] font-bold tracking-widest uppercase ${LEVEL_STYLE[a.level]}`}>
                {a.text}
              </span>
            ))}
          </div>
        )}
      </div>
    </>
  );
};
