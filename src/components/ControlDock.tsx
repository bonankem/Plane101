import React, { useRef, useState } from 'react';
import {
  ChevronDown,
  ChevronUp,
  Volume2,
  VolumeX,
  Eye,
  Plane,
  CloudRain,
  Sliders,
  Compass,
  Pause,
  Play,
  RotateCcw,
  Map,
  Sun,
  Sunset,
  Moon,
  MapPin,
  Upload,
  RotateCw,
} from 'lucide-react';
import { AIRCRAFT_LIST } from '../data/aircraft';
import { SCENE_LIST } from '../data/scenes';
import { WEATHER_PRESETS } from '../data/weather';
import {
  AircraftId,
  CameraViewMode,
  CustomAircraftMeta,
  FlightMode,
  LandingEvaluation,
  SceneId,
  SpawnLocation,
  TimeOfDay,
  WeatherId,
} from '../types/flight';

type DockTab = 'systems' | 'scenes' | 'aircraft' | 'weather' | 'controls';

interface ControlDockProps {
  aircraftId: AircraftId;
  onSelectAircraft: (id: AircraftId) => void;
  customAircraft: CustomAircraftMeta | null;
  customModelError: string | null;
  onUploadCustomGlb: (file: File) => void;
  onRotateCustomGlb: () => void;
  sceneId: SceneId;
  onSelectScene: (id: SceneId) => void;
  weatherId: WeatherId;
  onSelectWeather: (id: WeatherId) => void;
  timeOfDay: TimeOfDay;
  onSelectTimeOfDay: (time: TimeOfDay) => void;
  cameraView: CameraViewMode;
  onSelectCamera: (view: CameraViewMode) => void;
  flightMode: FlightMode;
  onSelectFlightMode: (mode: FlightMode) => void;
  throttle: number;
  onThrottleChange: (val: number) => void;
  gearDown: boolean;
  onToggleGear: () => void;
  flapsIndex: number;
  onCycleFlaps: () => void;
  brakes: boolean;
  onToggleBrakes: () => void;
  audioEnabled: boolean;
  onToggleAudio: () => void;
  paused: boolean;
  onTogglePause: () => void;
  invertPitch: boolean;
  onToggleInvertPitch: () => void;
  showHudReticle: boolean;
  onToggleHudReticle: () => void;
  showTouchYoke: boolean;
  onToggleTouchYoke: () => void;
  onRespawn: (loc: SpawnLocation) => void;
  onToggleMap: () => void;
  landingHistory: LandingEvaluation[];
}

const CAMERA_OPTIONS: Array<{ id: CameraViewMode; label: string }> = [
  { id: 'cockpit', label: 'Cockpit' },
  { id: 'chase', label: 'Chase' },
  { id: 'orbit', label: 'Orbit' },
  { id: 'wingman', label: 'Wing' },
];

const TIME_OPTIONS: Array<{ id: TimeOfDay; label: string; Icon: React.ComponentType<{ className?: string }> }> = [
  { id: 'day', label: 'Day', Icon: Sun },
  { id: 'dusk', label: 'Dusk', Icon: Sunset },
  { id: 'night', label: 'Night', Icon: Moon },
];

const MODE_OPTIONS: Array<{ id: FlightMode; label: string }> = [
  { id: 'passenger', label: 'Charter' },
  { id: 'cruise', label: 'Cruise' },
  { id: 'race', label: 'Race' },
];

