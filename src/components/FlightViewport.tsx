import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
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
import { buildFlightWorld, DEST_AIRPORT_POS, getTerrainHeight } from '../sim/world';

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
    const envTex = pmremGenerator.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environment = envTex;
    pmremGenerator.dispose();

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

    const rigs: Partial<Record<AircraftId, BuiltAircraftRig>> = {};
    (['skyhawk', 'baron', 'falcon', 'airliner', 'custom'] as AircraftId[]).forEach((id) => {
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
    };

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

    function tick() {
      if (disposed) return;
      const now = performance.now();
      const dt = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
      lastTime = now;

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
        (fatal) => {
          sim.impactShake = fatal ? 1.5 : 0.8;
          sim.audio.playImpact(fatal);
        },
        () => {
          sim.audio.playWaypointChime();
        },
      );

      const rig = sim.rigs[curProps.aircraftId];
      if (rig) {
        rig.root.position.copy(sim.physics.position);
        rig.root.quaternion.copy(sim.physics.quaternion);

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

        const hasCustomGlb = curProps.aircraftId === 'custom' && sim.customLoadedGroup !== null;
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

      if (curProps.cameraView === 'cockpit') {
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

      if (throttleChanged || now - lastHudPush > 42) {
        lastHudPush = now;
        if (throttleChanged) curProps.onThrottleChange(sim.throttle);
        curProps.onTelemetryUpdate(telemetry);
      }

      renderer.render(scene, camera);
      if (isSoftwareGl) afterDraw(tick);
      else frameId = requestAnimationFrame(tick);
    }

    tick();

    return () => {
      disposed = true;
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
