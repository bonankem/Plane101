import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { RGBELoader } from 'three/examples/jsm/loaders/RGBELoader.js';
import { AIRCRAFT_BY_ID } from '../data/aircraft';
import { SCENE_BY_ID } from '../data/scenes';
import { WEATHER_BY_ID } from '../data/weather';
import {
  AircraftId,
  CameraViewMode,
  CustomAircraftMeta,
  FlightControlInput,
  FlightMode,
  FlightTelemetry,
  LandingEvaluation,
  SceneId,
  SpawnLocation,
  TimeOfDay,
  WeatherId,
} from '../types/flight';
import { buildAircraftModel, BuiltAircraftRig } from '../sim/aircraftModels';
import { createAiTrafficSystem } from '../sim/aiTraffic';
import { applyModelRegistry } from '../sim/modelRegistry';
import { createDestructionSystem, CrashKind } from '../sim/destruction';
import { createCombatSystem } from '../sim/combat';
import { FlightAudioEngine } from '../sim/audio';
import { disposeObject3D, loadCustomGlbModel } from '../sim/customGlbLoader';
import {
  createInitialFlightState,
  FlightPhysicsState,
  stepFlightPhysics,
} from '../sim/physics';
import {
  createCloudSpriteTexture,
  createCockpitDisplayTexture,
  createContactShadowTexture,
  createRunwayTexture,
  createSkyscraperTextures,
  createTerrainDetailTexture,
} from '../sim/textures';
import { createWeatherSystem } from '../sim/weatherEffects';
import { buildFlightWorld, DEST_AIRPORT_POS, getTerrainHeight, getWaterLevel } from '../sim/world';

interface FlightViewportProps {
  aircraftId: AircraftId;
  customAircraft: CustomAircraftMeta | null;
  weatherId: WeatherId;
  sceneId: SceneId;
  timeOfDay: TimeOfDay;
  cameraView: CameraViewMode;
  flightMode: FlightMode;
  spawnTrigger: { location: SpawnLocation; nonce: number };
  throttle: number;
  onThrottleChange: (val: number) => void;
  gearDown: boolean;
  flapsIndex: number;
  brakes: boolean;
  invertPitch: boolean;
  audioEnabled: boolean;
  paused: boolean;
  onToggleGear: () => void;
  onCycleFlaps: () => void;
  onToggleBrakes: () => void;
  onCycleCamera: (view?: CameraViewMode) => void;
  onToggleMap: () => void;
  onWaypointsReady: (pts: Array<{ x: number; z: number }>) => void;
  onTelemetryUpdate: (t: FlightTelemetry) => void;
  onTouchdown: (evalResult: LandingEvaluation) => void;
  onCustomModelError?: (err: string | null) => void;
  onVirtualControlRef?: React.MutableRefObject<{ pitch: number; roll: number; yaw: number }>;
}

// Pre-allocated math helpers outside render loop (zero GC)
const _camTargetPos = new THREE.Vector3();
const _camLookTarget = new THREE.Vector3();
const _camUpVec = new THREE.Vector3();
const _worldForward = new THREE.Vector3();
const _worldRight = new THREE.Vector3();
const _worldUp = new THREE.Vector3();
const _orbitOffset = new THREE.Vector3();
const _cockpitLocalEye = new THREE.Vector3();
const _cockpitLocalLook = new THREE.Vector3();

