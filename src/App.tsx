/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useCallback, useEffect, useRef, useState } from 'react';
import { ControlDock } from './components/ControlDock';
import { FlightHUD } from './components/FlightHUD';
import { FlightMap } from './components/FlightMap';
import { FlightViewport } from './components/FlightViewport';
import { OnboardingSetupModal } from './components/OnboardingSetupModal';
import { AIRCRAFT_BY_ID } from './data/aircraft';
import { SCENE_BY_ID } from './data/scenes';
import { WEATHER_BY_ID } from './data/weather';
import {
  AircraftId,
  CameraViewMode,
  CustomAircraftMeta,
  FlightMode,
  FlightTelemetry,
  LandingEvaluation,
  SceneId,
  SpawnLocation,
  TimeOfDay,
  WeatherId,
} from './types/flight';

const STORAGE_KEY = 'aerohorizon_landings_v1';

const INITIAL_TELEMETRY: FlightTelemetry = {
  airspeedKts: 0,
  groundSpeedKts: 0,
  altitudeFt: 11,
  aglFt: 0,
  verticalSpeedFpm: 0,
  headingDeg: 360,
  pitchDeg: 0,
  rollDeg: 0,
  throttlePct: 0,
  flapsDeg: 0,
  gearDown: true,
  brakesOn: false,
  onGround: true,
  isStalling: false,
  overspeed: false,
  gForce: 1,
  aoaDeg: 0,
  hullHealth: 100,
  lastDamageReason: '',
  damageTimestamp: 0,
  crashed: false,
  crashReason: '',
  onRunway: false,
  onDestRunway: false,
  windCrossKts: 0,
  windHeadKts: 0,
  waypointsCleared: 0,
  totalWaypoints: 8,
  runwayDistNm: 0.4,
  destDistNm: 2.3,
  destBearingDeg: 322,
  gateDistMeters: 245,
  gateBearingDeg: 360,
  passengerPhase: 'taxi_to_gate',
  passengersBoarded: 0,
  passengersTotal: 8,
  boardingProgress: 0,
  raceRank: 1,
  raceTotalRacers: 4,
  raceTimeSec: 0,
  raceFinished: false,
  raceFinishRank: null,
  playerX: 165,
  playerZ: 215,
  aiPlanes: [],
  lastLandingGrade: null,
};

const CAMERA_ORDER: CameraViewMode[] = ['cockpit', 'chase', 'orbit', 'wingman'];

function defaultSpawnForMode(mode: FlightMode): SpawnLocation {
  if (mode === 'passenger') return 'apron_gate';
  if (mode === 'race') return 'race_grid';
  return 'cruise';
}