export const ControlDock: React.FC<ControlDockProps> = ({
  aircraftId,
  onSelectAircraft,
  customAircraft,
  customModelError,
  onUploadCustomGlb,
  onRotateCustomGlb,
  sceneId,
  onSelectScene,
  weatherId,
  onSelectWeather,
  timeOfDay,
  onSelectTimeOfDay,
  cameraView,
  onSelectCamera,
  flightMode,
  onSelectFlightMode,
  throttle,
  onThrottleChange,
  gearDown,
  onToggleGear,
  flapsIndex,
  onCycleFlaps,
  brakes,
  onToggleBrakes,
  audioEnabled,
  onToggleAudio,
  paused,
  onTogglePause,
  invertPitch,
  onToggleInvertPitch,
  showHudReticle,
  onToggleHudReticle,
  showTouchYoke,
  onToggleTouchYoke,
  onRespawn,
  onToggleMap,
  landingHistory,
}) => {
  const [collapsed, setCollapsed] = useState(false);
  const [activeTab, setActiveTab] = useState<DockTab>('systems');
  const fileInputRef = useRef<HTMLInputElement>(null);

  const flapsDeg = flapsIndex === 2 ? 30 : flapsIndex === 1 ? 15 : 0;

  return (
    <div className="pointer-events-none fixed bottom-3.5 left-1/2 z-20 w-[min(1100px,96vw)] -translate-x-1/2 flex flex-col items-center">
      {/* Collapse / Expand Toggle Handle */}
      <button
        type="button"
        onClick={(e) => {
          e.currentTarget.blur();
          setCollapsed((c) => !c);
        }}
        className="game-btn pointer-events-auto mb-1 flex items-center gap-2 border border-cyan-400/30 bg-slate-950/92 px-4 py-1 font-display text-[10px] font-bold tracking-widest text-cyan-300 uppercase hover:text-white transition-colors whitespace-nowrap"
      >
        {collapsed ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
        <span>{collapsed ? 'Flight Deck' : 'Minimize Deck'}</span>
      </button>

      {!collapsed && (
        <div className="game-panel pointer-events-auto w-full border border-cyan-400/30 bg-slate-950/92 p-3 shadow-2xl">
          {/* Top Row: Tabs + Lighting + Camera + Map/Audio/Pause */}
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-cyan-400/15 pb-2.5">
            <div className="flex flex-wrap items-center gap-1 bg-slate-900/90 p-1">
              {(
                [
                  { id: 'systems', label: 'Systems', Icon: Sliders },
                  { id: 'scenes', label: 'Theater', Icon: Map },
                  { id: 'aircraft', label: 'Fleet / .GLB', Icon: Plane },
                  { id: 'weather', label: 'Weather', Icon: CloudRain },
                  { id: 'controls', label: 'Keys & Log', Icon: Compass },
                ] as Array<{ id: DockTab; label: string; Icon: React.ComponentType<{ className?: string }> }>
              ).map(({ id, label, Icon }) => (
                <button
                  key={id}
                  type="button"
                  onClick={(e) => {
                    e.currentTarget.blur();
                    setActiveTab(id);
                  }}
                  className={`game-btn flex items-center gap-1.5 px-2.5 py-1.5 font-display text-[11px] font-bold tracking-wider uppercase transition-colors whitespace-nowrap ${
                    activeTab === id
                      ? 'bg-amber-500 text-slate-950'
                      : 'text-slate-300 hover:bg-slate-800 hover:text-white'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" />
                  <span>{label}</span>
                </button>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {/* Time of Day */}
              <div className="flex items-center gap-0.5 bg-slate-900/90 p-1">
                {TIME_OPTIONS.map(({ id, label, Icon }) => (
                  <button
                    key={id}
                    type="button"
                    onClick={(e) => {
                      e.currentTarget.blur();
                      onSelectTimeOfDay(id);
                    }}
                    className={`game-btn flex items-center gap-1 px-2 py-1 font-display text-[10px] font-bold tracking-wider uppercase transition-colors whitespace-nowrap ${
                      timeOfDay === id
                        ? id === 'night'
                          ? 'bg-indigo-500 text-white'
                          : id === 'dusk'
                            ? 'bg-orange-500 text-slate-950'
                            : 'bg-amber-400 text-slate-950'
                        : 'text-slate-300 hover:text-white'
                    }`}
                  >
                    <Icon className="h-3 w-3" />
                    <span>{label}</span>
                  </button>
                ))}
              </div>

              {/* Camera Selector */}
              <div className="flex items-center gap-0.5 bg-slate-900/90 p-1">
                <Eye className="ml-1.5 mr-1 h-3.5 w-3.5 text-cyan-400 hidden sm:block" />
                {CAMERA_OPTIONS.map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={(e) => {
                      e.currentTarget.blur();
                      onSelectCamera(opt.id);
                    }}
                    className={`game-btn px-2 py-1 font-display text-[10px] font-bold tracking-wider uppercase transition-colors whitespace-nowrap ${
                      cameraView === opt.id
                        ? 'bg-cyan-400 text-slate-950'
                        : 'text-slate-300 hover:text-white'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>

              <button
                type="button"
                onClick={(e) => {
                  e.currentTarget.blur();
                  onToggleMap();
                }}
                title="Open Sectional Map (M)"
                className="game-btn flex h-8 items-center gap-1 border border-cyan-400/35 bg-slate-900 px-2.5 font-display text-[10px] font-bold tracking-wider text-cyan-300 uppercase hover:bg-slate-800"
              >
                <MapPin className="h-3.5 w-3.5" />
                <span>[M] Map</span>
              </button>

              <button
                type="button"
                onClick={(e) => {
                  e.currentTarget.blur();
                  onToggleAudio();
                }}
                title={audioEnabled ? 'Mute Flight Audio' : 'Enable Realistic Audio'}
                className={`game-btn flex h-8 items-center gap-1 border px-2.5 font-display text-[10px] font-bold uppercase transition-colors ${
                  audioEnabled
                    ? 'border-emerald-400/50 bg-emerald-950/70 text-emerald-300'
                    : 'border-white/15 bg-slate-900 text-slate-400 hover:text-white'
                }`}
              >
                {audioEnabled ? <Volume2 className="h-3.5 w-3.5" /> : <VolumeX className="h-3.5 w-3.5" />}
                <span className="hidden sm:inline">{audioEnabled ? 'SFX ON' : 'SFX OFF'}</span>
              </button>

              <button
                type="button"
                onClick={(e) => {
                  e.currentTarget.blur();
                  onTogglePause();
                }}
                title={paused ? 'Resume Flight' : 'Pause Flight'}
                className={`game-btn flex h-8 w-8 items-center justify-center border transition-colors ${
                  paused
                    ? 'border-amber-400/60 bg-amber-950/70 text-amber-300'
                    : 'border-white/15 bg-slate-900 text-slate-300 hover:text-white'
                }`}
              >
                {paused ? <Play className="h-4 w-4" /> : <Pause className="h-4 w-4" />}
              </button>
            </div>
          </div>

          {/* Tab Panel Content */}
          <div className="pt-3">
            {activeTab === 'systems' && (
              <div className="flex flex-wrap items-center justify-between gap-3">
                {/* Throttle Slider */}
                <div className="flex min-w-[230px] flex-1 items-center gap-2.5">
                  <span className="font-display text-[11px] font-bold tracking-wider text-cyan-300 uppercase whitespace-nowrap">
                    Thrust
                  </span>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    value={Math.round(throttle * 100)}
                    onChange={(e) => onThrottleChange(Number(e.target.value) / 100)}
                    onPointerUp={(e) => e.currentTarget.blur()}
                    className="flight-slider flex-1"
                    aria-label="Engine Throttle"
                  />
                  <span className="font-mono-hud w-10 text-right text-xs font-bold text-amber-400">
                    {Math.round(throttle * 100)}%
                  </span>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.currentTarget.blur();
                      onThrottleChange(0);
                    }}
                    className="game-btn border border-white/15 bg-slate-900 px-2 py-1 font-display text-[10px] font-bold text-slate-300 uppercase hover:text-white"
                  >
                    Idle
                  </button>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.currentTarget.blur();
                      onThrottleChange(1);
                    }}
                    className="game-btn border border-amber-400/50 bg-amber-500/20 px-2.5 py-1 font-display text-[10px] font-bold text-amber-300 uppercase hover:bg-amber-500/35"
                  >
                    Max
                  </button>
                </div>

                {/* Aircraft Systems + Mode + Respawns */}
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={(e) => {
                      e.currentTarget.blur();
                      onToggleGear();
                    }}
                    className={`game-btn border px-2.5 py-1.5 font-display text-[10px] font-bold tracking-wider uppercase transition-colors whitespace-nowrap ${
                      gearDown
                        ? 'border-emerald-400/50 bg-emerald-950/70 text-emerald-300'
                        : 'border-white/15 bg-slate-900 text-slate-300 hover:text-white'
                    }`}
                  >
                    [G] Gear: {gearDown ? 'Down' : 'Up'}
                  </button>

                  <button
                    type="button"
                    onClick={(e) => {
                      e.currentTarget.blur();
                      onCycleFlaps();
                    }}
                    className={`game-btn border px-2.5 py-1.5 font-display text-[10px] font-bold tracking-wider uppercase transition-colors whitespace-nowrap ${
                      flapsDeg > 0
                        ? 'border-amber-400/50 bg-amber-950/70 text-amber-300'
                        : 'border-white/15 bg-slate-900 text-slate-300 hover:text-white'
                    }`}
                  >
                    [F] Flaps: {flapsDeg}°
                  </button>

                  <button
                    type="button"
                    onClick={(e) => {
                      e.currentTarget.blur();
                      onToggleBrakes();
                    }}
                    className={`game-btn border px-2.5 py-1.5 font-display text-[10px] font-bold tracking-wider uppercase transition-colors whitespace-nowrap ${
                      brakes
                        ? 'border-red-400/60 bg-red-950/70 text-red-300'
                        : 'border-white/15 bg-slate-900 text-slate-300 hover:text-white'
                    }`}
                  >
                    [B] Brake: {brakes ? 'On' : 'Off'}
                  </button>

                  <div className="h-5 w-px bg-cyan-400/20 mx-0.5 hidden md:block" />

                  <div className="flex items-center gap-0.5 bg-slate-900 p-0.5">
                    {MODE_OPTIONS.map((m) => (
                      <button
                        key={m.id}
                        type="button"
                        onClick={(e) => {
                          e.currentTarget.blur();
                          onSelectFlightMode(m.id);
                        }}
                        className={`game-btn px-2.5 py-1 font-display text-[10px] font-bold tracking-wider uppercase transition-colors whitespace-nowrap ${
                          flightMode === m.id
                            ? 'bg-emerald-500 text-slate-950'
                            : 'text-slate-300 hover:text-white'
                        }`}
                      >
                        {m.label}
                      </button>
                    ))}
                  </div>

                  <button
                    type="button"
                    onClick={(e) => {
                      e.currentTarget.blur();
                      onRespawn(flightMode === 'passenger' ? 'apron_gate' : 'runway');
                    }}
                    className="game-btn flex items-center gap-1 border border-white/15 bg-slate-900 px-2.5 py-1.5 font-display text-[10px] font-bold tracking-wider text-slate-200 uppercase hover:bg-slate-800 transition-colors whitespace-nowrap"
                  >
                    <RotateCcw className="h-3 w-3" />
                    <span>{flightMode === 'passenger' ? 'Gate Ramp' : 'Runway'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={(e) => {
                      e.currentTarget.blur();
                      onRespawn('approach');
                    }}
                    className="game-btn border border-white/15 bg-slate-900 px-2.5 py-1.5 font-display text-[10px] font-bold tracking-wider text-slate-200 uppercase hover:bg-slate-800 transition-colors whitespace-nowrap"
                  >
                    Approach
                  </button>
                </div>
              </div>
            )}

            {activeTab === 'scenes' && (
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                {SCENE_LIST.map((sc) => {
                  const selected = sc.id === sceneId;
                  return (
                    <button
                      key={sc.id}
                      type="button"
                      onClick={(e) => {
                        e.currentTarget.blur();
                        onSelectScene(sc.id);
                      }}
                      className={`game-panel flex flex-col items-start border p-3 text-left transition-colors ${
                        selected
                          ? 'border-emerald-400 bg-emerald-500/12'
                          : 'border-white/10 bg-slate-900/80 hover:border-cyan-400/35'
                      }`}
                    >
                      <div className="flex w-full items-center justify-between gap-2">
                        <span className="font-display text-xs font-bold text-white uppercase truncate">
                          {sc.name}
                        </span>
                        <span className="font-mono-hud text-[10px] text-emerald-300 shrink-0">
                          {sc.airportName}
                        </span>
                      </div>
                      <div className="mt-0.5 text-[11px] text-slate-400">{sc.subtitle}</div>
                      <p className="mt-1 text-xs text-slate-300 line-clamp-2">{sc.description}</p>
                    </button>
                  );
                })}
              </div>
            )}

            {activeTab === 'aircraft' && (
              <div className="space-y-2.5">
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">
                  {AIRCRAFT_LIST.filter((p) => p.id !== 'custom').map((plane) => {
                    const selected = plane.id === aircraftId;
                    return (
                      <button
                        key={plane.id}
                        type="button"
                        onClick={(e) => {
                          e.currentTarget.blur();
                          onSelectAircraft(plane.id);
                        }}
                        className={`game-panel flex flex-col items-start border p-2.5 text-left transition-colors ${
                          selected
                            ? 'border-amber-400 bg-amber-500/15'
                            : 'border-white/10 bg-slate-900/80 hover:border-cyan-400/35'
                        }`}
                      >
                        <div className="flex w-full items-center justify-between gap-2">
                          <span className="font-display text-xs font-bold text-white uppercase truncate">
                            {plane.name}
                          </span>
                          <span className="font-mono-hud text-[10px] font-bold text-amber-400 shrink-0">
                            {plane.code}
                          </span>
                        </div>
                        <div className="mt-0.5 font-mono-hud text-[10px] text-slate-400">
                          {plane.category} · Stall {Math.round(plane.stallSpeedMs * 1.944)} KT
                        </div>
                      </button>
                    );
                  })}
                </div>

                {/* Custom GLB / GLTF Slot */}
                <div
                  className={`game-panel flex flex-wrap items-center justify-between gap-3 border px-3.5 py-2 ${
                    aircraftId === 'custom'
                      ? 'border-cyan-400 bg-cyan-500/15'
                      : 'border-white/15 bg-slate-900/90'
                  }`}
                >
                  <div className="min-w-0 flex-1">
                    <div className="font-display text-xs font-bold text-white uppercase">
                      Custom 3D Plane (.GLB / .GLTF)
                    </div>
                    <div className="truncate font-mono-hud text-[11px] text-slate-400">
                      {customAircraft
                        ? `Active file: ${customAircraft.fileName} (Heading offset ${customAircraft.yawOffsetDeg}°)`
                        : 'Import any .glb or .gltf 3D aircraft directly from disk'}
                    </div>
                    {customModelError && (
                      <div className="text-[11px] font-semibold text-red-400">{customModelError}</div>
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
                          onClick={(e) => {
                            e.currentTarget.blur();
                            onSelectAircraft('custom');
                          }}
                          className={`game-btn border px-2.5 py-1 font-display text-[10px] font-bold uppercase ${
                            aircraftId === 'custom'
                              ? 'border-cyan-400 bg-cyan-400 text-slate-950'
                              : 'border-cyan-400/40 bg-slate-800 text-cyan-300'
                          }`}
                        >
                          {aircraftId === 'custom' ? 'Flying Custom' : 'Fly Custom'}
                        </button>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.currentTarget.blur();
                            onRotateCustomGlb();
                          }}
                          className="game-btn flex items-center gap-1 border border-white/15 bg-slate-800 px-2.5 py-1 font-display text-[10px] font-bold text-slate-200 uppercase hover:bg-slate-700"
                        >
                          <RotateCw className="h-3 w-3" />
                          <span>Rotate 90°</span>
                        </button>
                      </>
                    )}
                    <button
                      type="button"
                      onClick={(e) => {
                        e.currentTarget.blur();
                        fileInputRef.current?.click();
                      }}
                      className="game-btn flex items-center gap-1.5 border border-amber-400/50 bg-amber-500/20 px-3 py-1 font-display text-[10px] font-bold text-amber-300 uppercase hover:bg-amber-500/35"
                    >
                      <Upload className="h-3.5 w-3.5" />
                      <span>{customAircraft ? 'Replace .GLB' : 'Import .GLB'}</span>
                    </button>
                  </div>
                </div>
              </div>
            )}

            {activeTab === 'weather' && (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                {WEATHER_PRESETS.map((w) => {
                  const selected = w.id === weatherId;
                  return (
                    <button
                      key={w.id}
                      type="button"
                      onClick={(e) => {
                        e.currentTarget.blur();
                        onSelectWeather(w.id);
                      }}
                      className={`game-panel flex flex-col items-start border p-2.5 text-left transition-colors ${
                        selected
                          ? 'border-cyan-400 bg-cyan-500/15'
                          : 'border-white/10 bg-slate-900/80 hover:border-cyan-400/35'
                      }`}
                    >
                      <div className="flex w-full items-center justify-between gap-2">
                        <span className="font-display text-xs font-bold text-white uppercase">
                          {w.name}
                        </span>
                        <span className="font-mono-hud text-[10px] text-cyan-300 shrink-0">
                          {w.windSpeedKts} KT · {w.ambientTempC}°C
                        </span>
                      </div>
                      <p className="mt-1 text-xs text-slate-300 line-clamp-2">{w.summary}</p>
                    </button>
                  );
                })}
              </div>
            )}

            {activeTab === 'controls' && (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
                <div className="space-y-2">
                  <div className="font-display text-xs font-bold tracking-wider text-cyan-300 uppercase">
                    Flight Bindings & Avionics
                  </div>
                  <div className="grid grid-cols-2 gap-x-4 gap-y-1 text-slate-300 font-mono-hud text-[11px]">
                    <span>W / S or ↑ / ↓</span>
                    <span className="text-slate-400">Pitch Nose Down / Up</span>
                    <span>A / D or ← / →</span>
                    <span className="text-slate-400">Roll & Taxi Steer</span>
                    <span>Q / E</span>
                    <span className="text-slate-400">Rudder Yaw Left / Right</span>
                    <span>Shift / Ctrl · Space</span>
                    <span className="text-slate-400">Throttle ± / Max Burn</span>
                    <span>G · F · B · M · 1–4</span>
                    <span className="text-slate-400">Gear · Flaps · Brake · Map · Cam</span>
                  </div>
                  <div className="flex flex-wrap gap-2 pt-1.5">
                    <button
                      type="button"
                      onClick={(e) => {
                        e.currentTarget.blur();
                        onToggleInvertPitch();
                      }}
                      className={`game-btn border px-2.5 py-1 font-display text-[10px] font-bold uppercase transition-colors ${
                        invertPitch
                          ? 'border-amber-400/60 bg-amber-950/60 text-amber-300'
                          : 'border-white/15 bg-slate-900 text-slate-300'
                      }`}
                    >
                      Invert Pitch: {invertPitch ? 'ON' : 'OFF'}
                    </button>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.currentTarget.blur();
                        onToggleHudReticle();
                      }}
                      className={`game-btn border px-2.5 py-1 font-display text-[10px] font-bold uppercase transition-colors ${
                        showHudReticle
                          ? 'border-cyan-400/60 bg-cyan-950/60 text-cyan-300'
                          : 'border-white/15 bg-slate-900 text-slate-300'
                      }`}
                    >
                      HUD Tapes: {showHudReticle ? 'ON' : 'OFF'}
                    </button>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.currentTarget.blur();
                        onToggleTouchYoke();
                      }}
                      className={`game-btn border px-2.5 py-1 font-display text-[10px] font-bold uppercase transition-colors ${
                        showTouchYoke
                          ? 'border-emerald-400/60 bg-emerald-950/60 text-emerald-300'
                          : 'border-white/15 bg-slate-900 text-slate-300'
                      }`}
                    >
                      Touch Stick: {showTouchYoke ? 'ON' : 'OFF'}
                    </button>
                  </div>
                </div>

                <div className="space-y-2">
                  <div className="font-display text-xs font-bold tracking-wider text-cyan-300 uppercase">
                    Touchdown Logbook
                  </div>
                  {landingHistory.length === 0 ? (
                    <div className="game-panel border border-white/10 bg-slate-900/70 p-3 text-slate-400">
                      Land on Runway 36 or complete a Charter to record touchdown vertical speed.
                    </div>
                  ) : (
                    <div className="max-h-28 overflow-y-auto space-y-1.5 pr-1">
                      {landingHistory.slice(0, 5).map((item) => (
                        <div
                          key={item.id}
                          className="flex items-center justify-between border border-white/10 bg-slate-900/80 px-3 py-1.5"
                        >
                          <div className="truncate pr-2">
                            <span className="font-display font-bold text-emerald-400 uppercase">{item.grade}</span>
                            <span className="text-slate-400">
                              {' '}
                              · {item.aircraftName} · {item.weatherName}
                            </span>
                          </div>
                          <span className="font-mono-hud text-slate-200 shrink-0">
                            -{item.verticalSpeedFpm} FPM
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