export const FlightViewport: React.FC<FlightViewportProps> = ({
  aircraftId,
  customAircraft,
  weatherId,
  sceneId,
  timeOfDay,
  cameraView,
  flightMode,
  spawnTrigger,
  throttle,
  onThrottleChange,
  gearDown,
  flapsIndex,
  brakes,
  invertPitch,
  audioEnabled,
  paused,
  onToggleGear,
  onCycleFlaps,
  onToggleBrakes,
  onCycleCamera,
  onToggleMap,
  onWaypointsReady,
  onTelemetryUpdate,
  onTouchdown,
  onCustomModelError,
  onVirtualControlRef,
}) => {
  const mountRef = useRef<HTMLDivElement>(null);
  const [webglError, setWebglError] = useState<string | null>(null);

  const propsRef = useRef({
    aircraftId,
    weatherId,
    sceneId,
    timeOfDay,
    cameraView,
    flightMode,
    throttle,
    gearDown,
    flapsIndex,
    brakes,
    invertPitch,
    audioEnabled,
    paused,
    onThrottleChange,
    onToggleGear,
    onCycleFlaps,
    onToggleBrakes,
    onCycleCamera,
    onToggleMap,
    onWaypointsReady,
    onTelemetryUpdate,
    onTouchdown,
  });
  propsRef.current = {
    aircraftId,
    weatherId,
    sceneId,
    timeOfDay,
    cameraView,
    flightMode,
    throttle,
    gearDown,
    flapsIndex,
    brakes,
    invertPitch,
    audioEnabled,
    paused,
    onThrottleChange,
    onToggleGear,
    onCycleFlaps,
    onToggleBrakes,
    onCycleCamera,
    onToggleMap,
    onWaypointsReady,
    onTelemetryUpdate,
    onTouchdown,
  };

  const simRef = useRef<{
    physics: FlightPhysicsState;
    rigs: Partial<Record<AircraftId, BuiltAircraftRig>>;
    activeAircraftId: AircraftId;
    audio: FlightAudioEngine;
    resetRace: (spec: (typeof AIRCRAFT_BY_ID)[AircraftId]) => void;
    smoothCameraPos: THREE.Vector3;
    smoothCameraLook: THREE.Vector3;
    smoothCameraUp: THREE.Vector3;
    orbitAzimuth: number;
    orbitElevation: number;
    orbitDistance: number;
    isDraggingOrbit: boolean;
    isDraggingStick: boolean;
    isDraggingHeadLook: boolean;
    cockpitHeadYaw: number;
    cockpitHeadPitch: number;
    stickAnchor: { x: number; y: number };
    stickInput: { pitch: number; roll: number };
    lastPointer: { x: number; y: number };
    keys: Set<string>;
    throttle: number;
    nightFactor: number;
    impactShake: number;
    customLoadedGroup: THREE.Group | null;
    customLoadedUrl: string | null;
    smoothInput: FlightControlInput;
    prevNonce: number;
    resetCrashFx: () => void;
  } | null>(null);

  useEffect(() => {
    const sim = simRef.current;
    if (!sim) return;

    const spec = AIRCRAFT_BY_ID[aircraftId];
    const shouldRespawn = spawnTrigger.nonce !== sim.prevNonce;
    const switchedPlane = aircraftId !== sim.activeAircraftId;

    if (switchedPlane) {
      const oldRig = sim.rigs[sim.activeAircraftId];
      if (oldRig) oldRig.root.visible = false;
      const newRig = sim.rigs[aircraftId];
      if (newRig) newRig.root.visible = true;
      sim.activeAircraftId = aircraftId;
    }

    if (shouldRespawn) {
      sim.prevNonce = spawnTrigger.nonce;
      sim.physics = createInitialFlightState(spec, spawnTrigger.location);
      sim.resetRace(spec);
      sim.resetCrashFx();
      const respawnRig = sim.rigs[aircraftId];
      if (respawnRig) respawnRig.root.visible = true;
      sim.smoothCameraPos.copy(sim.physics.position).add(new THREE.Vector3(0, 6, 18));
      sim.smoothCameraLook.copy(sim.physics.position);
      sim.smoothCameraUp.set(0, 1, 0);
    } else if (switchedPlane) {
      if (sim.physics.onGround) {
        sim.physics = createInitialFlightState(spec, spawnTrigger.location === 'apron_gate' ? 'apron_gate' : 'runway');
      }
    }
  }, [aircraftId, spawnTrigger]);

  useEffect(() => {
    if (simRef.current) {
      simRef.current.throttle = throttle;
    }
  }, [throttle]);

  useEffect(() => {
    simRef.current?.audio.setEnabled(audioEnabled);
  }, [audioEnabled]);

  useEffect(() => {
    const sim = simRef.current;
    const customRig = sim?.rigs.custom;
    if (!sim || !customRig || !customRig.customExteriorHolder) return;

    const targetUrl = customAircraft?.objectUrl ?? null;
    const yawRad = THREE.MathUtils.degToRad(customAircraft?.yawOffsetDeg ?? 0);

    if (sim.customLoadedUrl === targetUrl) {
      if (sim.customLoadedGroup) {
        sim.customLoadedGroup.rotation.y = yawRad;
      }
      return;
    }

    let cancelled = false;

    const cleanupCurrent = () => {
      if (sim.customLoadedGroup && customRig.customExteriorHolder) {
        customRig.customExteriorHolder.remove(sim.customLoadedGroup);
        disposeObject3D(sim.customLoadedGroup);
        sim.customLoadedGroup = null;
      }
    };

    if (!targetUrl) {
      cleanupCurrent();
      sim.customLoadedUrl = null;
      if (customRig.customFallbackGroup) customRig.customFallbackGroup.visible = true;
      customRig.gearGroup.visible = true;
      onCustomModelError?.(null);
      return;
    }

    loadCustomGlbModel(targetUrl)
      .then((group) => {
        if (cancelled) {
          disposeObject3D(group);
          return;
        }
        cleanupCurrent();
        group.rotation.y = yawRad;
        customRig.customExteriorHolder?.add(group);
        if (customRig.customFallbackGroup) customRig.customFallbackGroup.visible = false;
        sim.customLoadedGroup = group;
        sim.customLoadedUrl = targetUrl;
        onCustomModelError?.(null);
      })
      .catch((err) => {
        if (cancelled) return;
        onCustomModelError?.(
          err instanceof Error ? err.message : 'Unable to parse 3D model. Ensure it is a valid .glb or .gltf file.',
        );
      });

    return () => {
      cancelled = true;
    };
  }, [customAircraft?.objectUrl, customAircraft?.yawOffsetDeg, onCustomModelError]);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const isSoftwareGl = (() => {
      const testCanvas = document.createElement('canvas');
      const gl = testCanvas.getContext('webgl2');
      if (!gl) return true;
      const ext = gl.getExtension('WEBGL_debug_renderer_info');
      const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
      const gpu = String(gl.getParameter(param));
      gl.getExtension('WEBGL_lose_context')?.loseContext();
      return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
    })();

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: !isSoftwareGl,
        powerPreference: 'high-performance',
      });
    } catch {
      setWebglError('WebGL rendering context could not be initialized on this device.');
      return;
    }

    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.08;
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    renderer.setSize(container.clientWidth, container.clientHeight);
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    container.appendChild(renderer.domElement);

    const onContextLost = (e: Event) => {
      e.preventDefault();
      setWebglError('WebGL context lost. Attempting recovery...');
    };
    const onContextRestored = () => {
      setWebglError(null);
    };
    renderer.domElement.addEventListener('webglcontextlost', onContextLost);
    renderer.domElement.addEventListener('webglcontextrestored', onContextRestored);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#bfdbfe');
    scene.fog = new THREE.FogExp2('#bfdbfe', 0.00014);

    const pmremGenerator = new THREE.PMREMGenerator(renderer);
    let envTex = pmremGenerator.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environment = envTex;
    let envBase = 0.32; // RoomEnvironment is very bright; keep reflections subtle
    scene.environmentIntensity = envBase;
    // Upgrade to a real CC0 sky HDRI (Poly Haven) for natural reflections; fallback stays if it can't load
    new RGBELoader().load(
      '/env/sky_1k.hdr',
      (hdr) => {
        if (disposedEarly) {
          hdr.dispose();
          pmremGenerator.dispose();
          return;
        }
        hdr.mapping = THREE.EquirectangularReflectionMapping;
        const skyEnv = pmremGenerator.fromEquirectangular(hdr).texture;
        hdr.dispose();
        pmremGenerator.dispose();
        envTex.dispose();
        envTex = skyEnv;
        scene.environment = skyEnv;
        envBase = 0.7;
      },
      undefined,
      () => pmremGenerator.dispose(),
    );

    const camera = new THREE.PerspectiveCamera(
      64,
      container.clientWidth / Math.max(1, container.clientHeight),
      0.18,
      16000,
    );

    const hemiLight = new THREE.HemisphereLight('#93c5fd', '#475569', 0.85);
    scene.add(hemiLight);

    const sunLight = new THREE.DirectionalLight('#fff5e4', 2.3);
    sunLight.position.set(400, 600, 300);
    sunLight.castShadow = !isSoftwareGl;
    sunLight.shadow.mapSize.set(2048, 2048);
    sunLight.shadow.camera.near = 10;
    sunLight.shadow.camera.far = 1800;
    const d = 160;
    sunLight.shadow.camera.left = -d;
    sunLight.shadow.camera.right = d;
    sunLight.shadow.camera.top = d;
    sunLight.shadow.camera.bottom = -d;
    sunLight.shadow.bias = -0.0005;
    sunLight.shadow.normalBias = 0.02;
    scene.add(sunLight);
    scene.add(sunLight.target);

    const maxAniso = renderer.capabilities.getMaxAnisotropy();
    const runwayTex = createRunwayTexture(maxAniso);
    const skyscraperTex = createSkyscraperTextures(maxAniso);
    const terrainDetailTex = createTerrainDetailTexture(maxAniso);
    const cloudSpriteTex = createCloudSpriteTexture();
    const contactShadowTex = createContactShadowTexture();
    const cockpitDisplay = createCockpitDisplayTexture(maxAniso);

    const world = buildFlightWorld(runwayTex, skyscraperTex, terrainDetailTex);
    scene.add(world.group);
    propsRef.current.onWaypointsReady(world.waypointPositions.map((p) => ({ x: p.x, z: p.z })));

    const weatherSystem = createWeatherSystem(scene, cloudSpriteTex);
    const aiTraffic = createAiTrafficSystem(scene);
    const destruction = createDestructionSystem(scene, (x, z) =>
      getTerrainHeight(x, z, propsRef.current.sceneId),
    );
    const airFx = createDestructionSystem(scene, (x, z) => getTerrainHeight(x, z, propsRef.current.sceneId));
    const combat = createCombatSystem(scene, airFx);
    let prevMissileKey = false;
    let prevFlareKey = false;
    let lastHitSound = 0;
    let crashClock = 0; // real seconds since the fatal impact
    let fxTime = 0; // slow-motion-scaled seconds since the fatal impact
    let pendingDemolish: { idx: number; at: number; box: { minX: number; maxX: number; minY: number; maxY: number; minZ: number; maxZ: number } } | null = null;
    let crashOrbit = 0;
    // Simple autopilot: holds heading + altitude, wings level. Any manual stick input disengages it.
    const ap = { on: false, hdg: 0, alt: 0 };
    let lastTel: FlightTelemetry | null = null;
    const toggleAutopilot = () => {
      if (ap.on) {
        ap.on = false;
      } else if (lastTel && !lastTel.onGround && !lastTel.crashed && lastTel.aglFt > 150) {
        ap.on = true;
        ap.hdg = lastTel.headingDeg;
        ap.alt = lastTel.altitudeFt;
      }
    };
    let orbitOffset = 0;
    let orbitOffsetTarget = 0;
    let orbitCheckT = 0;
    // Does the segment a→b pass through any solid structure? (slab test, stops just short of b)
    const segmentBlocked = (ax: number, ay: number, az: number, bx: number, by: number, bz: number, sceneKey: string) => {
      const k = 0.93;
      const ex = ax + (bx - ax) * k;
      const ey = ay + (by - ay) * k;
      const ez = az + (bz - az) * k;
      const dx = ex - ax;
      const dy = ey - ay;
      const dz = ez - az;
      for (const c of world.colliders) {
        if (c.sceneId !== 'shared' && c.sceneId !== sceneKey) continue;
        let t0 = 0;
        let t1 = 1;
        const axes: Array<[number, number, number, number]> = [
          [ax, dx, c.minX, c.maxX],
          [ay, dy, c.minY, c.maxY],
          [az, dz, c.minZ, c.maxZ],
        ];
        let hit = true;
        for (const [o, d, lo, hi] of axes) {
          if (Math.abs(d) < 1e-6) {
            if (o < lo || o > hi) {
              hit = false;
              break;
            }
          } else {
            let ta = (lo - o) / d;
            let tb = (hi - o) / d;
            if (ta > tb) [ta, tb] = [tb, ta];
            t0 = Math.max(t0, ta);
            t1 = Math.min(t1, tb);
            if (t0 > t1) {
              hit = false;
              break;
            }
          }
        }
        if (hit) return true;
      }
      return false;
    };
    const _focusTarget = new THREE.Vector3();

    const rigs: Partial<Record<AircraftId, BuiltAircraftRig>> = {};
    (['skyhawk', 'baron', 'falcon', 'airliner', 'cyberjet', 'custom'] as AircraftId[]).forEach((id) => {
      const spec = AIRCRAFT_BY_ID[id];
      const rig = buildAircraftModel(
        spec,
        cockpitDisplay.pfdTexture,
        cockpitDisplay.navTexture,
        contactShadowTex,
      );
      rig.root.visible = id === propsRef.current.aircraftId;
      scene.add(rig.root);
      rigs[id] = rig;
    });

    if (!isSoftwareGl) {
      renderer.compile(scene, camera);
    }

    // Post-processing: MSAA HDR target + subtle bloom (sun glare, runway/strobe lights) + tone mapping
    let composer: EffectComposer | null = null;
    let bloomPass: UnrealBloomPass | null = null;
    if (!isSoftwareGl) {
      const target = new THREE.WebGLRenderTarget(container.clientWidth, container.clientHeight, {
        type: THREE.HalfFloatType,
        samples: 4,
      });
      composer = new EffectComposer(renderer, target);
      composer.addPass(new RenderPass(scene, camera));
      bloomPass = new UnrealBloomPass(
        new THREE.Vector2(container.clientWidth, container.clientHeight),
        0.15,
        0.5,
        1.7,
      );
      composer.addPass(bloomPass);
      composer.addPass(new OutputPass());
    }

    let disposedEarly = false;
    applyModelRegistry(rigs, () => disposedEarly || disposed).catch(() => undefined);

    const initialSpec = AIRCRAFT_BY_ID[propsRef.current.aircraftId];
    const initialPhysics = createInitialFlightState(initialSpec, spawnTrigger.location);
    aiTraffic.resetRace(initialSpec);
    const audio = new FlightAudioEngine();

    simRef.current = {
      physics: initialPhysics,
      rigs,
      activeAircraftId: propsRef.current.aircraftId,
      audio,
      resetRace: aiTraffic.resetRace,
      smoothCameraPos: initialPhysics.position.clone().add(new THREE.Vector3(0, 5, 16)),
      smoothCameraLook: initialPhysics.position.clone(),
      smoothCameraUp: new THREE.Vector3(0, 1, 0),
      orbitAzimuth: 0.55,
      orbitElevation: 0.28,
      orbitDistance: initialSpec.chaseDistance * 1.15,
      isDraggingOrbit: false,
      isDraggingStick: false,
      isDraggingHeadLook: false,
      cockpitHeadYaw: 0,
      cockpitHeadPitch: 0,
      stickAnchor: { x: 0, y: 0 },
      stickInput: { pitch: 0, roll: 0 },
      lastPointer: { x: 0, y: 0 },
      keys: new Set<string>(),
      throttle: propsRef.current.throttle,
      nightFactor: 0,
      impactShake: 0,
      customLoadedGroup: null,
      customLoadedUrl: null,
      smoothInput: {
        pitch: 0,
        roll: 0,
        yaw: 0,
        throttle: propsRef.current.throttle,
        gearDown: propsRef.current.gearDown,
        flapsIndex: propsRef.current.flapsIndex,
        brakes: propsRef.current.brakes,
      },
      prevNonce: spawnTrigger.nonce,
      resetCrashFx: () => {
        destruction.reset();
        world.restoreAll();
        pendingDemolish = null;
        crashClock = 0;
        fxTime = 0;
        combat.reset();
        airFx.reset();
      },
    };

    if (import.meta.env.DEV) {
      // Dev-only test hook: aim the plane at a skyscraper / the ground at speed
      (window as unknown as Record<string, unknown>).__aero = {
        dbg: () => ({ crashClock, fxTime, pending: pendingDemolish ? pendingDemolish.idx : null, crashed: simRef.current?.physics.crashed, active: destruction.isActive() }),
        tel: () => lastTel && { roll: lastTel.rollDeg, pitch: lastTel.pitchDeg, hdg: lastTel.headingDeg, alt: lastTel.altitudeFt, vs: lastTel.verticalSpeedFpm, ap: lastTel.autopilotOn, fuel: lastTel.fuelPct, spd: lastTel.airspeedKts, combat: lastTel.combat && { w: lastTel.combat.wave, e: lastTel.combat.enemiesLeft, k: lastTel.combat.kills, hp: lastTel.hullHealth, lock: lastTel.combat.lock, won: lastTel.combat.won }, crashed: lastTel.crashed, why: simRef.current?.physics.crashReason, onG: lastTel.onGround, agl: lastTel.aglFt, pit: lastTel.pitchDeg },
        land: (alt = 45, z = 1500) => {
          const sim = simRef.current;
          if (!sim) return;
          const v = AIRCRAFT_BY_ID[propsRef.current.aircraftId].stallSpeedMs * 1.42;
          sim.physics.onGround = false;
          sim.physics.position.set(0, alt, z);
          sim.physics.velocity.set(0, -v * 0.05, -v);
          sim.physics.quaternion.identity();
          sim.throttle = 0.4;
        },
        cruise: (alt = 500, z = 400, x = 0) => {
          const sim = simRef.current;
          if (!sim) return;
          sim.physics.onGround = false;
          sim.physics.position.set(x, alt, z);
          sim.physics.velocity.set(0, 0, -60);
          sim.physics.quaternion.setFromEuler(new THREE.Euler(0.12, 0.3, -0.5, 'YXZ'));
          sim.throttle = 0.7;
        },
        info: () => {
          return world.colliders
            .filter((k) => k.destructible && k.maxY < (k.origMaxY ?? k.maxY))
            .map((k) => ({ label: k.label, height: (k.origMaxY ?? 0) - k.minY, nowHeight: k.maxY - k.minY, destroyed: !!k.destroyed }));
        },
        ram: (target: 'building' | 'ground' | 'water' = 'building') => {
          const sim = simRef.current;
          if (!sim) return;
          sim.physics.onGround = false;
          sim.physics.quaternion.identity();
          if (target === 'building') {
            const c = world.colliders.find((k) => k.label === 'Downtown Skyscraper' && k.sceneId === 'city');
            if (!c) return;
            sim.physics.position.set((c.minX + c.maxX) / 2, c.minY + (c.maxY - c.minY) * 0.6, c.maxZ + 140);
            sim.physics.velocity.set(0, 0, -75);
          } else if (target === 'ground') {
            sim.physics.position.set(900, 45, 1400);
            sim.physics.velocity.set(0, -40, -60);
            sim.physics.quaternion.setFromEuler(new THREE.Euler(-0.5, 0, 0));
          } else {
            sim.physics.position.set(-1200, 40, -300);
            sim.physics.velocity.set(0, -35, -55);
            sim.physics.quaternion.setFromEuler(new THREE.Euler(-0.5, 0, 0));
          }
        },
      };
    }

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLTextAreaElement || (e.target instanceof HTMLInputElement && e.target.type === 'text')) {
        return;
      }
      const code = e.code;
      if (
        code === 'ArrowUp' ||
        code === 'ArrowDown' ||
        code === 'ArrowLeft' ||
        code === 'ArrowRight' ||
        code === 'Space' ||
        code === 'PageUp' ||
        code === 'PageDown'
      ) {
        e.preventDefault();
      }
      simRef.current?.keys.add(code);

      if (code === 'Space' && !e.repeat && simRef.current) {
        const nextThr = simRef.current.throttle < 0.85 ? 1.0 : 0.65;
        simRef.current.throttle = nextThr;
        propsRef.current.onThrottleChange(nextThr);
      }
      if (code === 'KeyT' && !e.repeat) toggleAutopilot();
      if (code === 'KeyG' && !e.repeat) propsRef.current.onToggleGear();
      if (code === 'KeyF' && !e.repeat) propsRef.current.onCycleFlaps();
      if (code === 'KeyB' && !e.repeat) propsRef.current.onToggleBrakes();
      if (code === 'KeyV' && !e.repeat) propsRef.current.onCycleCamera();
      if (code === 'KeyM' && !e.repeat) propsRef.current.onToggleMap();
      if (code === 'Digit1') propsRef.current.onCycleCamera('cockpit');
      if (code === 'Digit2') propsRef.current.onCycleCamera('chase');
      if (code === 'Digit3') propsRef.current.onCycleCamera('orbit');
      if (code === 'Digit4') propsRef.current.onCycleCamera('wingman');
    };

    const onKeyUp = (e: KeyboardEvent) => {
      simRef.current?.keys.delete(e.code);
    };

    const onWindowBlur = () => {
      if (!simRef.current) return;
      simRef.current.keys.clear();
      simRef.current.isDraggingOrbit = false;
      simRef.current.isDraggingStick = false;
      simRef.current.isDraggingHeadLook = false;
      simRef.current.stickInput = { pitch: 0, roll: 0 };
    };

    const onContextMenu = (e: MouseEvent) => {
      e.preventDefault();
    };

    const onPointerDown = (e: PointerEvent) => {
      window.focus();
      if (document.activeElement instanceof HTMLElement) {
        document.activeElement.blur();
      }
      const sim = simRef.current;
      if (!sim) return;
      if (propsRef.current.cameraView === 'orbit') {
        sim.isDraggingOrbit = true;
        sim.lastPointer = { x: e.clientX, y: e.clientY };
      } else if (propsRef.current.cameraView === 'cockpit' && (e.button === 2 || e.altKey)) {
        sim.isDraggingHeadLook = true;
        sim.lastPointer = { x: e.clientX, y: e.clientY };
      } else {
        sim.isDraggingStick = true;
        sim.stickAnchor = { x: e.clientX, y: e.clientY };
        sim.stickInput = { pitch: 0, roll: 0 };
      }
    };

    const onPointerMove = (e: PointerEvent) => {
      const sim = simRef.current;
      if (!sim) return;
      if (sim.isDraggingOrbit) {
        const dx = e.clientX - sim.lastPointer.x;
        const dy = e.clientY - sim.lastPointer.y;
        sim.lastPointer = { x: e.clientX, y: e.clientY };
        sim.orbitAzimuth -= dx * 0.0065;
        sim.orbitElevation = THREE.MathUtils.clamp(sim.orbitElevation + dy * 0.0055, -0.45, 1.35);
      } else if (sim.isDraggingHeadLook) {
        const dx = e.clientX - sim.lastPointer.x;
        const dy = e.clientY - sim.lastPointer.y;
        sim.lastPointer = { x: e.clientX, y: e.clientY };
        sim.cockpitHeadYaw = THREE.MathUtils.clamp(sim.cockpitHeadYaw - dx * 0.006, -1.35, 1.35);
        sim.cockpitHeadPitch = THREE.MathUtils.clamp(sim.cockpitHeadPitch - dy * 0.005, -0.65, 0.55);
      } else if (sim.isDraggingStick) {
        const maxDrag = 110;
        const dx = THREE.MathUtils.clamp(e.clientX - sim.stickAnchor.x, -maxDrag, maxDrag);
        const dy = THREE.MathUtils.clamp(e.clientY - sim.stickAnchor.y, -maxDrag, maxDrag);
        sim.stickInput.roll = dx / maxDrag;
        const stdPitch = dy / maxDrag;
        sim.stickInput.pitch = propsRef.current.invertPitch ? -stdPitch : stdPitch;
      }
    };

    const onPointerUp = () => {
      if (!simRef.current) return;
      simRef.current.isDraggingOrbit = false;
      simRef.current.isDraggingStick = false;
      simRef.current.isDraggingHeadLook = false;
      simRef.current.stickInput = { pitch: 0, roll: 0 };
    };

    const onWheel = (e: WheelEvent) => {
      const sim = simRef.current;
      if (!sim || propsRef.current.cameraView !== 'orbit') return;
      sim.orbitDistance = THREE.MathUtils.clamp(sim.orbitDistance + e.deltaY * 0.025, 8, 95);
    };

    const onResize = () => {
      if (!container) return;
      const w = container.clientWidth;
      const h = Math.max(1, container.clientHeight);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
      composer?.setSize(w, h);
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onWindowBlur);
    window.addEventListener('resize', onResize);
    renderer.domElement.addEventListener('contextmenu', onContextMenu);
    renderer.domElement.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
    renderer.domElement.addEventListener('wheel', onWheel, { passive: true });

    let frameId = 0;
    let disposed = false;
    let lastTime = performance.now();
    let elapsed = 0;
    let lastHudPush = 0;

    function afterDraw(cb: () => void) {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
        if (disposed) {
          if (sync) gl.deleteSync(sync);
          return;
        }
        const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
        if (state === gl.UNSIGNALED) {
          frameId = window.setTimeout(poll, 5);
        } else {
          if (sync) gl.deleteSync(sync);
          frameId = window.setTimeout(cb, 80);
        }
      };
      frameId = window.setTimeout(poll, 5);
    }

    const handleFatal = (
      spec: (typeof AIRCRAFT_BY_ID)[AircraftId],
      curProps: typeof propsRef.current,
      reason: string,
      colliderIdx?: number,
    ) => {
      const sim = simRef.current;
      if (!sim) return;
      const pos = sim.physics.position;
      const groundY = getTerrainHeight(pos.x, pos.z, curProps.sceneId);
      const coll = colliderIdx !== undefined ? world.colliders[colliderIdx] : undefined;
      let kind: CrashKind = /water/i.test(reason) ? 'water' : 'ground';
      if (coll?.destructible) kind = 'building';
      else if (kind === 'ground' && pos.y - groundY > 12) kind = 'air';
      sim.audio.playExplosion(spec.id === 'airliner' ? 1.5 : 1, kind === 'water');
      destruction.trigger({
        position: pos.clone(),
        velocity: sim.physics.velocity.clone(),
        kind,
        scale: spec.id === 'airliner' ? 1.8 : spec.id === 'baron' ? 1.15 : 1,
        primary: spec.primaryColor,
        accent: spec.accentColor,
        groundY: kind === 'water' ? Math.max(groundY, getWaterLevel(curProps.sceneId)) : groundY,
        box: coll
          ? { minX: coll.minX, maxX: coll.maxX, minY: coll.minY, maxY: coll.origMaxY ?? coll.maxY, minZ: coll.minZ, maxZ: coll.maxZ }
          : undefined,
      });
      crashClock = 0;
      fxTime = 0;
      crashOrbit = Math.atan2(camera.position.x - pos.x, camera.position.z - pos.z);
      orbitOffset = 0;
      orbitOffsetTarget = 0;
      orbitCheckT = 0;
      if (coll?.destructible && colliderIdx !== undefined) {
        pendingDemolish = {
          idx: colliderIdx,
          at: 1.1,
          box: { minX: coll.minX, maxX: coll.maxX, minY: coll.minY, maxY: coll.origMaxY ?? coll.maxY, minZ: coll.minZ, maxZ: coll.maxZ },
        };
      }
    };

    let smoothedDt = 1 / 60;
    function tick() {
      if (disposed) return;
      const now = performance.now();
      // Clamp spikes, then low-pass the frame delta so vsync jitter (16.6/33ms alternation)
      // doesn't show up as micro-stutter in physics and camera.
      const rawDt = Math.min(0.1, Math.max(0.001, (now - lastTime) / 1000));
      lastTime = now;
      smoothedDt = rawDt > smoothedDt * 2.5 ? rawDt : smoothedDt + (rawDt - smoothedDt) * 0.2;
      const dt = Math.min(0.05, smoothedDt);

      const sim = simRef.current;
      const curProps = propsRef.current;
      if (!sim) return;

      const spec = AIRCRAFT_BY_ID[curProps.aircraftId];
      const weather = WEATHER_BY_ID[curProps.weatherId];

      const keys = sim.keys;
      let rawPitch = 0;
      let rawRoll = 0;
      let rawYaw = 0;

      const pitchUpKey = keys.has('KeyS') || keys.has('ArrowDown');
      const pitchDownKey = keys.has('KeyW') || keys.has('ArrowUp');
      const standardPitch = (pitchUpKey ? 1 : 0) - (pitchDownKey ? 1 : 0);
      rawPitch = curProps.invertPitch ? -standardPitch : standardPitch;

      rawRoll = (keys.has('KeyD') || keys.has('ArrowRight') ? 1 : 0) - (keys.has('KeyA') || keys.has('ArrowLeft') ? 1 : 0);
      rawYaw = (keys.has('KeyE') ? 1 : 0) - (keys.has('KeyQ') ? 1 : 0);

      if (sim.isDraggingStick) {
        if (Math.abs(sim.stickInput.pitch) > 0.01) rawPitch = sim.stickInput.pitch;
        if (Math.abs(sim.stickInput.roll) > 0.01) rawRoll = sim.stickInput.roll;
      }

      if (onVirtualControlRef?.current) {
        if (Math.abs(onVirtualControlRef.current.pitch) > 0.02) rawPitch = onVirtualControlRef.current.pitch;
        if (Math.abs(onVirtualControlRef.current.roll) > 0.02) rawRoll = onVirtualControlRef.current.roll;
        if (Math.abs(onVirtualControlRef.current.yaw) > 0.02) rawYaw = onVirtualControlRef.current.yaw;
      }

      if (ap.on) {
        const t = lastTel;
        const manual = Math.abs(rawPitch) > 0.05 || Math.abs(rawRoll) > 0.05;
        if (!t || manual || t.onGround || t.crashed || t.isStalling) {
          ap.on = false;
        } else {
          const hdgErr = ((ap.hdg - t.headingDeg + 540) % 360) - 180;
          const wantRoll = THREE.MathUtils.clamp(hdgErr * 0.9, -22, 22);
          rawRoll = THREE.MathUtils.clamp((wantRoll - t.rollDeg) * 0.05, -0.6, 0.6);
          const wantVs = THREE.MathUtils.clamp((ap.alt - t.altitudeFt) * 0.8, -700, 700);
          const wantPitch = THREE.MathUtils.clamp((wantVs - t.verticalSpeedFpm) * 0.006, -7, 9);
          const pitchCmd = THREE.MathUtils.clamp((wantPitch - t.pitchDeg) * 0.12, -0.6, 0.6);
          rawPitch = curProps.invertPitch ? -pitchCmd : pitchCmd;
        }
      }

      let throttleChanged = false;
      if (
        keys.has('ShiftLeft') ||
        keys.has('ShiftRight') ||
        keys.has('Equal') ||
        keys.has('KeyR') ||
        keys.has('PageUp')
      ) {
        sim.throttle = Math.min(1, sim.throttle + dt * 0.5);
        throttleChanged = true;
      }
      if (
        keys.has('ControlLeft') ||
        keys.has('ControlRight') ||
        keys.has('Minus') ||
        keys.has('KeyC') ||
        keys.has('PageDown')
      ) {
        sim.throttle = Math.max(0, sim.throttle - dt * 0.5);
        throttleChanged = true;
      }
      const nextThrottle = sim.throttle;

      sim.smoothInput.pitch = THREE.MathUtils.damp(sim.smoothInput.pitch, rawPitch, 10, dt);
      sim.smoothInput.roll = THREE.MathUtils.damp(sim.smoothInput.roll, rawRoll, 11, dt);
      sim.smoothInput.yaw = THREE.MathUtils.damp(sim.smoothInput.yaw, rawYaw, 9, dt);
      sim.smoothInput.throttle = nextThrottle;
      sim.smoothInput.gearDown = curProps.gearDown;
      sim.smoothInput.flapsIndex = curProps.flapsIndex;
      sim.smoothInput.brakes = curProps.brakes;

      const simDt = curProps.paused ? 0 : dt;
      if (!curProps.paused) {
        elapsed += dt;
      }

      const aiSnapshots = aiTraffic.update(
        simDt,
        elapsed,
        curProps.flightMode,
        spec,
        world.waypointPositions,
        curProps.sceneId,
      );

      // Dogfight: enemy fighters, guns, missiles
      const dogfight = curProps.flightMode === 'dogfight';
      const missileKey = sim.keys.has('KeyZ');
      const fireMissile = missileKey && !prevMissileKey;
      prevMissileKey = missileKey;
      const flareKey = sim.keys.has('KeyL');
      const dropFlare = flareKey && !prevFlareKey;
      prevFlareKey = flareKey;
      const combatOut = combat.update(simDt, {
        enabled: dogfight,
        active: !sim.physics.crashed,
        pos: sim.physics.position,
        quat: sim.physics.quaternion,
        vel: sim.physics.velocity,
        fireGun: sim.keys.has('KeyX'),
        fireMissile,
        dropFlare,
        terrain: (x, z) => getTerrainHeight(x, z, curProps.sceneId),
      });
      airFx.update(simDt);
      if (dogfight) aiSnapshots.push(...combat.getSnapshots());
      for (const ev of combatOut.events) {
        if (ev === 'gun') sim.audio.playGun();
        else if (ev === 'missile') sim.audio.playMissile();
        else if (ev === 'kill') sim.audio.playExplosion(0.6, false);
        else if (ev === 'flare') sim.audio.playGun();
        else if (ev === 'decoy') sim.audio.playExplosion(0.4, false);
        else if (ev === 'missile_hit') {
          sim.audio.playExplosion(0.8, false);
          sim.impactShake = Math.max(sim.impactShake, 1.2);
        }
        else if (ev === 'hit') {
          sim.impactShake = Math.max(sim.impactShake, 0.3);
          if (elapsed - lastHitSound > 0.3) {
            lastHitSound = elapsed;
            sim.audio.playImpact(false);
          }
        }
      }
      if (combatOut.repair && !sim.physics.crashed) {
        sim.physics.hullHealth = Math.min(100, sim.physics.hullHealth + combatOut.repair);
      }
      if (combatOut.playerDamage > 0 && !sim.physics.crashed) {
        sim.physics.hullHealth = Math.max(0, sim.physics.hullHealth - combatOut.playerDamage);
        sim.physics.lastDamageReason = combatOut.events.includes('missile_hit') ? 'Enemy missile hit' : 'Enemy cannon fire';
        sim.physics.damageTimestamp = Date.now();
        if (sim.physics.hullHealth <= 0) {
          sim.physics.crashed = true;
          sim.physics.crashReason = combatOut.events.includes('missile_hit') ? 'Shot down by an enemy missile.' : 'Shot down by an enemy fighter.';
          sim.impactShake = 2.0;
          sim.audio.playImpact(true);
          handleFatal(spec, curProps, sim.physics.crashReason);
        }
      }

      const activeScene = SCENE_BY_ID[curProps.sceneId];
      const telemetry = stepFlightPhysics(
        sim.physics,
        spec,
        weather,
        curProps.sceneId,
        activeScene.name,
        curProps.flightMode,
        sim.smoothInput,
        simDt,
        elapsed,
        world.waypointPositions,
        world.colliders,
        aiSnapshots,
        (evalRes) => {
          sim.audio.playTouchdown();
          curProps.onTouchdown(evalRes);
        },
        (fatal, reason, colliderIdx) => {
          sim.impactShake = fatal ? 2.0 : 0.8;
          sim.audio.playImpact(fatal);
          if (!fatal) return;

          handleFatal(spec, curProps, reason, colliderIdx);
        },
        () => {
          sim.audio.playWaypointChime();
        },
      );

      const rig = sim.rigs[curProps.aircraftId];
      if (rig) {
        rig.root.position.copy(sim.physics.position);
        rig.root.quaternion.copy(sim.physics.quaternion);
        // The airframe is gone once it has exploded
        rig.root.visible = !sim.physics.crashed;

        const isCockpit = curProps.cameraView === 'cockpit';
        rig.cockpitGroup.visible = isCockpit;
        for (const hiddenMesh of rig.cockpitHiddenMeshes) {
          hiddenMesh.visible = !isCockpit;
        }

        const propSpin = (18 + nextThrottle * 48) * dt;
        for (const prop of rig.propellers) {
          prop.rotation.z += propSpin;
        }

        if (rig.afterburnerCone) {
          const abVisible = nextThrottle > 0.55;
          rig.afterburnerCone.visible = abVisible;
          const abScale = THREE.MathUtils.clamp((nextThrottle - 0.5) * 2.1, 0.2, 1.35) + Math.sin(elapsed * 45) * 0.06;
          rig.afterburnerCone.scale.set(1, abScale, 1);
          const abMat = rig.afterburnerCone.material as THREE.MeshBasicMaterial;
          abMat.color.setHex(nextThrottle > 0.92 ? 0x38bdf8 : 0xf59e0b);
          abMat.opacity = 0.45 + nextThrottle * 0.4;
        }

        const hasCustomGlb =
          (curProps.aircraftId === 'custom' && sim.customLoadedGroup !== null) || !!rig.glbOverride;
        rig.gearGroup.visible = !hasCustomGlb && sim.physics.gearAnim > 0.08;
        rig.gearGroup.scale.y = Math.max(0.01, sim.physics.gearAnim);

        if (rig.leftAileron) rig.leftAileron.rotation.x = sim.smoothInput.roll * 0.42;
        if (rig.rightAileron) rig.rightAileron.rotation.x = -sim.smoothInput.roll * 0.42;
        if (rig.elevator) rig.elevator.rotation.x = -sim.smoothInput.pitch * 0.36;
        if (rig.rudder) rig.rudder.rotation.y = sim.smoothInput.yaw * 0.38;
        for (const fm of rig.flapsMeshes) {
          fm.rotation.x = -sim.physics.flapsAnim * 0.24;
        }

        if (rig.yoke) {
          rig.yoke.rotation.x = -sim.smoothInput.pitch * 0.24;
          rig.yoke.rotation.z = -sim.smoothInput.roll * 0.48;
        }
        if (rig.throttleLever) {
          rig.throttleLever.rotation.x = -(nextThrottle - 0.5) * 0.85;
        }
        if (rig.flapsLever) {
          rig.flapsLever.rotation.x = -(sim.physics.flapsAnim - 1) * 0.35;
        }
        rig.cockpitBacklight.intensity = 0.25 + sim.nightFactor * 1.1;
        rig.landingLight.intensity = curProps.gearDown && sim.nightFactor > 0.2 ? 3.8 * sim.nightFactor : 0;

        rig.strobeLight.visible = Math.sin(elapsed * 7.5) > 0.85;

        const groundY = getTerrainHeight(sim.physics.position.x, sim.physics.position.z, curProps.sceneId);
        const heightAbove = sim.physics.position.y - groundY;
        if (heightAbove < 35 && !isCockpit) {
          rig.contactShadow.visible = true;
          const invQ = rig.root.quaternion.clone().invert();
          rig.contactShadow.position.set(0, -heightAbove + 0.12, 0);
          rig.contactShadow.quaternion.copy(invQ);
          rig.contactShadow.rotateX(-Math.PI / 2);
          const fade = THREE.MathUtils.clamp(1 - heightAbove / 35, 0, 1);
          (rig.contactShadow.material as THREE.MeshBasicMaterial).opacity = 0.48 * fade;
        } else {
          rig.contactShadow.visible = false;
        }
      }

      _worldForward.set(0, 0, -1).applyQuaternion(sim.physics.quaternion).normalize();
      _worldRight.set(1, 0, 0).applyQuaternion(sim.physics.quaternion).normalize();
      _worldUp.set(0, 1, 0).applyQuaternion(sim.physics.quaternion).normalize();

      // Crash aftermath: slow-motion, then a cinematic orbit around the burning wreck
      const focus = sim.physics.crashed ? destruction.getFocus() : null;
      if (sim.physics.crashed) {
        const realDt = curProps.paused ? 0 : dt;
        crashClock += realDt;
        const slow = crashClock < 0.5 ? 0.18 : THREE.MathUtils.lerp(0.18, 1, Math.min(1, (crashClock - 0.5) / 1.6));
        const boost = import.meta.env.DEV ? (((window as unknown as { __aero?: { boost?: number } }).__aero?.boost) ?? 1) : 1;
        const fxDt = realDt * slow * boost;
        fxTime += fxDt;
        if (pendingDemolish && fxTime >= pendingDemolish.at) {
          const dur = world.demolish(pendingDemolish.idx);
          if (dur > 0) destruction.startCollapse(pendingDemolish.box, dur);
          pendingDemolish = null;
        }
        world.updateDemolition(fxDt);
        destruction.update(fxDt);
      }

      if (focus) {
        crashOrbit += dt * 0.12;
        orbitCheckT -= dt;
        const camDistTmp = focus.kind === 'building' ? Math.max(110, focus.radius * 2.6) : Math.max(60, focus.radius * 1.9);
        if (orbitCheckT <= 0) {
          orbitCheckT = 0.5;
          const lookYTmp = focus.kind === 'building' ? focus.center.y - Math.min(20, focus.radius * 0.25) : focus.center.y + 4;
          const camYTmp = Math.max(lookYTmp + camDistTmp * (focus.kind === 'building' ? 0.55 : 0.22), focus.groundY + 12);
          const offsets = [0, 0.4, -0.4, 0.8, -0.8, 1.2, -1.2, 1.6, -1.6, 2.0, -2.0, 2.5, -2.5, Math.PI];
          orbitOffsetTarget = orbitOffset;
          for (const off of [orbitOffset, ...offsets]) {
            const a = crashOrbit + off;
            if (
              !segmentBlocked(
                focus.center.x + Math.sin(a) * camDistTmp,
                camYTmp,
                focus.center.z + Math.cos(a) * camDistTmp,
                focus.center.x,
                lookYTmp,
                focus.center.z,
                curProps.sceneId,
              )
            ) {
              orbitOffsetTarget = off;
              break;
            }
          }
        }
        orbitOffset += (orbitOffsetTarget - orbitOffset) * (1 - Math.exp(-1.4 * dt));
        const dist = camDistTmp;
        const lookY = focus.kind === 'building' ? focus.center.y - Math.min(20, focus.radius * 0.25) : focus.center.y + 4;
        _focusTarget.set(
          focus.center.x + Math.sin(crashOrbit + orbitOffset) * dist,
          Math.max(lookY + dist * (focus.kind === 'building' ? 0.55 : 0.22), focus.groundY + 12),
          focus.center.z + Math.cos(crashOrbit + orbitOffset) * dist,
        );
        sim.smoothCameraPos.lerp(_focusTarget, 1 - Math.exp(-1.6 * dt));
        sim.smoothCameraLook.lerp(_camLookTarget.set(focus.center.x, lookY, focus.center.z), 1 - Math.exp(-4 * dt));
        const camGround = getTerrainHeight(sim.smoothCameraPos.x, sim.smoothCameraPos.z, curProps.sceneId) + 2;
        if (sim.smoothCameraPos.y < camGround) sim.smoothCameraPos.y = camGround;
        camera.position.copy(sim.smoothCameraPos);
        camera.up.set(0, 1, 0);
        camera.lookAt(sim.smoothCameraLook);
        // quick FOV punch on impact that relaxes into a wide, filmic shot
        const punch = crashClock < 0.4 ? 40 : 54;
        camera.fov = THREE.MathUtils.damp(camera.fov, punch, crashClock < 0.4 ? 20 : 2.5, dt);
        camera.updateProjectionMatrix();
      } else if (curProps.cameraView === 'cockpit') {
        if (!sim.isDraggingHeadLook) {
          sim.cockpitHeadYaw = THREE.MathUtils.damp(sim.cockpitHeadYaw, 0, 4.5, dt);
          sim.cockpitHeadPitch = THREE.MathUtils.damp(sim.cockpitHeadPitch, 0, 4.5, dt);
        }
        const [ex, ey, ez] = spec.cockpitEyeOffset;
        _cockpitLocalEye.set(ex, ey, ez).applyQuaternion(sim.physics.quaternion).add(sim.physics.position);

        const lookDist = 24;
        const lx = ex - Math.sin(sim.cockpitHeadYaw) * lookDist;
        const ly = ey - 0.14 + Math.sin(sim.cockpitHeadPitch) * lookDist;
        const lz = ez - Math.cos(sim.cockpitHeadYaw) * Math.cos(sim.cockpitHeadPitch) * lookDist;

        _cockpitLocalLook.set(lx, ly, lz).applyQuaternion(sim.physics.quaternion).add(sim.physics.position);

        camera.position.copy(_cockpitLocalEye);
        camera.up.copy(_worldUp);
        camera.lookAt(_cockpitLocalLook);
        camera.fov = THREE.MathUtils.damp(camera.fov, 72, 6, dt);
        camera.updateProjectionMatrix();

        const nextTarget =
          curProps.flightMode === 'passenger' && sim.physics.passengerPhase === 'enroute'
            ? DEST_AIRPORT_POS
            : sim.physics.waypointsCleared < world.waypointPositions.length
              ? world.waypointPositions[sim.physics.waypointsCleared]
              : null;
        cockpitDisplay.update(telemetry, sim.physics.position, nextTarget);
      } else if (curProps.cameraView === 'chase') {
        _camTargetPos
          .copy(sim.physics.position)
          .addScaledVector(_worldForward, -spec.chaseDistance)
          .addScaledVector(_worldUp, spec.chaseHeight * 0.72)
          .add(new THREE.Vector3(0, spec.chaseHeight * 0.35, 0));

        _camLookTarget.copy(sim.physics.position).addScaledVector(_worldForward, 18);
        _camUpVec.set(0, 1, 0).lerp(_worldUp, 0.32).normalize();

        const dampRate = 1 - Math.exp(-8.5 * dt);
        sim.smoothCameraPos.lerp(_camTargetPos, dampRate);
        sim.smoothCameraLook.lerp(_camLookTarget, dampRate * 1.15);
        sim.smoothCameraUp.lerp(_camUpVec, dampRate).normalize();

        const camGround = getTerrainHeight(sim.smoothCameraPos.x, sim.smoothCameraPos.z, curProps.sceneId) + 1.8;
        if (sim.smoothCameraPos.y < camGround) sim.smoothCameraPos.y = camGround;

        camera.position.copy(sim.smoothCameraPos);
        camera.up.copy(sim.smoothCameraUp);
        camera.lookAt(sim.smoothCameraLook);

        const speedRatio = THREE.MathUtils.clamp(telemetry.airspeedKts / 350, 0, 1);
        camera.fov = THREE.MathUtils.damp(camera.fov, 60 + speedRatio * 15, 5, dt);
        camera.updateProjectionMatrix();
      } else if (curProps.cameraView === 'orbit') {
        const cosE = Math.cos(sim.orbitElevation);
        _orbitOffset.set(
          Math.sin(sim.orbitAzimuth) * cosE * sim.orbitDistance,
          Math.sin(sim.orbitElevation) * sim.orbitDistance,
          Math.cos(sim.orbitAzimuth) * cosE * sim.orbitDistance,
        );
        _camTargetPos.copy(sim.physics.position).add(_orbitOffset);
        const camGround = getTerrainHeight(_camTargetPos.x, _camTargetPos.z, curProps.sceneId) + 1.8;
        if (_camTargetPos.y < camGround) _camTargetPos.y = camGround;

        sim.smoothCameraPos.lerp(_camTargetPos, 1 - Math.exp(-12 * dt));
        camera.position.copy(sim.smoothCameraPos);
        camera.up.set(0, 1, 0);
        camera.lookAt(sim.physics.position);
        camera.fov = THREE.MathUtils.damp(camera.fov, 58, 6, dt);
        camera.updateProjectionMatrix();
      } else {
        const [wx, wy, wz] = spec.wingmanOffset;
        _camTargetPos
          .copy(sim.physics.position)
          .addScaledVector(_worldRight, wx)
          .addScaledVector(_worldUp, wy)
          .addScaledVector(_worldForward, -wz);
        _camLookTarget.copy(sim.physics.position).addScaledVector(_worldForward, 5);

        const dampRate = 1 - Math.exp(-10 * dt);
        sim.smoothCameraPos.lerp(_camTargetPos, dampRate);
        sim.smoothCameraLook.lerp(_camLookTarget, dampRate);

        camera.position.copy(sim.smoothCameraPos);
        camera.up.set(0, 1, 0).lerp(_worldUp, 0.45).normalize();
        camera.lookAt(sim.smoothCameraLook);
        camera.fov = THREE.MathUtils.damp(camera.fov, 62, 6, dt);
        camera.updateProjectionMatrix();
      }

      // Aerodynamic buffet when stalled in flight
      if (telemetry.isStalling && !telemetry.onGround && !telemetry.crashed) {
        sim.impactShake = Math.max(sim.impactShake, 0.1);
      }

      if (sim.impactShake > 0.01) {
        camera.position.x += (Math.random() - 0.5) * sim.impactShake * 0.9;
        camera.position.y += (Math.random() - 0.5) * sim.impactShake * 0.9;
        camera.position.z += (Math.random() - 0.5) * sim.impactShake * 0.9;
        sim.impactShake = THREE.MathUtils.damp(sim.impactShake, 0, 7.5, dt);
      }

      const weatherOut = weatherSystem.updateWeather(
        dt,
        elapsed,
        weather,
        curProps.timeOfDay,
        camera.position,
        sunLight,
        hemiLight,
        scene,
      );
      sim.nightFactor = weatherOut.nightFactor;
      // Sky reflections fade with daylight (and dim in heavy weather via the sun/hemi lights)
      scene.environmentIntensity = envBase * (1 - 0.88 * weatherOut.nightFactor);

      world.updateWorldVisuals(
        elapsed,
        sim.physics.position,
        curProps.sceneId,
        weather.runwayLightsOn,
        weatherOut.nightFactor,
        weather.windDirectionDeg,
        weather.windSpeedKts,
        sim.physics.waypointsCleared,
        curProps.flightMode === 'race',
        curProps.flightMode === 'passenger',
        sim.physics.passengerPhase,
        sim.physics.boardingProgress,
      );

      sunLight.target.position.copy(sim.physics.position);
      sunLight.position.add(sim.physics.position);

      sim.audio.update(telemetry, spec, weather, elapsed);

      telemetry.autopilotOn = ap.on;
      telemetry.combat = dogfight ? combat.getTelemetry(camera) : undefined;
      lastTel = telemetry;
      if (throttleChanged || now - lastHudPush > 50) {
        lastHudPush = now;
        if (throttleChanged) curProps.onThrottleChange(sim.throttle);
        curProps.onTelemetryUpdate(telemetry);
      }

      if (composer) {
        // Stronger glare at night so lights bloom; barely there in daylight.
        if (bloomPass) bloomPass.strength = 0.12 + sim.nightFactor * 0.45;
        composer.render(dt);
      } else {
        renderer.render(scene, camera);
      }
      if (isSoftwareGl) afterDraw(tick);
      else frameId = requestAnimationFrame(tick);
    }

    tick();

    return () => {
      disposed = true;
      disposedEarly = true;
      composer?.dispose();
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);

      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onWindowBlur);
      window.removeEventListener('resize', onResize);
      renderer.domElement.removeEventListener('contextmenu', onContextMenu);
      renderer.domElement.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      renderer.domElement.removeEventListener('wheel', onWheel);
      renderer.domElement.removeEventListener('webglcontextlost', onContextLost);
      renderer.domElement.removeEventListener('webglcontextrestored', onContextRestored);

      audio.dispose();
      destruction.dispose();
      combat.dispose();
      airFx.dispose();
      envTex.dispose();
      runwayTex.dispose();
      skyscraperTex.map.dispose();
      skyscraperTex.emissiveMap.dispose();
      terrainDetailTex.dispose();
      cloudSpriteTex.dispose();
      contactShadowTex.dispose();
      cockpitDisplay.pfdTexture.dispose();
      cockpitDisplay.navTexture.dispose();

      scene.traverse((obj) => {
        if ((obj as THREE.Mesh).isMesh) {
          const m = obj as THREE.Mesh;
          m.geometry?.dispose();
          if (Array.isArray(m.material)) m.material.forEach((mat) => mat.dispose());
          else m.material?.dispose();
        }
      });

      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, []);

  return (
    <div className="relative w-full h-full bg-slate-950">
      <div ref={mountRef} className="w-full h-full" />
      {webglError && (
        <div className="absolute inset-0 flex items-center justify-center bg-slate-950/90 p-6 text-center">
          <div className="max-w-md rounded-xl border border-white/15 bg-slate-900 p-6">
            <h2 className="font-display text-xl font-semibold text-white">3D Viewport Unavailable</h2>
            <p className="mt-2 text-sm text-slate-300">{webglError}</p>
          </div>
        </div>
      )}
    </div>
  );
};
