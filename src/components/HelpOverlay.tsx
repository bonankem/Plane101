import React from 'react';
import { X } from 'lucide-react';

const KEYS: Array<[string, string]> = [
  ['W / S  or  ↑ / ↓', 'Pitch down / up'],
  ['A / D  or  ← / →', 'Roll left / right'],
  ['Q / E', 'Rudder left / right'],
  ['Shift / Ctrl', 'Throttle up / down'],
  ['Space', 'Toggle full / cruise thrust'],
  ['T', 'Autopilot: hold heading + altitude'],
  ['X (hold)', 'Dogfight: fire cannon'],
  ['Z', 'Dogfight: launch missile (hold the lock first)'],
  ['L', 'Dogfight: drop flares (beats incoming missiles)'],
  ['G', 'Landing gear'],
  ['F', 'Flaps'],
  ['B', 'Brakes'],
  ['V  or  1–4', 'Camera: cockpit, chase, orbit, wingman'],
  ['M', 'Map'],
  ['P', 'Pause'],
  ['U', 'Toggle minimal HUD'],
  ['H  or  ?', 'This help'],
  ['Right-drag (cockpit)', 'Look around'],
  ['Drag (chase / wingman)', 'Virtual stick'],
];

export const HelpOverlay: React.FC<{ onClose: () => void }> = ({ onClose }) => (
  <div
    className="pointer-events-auto absolute inset-0 z-30 flex items-center justify-center bg-slate-950/75 p-4 backdrop-blur-sm"
    onClick={onClose}
  >
    <div
      className="game-panel w-full max-w-lg border border-cyan-400/40 bg-slate-900 p-5"
      onClick={(e) => e.stopPropagation()}
    >
      <div className="flex items-center justify-between">
        <h2 className="font-display text-lg font-bold tracking-wider text-white uppercase">Controls</h2>
        <button type="button" onClick={onClose} aria-label="Close help" className="text-slate-400 hover:text-white">
          <X className="h-5 w-5" />
        </button>
      </div>
      <dl className="mt-3 divide-y divide-white/10">
        {KEYS.map(([k, v]) => (
          <div key={k} className="flex justify-between gap-4 py-1.5 text-sm">
            <dt className="font-mono-hud font-semibold text-amber-300">{k}</dt>
            <dd className="text-right text-slate-300">{v}</dd>
          </div>
        ))}
      </dl>
    </div>
  </div>
);
