import React, { useRef } from 'react';
import {
  Users,
  Compass,
  Trophy,
  Sun,
  Sunset,
  Moon,
  Plane,
  ArrowRight,
  Upload,
  RotateCw,
  CheckCircle2,
} from 'lucide-react';
import { AIRCRAFT_LIST } from '../data/aircraft';
import { SCENE_LIST } from '../data/scenes';
import { WEATHER_PRESETS } from '../data/weather';
import {
  AircraftId,
  CustomAircraftMeta,
  FlightMode,
  SceneId,
  TimeOfDay,
  WeatherId,
} from '../types/flight';

interface OnboardingSetupModalProps {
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
  customAircraft: CustomAircraftMeta | null;
  customModelError: string | null;
  onUploadCustomGlb: (file: File) => void;
  onRotateCustomGlb: () => void;
  onLaunchFlight: () => void;
  canResume: boolean;
  onResume: () => void;
}

const MODE_OPTIONS: Array<{
  id: FlightMode;
  title: string;
  subtitle: string;
  description: string;
  Icon: React.ComponentType<{ className?: string }>;
}> = [
  {
    id: 'passenger',
    title: 'Passenger Charter',
    subtitle: 'Gate Boarding & Airport Run',
    description:
      'Taxi to Terminal Gate A1, board 8 passengers, then take off and fly to the Destination Regional Airport.',
    Icon: Users,
  },
  {
    id: 'cruise',
    title: 'Free Cruise',
    subtitle: 'Open Sky & City Scenery',
    description:
      'Fly freely alongside live airborne traffic, weave around city towers, and practice approaches.',
    Icon: Compass,
  },
  {
    id: 'race',
    title: 'Sky Circuit Race',
    subtitle: '4-Plane Air Combat Speed',
    description:
      'Battle 3 rival pilots through 8 illuminated sky gates with live race standings and lap splits.',
    Icon: Trophy,
  },
];

const TIME_OPTIONS: Array<{
  id: TimeOfDay;
  label: string;
  Icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: 'day', label: 'Daylight', Icon: Sun },
  { id: 'dusk', label: 'Golden Dusk', Icon: Sunset },
  { id: 'night', label: 'Night Ops', Icon: Moon },
];