export default function App() {
  const [aircraftId, setAircraftId] = useState<AircraftId>('skyhawk');
  const [customAircraft, setCustomAircraft] = useState<CustomAircraftMeta | null>(null);
  const [customModelError, setCustomModelError] = useState<string | null>(null);
  const [sceneId, setSceneId] = useState<SceneId>('city');
  const [weatherId, setWeatherId] = useState<WeatherId>('clear');
  const [timeOfDay, setTimeOfDay] = useState<TimeOfDay>('day');
  const [cameraView, setCameraView] = useState<CameraViewMode>('chase');
  const [flightMode, setFlightMode] = useState<FlightMode>('passenger');
  const [showOnboarding, setShowOnboarding] = useState(true);
  const [hasLaunchedOnce, setHasLaunchedOnce] = useState(false);
  const [mapExpanded, setMapExpanded] = useState(false);
  const [waypoints, setWaypoints] = useState<Array<{ x: number; z: number }>>([]);

  const [spawnTrigger, setSpawnTrigger] = useState<{ location: SpawnLocation; nonce: number }>({
    location: 'apron_gate',
    nonce: 1,
  });

  const [throttle, setThrottle] = useState(0);
  const [gearDown, setGearDown] = useState(true);
  const [flapsIndex, setFlapsIndex] = useState(0);
  const [brakes, setBrakes] = useState(false);
  const [invertPitch, setInvertPitch] = useState(false);
  const [showHudReticle, setShowHudReticle] = useState(true);
  const [showTouchYoke, setShowTouchYoke] = useState(false);
  const [audioEnabled, setAudioEnabled] = useState(false);
  const [paused, setPaused] = useState(false);

  const [telemetry, setTelemetry] = useState<FlightTelemetry>(INITIAL_TELEMETRY);
  const [recentLandingBanner, setRecentLandingBanner] = useState<LandingEvaluation | null>(null);
  const [landingHistory, setLandingHistory] = useState<LandingEvaluation[]>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      return saved ? (JSON.parse(saved) as LandingEvaluation[]) : [];
    } catch {
      return [];
    }
  });

  const virtualControlRef = useRef({ pitch: 0, roll: 0, yaw: 0 });
  const bannerTimeoutRef = useRef<number | null>(null);
  const prevCustomUrlRef = useRef<string | null>(null);

  const handleVirtualControl = useCallback((pitch: number, roll: number, yaw: number) => {
    virtualControlRef.current = { pitch, roll, yaw };
  }, []);

  const handleToggleGear = useCallback(() => {
    setGearDown((prev) => !prev);
  }, []);

  const handleCycleFlaps = useCallback(() => {
    setFlapsIndex((prev) => (prev + 1) % 3);
  }, []);

  const handleToggleBrakes = useCallback(() => {
    setBrakes((prev) => !prev);
  }, []);

  const handleCycleCamera = useCallback((explicit?: CameraViewMode) => {
    if (explicit) {
      setCameraView(explicit);
      return;
    }
    setCameraView((prev) => {
      const idx = CAMERA_ORDER.indexOf(prev);
      return CAMERA_ORDER[(idx + 1) % CAMERA_ORDER.length];
    });
  }, []);

  const handleRespawn = useCallback((location: SpawnLocation) => {
    setPaused(false);
    setBrakes(false);
    if (location === 'runway' || location === 'apron_gate') {
      setThrottle(0);
      setGearDown(true);
      setFlapsIndex(0);
    } else if (location === 'approach') {
      setThrottle(0.55);
      setGearDown(true);
      setFlapsIndex(1);
    } else if (location === 'race_grid') {
      setThrottle(0.85);
      setGearDown(false);
      setFlapsIndex(0);
    } else {
      setThrottle(0.75);
      setGearDown(false);
      setFlapsIndex(0);
    }
    setSpawnTrigger((prev) => ({ location, nonce: prev.nonce + 1 }));
  }, []);

  const handleChangeFlightMode = useCallback(
    (mode: FlightMode) => {
      setFlightMode(mode);
      handleRespawn(defaultSpawnForMode(mode));
    },
    [handleRespawn],
  );

  const handleLaunchFromBriefing = useCallback(() => {
    setShowOnboarding(false);
    setHasLaunchedOnce(true);
    handleRespawn(defaultSpawnForMode(flightMode));
  }, [flightMode, handleRespawn]);

  const handleSelectAircraft = useCallback((id: AircraftId) => {
    setAircraftId(id);
  }, []);

  const handleUploadCustomGlb = useCallback((file: File) => {
    const ext = file.name.toLowerCase();
    if (!ext.endsWith('.glb') && !ext.endsWith('.gltf')) {
      setCustomModelError('Please select a .glb or .gltf 3D aircraft file.');
      return;
    }
    const objectUrl = URL.createObjectURL(file);
    if (prevCustomUrlRef.current) {
      URL.revokeObjectURL(prevCustomUrlRef.current);
    }
    prevCustomUrlRef.current = objectUrl;
    setCustomModelError(null);
    setCustomAircraft({
      name: file.name.replace(/\.(glb|gltf)$/i, ''),
      fileName: file.name,
      objectUrl,
      yawOffsetDeg: 0,
    });
    setAircraftId('custom');
  }, []);

  const handleRotateCustomGlb = useCallback(() => {
    setCustomAircraft((prev) =>
      prev ? { ...prev, yawOffsetDeg: (prev.yawOffsetDeg + 90) % 360 } : prev,
    );
  }, []);

  const handleToggleMap = useCallback(() => {
    setMapExpanded((prev) => !prev);
  }, []);

  const handleTouchdown = useCallback((evalResult: LandingEvaluation) => {
    setRecentLandingBanner(evalResult);
    if (bannerTimeoutRef.current) window.clearTimeout(bannerTimeoutRef.current);
    bannerTimeoutRef.current = window.setTimeout(() => {
      setRecentLandingBanner(null);
    }, 6500);

    setLandingHistory((prev) => {
      const updated = [evalResult, ...prev].slice(0, 20);
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(updated));
      } catch {
        // Ignore storage quota issues
      }
      return updated;
    });
  }, []);

  useEffect(() => {
    return () => {
      if (bannerTimeoutRef.current) window.clearTimeout(bannerTimeoutRef.current);
      if (prevCustomUrlRef.current) URL.revokeObjectURL(prevCustomUrlRef.current);
    };
  }, []);

  const aircraft =
    aircraftId === 'custom' && customAircraft
      ? { ...AIRCRAFT_BY_ID.custom, name: customAircraft.name }
      : AIRCRAFT_BY_ID[aircraftId];
  const scene = SCENE_BY_ID[sceneId];
  const weather = WEATHER_BY_ID[weatherId];
  const rotateKts = Math.round(aircraft.stallSpeedMs * 1.94384 * 1.15);

  return (
    <main className="relative h-screen w-screen overflow-hidden bg-slate-950">
      <FlightViewport
        aircraftId={aircraftId}
        customAircraft={customAircraft}
        sceneId={sceneId}
        weatherId={weatherId}
        timeOfDay={timeOfDay}
        cameraView={cameraView}
        flightMode={flightMode}
        spawnTrigger={spawnTrigger}
        throttle={throttle}
        onThrottleChange={setThrottle}
        gearDown={gearDown}
        flapsIndex={flapsIndex}
        brakes={brakes}
        invertPitch={invertPitch}
        audioEnabled={audioEnabled}
        paused={paused || showOnboarding}
        onToggleGear={handleToggleGear}
        onCycleFlaps={handleCycleFlaps}
        onToggleBrakes={handleToggleBrakes}
        onCycleCamera={handleCycleCamera}
        onToggleMap={handleToggleMap}
        onWaypointsReady={setWaypoints}
        onTelemetryUpdate={setTelemetry}
        onTouchdown={handleTouchdown}
        onCustomModelError={setCustomModelError}
        onVirtualControlRef={virtualControlRef}
      />

      {!showOnboarding && (
        <>
          <FlightHUD
            telemetry={telemetry}
            aircraft={aircraft}
            weather={weather}
            scene={scene}
            timeOfDay={timeOfDay}
            cameraView={cameraView}
            flightMode={flightMode}
            showHudReticle={showHudReticle}
            showTouchYoke={showTouchYoke}
            onVirtualControl={handleVirtualControl}
            onRespawn={handleRespawn}
            onOpenBriefing={() => setShowOnboarding(true)}
            recentLandingBanner={recentLandingBanner}
          />

          <FlightMap
            telemetry={telemetry}
            scene={scene}
            flightMode={flightMode}
            waypoints={waypoints}
            expanded={mapExpanded}
            onToggleExpand={handleToggleMap}
          />

          {/* Discreet Takeoff Prompt when parked on Runway */}
          {telemetry.onGround &&
            telemetry.airspeedKts < 12 &&
            !telemetry.crashed &&
            (flightMode !== 'passenger' || telemetry.passengerPhase === 'enroute') && (
              <div className="game-panel pointer-events-none absolute top-28 left-1/2 -translate-x-1/2 z-10 border border-cyan-400/35 bg-slate-950/90 px-4 py-1.5 font-mono-hud text-[11px] text-slate-200 whitespace-nowrap">
                HOLD <span className="font-bold text-amber-400">SHIFT</span> FOR FULL THRUST · PULL{' '}
                <span className="font-bold text-amber-400">S / ↓</span> AT {rotateKts} KT TO ROTATE
              </div>
            )}

          <ControlDock
            aircraftId={aircraftId}
            onSelectAircraft={handleSelectAircraft}
            customAircraft={customAircraft}
            customModelError={customModelError}
            onUploadCustomGlb={handleUploadCustomGlb}
            onRotateCustomGlb={handleRotateCustomGlb}
            sceneId={sceneId}
            onSelectScene={setSceneId}
            weatherId={weatherId}
            onSelectWeather={setWeatherId}
            timeOfDay={timeOfDay}
            onSelectTimeOfDay={setTimeOfDay}
            cameraView={cameraView}
            onSelectCamera={setCameraView}
            flightMode={flightMode}
            onSelectFlightMode={handleChangeFlightMode}
            throttle={throttle}
            onThrottleChange={setThrottle}
            gearDown={gearDown}
            onToggleGear={handleToggleGear}
            flapsIndex={flapsIndex}
            onCycleFlaps={handleCycleFlaps}
            brakes={brakes}
            onToggleBrakes={handleToggleBrakes}
            audioEnabled={audioEnabled}
            onToggleAudio={() => setAudioEnabled((a) => !a)}
            paused={paused}
            onTogglePause={() => setPaused((p) => !p)}
            invertPitch={invertPitch}
            onToggleInvertPitch={() => setInvertPitch((v) => !v)}
            showHudReticle={showHudReticle}
            onToggleHudReticle={() => setShowHudReticle((v) => !v)}
            showTouchYoke={showTouchYoke}
            onToggleTouchYoke={() => setShowTouchYoke((v) => !v)}
            onRespawn={handleRespawn}
            onToggleMap={handleToggleMap}
            landingHistory={landingHistory}
          />
        </>
      )}

      {showOnboarding && (
        <OnboardingSetupModal
          flightMode={flightMode}
          onSelectFlightMode={setFlightMode}
          sceneId={sceneId}
          onSelectScene={setSceneId}
          timeOfDay={timeOfDay}
          onSelectTimeOfDay={setTimeOfDay}
          weatherId={weatherId}
          onSelectWeather={setWeatherId}
          aircraftId={aircraftId}
          onSelectAircraft={setAircraftId}
          customAircraft={customAircraft}
          customModelError={customModelError}
          onUploadCustomGlb={handleUploadCustomGlb}
          onRotateCustomGlb={handleRotateCustomGlb}
          onLaunchFlight={handleLaunchFromBriefing}
          canResume={hasLaunchedOnce}
          onResume={() => setShowOnboarding(false)}
        />
      )}
    </main>
  );
}
