/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ControlDock } from './components/ControlDock';
import { FlightHUD } from './components/FlightHUD';
import { FlightMap } from './components/FlightMap';
import { FlightViewport } from './components/FlightViewport';
import { OnboardingSetupModal } from './components/OnboardingSetupModal';
import { HelpOverlay } from './components/HelpOverlay';
import { MissionResult, MissionResultModal } from './components/MissionResultModal';
import { TutorialCoach } from './components/TutorialCoach';
import { AlarmPanel } from './components/AlarmPanel';
import { AlarmSound, computeAlarms } from './sim/alarms';
import { dailyChallenge, landingMeetsChallenge, todayKey } from './sim/challenges';
import { RadioLine, speak, stopSpeech } from './sim/atc';
import {
  loadProgress,
  landingReward,
  PASSENGER_REWARD,
  Progress,
  raceReward,
  saveProgress,
  applyGrade,
  pilotGrade,
  gradeInfo,
} from './sim/progression';
import { AIRCRAFT_BY_ID } from './data/aircraft';
import { SCENE_BY_ID } from './data/scenes';
import { WEATHER_BY_ID } from './data/weather';
import {
  AircraftId,
  CameraViewMode,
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
  fuelPct: 100,
  fuelKg: 0,
  engineFailed: false,
  autopilotOn: false,
};

const HUD_MIN_KEY = 'aerohorizon_hud_minimal_v1';

const CAMERA_ORDER: CameraViewMode[] = ['cockpit', 'chase', 'orbit', 'wingman'];

function defaultSpawnForMode(mode: FlightMode): SpawnLocation {
  if (mode === 'passenger') return 'apron_gate';
  if (mode === 'race') return 'race_grid';
  return 'cruise'; // cruise + dogfight start airborne
}

// ?preview=1&scene=alpine&weather=fog&time=dusk&mode=race&plane=baron&cam=orbit
// launches straight into a scene with the UI hidden (used to capture the hangar preview images).
const QP = typeof window !== 'undefined' ? new URLSearchParams(window.location.search) : new URLSearchParams();
const PREVIEW = QP.get('preview') === '1';