export const OnboardingSetupModal: React.FC<OnboardingSetupModalProps> = ({
  flightMode,
  onSelectFlightMode,
  sceneId,
  onSelectScene,
  timeOfDay,
  onSelectTimeOfDay,
  weatherId,
  onSelectWeather,
  aircraftId,
  onSelectAircraft,
  customAircraft,
  customModelError,
  onUploadCustomGlb,
  onRotateCustomGlb,
  onLaunchFlight,
  canResume,
  onResume,
}) => {
  const fileInputRef = useRef<HTMLInputElement>(null);

  return (
    <div className="pointer-events-auto fixed inset-0 z-40 flex items-center justify-center bg-slate-950/92 p-4 overflow-y-auto">
      <div className="game-panel my-auto w-full max-w-5xl border border-cyan-400/35 bg-slate-900 p-6 shadow-[0_0_50px_rgba(6,182,212,0.12)]">
        {/* Top Game Hangar Header */}
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-cyan-400/20 pb-4">
          <div>
            <div className="flex items-center gap-2">
              <span className="h-2.5 w-2.5 bg-amber-400 shadow-[0_0_10px_rgba(245,158,11,0.9)]" />
              <span className="font-mono-hud text-[11px] font-bold tracking-widest text-cyan-400 uppercase">
                Tactical Flight Hangar // Mission Setup
              </span>
            </div>
            <h1 className="mt-1 font-display text-2xl sm:text-3xl font-extrabold tracking-wider text-white uppercase">
              AeroHorizon Flight
            </h1>
          </div>
          <div className="flex items-center gap-3">
            {canResume && (
              <button
                type="button"
                onClick={onResume}
                className="game-btn border border-cyan-400/30 bg-slate-800 px-4 py-2.5 font-display text-xs font-bold tracking-wider text-slate-200 uppercase hover:bg-slate-700 transition-colors whitespace-nowrap"
              >
                Resume Sortie
              </button>
            )}
            <button
              type="button"
              onClick={onLaunchFlight}
              className="game-btn flex items-center gap-2 bg-amber-500 px-6 py-2.5 font-display text-xs font-extrabold tracking-widest text-slate-950 uppercase hover:bg-amber-400 transition-colors shadow-[0_0_20px_rgba(245,158,11,0.4)] whitespace-nowrap"
            >
              <span>Engage Flight</span>
              <ArrowRight className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* 01. Game Mode */}
        <div className="mt-5">
          <div className="mb-2 flex items-center gap-2 font-display text-xs font-bold tracking-widest text-cyan-400 uppercase">
            <span>01 // Select Mission Mode</span>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            {MODE_OPTIONS.map(({ id, title, subtitle, description, Icon }) => {
              const selected = flightMode === id;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => onSelectFlightMode(id)}
                  className={`game-panel flex flex-col items-start border p-3.5 text-left transition-all ${
                    selected
                      ? 'border-amber-400 bg-amber-500/15 shadow-[0_0_20px_rgba(245,158,11,0.16)]'
                      : 'border-white/10 bg-slate-950/75 hover:border-cyan-400/35'
                  }`}
                >
                  <div className="flex w-full items-center justify-between gap-2">
                    <span className="font-display text-sm font-bold tracking-wide text-white uppercase">
                      {title}
                    </span>
                    <Icon className={`h-4 w-4 shrink-0 ${selected ? 'text-amber-400' : 'text-slate-400'}`} />
                  </div>
                  <div className="mt-0.5 font-mono-hud text-[11px] font-semibold text-amber-300">
                    {subtitle}
                  </div>
                  <p className="mt-1.5 text-xs leading-relaxed text-slate-300">{description}</p>
                </button>
              );
            })}
          </div>
        </div>

        {/* 02. Scene + 03. Lighting */}
        <div className="mt-5 grid grid-cols-1 lg:grid-cols-4 gap-3">
          <div className="lg:col-span-3">
            <div className="mb-2 font-display text-xs font-bold tracking-widest text-cyan-400 uppercase">
              02 // Theater & Cityscape
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              {SCENE_LIST.map((sc) => {
                const selected = sc.id === sceneId;
                return (
                  <button
                    key={sc.id}
                    type="button"
                    onClick={() => onSelectScene(sc.id)}
                    className={`game-panel flex flex-col items-start border p-3 text-left transition-all ${
                      selected
                        ? 'border-emerald-400 bg-emerald-500/15'
                        : 'border-white/10 bg-slate-950/75 hover:border-cyan-400/35'
                    }`}
                  >
                    <span className="font-display text-sm font-bold tracking-wide text-white uppercase">
                      {sc.name}
                    </span>
                    <span className="mt-0.5 font-mono-hud text-[11px] text-emerald-300">{sc.subtitle}</span>
                    <p className="mt-1.5 text-xs text-slate-300 line-clamp-2">{sc.description}</p>
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <div className="mb-2 font-display text-xs font-bold tracking-widest text-cyan-400 uppercase">
              03 // Time of Day
            </div>
            <div className="flex flex-col gap-2">
              {TIME_OPTIONS.map(({ id, label, Icon }) => {
                const selected = timeOfDay === id;
                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() => onSelectTimeOfDay(id)}
                    className={`game-btn flex items-center gap-2.5 border px-3 py-2 font-display text-xs font-bold tracking-wider uppercase transition-colors ${
                      selected
                        ? id === 'night'
                          ? 'border-indigo-400 bg-indigo-500/25 text-white'
                          : 'border-amber-400 bg-amber-500/20 text-amber-200'
                        : 'border-white/10 bg-slate-950/75 text-slate-300 hover:border-cyan-400/35'
                    }`}
                  >
                    <Icon className="h-4 w-4 shrink-0" />
                    <span>{label}</span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* 04. Weather + 05. Aircraft Hangar & Custom GLB Uploader */}
        <div className="mt-5 grid grid-cols-1 lg:grid-cols-12 gap-4">
          <div className="lg:col-span-5">
            <div className="mb-2 font-display text-xs font-bold tracking-widest text-cyan-400 uppercase">
              04 // Weather Conditions
            </div>
            <div className="grid grid-cols-2 gap-2">
              {WEATHER_PRESETS.map((w) => {
                const selected = w.id === weatherId;
                return (
                  <button
                    key={w.id}
                    type="button"
                    onClick={() => onSelectWeather(w.id)}
                    className={`game-panel flex flex-col items-start border p-2.5 text-left transition-colors ${
                      selected
                        ? 'border-cyan-400 bg-cyan-500/15'
                        : 'border-white/10 bg-slate-950/75 hover:border-cyan-400/35'
                    }`}
                  >
                    <span className="font-display text-xs font-bold text-white uppercase">{w.name}</span>
                    <span className="mt-0.5 font-mono-hud text-[11px] text-cyan-300">
                      {w.windSpeedKts} KT · {w.ambientTempC}°C
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="lg:col-span-7">
            <div className="mb-2 flex items-center justify-between gap-2">
              <span className="font-display text-xs font-bold tracking-widest text-cyan-400 uppercase">
                05 // Aircraft Fleet & Custom 3D Import
              </span>
              <span className="font-mono-hud text-[10px] text-slate-400">
                Supports .GLB / .GLTF
              </span>
            </div>

            <div className="grid grid-cols-2 gap-2">
              {AIRCRAFT_LIST.filter((p) => p.id !== 'custom').map((plane) => {
                const selected = plane.id === aircraftId;
                const speedPct = Math.min(100, Math.round((plane.maxSpeedMs / 250) * 100));
                const thrustPct = Math.min(100, Math.round((plane.maxThrust / plane.massKg / 12) * 100));
                return (
                  <button
                    key={plane.id}
                    type="button"
                    onClick={() => onSelectAircraft(plane.id)}
                    className={`game-panel flex flex-col items-start border p-2.5 text-left transition-all ${
                      selected
                        ? 'border-amber-400 bg-amber-500/15'
                        : 'border-white/10 bg-slate-950/75 hover:border-cyan-400/35'
                    }`}
                  >
                    <div className="flex w-full items-center justify-between gap-1">
                      <span className="font-display text-xs font-bold text-white uppercase truncate">
                        {plane.name}
                      </span>
                      <Plane className={`h-3.5 w-3.5 shrink-0 ${selected ? 'text-amber-400' : 'text-slate-500'}`} />
                    </div>
                    <span className="font-mono-hud text-[10px] text-slate-400">
                      {plane.code} · {plane.category}
                    </span>
                    <div className="mt-1.5 grid w-full grid-cols-2 gap-2 text-[9px] font-mono-hud text-slate-400">
                      <div>
                        <span>SPD</span>
                        <div className="mt-0.5 h-1 w-full bg-slate-800">
                          <div className="h-full bg-cyan-400" style={{ width: `${speedPct}%` }} />
                        </div>
                      </div>
                      <div>
                        <span>PWR</span>
                        <div className="mt-0.5 h-1 w-full bg-slate-800">
                          <div className="h-full bg-amber-400" style={{ width: `${thrustPct}%` }} />
                        </div>
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>

            {/* Custom 3D .GLB / .GLTF Hangar Slot */}
            <div
              className={`game-panel mt-2.5 flex flex-wrap items-center justify-between gap-2.5 border p-3 ${
                aircraftId === 'custom'
                  ? 'border-cyan-400 bg-cyan-500/12'
                  : 'border-white/12 bg-slate-950/80'
              }`}
            >
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2">
                  <span className="font-display text-xs font-bold tracking-wider text-white uppercase">
                    Custom 3D Model (.GLB / .GLTF)
                  </span>
                  {customAircraft && (
                    <span className="inline-flex items-center gap-1 font-mono-hud text-[10px] text-emerald-300">
                      <CheckCircle2 className="h-3 w-3" />
                      Loaded
                    </span>
                  )}
                </div>
                <p className="mt-0.5 truncate font-mono-hud text-[11px] text-slate-400">
                  {customAircraft
                    ? `${customAircraft.fileName} (Yaw ${customAircraft.yawOffsetDeg}°)`
                    : 'Load your own .glb / .gltf plane directly from your computer'}
                </p>
                {customModelError && (
                  <p className="mt-1 text-[11px] font-semibold text-red-400">{customModelError}</p>
                )}
              </div>

              <div className="flex items-center gap-2">
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".glb,.gltf"
                  className="hidden"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (file) onUploadCustomGlb(file);
                    e.target.value = '';
                  }}
                />
                {customAircraft && (
                  <>
                    <button
                      type="button"
                      onClick={() => onSelectAircraft('custom')}
                      className={`game-btn border px-2.5 py-1.5 font-display text-[10px] font-bold uppercase ${
                        aircraftId === 'custom'
                          ? 'border-cyan-400 bg-cyan-400 text-slate-950'
                          : 'border-cyan-400/35 bg-slate-800 text-cyan-300'
                      }`}
                    >
                      {aircraftId === 'custom' ? 'Active' : 'Select'}
                    </button>
                    <button
                      type="button"
                      onClick={onRotateCustomGlb}
                      title="Rotate custom model 90° to align nose forward"
                      className="game-btn flex items-center gap-1 border border-white/15 bg-slate-800 px-2.5 py-1.5 font-display text-[10px] font-bold text-slate-200 uppercase hover:bg-slate-700"
                    >
                      <RotateCw className="h-3 w-3" />
                      <span>90°</span>
                    </button>
                  </>
                )}
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="game-btn flex items-center gap-1.5 border border-amber-400/50 bg-amber-500/20 px-3 py-1.5 font-display text-[10px] font-bold tracking-wider text-amber-300 uppercase hover:bg-amber-500/35 hover:text-white transition-colors"
                >
                  <Upload className="h-3.5 w-3.5" />
                  <span>{customAircraft ? 'Replace .GLB' : 'Import .GLB'}</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
