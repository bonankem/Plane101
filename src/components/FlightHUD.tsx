import React from 'react';
import {
  RotateCcw,
  AlertTriangle,
  Users,
  Trophy,
  SlidersHorizontal,
  ShieldAlert,
  ShieldCheck,
  Crosshair,
  Rocket,
} from 'lucide-react';
import {
  AircraftSpec,
  CameraViewMode,
  FlightMode,
  FlightTelemetry,
  LandingEvaluation,
  SceneSpec,
  SpawnLocation,
  TimeOfDay,
  WeatherPreset,
} from '../types/flight';

interface FlightHUDProps {
  telemetry: FlightTelemetry;
  aircraft: AircraftSpec;
  weather: WeatherPreset;
  scene: SceneSpec;
  timeOfDay: TimeOfDay;
  cameraView: CameraViewMode;
  flightMode: FlightMode;
  showHudReticle: boolean;
  hudMinimal: boolean;
  showTouchYoke: boolean;
  onVirtualControl: (pitch: number, roll: number, yaw: number) => void;
  onRespawn: (loc: SpawnLocation) => void;
  onOpenBriefing: () => void;
  recentLandingBanner: LandingEvaluation | null;
}

const TIME_LABELS: Record<TimeOfDay, string> = {
  day: 'DAY',
  dusk: 'DUSK',
  night: 'NIGHT',
};

const CARDINALS: Record<number, string> = {
  0: 'N',
  45: 'NE',
  90: 'E',
  135: 'SE',
  180: 'S',
  225: 'SW',
  270: 'W',
  315: 'NW',
};

function formatRaceTime(sec: number): string {
  const mins = Math.floor(sec / 60);
  const rem = sec % 60;
  return `${String(mins).padStart(2, '0')}:${rem.toFixed(1).padStart(4, '0')}`;
}

function ordinalRank(rank: number): string {
  if (rank === 1) return '1ST';
  if (rank === 2) return '2ND';
  if (rank === 3) return '3RD';
  return `${rank}TH`;
}