export default function App() {
  const [aircraftId, setAircraftId] = useState<AircraftId>((PREVIEW && (QP.get('plane') as AircraftId)) || 'skyhawk');
  const [customModelError, setCustomModelError] = useState<string | null>(null);
  const [sceneId, setSceneId] = useState<SceneId>((PREVIEW && (QP.get('scene') as SceneId)) || 'city');
  const [weatherId, setWeatherId] = useState<WeatherId>((PREVIEW && (QP.get('weather') as WeatherId)) || 'clear');
  const [timeOfDay, setTimeOfDay] = useState<TimeOfDay>((PREVIEW && (QP.get('time') as TimeOfDay)) || 'day');
  const [cameraView, setCameraView] = useState<CameraViewMode>((PREVIEW && (QP.get('cam') as CameraViewMode)) || 'chase');
  const [flightMode, setFlightMode] = useState<FlightMode>((PREVIEW && (QP.get('mode') as FlightMode)) || 'passenger');
  const [showOnboarding, setShowOnboarding] = useState(!PREVIEW);
  const [hasLaunchedOnce, setHasLaunchedOnce] = useState(false);
  const [mapExpanded, setMapExpanded] = useState(false);
  const [waypoints, setWaypoints] = useState<Array<{ x: number; z: number }>>([]);

  const [spawnTrigger, setSpawnTrigger] = useState<{ location: SpawnLocation; nonce: number }>({
    location: PREVIEW ? defaultSpawnForMode((QP.get('mode') as FlightMode) || 'passenger') : 'apron_gate',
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
  const [helpOpen, setHelpOpen] = useState(false);
  const [hudMinimal, setHudMinimal] = useState(() => localStorage.getItem(HUD_MIN_KEY) === '1');
  const [progress, setProgress] = useState<Progress>(() => loadProgress());
  const [tutorialActive, setTutorialActive] = useState(false);
  const [tutorialStep, setTutorialStep] = useState(0);
  const [missionResult, setMissionResult] = useState<MissionResult | null>(null);
  const awardedNonceRef = useRef(0);
  const [radio, setRadio] = useState<RadioLine[]>([]);
  const [challengeToast, setChallengeToast] = useState<string | null>(null);
  const audioRef = useRef(false);
  const telRef = useRef<FlightTelemetry>(INITIAL_TELEMETRY);
  const prevTelRef = useRef<FlightTelemetry>(INITIAL_TELEMETRY);
  const approachCalledRef = useRef(false);
  const challenge = dailyChallenge();
  const challengeDone = progress.dailyDone === todayKey();
  const progressRef = useRef(progress);
  progressRef.current = progress;

  const [telemetry, setTelemetry] = useState<FlightTelemetry>(INITIAL_TELEMETRY);
  const alarms = useMemo(() => computeAlarms(telemetry, flightMode), [telemetry, flightMode]);
  const alarmSoundRef = useRef<AlarmSound | null>(null);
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

  const handleVirtualControl = useCallback((pitch: number, roll: number, yaw: number) => {
    virtualControlRef.current = { pitch, roll, yaw };
  }, []);

  const updateProgress = useCallback((fn: (p: Progress) => Progress) => {
    const prev = progressRef.current;
    const next = applyGrade(fn(prev));
    progressRef.current = next;
    saveProgress(next);
    setProgress(next);
    const before = pilotGrade(prev.stats);
    const after = pilotGrade(next.stats);
    if (after > before) {
      const g = gradeInfo(after);
      setChallengeToast(`Pilot grade ${after}: ${g.name} — ${AIRCRAFT_BY_ID[g.aircraft].name} unlocked!`);
    }
  }, []);

  const bumpStats = useCallback(
    (delta: Partial<Record<keyof Progress['stats'], number>>) => {
      updateProgress((p) => {
        const stats = { ...p.stats };
        (Object.keys(delta) as Array<keyof Progress['stats']>).forEach((k) => {
          stats[k] += delta[k] ?? 0;
        });
        return { ...p, stats };
      });
    },
    [updateProgress],
  );

  const award = useCallback(
    (amount: number) => {
      if (amount <= 0) return;
      updateProgress((p) => ({ ...p, xp: p.xp + amount, credits: p.credits + amount }));
    },
    [updateProgress],
  );

  const say = useCallback((line: RadioLine) => {
    setRadio([line]);
    speak(line, audioRef.current);
  }, []);

  const completeChallenge = useCallback(
    (kindMatches: boolean) => {
      const key = todayKey();
      if (!kindMatches || progressRef.current.dailyDone === key) return;
      const c = dailyChallenge(key);
      updateProgress((p) => ({
        ...p,
        xp: p.xp + c.reward,
        credits: p.credits + c.reward,
        dailyDone: key,
      }));
      setChallengeToast(`Daily challenge complete: ${c.title} (+${c.reward})`);
    },
    [updateProgress],
  );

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

  // Dogfights need a fighter: swap non-jets to the Cyber Phantom
  useEffect(() => {
    if (flightMode === 'dogfight' && aircraftId !== 'falcon' && aircraftId !== 'cyberjet') {
      setAircraftId(progress.unlocked.includes('cyberjet') ? 'cyberjet' : 'falcon'); // falcon is the mission loaner
    }
    // Leaving dogfight with a loaner you haven't earned: fall back to your best unlocked aircraft
    if (!PREVIEW && flightMode !== 'dogfight' && !progress.unlocked.includes(aircraftId)) {
      setAircraftId(progress.unlocked[progress.unlocked.length - 1] ?? 'skyhawk');
    }
  }, [flightMode, aircraftId, progress.unlocked]);

  const handleLaunchFromBriefing = useCallback(() => {
    setShowOnboarding(false);
    setHasLaunchedOnce(true);
    handleRespawn(defaultSpawnForMode(flightMode));
  }, [flightMode, handleRespawn]);

  const handleQuickFly = useCallback(() => {
    if (!progress.tutorialDone) {
      // First-timers: friendly defaults, runway start, guided first flight.
      setFlightMode('cruise');
      setAircraftId('skyhawk');
      setSceneId('city');
      setWeatherId('clear');
      setTimeOfDay('day');
      setCameraView('chase');
      setTutorialStep(0);
      setTutorialActive(true);
      setShowOnboarding(false);
      setHasLaunchedOnce(true);
      handleRespawn('runway');
      return;
    }
    handleLaunchFromBriefing();
  }, [progress.tutorialDone, handleRespawn, handleLaunchFromBriefing]);

  const handleFinishTutorial = useCallback(() => {
    setTutorialActive(false);
    updateProgress((p) => ({ ...p, tutorialDone: true }));
  }, [updateProgress]);

  const handleSelectAircraft = useCallback(
    (id: AircraftId) => {
      const loaner = flightMode === 'dogfight' && id === 'falcon';
      if (!progress.unlocked.includes(id) && !loaner) return;
      setAircraftId(id);
    },
    [progress.unlocked, flightMode],
  );

  const handleToggleMap = useCallback(() => {
    setMapExpanded((prev) => !prev);
  }, []);

  const handleTouchdown = useCallback((evalResult: LandingEvaluation) => {
    award(landingReward(evalResult));
    if (evalResult.onRunway) {
      bumpStats({ landings: 1, smooth: evalResult.grade === 'Butter' || evalResult.grade === 'Smooth' ? 1 : 0 });
    }
    completeChallenge(landingMeetsChallenge(dailyChallenge(), evalResult, telRef.current.engineFailed));
    if (evalResult.onRunway) {
      const lines: Record<LandingEvaluation['grade'], string> = {
        Butter: 'Beautiful touchdown. Welcome back.',
        Smooth: 'Nice landing. Vacate when able.',
        Firm: 'Firm touchdown, but you are down safe.',
        Hard: 'That was a hard one. Maintenance will take a look.',
        Bounce: 'Bounced landing. Please check your aircraft.',
      };
      say({ from: 'ATC', text: lines[evalResult.grade] });
    }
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
  }, [award, bumpStats, completeChallenge, say]);

  // Mission completion → reward + results screen (once per spawn)
  useEffect(() => {
    if (telemetry.crashed || awardedNonceRef.current === spawnTrigger.nonce) return;
    if (flightMode === 'passenger' && telemetry.passengerPhase === 'completed') {
      awardedNonceRef.current = spawnTrigger.nonce;
      award(PASSENGER_REWARD);
      completeChallenge(dailyChallenge().kind === 'charter');
      bumpStats({ charters: 1 });
      updateProgress((p) => ({ ...p, flights: p.flights + 1 }));
      setMissionResult({
        kind: 'passenger',
        title: 'Charter complete',
        reward: PASSENGER_REWARD,
        lines: [
          { label: 'Passengers delivered', value: `${telemetry.passengersTotal}` },
          { label: 'Destination', value: SCENE_BY_ID[sceneId].destAirportName },
          { label: 'Hull integrity', value: `${Math.round(telemetry.hullHealth)}%` },
        ],
      });
    } else if (flightMode === 'dogfight' && telemetry.combat?.won) {
      awardedNonceRef.current = spawnTrigger.nonce;
      const c = telemetry.combat;
      const hull = Math.round(telemetry.hullHealth);
      const reward = c.kills * 150 + 300 + Math.round(hull * 2);
      award(reward);
      completeChallenge(dailyChallenge().kind === 'dogfight_win');
      bumpStats({ dogfights: 1, kills: c.kills });
      updateProgress((p) => ({ ...p, flights: p.flights + 1 }));
      const mins = Math.floor(c.timeSec / 60);
      const secs = Math.floor(c.timeSec % 60).toString().padStart(2, '0');
      setMissionResult({
        kind: 'dogfight',
        title: 'Skies cleared',
        reward,
        lines: [
          { label: 'Bandits downed', value: `${c.kills}` },
          { label: 'Mission time', value: `${String(mins).padStart(2, '0')}:${secs}` },
          { label: 'Hull integrity', value: `${hull}%` },
        ],
      });
    } else if (flightMode === 'race' && telemetry.raceFinished) {
      awardedNonceRef.current = spawnTrigger.nonce;
      const rank = telemetry.raceFinishRank ?? telemetry.raceRank;
      const reward = raceReward(rank);
      award(reward);
      completeChallenge(dailyChallenge().kind === 'race_podium' && rank <= 2);
      bumpStats({ races: 1, podiums: rank <= 3 ? 1 : 0 });
      updateProgress((p) => ({ ...p, flights: p.flights + 1 }));
      const mins = Math.floor(telemetry.raceTimeSec / 60);
      const secs = (telemetry.raceTimeSec % 60).toFixed(1).padStart(4, '0');
      setMissionResult({
        kind: 'race',
        title: `Finished ${rank}${['st', 'nd', 'rd'][rank - 1] ?? 'th'}`,
        reward,
        lines: [
          { label: 'Gates cleared', value: `${telemetry.totalWaypoints}` },
          { label: 'Race time', value: `${String(mins).padStart(2, '0')}:${secs}` },
        ],
      });
    }
  }, [telemetry, flightMode, spawnTrigger.nonce, sceneId, award, bumpStats, updateProgress, completeChallenge]);

  useEffect(() => {
    setMissionResult(null);
  }, [spawnTrigger.nonce]);

  // Cockpit alarm tones follow the highest-priority active alarm
  useEffect(() => {
    if (!alarmSoundRef.current) alarmSoundRef.current = new AlarmSound();
    const live = audioEnabled && !showOnboarding && !paused;
    alarmSoundRef.current.set(alarms.find((a) => a.tone)?.tone ?? null, live);
  }, [alarms, audioEnabled, showOnboarding, paused]);
  useEffect(() => () => alarmSoundRef.current?.dispose(), []);

  useEffect(() => {
    localStorage.setItem(HUD_MIN_KEY, hudMinimal ? '1' : '0');
  }, [hudMinimal]);

  useEffect(() => {
    audioRef.current = audioEnabled;
    if (!audioEnabled) stopSpeech();
  }, [audioEnabled]);

  useEffect(() => {
    if (paused) stopSpeech();
  }, [paused]);

  // Radio captions expire; challenge toast expires
  useEffect(() => {
    if (!radio.length) return;
    const id = window.setTimeout(() => setRadio([]), 6000);
    return () => window.clearTimeout(id);
  }, [radio]);
  useEffect(() => {
    if (!challengeToast) return;
    const id = window.setTimeout(() => setChallengeToast(null), 6000);
    return () => window.clearTimeout(id);
  }, [challengeToast]);

  // ATC / pilot callouts from telemetry transitions
  useEffect(() => {
    const prev = prevTelRef.current;
    const t = telemetry;
    telRef.current = t;
    prevTelRef.current = t;
    if (showOnboarding || paused) return;

    if (!prev.engineFailed && t.engineFailed) {
      say({ from: 'PILOT', text: 'Mayday, mayday, mayday. Engine failure. Returning to the field.' });
      window.setTimeout(() => say({ from: 'ATC', text: 'Roger mayday. Runway is yours. Emergency services standing by.' }), 3500);
    } else if (prev.fuelPct >= 15 && t.fuelPct < 15 && !t.onGround) {
      say({ from: 'PILOT', text: 'Low fuel. Request priority handling.' });
    } else if (prev.fuelPct > 0 && t.fuelPct <= 0 && !t.onGround) {
      say({ from: 'PILOT', text: 'Flameout. We are out of fuel.' });
    } else if (flightMode === 'dogfight' && t.combat && prev.combat && t.combat.kills > prev.combat.kills) {
      say({ from: 'PILOT', text: ['Splash one!', 'Bandit down!', 'Good kill, good kill.'][t.combat.kills % 3] });
    } else if (flightMode === 'dogfight' && t.combat && prev.combat && t.combat.wave > prev.combat.wave && !t.combat.won) {
      say({ from: 'ATC', text: 'More bandits inbound. Weapons free.' });
    } else if (!prev.crashed && t.crashed) {
      say({ from: 'ATC', text: 'Aircraft down. All emergency crews respond.' });
    } else if (prev.onGround && !t.onGround && !t.crashed && flightMode !== 'race' && flightMode !== 'dogfight') {
      say({ from: 'ATC', text: 'Positive rate. Contact departure, good day.' });
    } else if (flightMode === 'passenger' && prev.passengerPhase === 'boarding' && t.passengerPhase === 'enroute') {
      say({ from: 'ATC', text: 'Passengers aboard. Cleared for takeoff, runway three six.' });
    } else if (
      !t.onGround &&
      !t.crashed &&
      t.runwayDistNm < 3.5 &&
      t.aglFt < 1800 &&
      t.verticalSpeedFpm < 0 &&
      !approachCalledRef.current &&
      flightMode !== 'race' &&
      flightMode !== 'dogfight'
    ) {
      approachCalledRef.current = true; // (dogfight excluded in condition)
      say({ from: 'ATC', text: 'Cleared to land, runway three six. Wind check on the field.' });
    }
    if (t.onGround || t.runwayDistNm > 6) approachCalledRef.current = false;
  }, [telemetry, showOnboarding, paused, flightMode, say]);

  // Global shortcuts: P pause, H/? help, Esc closes overlays
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
      const t = e.target;
      if (t instanceof HTMLInputElement || t instanceof HTMLTextAreaElement) return;
      if (e.code === 'KeyP') setPaused((p) => !p);
      else if (e.code === 'KeyH' || e.key === '?') setHelpOpen((o) => !o);
      else if (e.code === 'KeyU') setHudMinimal((m) => !m);
      else if (e.code === 'Escape') setHelpOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  useEffect(() => {
    return () => {
      if (bannerTimeoutRef.current) window.clearTimeout(bannerTimeoutRef.current);
    };
  }, []);

  const aircraft = AIRCRAFT_BY_ID[aircraftId];
  const scene = SCENE_BY_ID[sceneId];
  const weather = WEATHER_BY_ID[weatherId];
  const rotateKts = Math.round(aircraft.stallSpeedMs * 1.94384 * 1.15);

  return (
    <main className="relative h-screen w-screen overflow-hidden bg-slate-950">
      <FlightViewport
        aircraftId={aircraftId}
        customAircraft={null}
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
            hudMinimal={hudMinimal}
            showTouchYoke={showTouchYoke}
            onVirtualControl={handleVirtualControl}
            onRespawn={handleRespawn}
            onOpenBriefing={() => setShowOnboarding(true)}
            recentLandingBanner={recentLandingBanner}
          />

          <AlarmPanel alarms={alarms} telemetry={telemetry} />

          <FlightMap
            telemetry={telemetry}
            scene={scene}
            flightMode={flightMode}
            waypoints={waypoints}
            expanded={mapExpanded}
            onToggleExpand={handleToggleMap}
          />

          {paused && !missionResult && (
            <div className="game-panel pointer-events-none absolute top-1/3 left-1/2 z-20 -translate-x-1/2 border border-amber-400/60 bg-slate-950/90 px-8 py-3 text-center">
              <div className="font-display text-xl font-extrabold tracking-[0.3em] text-amber-300">PAUSED</div>
              <div className="mt-1 font-mono-hud text-[11px] text-slate-400">P to resume · H for controls</div>
            </div>
          )}

          {tutorialActive && (
            <TutorialCoach
              telemetry={telemetry}
              rotateKts={rotateKts}
              step={tutorialStep}
              onAdvance={() => setTutorialStep((n) => n + 1)}
              onDismiss={handleFinishTutorial}
            />
          )}

          {missionResult && (
            <MissionResultModal
              result={missionResult}
              xp={progress.xp}
              credits={progress.credits}
              onFlyAgain={() => handleRespawn(defaultSpawnForMode(flightMode))}
              onHangar={() => setShowOnboarding(true)}
              onKeepFlying={() => setMissionResult(null)}
            />
          )}

          <button
            type="button"
            onClick={(e) => {
              e.currentTarget.blur();
              setHelpOpen(true);
            }}
            aria-label="Show controls"
            className="game-btn pointer-events-auto absolute bottom-3.5 right-3.5 z-10 border border-cyan-400/30 bg-slate-950/85 px-2.5 py-1 font-mono-hud text-[11px] font-bold text-cyan-300 hover:bg-slate-800"
          >
            ? CONTROLS
          </button>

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
            unlocked={progress.unlocked}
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

      {!showOnboarding && radio.length > 0 && (
        <div className="game-panel pointer-events-none absolute bottom-48 left-1/2 z-20 -translate-x-1/2 border border-cyan-400/40 bg-slate-950/90 px-4 py-1.5 text-sm">
          <span className={`mr-2 font-display text-[10px] font-bold tracking-widest ${radio[0].from === 'ATC' ? 'text-cyan-300' : 'text-amber-300'}`}>
            {radio[0].from === 'ATC' ? 'TOWER' : 'PILOT'}
          </span>
          <span className="text-slate-100">{radio[0].text}</span>
        </div>
      )}

      {!showOnboarding && challengeToast && (
        <div className="game-panel pointer-events-none absolute top-20 left-1/2 z-30 -translate-x-1/2 border border-amber-400/70 bg-slate-950/95 px-5 py-2 font-display text-xs font-bold tracking-wider text-amber-200 uppercase shadow-[0_0_30px_rgba(245,158,11,0.3)]">
          {challengeToast}
        </div>
      )}

      {helpOpen && <HelpOverlay onClose={() => setHelpOpen(false)} />}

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
          onLaunchFlight={handleLaunchFromBriefing}
          canResume={hasLaunchedOnce}
          onResume={() => setShowOnboarding(false)}
          onQuickFly={handleQuickFly}
          progress={progress}
          hudMinimal={hudMinimal}
          onToggleHudMinimal={() => setHudMinimal((m) => !m)}
          challenge={challenge}
          challengeDone={challengeDone}
        />
      )}
    </main>
  );
}
