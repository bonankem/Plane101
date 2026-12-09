import React from 'react';
import { Coins, RotateCcw, Home, Trophy, Users, Swords } from 'lucide-react';
import { rankFor } from '../sim/progression';

export interface MissionResult {
  kind: 'passenger' | 'race' | 'dogfight';
  title: string;
  lines: Array<{ label: string; value: string }>;
  reward: number;
}

interface Props {
  result: MissionResult;
  xp: number;
  credits: number;
  onFlyAgain: () => void;
  onHangar: () => void;
  onKeepFlying: () => void;
}

export const MissionResultModal: React.FC<Props> = ({ result, xp, credits, onFlyAgain, onHangar, onKeepFlying }) => {
  const rank = rankFor(xp);
  const Icon = result.kind === 'race' ? Trophy : result.kind === 'dogfight' ? Swords : Users;
  return (
    <div className="pointer-events-auto absolute inset-0 z-30 flex items-center justify-center bg-slate-950/70 p-4 backdrop-blur-sm">
      <div className="game-panel w-full max-w-md border border-amber-400/60 bg-slate-900 p-6 shadow-[0_0_50px_rgba(245,158,11,0.2)]">
        <div className="flex items-center gap-2 font-display text-[11px] font-bold tracking-widest text-amber-300 uppercase">
          <Icon className="h-4 w-4" /> Mission complete
        </div>
        <h2 className="mt-1 font-display text-2xl font-extrabold tracking-wider text-white uppercase">{result.title}</h2>

        <dl className="mt-4 divide-y divide-white/10 border-y border-white/10">
          {result.lines.map((l) => (
            <div key={l.label} className="flex justify-between py-2 text-sm">
              <dt className="text-slate-400">{l.label}</dt>
              <dd className="font-mono-hud font-semibold text-white">{l.value}</dd>
            </div>
          ))}
          <div className="flex justify-between py-2 text-sm">
            <dt className="text-slate-400">Reward</dt>
            <dd className="flex items-center gap-1 font-mono-hud font-bold text-amber-300">
              <Coins className="h-4 w-4" /> +{result.reward}
            </dd>
          </div>
        </dl>

        <div className="mt-4">
          <div className="flex justify-between font-mono-hud text-[11px] text-slate-400">
            <span className="font-bold text-cyan-300">{rank.name}</span>
            <span>{credits} credits</span>
          </div>
          <div className="mt-1 h-1.5 w-full bg-slate-800">
            <div className="h-full bg-cyan-400" style={{ width: `${Math.round(rank.pct * 100)}%` }} />
          </div>
          {rank.next && (
            <div className="mt-1 font-mono-hud text-[10px] text-slate-500">
              {rank.nextXp - xp} XP to {rank.next}
            </div>
          )}
        </div>

        <div className="mt-5 grid grid-cols-3 gap-2">
          <button
            type="button"
            onClick={onFlyAgain}
            className="game-btn flex items-center justify-center gap-1.5 bg-amber-500 px-2 py-2 font-display text-[11px] font-extrabold tracking-wider text-slate-950 uppercase hover:bg-amber-400"
          >
            <RotateCcw className="h-3.5 w-3.5" /> Fly again
          </button>
          <button
            type="button"
            onClick={onHangar}
            className="game-btn flex items-center justify-center gap-1.5 border border-cyan-400/40 bg-slate-800 px-2 py-2 font-display text-[11px] font-bold tracking-wider text-cyan-200 uppercase hover:bg-slate-700"
          >
            <Home className="h-3.5 w-3.5" /> Hangar
          </button>
          <button
            type="button"
            onClick={onKeepFlying}
            className="game-btn border border-white/15 bg-slate-800 px-2 py-2 font-display text-[11px] font-bold tracking-wider text-slate-200 uppercase hover:bg-slate-700"
          >
            Keep flying
          </button>
        </div>
      </div>
    </div>
  );
};