export const FlightHUD: React.FC<FlightHUDProps> = ({
  telemetry,
  aircraft,
  weather,
  scene,
  timeOfDay,
  cameraView,
  flightMode,
  showHudReticle,
  hudMinimal,
  showTouchYoke,
  onVirtualControl,
  onRespawn,
  onOpenBriefing,
  recentLandingBanner,
}) => {
  // Let the explosion play out before the recovery menu covers the screen
  const [crashPanelReady, setCrashPanelReady] = React.useState(false);
  React.useEffect(() => {
    if (!telemetry.crashed) {
      setCrashPanelReady(false);
      return;
    }
    const id = window.setTimeout(() => setCrashPanelReady(true), 4200);
    return () => window.clearTimeout(id);
  }, [telemetry.crashed]);

  const headingRounded = ((Math.round(telemetry.headingDeg) % 360) + 360) % 360;
  const headingStr = String(headingRounded === 0 ? 360 : headingRounded).padStart(3, '0');
  const speedVal = Math.round(telemetry.airspeedKts);
  const speedStr = String(speedVal).padStart(3, '0');
  const altVal = Math.round(telemetry.altitudeFt);
  const altStr = String(altVal);
  const aglStr = String(Math.round(telemetry.aglFt));
  const vsiRounded = Math.round(telemetry.verticalSpeedFpm / 10) * 10;
  const vsiStr = `${vsiRounded >= 0 ? '+' : ''}${vsiRounded}`;

  const crossWindAbs = Math.round(Math.abs(telemetry.windCrossKts));
  const crossWindSide = telemetry.windCrossKts >= 0 ? 'R' : 'L';
  const hullPct = Math.max(0, Math.min(100, Math.round(telemetry.hullHealth)));
  const hullColor =
    hullPct > 70 ? 'bg-emerald-400' : hullPct > 35 ? 'bg-amber-400' : 'bg-red-500';
  const hullTextColor =
    hullPct > 70 ? 'text-emerald-300' : hullPct > 35 ? 'text-amber-300' : 'text-red-400';

  const recentImpact =
    !telemetry.crashed &&
    telemetry.damageTimestamp > 0 &&
    Date.now() - telemetry.damageTimestamp < 2600;

  // Compass ticks
  const centerDeg = telemetry.headingDeg;
  const baseTick = Math.floor((centerDeg - 45) / 5) * 5;
  const compassTicks: Array<{ deg: number; x: number; label: string | null; major: boolean }> = [];
  for (let d = baseTick; d <= centerDeg + 45; d += 5) {
    const norm = ((d % 360) + 360) % 360;
    const x = (d - centerDeg) * 2.8;
    const major = norm % 15 === 0;
    let label: string | null = null;
    if (CARDINALS[norm]) {
      label = CARDINALS[norm];
    } else if (norm % 30 === 0) {
      label = String(norm === 0 ? 360 : norm).padStart(3, '0');
    }
    compassTicks.push({ deg: d, x, label, major });
  }

  // Airspeed tape ticks (every 20 kts)
  const speedBase = Math.floor((speedVal - 70) / 20) * 20;
  const speedTicks: Array<{ val: number; y: number }> = [];
  for (let s = speedBase; s <= speedVal + 70; s += 20) {
    if (s < 0) continue;
    speedTicks.push({ val: s, y: (speedVal - s) * 1.45 });
  }

  // Altitude tape ticks (every 100 ft)
  const altBase = Math.floor((altVal - 350) / 100) * 100;
  const altTicks: Array<{ val: number; y: number }> = [];
  for (let a = altBase; a <= altVal + 350; a += 100) {
    if (a < 0) continue;
    altTicks.push({ val: a, y: (altVal - a) * 0.28 });
  }

  const gAbs = Math.abs(telemetry.gForce);
  const gLoad = Math.max(0, Math.min(1, (gAbs - 2.5) / 4));
  const stallLoad = telemetry.isStalling && !telemetry.onGround ? 0.55 : 0;
  const hullLoad = !telemetry.crashed && hullPct < 25 ? 0.4 : 0;
  const vignetteOpacity = Math.max(gLoad * 0.9, stallLoad, hullLoad);
  const vignetteColor = stallLoad || hullLoad ? 'rgba(220,38,38,0.65)' : 'rgba(2,6,23,0.92)';

  return (
    <div className="pointer-events-none absolute inset-0 z-10 select-none overflow-hidden">
      {/* Physiological / warning vignette: G-load, stall and low-hull feedback */}
      <div
        aria-hidden="true"
        className="absolute inset-0 transition-opacity duration-200"
        style={{
          opacity: vignetteOpacity,
          background: `radial-gradient(ellipse at center, transparent 45%, ${vignetteColor} 100%)`,
        }}
      />
      {/* Top-Left Game Callout & Hangar Button */}
      <div className="game-panel absolute top-3.5 left-3.5 flex flex-wrap items-center gap-2.5 border border-cyan-400/25 bg-slate-950/88 px-3.5 py-2 text-xs text-slate-200 shadow-xl">
        <div className="flex items-center gap-2">
          <span className="h-2 w-2 rounded-xs bg-amber-400 shadow-[0_0_8px_rgba(245,158,11,0.9)]" />
          <span className="font-display text-sm font-bold tracking-wider text-white uppercase">
            AeroHorizon
          </span>
        </div>
        <span aria-hidden="true" className="text-cyan-500/40">//</span>
        <span className="font-display text-[11px] font-semibold tracking-wider text-amber-300 uppercase">
          {aircraft.code}
        </span>
        <span className="hidden sm:inline text-slate-300 font-medium">{scene.name}</span>
        <span className="hidden md:inline rounded-xs border border-cyan-400/20 bg-cyan-950/40 px-1.5 py-0.5 font-mono-hud text-[10px] text-cyan-300">
          {weather.name.toUpperCase()} · {TIME_LABELS[timeOfDay]}
        </span>
        <button
          type="button"
          onClick={(e) => {
            e.currentTarget.blur();
            onOpenBriefing();
          }}
          className="game-btn pointer-events-auto ml-1 flex items-center gap-1.5 border border-amber-400/40 bg-amber-500/15 px-2.5 py-1 font-display text-[10px] font-bold tracking-wider text-amber-300 uppercase hover:bg-amber-500/30 hover:text-white transition-colors whitespace-nowrap"
        >
          <SlidersHorizontal className="h-3 w-3" />
          <span>Hangar</span>
        </button>
      </div>

      {/* Top-Center Compass Heading Tape */}
      {!telemetry.crashed && !hudMinimal && (
        <div className="pointer-events-none absolute top-3.5 left-1/2 -translate-x-1/2 hidden xl:flex flex-col items-center">
          <div className="game-panel relative h-10 w-68 overflow-hidden border border-cyan-400/30 bg-slate-950/88 shadow-xl">
            <svg width="272" height="40" viewBox="-136 0 272 40" aria-hidden="true">
              {compassTicks.map((t) => (
                <g key={t.deg} transform={`translate(${t.x}, 0)`}>
                  <line
                    x1="0"
                    y1={t.major ? 25 : 29}
                    x2="0"
                    y2="38"
                    stroke={t.label && CARDINALS[((t.deg % 360) + 360) % 360] ? '#22d3ee' : '#94a3b8'}
                    strokeWidth={t.major ? 1.5 : 1}
                    strokeOpacity={t.major ? 0.9 : 0.45}
                  />
                  {t.label && (
                    <text
                      x="0"
                      y="17"
                      textAnchor="middle"
                      fill={CARDINALS[((t.deg % 360) + 360) % 360] ? '#67e8f9' : '#e2e8f0'}
                      fontSize="10"
                      fontFamily="JetBrains Mono, monospace"
                      fontWeight="700"
                    >
                      {t.label}
                    </text>
                  )}
                </g>
              ))}
              <polygon points="-5,39 5,39 0,31" fill="#f59e0b" />
            </svg>
          </div>
          <div className="-mt-1 border border-amber-400/50 bg-slate-950 px-2 py-0.5 font-mono-hud text-[10px] font-bold text-amber-300">
            HDG {headingStr}°
          </div>
        </div>
      )}

      {/* Top-Right Tactical Telemetry Strip */}
      <div className="game-panel absolute top-3.5 right-3.5 flex items-center gap-4 border border-cyan-400/25 bg-slate-950/88 px-4 py-2 shadow-xl">
        <div className="text-right">
          <div className="font-display text-[10px] font-bold tracking-widest text-cyan-400/80 uppercase">
            IAS
          </div>
          <div
            className={`font-mono-hud text-base font-bold ${
              telemetry.isStalling
                ? 'text-red-400'
                : telemetry.overspeed
                  ? 'text-amber-400'
                  : 'text-cyan-300'
            }`}
          >
            {speedStr} <span className="text-[11px] font-normal text-slate-400">KT</span>
          </div>
        </div>
        <div className="h-6 w-px bg-cyan-400/20" />
        <div className="text-right">
          <div className="font-display text-[10px] font-bold tracking-widest text-cyan-400/80 uppercase">
            ALT
          </div>
          <div className="font-mono-hud text-base font-bold text-white">
            {altStr} <span className="text-[11px] font-normal text-slate-400">FT</span>
          </div>
        </div>
        <div className="h-6 w-px bg-cyan-400/20 hidden sm:block" />
        <div className="text-right hidden sm:block">
          <div className="font-display text-[10px] font-bold tracking-widest text-cyan-400/80 uppercase">
            V/S
          </div>
          <div
            className={`font-mono-hud text-base font-bold ${
              vsiRounded < -750 ? 'text-amber-400' : 'text-emerald-400'
            }`}
          >
            {vsiStr} <span className="text-[11px] font-normal text-slate-400">FPM</span>
          </div>
        </div>
      </div>

      {/* Mode-Specific Top-Center Objective Strip */}
      {!telemetry.crashed && flightMode === 'passenger' && (
        <div className="absolute top-17 left-1/2 -translate-x-1/2 flex flex-col items-center gap-2">
          {telemetry.passengerPhase === 'taxi_to_gate' && (
            <div className="game-panel flex items-center gap-2.5 border border-emerald-400/50 bg-slate-950/90 px-4 py-1.5 text-xs text-slate-200 shadow-lg whitespace-nowrap">
              <Users className="h-4 w-4 text-emerald-400 shrink-0" />
              <span>
                TAXI TO <span className="font-display font-bold text-emerald-300">GATE A1</span>{' '}
                <span className="font-mono-hud text-emerald-200">
                  ({Math.round(telemetry.gateDistMeters)}m · {String(Math.round(telemetry.gateBearingDeg)).padStart(3, '0')}°)
                </span>
              </span>
            </div>
          )}

          {telemetry.passengerPhase === 'boarding' && (
            <div className="game-panel w-80 border border-amber-400/60 bg-slate-950/92 px-4 py-2.5 shadow-lg">
              <div className="flex items-center justify-between text-xs">
                <span className="flex items-center gap-1.5 font-display font-bold tracking-wider text-amber-300 uppercase">
                  <Users className="h-4 w-4" />
                  <span>Boarding Passengers</span>
                </span>
                <span className="font-mono-hud font-bold text-white">
                  {telemetry.passengersBoarded}/{telemetry.passengersTotal}
                </span>
              </div>
              <div className="mt-2 h-2 w-full overflow-hidden bg-slate-800">
                <div
                  className="h-full bg-emerald-400 transition-all duration-150"
                  style={{ width: `${Math.round(telemetry.boardingProgress * 100)}%` }}
                />
              </div>
            </div>
          )}

          {telemetry.passengerPhase === 'enroute' && (
            <div className="game-panel flex items-center gap-2.5 border border-amber-400/50 bg-slate-950/90 px-4 py-1.5 text-xs text-slate-200 shadow-lg whitespace-nowrap">
              <Users className="h-4 w-4 text-amber-400 shrink-0" />
              <span>
                DEST <span className="font-display font-bold text-amber-300">{scene.destAirportName}</span>{' '}
                <span className="font-mono-hud text-cyan-300">
                  ({String(Math.round(telemetry.destBearingDeg)).padStart(3, '0')}° · {telemetry.destDistNm.toFixed(1)} NM)
                </span>
              </span>
            </div>
          )}
        </div>
      )}

      {!telemetry.crashed && flightMode === 'race' && (
        <div className="game-panel absolute top-17 left-1/2 -translate-x-1/2 flex items-center gap-4 border border-amber-400/50 bg-slate-950/90 px-4 py-1.5 text-xs shadow-lg whitespace-nowrap">
          <span className="flex items-center gap-1.5 font-display font-bold tracking-wider text-amber-400">
            <Trophy className="h-3.5 w-3.5" />
            <span>{ordinalRank(telemetry.raceRank)} / {telemetry.raceTotalRacers}</span>
          </span>
          <span className="text-slate-600">|</span>
          <span className="font-mono-hud font-semibold text-slate-200">
            GATE {telemetry.waypointsCleared}/{telemetry.totalWaypoints}
          </span>
          <span className="text-slate-600">|</span>
          <span className="font-mono-hud font-bold text-cyan-300">{formatRaceTime(telemetry.raceTimeSec)}</span>
        </div>
      )}

      {/* Dogfight: status strip, target brackets, edge arrows, lock readout */}
      {!telemetry.crashed && flightMode === 'dogfight' && telemetry.combat && (
        <>
          <div className="absolute top-17 left-1/2 -translate-x-1/2 flex flex-col items-center gap-1.5">
            <div className="game-panel flex items-center gap-4 border border-red-400/60 bg-slate-950/90 px-4 py-1.5 font-mono-hud text-xs text-slate-200 shadow-lg whitespace-nowrap">
              <span className="flex items-center gap-1.5 font-display font-bold tracking-wider text-red-300">
                <Crosshair className="h-3.5 w-3.5" /> WAVE {telemetry.combat.wave}/{telemetry.combat.totalWaves}
              </span>
              <span>
                HOSTILES <b className="text-red-300">{telemetry.combat.enemiesLeft}</b>
              </span>
              <span>
                KILLS <b className="text-amber-300">{telemetry.combat.kills}</b>
              </span>
              <span>
                GUN <b className={telemetry.combat.rounds < 80 ? 'text-red-300' : 'text-cyan-300'}>{telemetry.combat.rounds}</b>
                <span className="text-slate-500"> [X]</span>
              </span>
              <span className="flex items-center gap-1">
                <Rocket className="h-3.5 w-3.5 text-cyan-300" />
                <b className={telemetry.combat.missiles === 0 ? 'text-red-300' : 'text-cyan-300'}>{telemetry.combat.missiles}</b>
                <span className="text-slate-500"> [Z]</span>
              </span>
            </div>
            {telemetry.combat.nextWaveIn > 0 && (
              <div className="game-panel border border-amber-400/70 bg-amber-950/90 px-4 py-1 font-display text-xs font-bold tracking-widest text-amber-200 uppercase animate-pulse">
                Wave {telemetry.combat.wave + 1} inbound · {Math.ceil(telemetry.combat.nextWaveIn)}s
              </div>
            )}
          </div>

          {telemetry.combat.targets.map((t) => {
            if (!t.offscreen) {
              return (
                <div
                  key={t.callsign}
                  className="absolute -translate-x-1/2 -translate-y-1/2"
                  style={{ left: `${t.x * 100}%`, top: `${t.y * 100}%` }}
                >
                  <div
                    className={`h-12 w-12 border-2 ${t.locked ? 'border-red-500 rotate-45 shadow-[0_0_14px_rgba(239,68,68,0.9)]' : 'border-red-400/80'}`}
                  />
                  <div className="absolute left-1/2 top-full mt-1 -translate-x-1/2 whitespace-nowrap font-mono-hud text-[10px] font-bold text-red-300">
                    {t.callsign} · {t.distM}m
                    <div className="mx-auto mt-0.5 h-1 w-14 bg-slate-800">
                      <div className="h-full bg-red-500" style={{ width: `${t.hp}%` }} />
                    </div>
                  </div>
                </div>
              );
            }
            // Off-screen: arrow on the screen edge pointing toward the bandit
            let dx = t.x - 0.5;
            let dy = t.y - 0.5;
            if (dx === 0 && dy === 0) dy = 0.5;
            const k = 0.43 / Math.max(Math.abs(dx) / 0.5, Math.abs(dy) / 0.5 || 1e-6);
            const ex = 0.5 + dx * Math.max(k * 2, 0.0001) * 0.5 * (1 / Math.max(Math.abs(dx), Math.abs(dy))) * 0.5;
            const ey = 0.5 + dy * Math.max(k * 2, 0.0001) * 0.5 * (1 / Math.max(Math.abs(dx), Math.abs(dy))) * 0.5;
            const angle = (Math.atan2(dy, dx) * 180) / Math.PI + 90;
            return (
              <div
                key={t.callsign}
                className="absolute -translate-x-1/2 -translate-y-1/2"
                style={{ left: `${Math.min(94, Math.max(6, ex * 100))}%`, top: `${Math.min(88, Math.max(12, ey * 100))}%` }}
              >
                <svg width="26" height="26" viewBox="-13 -13 26 26" style={{ transform: `rotate(${angle}deg)` }}>
                  <polygon points="0,-10 8,8 0,4 -8,8" fill="#f87171" stroke="#450a0a" strokeWidth="1" />
                </svg>
                <div className="text-center font-mono-hud text-[9px] font-bold text-red-300">{t.distM}m</div>
              </div>
            );
          })}

          <div className="pointer-events-auto absolute bottom-60 right-4 flex flex-col gap-2 md:bottom-72">
            {([['KeyX', 'Fire', 'bg-red-600'], ['KeyZ', 'Missile', 'bg-amber-500'], ['KeyL', `Flare ${telemetry.combat.flares}`, 'bg-cyan-400']] as const).map(([code, label, bg]) => (
              <button
                key={code}
                type="button"
                onPointerDown={(e) => {
                  e.currentTarget.setPointerCapture(e.pointerId);
                  window.dispatchEvent(new KeyboardEvent('keydown', { code }));
                }}
                onPointerUp={() => window.dispatchEvent(new KeyboardEvent('keyup', { code }))}
                onPointerCancel={() => window.dispatchEvent(new KeyboardEvent('keyup', { code }))}
                className={`game-btn h-14 w-14 select-none rounded-full ${bg} font-display text-[10px] font-extrabold tracking-wider text-slate-950 uppercase active:scale-95`}
              >
                {label}
              </button>
            ))}
          </div>

          {telemetry.combat.lock !== 'none' && (
            <div className="absolute left-1/2 top-[58%] -translate-x-1/2 text-center">
              <div
                className={`font-display text-sm font-extrabold tracking-[0.3em] ${
                  telemetry.combat.lock === 'locked' ? 'text-red-400 animate-pulse' : 'text-amber-300'
                }`}
              >
                {telemetry.combat.lock === 'locked' ? 'LOCKED · FIRE [Z]' : 'LOCKING…'}
              </div>
              <div className="mx-auto mt-1 h-1 w-32 bg-slate-800">
                <div
                  className={telemetry.combat.lock === 'locked' ? 'h-full bg-red-500' : 'h-full bg-amber-400'}
                  style={{ width: `${Math.round(telemetry.combat.lockProgress * 100)}%` }}
                />
              </div>
            </div>
          )}
        </>
      )}

      {/* Center Fighter-Grade HUD: Vertical Speed Tape + Pitch Ladder + Altitude Tape */}
      {showHudReticle && !hudMinimal && !telemetry.crashed && (
        <div className="absolute inset-0 flex items-center justify-center">
          <svg
            width="520"
            height="300"
            viewBox="-260 -150 520 300"
            className={cameraView === 'cockpit' ? 'opacity-70' : 'opacity-85'}
            aria-hidden="true"
          >
            <defs>
              <clipPath id="hud-pitch-clip">
                <rect x="-125" y="-110" width="250" height="220" />
              </clipPath>
              <clipPath id="hud-tape-clip-l">
                <rect x="-245" y="-95" width="70" height="190" />
              </clipPath>
              <clipPath id="hud-tape-clip-r">
                <rect x="175" y="-95" width="70" height="190" />
              </clipPath>
            </defs>

            {/* Left Airspeed Tape */}
            <g clipPath="url(#hud-tape-clip-l)">
              <line x1="-182" y1="-95" x2="-182" y2="95" stroke="#22d3ee" strokeWidth="1.2" strokeOpacity="0.45" />
              {speedTicks.map((t) => (
                <g key={t.val} transform={`translate(0, ${t.y})`}>
                  <line x1="-190" y1="0" x2="-182" y2="0" stroke="#22d3ee" strokeWidth="1.2" strokeOpacity="0.8" />
                  <text
                    x="-194"
                    y="3"
                    textAnchor="end"
                    fill="#67e8f9"
                    fontSize="9.5"
                    fontFamily="JetBrains Mono, monospace"
                    fontWeight="600"
                  >
                    {t.val}
                  </text>
                </g>
              ))}
            </g>
            {/* Left Speed Box */}
            <polygon
              points="-242,-11 -190,-11 -183,0 -190,11 -242,11"
              fill="rgba(2, 6, 23, 0.85)"
              stroke={telemetry.isStalling ? '#ef4444' : '#22d3ee'}
              strokeWidth="1.4"
            />
            <text
              x="-194"
              y="4"
              textAnchor="end"
              fill={telemetry.isStalling ? '#f87171' : '#f8fafc'}
              fontSize="11"
              fontFamily="JetBrains Mono, monospace"
              fontWeight="700"
            >
              {speedStr}
            </text>

            {/* Right Altitude Tape */}
            <g clipPath="url(#hud-tape-clip-r)">
              <line x1="182" y1="-95" x2="182" y2="95" stroke="#22d3ee" strokeWidth="1.2" strokeOpacity="0.45" />
              {altTicks.map((t) => (
                <g key={t.val} transform={`translate(0, ${t.y})`}>
                  <line x1="182" y1="0" x2="190" y2="0" stroke="#22d3ee" strokeWidth="1.2" strokeOpacity="0.8" />
                  <text
                    x="194"
                    y="3"
                    textAnchor="start"
                    fill="#67e8f9"
                    fontSize="9.5"
                    fontFamily="JetBrains Mono, monospace"
                    fontWeight="600"
                  >
                    {t.val}
                  </text>
                </g>
              ))}
            </g>
            {/* Right Altitude Box */}
            <polygon
              points="242,-11 190,-11 183,0 190,11 242,11"
              fill="rgba(2, 6, 23, 0.85)"
              stroke="#22d3ee"
              strokeWidth="1.4"
            />
            <text
              x="194"
              y="4"
              textAnchor="start"
              fill="#f8fafc"
              fontSize="11"
              fontFamily="JetBrains Mono, monospace"
              fontWeight="700"
            >
              {altStr}
            </text>

            {/* Pitch Ladder */}
            <g clipPath="url(#hud-pitch-clip)">
              <g transform={`rotate(${-telemetry.rollDeg}) translate(0, ${telemetry.pitchDeg * 2.8})`}>
                <line x1="-105" y1="0" x2="-28" y2="0" stroke="#22d3ee" strokeWidth="1.6" strokeOpacity="0.9" />
                <line x1="28" y1="0" x2="105" y2="0" stroke="#22d3ee" strokeWidth="1.6" strokeOpacity="0.9" />

                {[-30, -20, -10, 10, 20, 30].map((deg) => {
                  const y = -deg * 2.8;
                  const dashed = deg < 0 ? '4 4' : undefined;
                  return (
                    <g key={deg}>
                      <line
                        x1="-48"
                        y1={y}
                        x2="-20"
                        y2={y}
                        stroke="#22d3ee"
                        strokeWidth="1.2"
                        strokeDasharray={dashed}
                        strokeOpacity="0.72"
                      />
                      <line
                        x1="20"
                        y1={y}
                        x2="48"
                        y2={y}
                        stroke="#22d3ee"
                        strokeWidth="1.2"
                        strokeDasharray={dashed}
                        strokeOpacity="0.72"
                      />
                      <text
                        x="-56"
                        y={y + 3}
                        fill="#22d3ee"
                        fontSize="9"
                        fontFamily="JetBrains Mono, monospace"
                        textAnchor="end"
                        opacity="0.8"
                      >
                        {deg > 0 ? `+${deg}` : deg}
                      </text>
                    </g>
                  );
                })}
              </g>
            </g>

            {/* Boresight Aircraft Datum */}
            <path
              d="M -18 0 L -7 0 L -4 5 L 0 0 L 4 5 L 7 0 L 18 0"
              fill="none"
              stroke="#f59e0b"
              strokeWidth="2.1"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
        </div>
      )}

      {/* Left Secondary Systems + Hull Integrity Panel */}
      <div className={`${hudMinimal ? 'hidden' : 'flex'} game-panel absolute left-3.5 top-20 w-48 flex-col gap-1.5 border border-cyan-400/25 bg-slate-950/85 px-3.5 py-2.5 text-xs shadow-xl`}>
        {/* Hull Integrity Bar */}
        <div className="border-b border-white/10 pb-2">
          <div className="flex items-center justify-between">
            <span className="flex items-center gap-1 font-display text-[10px] font-bold tracking-wider text-slate-300 uppercase">
              {hullPct < 60 ? (
                <ShieldAlert className="h-3.5 w-3.5 text-amber-400" />
              ) : (
                <ShieldCheck className="h-3.5 w-3.5 text-emerald-400" />
              )}
              <span>Hull</span>
            </span>
            <span className={`font-mono-hud text-xs font-bold ${hullTextColor}`}>{hullPct}%</span>
          </div>
          <div className="mt-1 h-2 w-full bg-slate-800/90 p-0.5">
            <div
              className={`h-full transition-all duration-200 ${hullColor}`}
              style={{ width: `${hullPct}%` }}
            />
          </div>
        </div>

        <div className="flex items-center justify-between">
          <span className="text-slate-400 font-semibold uppercase text-[11px]">THR</span>
          <span className="font-mono-hud font-bold text-amber-400">
            {Math.round(telemetry.throttlePct)}%
          </span>
        </div>
        <div className="flex items-center justify-between">
          <span className="text-slate-400 font-semibold uppercase text-[11px]">RADAR AGL</span>
          <span className="font-mono-hud font-semibold text-slate-100">{aglStr} FT</span>
        </div>
        <div className="flex items-center justify-between">
          <span className="text-slate-400 font-semibold uppercase text-[11px]">DEST</span>
          <span className="font-mono-hud font-semibold text-amber-300">
            {telemetry.destDistNm.toFixed(1)} NM
          </span>
        </div>
        <div className="flex items-center justify-between">
          <span className="text-slate-400 font-semibold uppercase text-[11px]">X-WIND</span>
          <span className="font-mono-hud font-semibold text-slate-100">
            {crossWindAbs} KT {crossWindSide}
          </span>
        </div>
        <div className="flex items-center justify-between">
          <span className="text-slate-400 font-semibold uppercase text-[11px]">G-LOAD / AOA</span>
          <span className="font-mono-hud font-semibold text-slate-100">
            {telemetry.gForce.toFixed(1)}G · {Math.round(telemetry.aoaDeg)}°
          </span>
        </div>
        <div className="flex items-center justify-between">
          <span className="text-slate-400 font-semibold uppercase text-[11px]">GEAR / FLP</span>
          <span className="font-mono-hud font-semibold text-slate-100">
            {telemetry.gearDown ? 'DN' : 'UP'} · {telemetry.flapsDeg}°
          </span>
        </div>
        <div className="flex items-center justify-between">
          <span className="text-slate-400 font-semibold uppercase text-[11px]">FUEL</span>
          <span
            className={`font-mono-hud font-semibold ${
              telemetry.fuelPct <= 0 ? 'text-red-400' : telemetry.fuelPct < 15 ? 'text-amber-400' : 'text-slate-100'
            }`}
          >
            {Math.round(telemetry.fuelPct)}%
          </span>
        </div>
        <div className="flex items-center justify-between">
          <span className="text-slate-400 font-semibold uppercase text-[11px]">AUTOPILOT</span>
          <span className={`font-mono-hud font-semibold ${telemetry.autopilotOn ? 'text-emerald-300' : 'text-slate-500'}`}>
            {telemetry.autopilotOn ? 'HDG+ALT' : 'OFF [T]'}
          </span>
        </div>
        <div className="mt-0.5 border-t border-white/10 pt-1.5 flex items-center justify-between">
          <span className="font-display text-[10px] font-bold tracking-wider text-cyan-400 uppercase">
            Traffic
          </span>
          <span className="font-mono-hud font-bold text-cyan-300">
            {telemetry.aiPlanes.length} ACTIVE
          </span>
        </div>
      </div>

      {/* Warning & Structural Impact Advisories */}
      <div className="absolute top-28 left-1/2 -translate-x-1/2 flex flex-col items-center gap-2">
        {recentImpact && (
          <div className="game-panel flex items-center gap-2 border border-red-400 bg-red-950/95 px-4 py-1.5 font-display text-xs font-bold tracking-wider text-red-200 uppercase shadow-[0_0_24px_rgba(239,68,68,0.45)] animate-pulse">
            <AlertTriangle className="h-4 w-4 text-red-400" />
            <span>
              Impact Damage · {telemetry.lastDamageReason} · Hull {hullPct}%
            </span>
          </div>
        )}
        {!telemetry.crashed && !telemetry.onGround && flightMode !== 'dogfight' && telemetry.aglFt < 400 && telemetry.aglFt > 4 && (() => {
          const vs = telemetry.verticalSpeedFpm;
          let msg = '';
          if (!telemetry.gearDown && telemetry.aglFt < 300 && telemetry.airspeedKts < 180) msg = 'Gear! Press G';
          else if (telemetry.aglFt < 70 && vs < -300) msg = 'Flare · pull back (S)';
          else if (vs < -1100) msg = 'Sink rate';
          return msg ? (
            <div className="game-panel border border-amber-400 bg-amber-950/95 px-4 py-1.5 font-display text-xs font-bold tracking-widest text-amber-200 uppercase animate-pulse">
              {msg}
            </div>
          ) : null;
        })()}
        {telemetry.engineFailed && !telemetry.crashed && telemetry.fuelPct > 0 && (
          <div className="game-panel flex items-center gap-2 border border-red-500 bg-red-950/95 px-4 py-1.5 font-display text-xs font-bold tracking-wider text-red-200 uppercase animate-pulse">
            <AlertTriangle className="h-4 w-4 text-red-400" />
            <span>Engine Failure — Land on the Nearest Runway</span>
          </div>
        )}
        {!telemetry.crashed && !telemetry.onGround && telemetry.fuelPct <= 0 && (
          <div className="game-panel flex items-center gap-2 border border-red-500 bg-red-950/95 px-4 py-1.5 font-display text-xs font-bold tracking-wider text-red-200 uppercase animate-pulse">
            <AlertTriangle className="h-4 w-4 text-red-400" />
            <span>Out of Fuel — Engine Flameout</span>
          </div>
        )}
        {!telemetry.crashed && telemetry.fuelPct > 0 && telemetry.fuelPct < 15 && !telemetry.onGround && (
          <div className="game-panel flex items-center gap-2 border border-amber-500/80 bg-amber-950/90 px-4 py-1.5 font-display text-xs font-bold tracking-wider text-amber-200 uppercase">
            <AlertTriangle className="h-4 w-4 text-amber-400" />
            <span>Low Fuel — {Math.round(telemetry.fuelPct)}%</span>
          </div>
        )}
        {telemetry.isStalling && !telemetry.crashed && (
          <div className="game-panel flex items-center gap-2 border border-red-500/80 bg-red-950/90 px-4 py-1.5 font-display text-xs font-bold tracking-wider text-red-200 uppercase">
            <AlertTriangle className="h-4 w-4 text-red-400" />
            <span>Stall Warning — Nose Down & Full Power</span>
          </div>
        )}
        {!telemetry.isStalling && telemetry.overspeed && !telemetry.crashed && (
          <div className="game-panel flex items-center gap-2 border border-amber-500/80 bg-amber-950/90 px-4 py-1.5 font-display text-xs font-bold tracking-wider text-amber-200 uppercase">
            <AlertTriangle className="h-4 w-4 text-amber-400" />
            <span>Overspeed — Reduce Throttle</span>
          </div>
        )}
        {!telemetry.onGround &&
          telemetry.aglFt < 260 &&
          telemetry.verticalSpeedFpm < -550 &&
          !telemetry.gearDown &&
          !telemetry.crashed && (
            <div className="game-panel flex items-center gap-2 border border-amber-500/80 bg-amber-950/90 px-4 py-1.5 font-display text-xs font-bold tracking-wider text-amber-200 uppercase">
              <AlertTriangle className="h-4 w-4 text-amber-400" />
              <span>Gear Up — Press [G] For Landing Gear</span>
            </div>
          )}
      </div>

      {/* Landing Evaluation Banner */}
      {recentLandingBanner && !telemetry.crashed && (
        <div className="game-panel absolute top-20 right-52 border border-emerald-400/60 bg-slate-950/92 px-4 py-3 text-right shadow-xl">
          <div className="font-display text-[10px] font-bold tracking-widest text-slate-400 uppercase">
            Touchdown · {recentLandingBanner.onRunway ? 'Runway 36' : 'Off-Runway'}
          </div>
          <div className="font-display text-lg font-bold tracking-wide text-emerald-400 uppercase">
            {recentLandingBanner.grade} Landing
          </div>
          <div className="font-mono-hud text-xs text-slate-200">
            -{recentLandingBanner.verticalSpeedFpm} FPM · {recentLandingBanner.weatherName}
          </div>
        </div>
      )}

      {/* Optional On-Screen Virtual Yoke Pad */}
      {showTouchYoke && !telemetry.crashed && (
        <VirtualYokePad onVirtualControl={onVirtualControl} />
      )}

      {/* View-Specific Interaction Hints */}
      {cameraView === 'orbit' && !telemetry.crashed && (
        <div className="game-panel absolute bottom-36 left-1/2 -translate-x-1/2 border border-cyan-400/20 bg-slate-950/85 px-3 py-1 font-mono-hud text-[11px] text-slate-300 whitespace-nowrap">
          DRAG TO ORBIT · SCROLL TO ZOOM
        </div>
      )}
      {cameraView === 'cockpit' && !telemetry.crashed && (
        <div className="game-panel absolute bottom-36 left-1/2 -translate-x-1/2 border border-cyan-400/20 bg-slate-950/85 px-3 py-1 font-mono-hud text-[11px] text-slate-300 whitespace-nowrap">
          COCKPIT CAM · L-DRAG: STICK · R-DRAG: LOOK · M: MAP
        </div>
      )}

      {/* Cinematic crash beat: white-out flash, letterbox bars, title */}
      {telemetry.crashed && !crashPanelReady && (
        <>
          <div aria-hidden="true" className="crash-flash absolute inset-0 bg-white" />
          <div aria-hidden="true" className="crash-bar absolute inset-x-0 top-0 h-[9vh] bg-black" />
          <div aria-hidden="true" className="crash-bar absolute inset-x-0 bottom-0 h-[9vh] bg-black" />
          <div className="crash-title absolute inset-x-0 bottom-[12vh] text-center">
            <div className="font-display text-3xl sm:text-4xl font-extrabold tracking-[0.35em] text-red-500 drop-shadow-[0_0_18px_rgba(239,68,68,0.8)] uppercase">
              Aircraft Lost
            </div>
            <div className="mt-1 font-mono-hud text-xs text-slate-200/90">{telemetry.crashReason}</div>
          </div>
        </>
      )}

      {/* Crash / Incident Recovery Modal */}
      {telemetry.crashed && crashPanelReady && (
        <div className="pointer-events-none absolute inset-0 z-20 flex items-center justify-center p-4">
          <div className="game-panel pointer-events-auto w-full max-w-md border border-red-500/60 bg-slate-900/90 p-5 shadow-2xl backdrop-blur-sm">
            <div className="flex items-center gap-2.5 text-red-400">
              <AlertTriangle className="h-6 w-6" />
              <h2 className="font-display text-xl font-bold tracking-wider text-white uppercase">
                Aircraft Destroyed
              </h2>
            </div>
            <p className="mt-2 text-sm text-slate-200">{telemetry.crashReason}</p>
            <div className="mt-5 flex flex-wrap gap-3">
              <button
                onClick={(e) => {
                  e.currentTarget.blur();
                  onRespawn(
                    flightMode === 'passenger'
                      ? 'apron_gate'
                      : flightMode === 'race'
                        ? 'race_grid'
                        : flightMode === 'dogfight'
                          ? 'cruise'
                          : 'runway',
                  );
                }}
                className="game-btn flex items-center gap-2 bg-amber-500 px-4 py-2 font-display text-xs font-bold tracking-wider text-slate-950 uppercase hover:bg-amber-400 transition-colors whitespace-nowrap"
              >
                <RotateCcw className="h-4 w-4" />
                <span>Restart Mission</span>
              </button>
              <button
                onClick={(e) => {
                  e.currentTarget.blur();
                  onRespawn('approach');
                }}
                className="game-btn border border-cyan-400/30 bg-slate-800 px-4 py-2 font-display text-xs font-bold tracking-wider text-white uppercase hover:bg-slate-700 transition-colors whitespace-nowrap"
              >
                Final Approach
              </button>
              <button
                onClick={(e) => {
                  e.currentTarget.blur();
                  onRespawn('cruise');
                }}
                className="game-btn border border-cyan-400/30 bg-slate-800 px-4 py-2 font-display text-xs font-bold tracking-wider text-white uppercase hover:bg-slate-700 transition-colors whitespace-nowrap"
              >
                Airborne Cruise
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

interface VirtualYokePadProps {
  onVirtualControl: (pitch: number, roll: number, yaw: number) => void;
}

const VirtualYokePad: React.FC<VirtualYokePadProps> = ({ onVirtualControl }) => {
  const [knob, setKnob] = React.useState({ x: 0, y: 0 });
  const activeRef = React.useRef(false);
  const padRef = React.useRef<HTMLDivElement>(null);

  const updateFromPointer = (clientX: number, clientY: number) => {
    const el = padRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    const maxR = rect.width * 0.42;
    const dx = Math.max(-maxR, Math.min(maxR, clientX - cx));
    const dy = Math.max(-maxR, Math.min(maxR, clientY - cy));
    setKnob({ x: dx, y: dy });
    const roll = dx / maxR;
    const pitch = dy / maxR;
    onVirtualControl(pitch, roll, 0);
  };

  const resetStick = () => {
    activeRef.current = false;
    setKnob({ x: 0, y: 0 });
    onVirtualControl(0, 0, 0);
  };

  return (
    <div className="pointer-events-auto absolute right-5 bottom-36 flex flex-col items-center gap-1.5">
      <div
        ref={padRef}
        onPointerDown={(e) => {
          activeRef.current = true;
          (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
          updateFromPointer(e.clientX, e.clientY);
        }}
        onPointerMove={(e) => {
          if (activeRef.current) updateFromPointer(e.clientX, e.clientY);
        }}
        onPointerUp={resetStick}
        onPointerCancel={resetStick}
        className="relative h-32 w-32 rounded-full border-2 border-cyan-400/35 bg-slate-950/85 touch-none cursor-crosshair shadow-xl"
      >
        <div className="absolute inset-x-0 top-1/2 h-px bg-cyan-400/20" />
        <div className="absolute inset-y-0 left-1/2 w-px bg-cyan-400/20" />
        <div
          style={{ transform: `translate(${knob.x}px, ${knob.y}px)` }}
          className="absolute left-1/2 top-1/2 -ml-5 -mt-5 h-10 w-10 rounded-full border-2 border-amber-400 bg-amber-500/30"
        />
      </div>
      <span className="font-display text-[10px] font-bold tracking-wider text-cyan-300 uppercase">
        Touch Stick
      </span>
    </div>
  );
};
