import * as THREE from 'three';
import { dailyChallenge } from './challenges';
import {
  AiPlaneSnapshot,
  AircraftSpec,
  FlightControlInput,
  FlightMode,
  FlightTelemetry,
  LandingEvaluation,
  PassengerPhase,
  SceneId,
  SpawnLocation,
  WeatherPreset,
} from '../types/flight';
import {
  BOARDING_GATE_POS,
  BOARDING_GATE_RADIUS,
  DEST_AIRPORT_POS,
  getTerrainHeight,
  getWaterLevel,
  isOnDestRunwaySurface,
  isOnRunwaySurface,
  ObstacleCollider,
  RUNWAY_ELEVATION,
} from './world';

const GRAVITY = 9.81;
const AIR_DENSITY = 1.225;
const MPS_TO_KTS = 1.94384;
const METERS_TO_FEET = 3.28084;
const MPS_TO_FPM = 196.8504;

const _forward = new THREE.Vector3();
const _up = new THREE.Vector3();
const _right = new THREE.Vector3();
const _windVec = new THREE.Vector3();
const _relVel = new THREE.Vector3();
const _localVel = new THREE.Vector3();
const _invQuat = new THREE.Quaternion();
const _force = new THREE.Vector3();
const _deltaQuat = new THREE.Quaternion();
const _euler = new THREE.Euler(0, 0, 0, 'YXZ');
const _axisX = new THREE.Vector3(1, 0, 0);
const _axisY = new THREE.Vector3(0, 1, 0);
const _axisZ = new THREE.Vector3(0, 0, 1);

export interface FlightPhysicsState {
  position: THREE.Vector3;
  quaternion: THREE.Quaternion;
  velocity: THREE.Vector3;
  angularVelocity: THREE.Vector3;
  onGround: boolean;
  wasAirborne: boolean;
  airborneTime: number;
  hullHealth: number;
  damageCooldown: number;
  lastDamageReason: string;
  damageTimestamp: number;
  crashed: boolean;
  crashReason: string;
  waypointsCleared: number;
  lastLandingGrade: LandingEvaluation | null;
  gearAnim: number;
  flapsAnim: number;
  passengerPhase: PassengerPhase;
  boardingProgress: number;
  raceTimeSec: number;
  raceFinished: boolean;
  raceFinishRank: number | null;
  fuelKg: number;
  fuelCapKg: number;
  engineFailed: boolean;
  /** Airborne seconds at which an engine failure strikes (<=0: none this flight). */
  failureAtSec: number;
}

/** Full-power endurance is 30 minutes; typical cruise power stretches that to ~50. */
function fuelCapacityKg(spec: AircraftSpec): number {
  switch (spec.base ?? spec.id) {
    case 'skyhawk': return 150;
    case 'baron': return 320;
    case 'falcon': return 2800;
    case 'airliner': return 11000;
    default: return 400;
  }
}

export function getGearClearance(spec: AircraftSpec, gearDown: boolean): number {
  if (!gearDown) {
    return (spec.base ?? spec.id) === 'airliner' ? 1.4 : 0.65;
  }
  if ((spec.base ?? spec.id) === 'airliner') return 2.45;
  if ((spec.base ?? spec.id) === 'baron') return 1.38;
  if ((spec.base ?? spec.id) === 'falcon') return 1.52;
  return 1.25;
}

/**
 * Random engine failures are off by default (a dead engine feels like "the plane stopped
 * responding"). They only happen on the daily engine-out challenge or when the player opts in.
 */
function failuresEnabled(): boolean {
  try {
    if (typeof localStorage === 'undefined') return false;
    return localStorage.getItem('aerohorizon_failures') === '1' || dailyChallenge().kind === 'engine_out_landing';
  } catch {
    return false;
  }
}

export function createInitialFlightState(
  spec: AircraftSpec,
  spawn: SpawnLocation,
): FlightPhysicsState {
  const onGroundSpawn = spawn === 'runway' || spawn === 'apron_gate';
  const state: FlightPhysicsState = {
    position: new THREE.Vector3(),
    quaternion: new THREE.Quaternion(),
    velocity: new THREE.Vector3(),
    angularVelocity: new THREE.Vector3(),
    onGround: onGroundSpawn,
    wasAirborne: !onGroundSpawn,
    airborneTime: onGroundSpawn ? 0 : 10,
    hullHealth: 100,
    damageCooldown: 0,
    lastDamageReason: '',
    damageTimestamp: 0,
    crashed: false,
    crashReason: '',
    waypointsCleared: 0,
    lastLandingGrade: null,
    gearAnim: spawn === 'cruise' || spawn === 'race_grid' ? 0 : 1,
    flapsAnim: spawn === 'approach' ? 1 : 0,
    passengerPhase: 'taxi_to_gate',
    boardingProgress: 0,
    raceTimeSec: 0,
    raceFinished: false,
    raceFinishRank: null,
    fuelKg: fuelCapacityKg(spec),
    fuelCapKg: fuelCapacityKg(spec),
    engineFailed: false,
    failureAtSec: failuresEnabled() && Math.random() < 0.5 ? 120 + Math.random() * 240 : 0,
  };

  if (spawn === 'apron_gate') {
    const clearance = getGearClearance(spec, true);
    state.position.set(BOARDING_GATE_POS.x, RUNWAY_ELEVATION + clearance, 215);
    state.quaternion.identity();
    state.velocity.set(0, 0, 0);
  } else if (spawn === 'runway') {
    const clearance = getGearClearance(spec, true);
    state.position.set(0, RUNWAY_ELEVATION + clearance, 860);
    state.quaternion.identity();
    state.velocity.set(0, 0, 0);
  } else if (spawn === 'approach') {
    const approachSpeed = spec.stallSpeedMs * 1.42;
    state.position.set(0, 165, 2550);
    state.quaternion.setFromEuler(new THREE.Euler(-0.04, 0, 0, 'YXZ'));
    state.velocity.set(0, -approachSpeed * 0.052, -approachSpeed);
  } else if (spawn === 'race_grid') {
    const raceSpeed = spec.maxSpeedMs * 0.78;
    state.position.set(0, 175, -340);
    state.quaternion.identity();
    state.velocity.set(0, 0, -raceSpeed);
  } else {
    const cruiseSpeed = spec.maxSpeedMs * 0.68;
    state.position.set(0, 260, 400);
    state.quaternion.identity();
    state.velocity.set(0, 0, -cruiseSpeed);
  }

  return state;
}

export function stepFlightPhysics(
  state: FlightPhysicsState,
  spec: AircraftSpec,
  weather: WeatherPreset,
  sceneId: SceneId,
  sceneName: string,
  flightMode: FlightMode,
  input: FlightControlInput,
  dtRaw: number,
  elapsed: number,
  waypointPositions: THREE.Vector3[],
  colliders: ObstacleCollider[],
  aiPlanes: AiPlaneSnapshot[],
  onTouchdown?: (evalResult: LandingEvaluation) => void,
  onImpact?: (fatal: boolean, reason: string, colliderIndex?: number) => void,
  onWaypoint?: () => void,
): FlightTelemetry {
  const dt = Math.min(dtRaw, 0.04);
  state.damageCooldown = Math.max(0, state.damageCooldown - dt);

  const targetGear = input.gearDown ? 1 : 0;
  state.gearAnim = THREE.MathUtils.damp(state.gearAnim, targetGear, 5, dt);
  state.flapsAnim = THREE.MathUtils.damp(state.flapsAnim, input.flapsIndex, 4, dt);

  if (state.crashed) {
    state.velocity.multiplyScalar(Math.max(0, 1 - dt * 2.5));
    return buildTelemetry(
      state,
      spec,
      weather,
      sceneId,
      input,
      0,
      0,
      1,
      0,
      waypointPositions.length,
      aiPlanes,
    );
  }

  const windMs = weather.windSpeedKts / MPS_TO_KTS;
  const gustWave =
    Math.sin(elapsed * 0.65) * 0.55 +
    Math.sin(elapsed * 1.45 + 1.2) * 0.3 +
    Math.cos(elapsed * 2.3) * 0.15;
  const gustMs = (weather.gustStrength / MPS_TO_KTS) * gustWave;
  const totalWindMs = Math.max(0, windMs + gustMs);
  const windFromRad = THREE.MathUtils.degToRad(weather.windDirectionDeg);
  _windVec.set(-Math.sin(windFromRad) * totalWindMs, 0, -Math.cos(windFromRad) * totalWindMs);

  _forward.set(0, 0, -1).applyQuaternion(state.quaternion).normalize();
  _up.set(0, 1, 0).applyQuaternion(state.quaternion).normalize();
  _right.set(1, 0, 0).applyQuaternion(state.quaternion).normalize();

  _relVel.copy(state.velocity).sub(_windVec);
  _invQuat.copy(state.quaternion).invert();
  _localVel.copy(_relVel).applyQuaternion(_invQuat);

  const forwardAirspeed = Math.max(0, -_localVel.z);
  const totalAirspeed = _relVel.length();
  const aoaRad = Math.atan2(-_localVel.y, Math.max(2, -_localVel.z));
  const aoaDeg = THREE.MathUtils.radToDeg(aoaRad);

  const flapsLiftBonus = input.flapsIndex * 0.24;
  const flapsDragPenalty = input.flapsIndex * 0.022;
  const gearDragPenalty = state.gearAnim * 0.018;
  const effectiveStallMs = spec.stallSpeedMs * (1 - input.flapsIndex * 0.085);

  const altitudeM = Math.max(0, state.position.y);
  const airDensity = AIR_DENSITY * Math.exp(-altitudeM / 8500);
  const dynamicPressure = 0.5 * airDensity * totalAirspeed * totalAirspeed;

  const stallAoaRad = THREE.MathUtils.degToRad(16.5);
  const isAirborneEnough = !state.onGround;
  const isStalling =
    isAirborneEnough &&
    (forwardAirspeed < effectiveStallMs || Math.abs(aoaRad) > stallAoaRad);

  let liftCoeff = 0.22 + flapsLiftBonus + aoaRad * 4.8;
  if (Math.abs(aoaRad) > stallAoaRad) {
    const excess = Math.abs(aoaRad) - stallAoaRad;
    liftCoeff *= Math.max(0.22, 1 - excess * 2.8);
  }
  liftCoeff = THREE.MathUtils.clamp(liftCoeff, -0.8, spec.maxLiftCoeff + flapsLiftBonus);

  const liftForceMag = dynamicPressure * spec.wingArea * liftCoeff;
  const dragCoeff =
    (spec.baseDragCoeff + flapsDragPenalty + gearDragPenalty + 0.045 * liftCoeff * liftCoeff) *
    weather.icingDragMultiplier;
  const dragForceMag = dynamicPressure * spec.wingArea * dragCoeff;

  const abFactor =
    (spec.base ?? spec.id) === 'falcon' && input.throttle > 0.92
      ? 1 + ((input.throttle - 0.92) / 0.08) * (spec.afterburnerMultiplier - 1)
      : 1.0;
  // Fuel burn, flameout and random engine failure
  if (
    !state.engineFailed &&
    state.failureAtSec > 0 &&
    flightMode !== 'race' &&
    flightMode !== 'dogfight' &&
    !state.onGround &&
    state.airborneTime > state.failureAtSec &&
    altitudeM > 120
  ) {
    state.engineFailed = true;
  }
  const isTwin = spec.engineType === 'twin-prop' || spec.engineType === 'twin-jet';
  const engineScale = state.fuelKg <= 0 ? 0 : state.engineFailed ? (isTwin ? 0.5 : 0) : 1;
  state.fuelKg = Math.max(0, state.fuelKg - (state.fuelCapKg / 1800) * (0.08 + 0.92 * input.throttle) * dt);
  const thrustMag = spec.maxThrust * input.throttle * abFactor * engineScale;

  _force.set(0, -spec.massKg * GRAVITY, 0);
  _force.addScaledVector(_forward, thrustMag);
  _force.addScaledVector(_up, liftForceMag);

  if (totalAirspeed > 0.2) {
    _force.addScaledVector(_relVel, -dragForceMag / totalAirspeed);
  }

  const sideSlipForce = -_localVel.x * (0.45 * airDensity * spec.wingArea * Math.max(8, totalAirspeed));
  _force.addScaledVector(_right, sideSlipForce);

  if (!state.onGround && weather.turbulence > 0.05) {
    const turbAmp = weather.turbulence * spec.massKg * 3.8;
    const turbY = Math.sin(elapsed * 3.7 + state.position.x * 0.01) * turbAmp;
    const turbX = Math.cos(elapsed * 2.9 + state.position.z * 0.01) * turbAmp * 0.6;
    _force.y += turbY;
    _force.addScaledVector(_right, turbX);
  }

  const clearance = getGearClearance(spec, input.gearDown);

  if (state.onGround) {
    const groundSpeed = Math.hypot(state.velocity.x, state.velocity.z);
    const onRunway =
      isOnRunwaySurface(state.position.x, state.position.z) ||
      isOnDestRunwaySurface(state.position.x, state.position.z);
    const rollingMu = !input.gearDown ? 0.3 : onRunway ? 0.016 : 0.045;
    const brakeMu = input.brakes ? (onRunway ? 0.45 : 0.5) : 0;
    const frictionForce = spec.massKg * GRAVITY * (rollingMu + brakeMu);

    if (groundSpeed > 0.1) {
      const decel = Math.min(groundSpeed / dt, frictionForce / spec.massKg);
      state.velocity.x -= (state.velocity.x / groundSpeed) * decel * dt;
      state.velocity.z -= (state.velocity.z / groundSpeed) * decel * dt;
    } else if (input.throttle < 0.05) {
      state.velocity.x = 0;
      state.velocity.z = 0;
    }

    const groundSideSlip = state.velocity.dot(_right);
    state.velocity.addScaledVector(_right, -groundSideSlip * Math.min(1, dt * 6.5));
  }

  const accelY = _force.y / spec.massKg;
  state.velocity.addScaledVector(_force, dt / spec.massKg);

  const currentSpd = state.velocity.length();
  const absoluteMax = spec.maxSpeedMs * 1.15;
  if (currentSpd > absoluteMax) {
    state.velocity.multiplyScalar(absoluteMax / currentSpd);
  }

  const controlAuthority = THREE.MathUtils.clamp(forwardAirspeed / (effectiveStallMs * 0.78), 0.12, 1.15);
  _euler.setFromQuaternion(state.quaternion, 'YXZ');

  let targetPitchRate = input.pitch * spec.pitchRate * controlAuthority;
  let targetRollRate = -input.roll * spec.rollRate * controlAuthority;
  let targetYawRate = -input.yaw * spec.yawRate * Math.max(0.25, controlAuthority);

  if (state.onGround) {
    const gSpd = Math.hypot(state.velocity.x, state.velocity.z);
    targetRollRate = 0;
    if (input.pitch < 0 && _euler.x <= 0.01) targetPitchRate = 0;
    if (forwardAirspeed < effectiveStallMs * 0.62 && input.pitch > 0) targetPitchRate *= 0.2;
    const groundSteer = THREE.MathUtils.clamp(input.yaw + input.roll * 0.85, -1, 1);
    targetYawRate = -groundSteer * spec.yawRate * THREE.MathUtils.clamp(gSpd / 5.5, 0, 1.2);
  } else {
    const bankTurnRate = Math.sin(_euler.z) * 0.36;
    targetYawRate += bankTurnRate;

    if (Math.abs(input.roll) < 0.05) {
      targetRollRate += -_euler.z * 0.25 * spec.stability;
    }

    if (isStalling && forwardAirspeed < effectiveStallMs * 0.92) {
      targetPitchRate -= 0.45 * (1 - forwardAirspeed / effectiveStallMs);
    }

    if (weather.turbulence > 0.05) {
      targetRollRate += Math.sin(elapsed * 4.2 + 0.7) * weather.turbulence * 0.38;
      targetPitchRate += Math.cos(elapsed * 3.1) * weather.turbulence * 0.22;
    }
  }

  const rotDamp = 6.5;
  state.angularVelocity.x = THREE.MathUtils.damp(state.angularVelocity.x, targetPitchRate, rotDamp, dt);
  state.angularVelocity.y = THREE.MathUtils.damp(state.angularVelocity.y, targetYawRate, rotDamp, dt);
  state.angularVelocity.z = THREE.MathUtils.damp(state.angularVelocity.z, targetRollRate, rotDamp, dt);

  _deltaQuat.setFromAxisAngle(_axisX, state.angularVelocity.x * dt);
  state.quaternion.multiply(_deltaQuat);
  _deltaQuat.setFromAxisAngle(_axisY, state.angularVelocity.y * dt);
  state.quaternion.multiply(_deltaQuat);
  _deltaQuat.setFromAxisAngle(_axisZ, state.angularVelocity.z * dt);
  state.quaternion.multiply(_deltaQuat);
  state.quaternion.normalize();

  if (state.onGround) {
    _euler.setFromQuaternion(state.quaternion, 'YXZ');
    _euler.z = THREE.MathUtils.damp(_euler.z, 0, 10, dt);
    _euler.x = THREE.MathUtils.clamp(_euler.x, -0.02, 0.28);
    state.quaternion.setFromEuler(_euler);
  }

  state.position.addScaledVector(state.velocity, dt);

  // =========================================================================
  // 3D Structural Collision Detection (Skyscrapers, Bridges, Hangars, Towers, Spires)
  // =========================================================================
  const planeRadius = (spec.base ?? spec.id) === 'airliner' ? 6.5 : 3.6;
  const px = state.position.x;
  const py = state.position.y;
  const pz = state.position.z;

  for (let i = 0; i < colliders.length; i++) {
    const c = colliders[i];
    if (c.sceneId !== 'shared' && c.sceneId !== sceneId) continue;
    if (
      px + planeRadius > c.minX &&
      px - planeRadius < c.maxX &&
      py + planeRadius * 0.6 > c.minY &&
      py - planeRadius * 0.6 < c.maxY &&
      pz + planeRadius > c.minZ &&
      pz - planeRadius < c.maxZ
    ) {
      const impactSpeed = state.velocity.length();
      // Compute shortest push-out axis
      const dxMin = Math.abs(px + planeRadius - c.minX);
      const dxMax = Math.abs(c.maxX - (px - planeRadius));
      const dyMax = Math.abs(c.maxY - (py - planeRadius * 0.6));
      const dyMin = Math.abs(py + planeRadius * 0.6 - c.minY);
      const dzMin = Math.abs(pz + planeRadius - c.minZ);
      const dzMax = Math.abs(c.maxZ - (pz - planeRadius));

      const minPen = Math.min(dxMin, dxMax, dyMax, dyMin, dzMin, dzMax);

      // Direct airborne collision or high-speed impact causes severe damage or fatal crash
      const isGrazingTop = minPen === dyMax && !state.onGround && impactSpeed < 45;
      const isLowSpeedTaxiBump = state.onGround && impactSpeed < 16;

      if (!isGrazingTop && !isLowSpeedTaxiBump && impactSpeed > 26) {
        state.hullHealth = 0;
        state.crashed = true;
        state.crashReason = `Aircraft destroyed in collision with ${c.label}.`;
        state.lastDamageReason = c.label;
        state.damageTimestamp = Date.now();
        onImpact?.(true, state.crashReason, i);
        break;
      } else if (state.damageCooldown <= 0) {
        const dmg = isLowSpeedTaxiBump ? 12 : Math.round(28 + Math.min(45, impactSpeed * 0.7));
        state.hullHealth = Math.max(0, state.hullHealth - dmg);
        state.damageCooldown = 0.65;
        state.lastDamageReason = `Struck ${c.label} (-${dmg}% Hull)`;
        state.damageTimestamp = Date.now();

        // Push plane cleanly outside collider face & deflect velocity
        if (minPen === dxMin) {
          state.position.x = c.minX - planeRadius - 0.5;
          state.velocity.x = -Math.abs(state.velocity.x) * 0.45 - 6;
        } else if (minPen === dxMax) {
          state.position.x = c.maxX + planeRadius + 0.5;
          state.velocity.x = Math.abs(state.velocity.x) * 0.45 + 6;
        } else if (minPen === dyMax) {
          state.position.y = c.maxY + planeRadius * 0.6 + 0.5;
          state.velocity.y = Math.max(6, Math.abs(state.velocity.y) * 0.45);
        } else if (minPen === dyMin) {
          state.position.y = c.minY - planeRadius * 0.6 - 0.5;
          state.velocity.y = -Math.abs(state.velocity.y) * 0.45 - 5;
        } else if (minPen === dzMin) {
          state.position.z = c.minZ - planeRadius - 0.5;
          state.velocity.z = -Math.abs(state.velocity.z) * 0.45 - 6;
        } else {
          state.position.z = c.maxZ + planeRadius + 0.5;
          state.velocity.z = Math.abs(state.velocity.z) * 0.45 + 6;
        }

        if (!state.onGround) {
          state.angularVelocity.z += (Math.random() - 0.5) * 1.4;
          state.angularVelocity.x += 0.25;
        }

        if (state.hullHealth <= 0) {
          state.crashed = true;
          state.crashReason = `Structural failure after colliding with ${c.label}.`;
          onImpact?.(true, state.crashReason, i);
        } else {
          onImpact?.(false, state.lastDamageReason);
        }
        break;
      }
    }
  }

  // Terrain / Runway Contact Check
  const newTerrainY = getTerrainHeight(state.position.x, state.position.z, sceneId);
  const newContactY = newTerrainY + clearance;
  const totalLiftGreaterWeight = liftForceMag > spec.massKg * GRAVITY * 1.02;

  // Ground-effect cushion: close to the surface with gear out, the air under the wings
  // softens the sink rate. Rewards a flare but forgives a late one.
  if (!state.onGround && !state.crashed && input.gearDown && state.velocity.y < 0) {
    const h = state.position.y - newContactY;
    if (h < 12) {
      const target = -(1.2 + 0.3 * Math.max(0, h));
      if (state.velocity.y < target) {
        state.velocity.y += (target - state.velocity.y) * (1 - Math.exp(-2.5 * dt));
      }
    }
  }

  if (state.onGround) {
    if (totalLiftGreaterWeight && _euler.x > 0.025 && state.velocity.y >= -0.2) {
      state.onGround = false;
      state.wasAirborne = true;
      state.position.y = Math.max(state.position.y, newContactY + 0.15);
    } else {
      state.position.y = newContactY;
      if (state.velocity.y < 0) state.velocity.y = 0;
    }
  } else if (!state.crashed) {
    state.airborneTime += dt;
    if (state.position.y <= newContactY) {
      const descentFpm = Math.max(0, -state.velocity.y * MPS_TO_FPM);
      const bankDeg = Math.abs(THREE.MathUtils.radToDeg(_euler.z));
      const gSpd = Math.hypot(state.velocity.x, state.velocity.z);
      const onRwy = isOnRunwaySurface(state.position.x, state.position.z);
      const onDestRwy = isOnDestRunwaySurface(state.position.x, state.position.z);

      const waterY = getWaterLevel(sceneId);
      if (newTerrainY < waterY + 0.2 && state.position.y < waterY + 1.5) {
        state.hullHealth = 0;
        state.crashed = true;
        state.crashReason = 'Water impact in bay or river.';
        onImpact?.(true, state.crashReason);
      } else if (!input.gearDown && gSpd > 20 && (descentFpm > 900 || bankDeg > 20)) {
        state.hullHealth = 0;
        state.crashed = true;
        state.crashReason = 'Gear-up belly impact on terrain.';
        onImpact?.(true, state.crashReason);
      } else if (descentFpm > 1800 || bankDeg > 40) {
        state.hullHealth = 0;
        state.crashed = true;
        state.crashReason =
          bankDeg > 32
            ? `Wing strike on touchdown (${Math.round(bankDeg)}° bank).`
            : `Excessive sink rate on impact (${Math.round(descentFpm)} fpm).`;
        onImpact?.(true, state.crashReason);
      } else {
        state.position.y = newContactY;
        state.velocity.y = 0;
        state.onGround = true;

        if (!input.gearDown && gSpd > 20) {
          // Survivable belly landing: heavy damage and a long scrape
          state.hullHealth = Math.max(8, state.hullHealth - 55);
          state.lastDamageReason = 'Gear-up belly landing (-55% Hull)';
          state.damageTimestamp = Date.now();
          onImpact?.(false, state.lastDamageReason);
        }

        if (state.wasAirborne && state.airborneTime > 2.5) {
          let grade: LandingEvaluation['grade'] = 'Smooth';
          if (descentFpm < 120) grade = 'Butter';
          else if (descentFpm < 260) grade = 'Smooth';
          else if (descentFpm < 460) grade = 'Firm';
          else {
            grade = 'Hard';
            const dmg = descentFpm > 1000 ? 50 : 22;
            state.hullHealth = Math.max(8, state.hullHealth - dmg);
            state.lastDamageReason = `Hard Touchdown (-${dmg}% Hull)`;
            state.damageTimestamp = Date.now();
          }

          const evalRes: LandingEvaluation = {
            id: Date.now(),
            grade,
            verticalSpeedFpm: Math.round(descentFpm),
            onRunway: onRwy || onDestRwy,
            aircraftName: spec.name,
            weatherName: weather.name,
            sceneName,
            timestamp: Date.now(),
          };
          state.lastLandingGrade = evalRes;
          state.wasAirborne = false;
          state.airborneTime = 0;
          onTouchdown?.(evalRes);
        }
      }
    }
  }

  // Passenger Charter Mission State Machine
  if (flightMode === 'passenger' && !state.crashed) {
    const gateDist = Math.hypot(
      state.position.x - BOARDING_GATE_POS.x,
      state.position.z - BOARDING_GATE_POS.z,
    );
    const groundSpdKts = Math.hypot(state.velocity.x, state.velocity.z) * MPS_TO_KTS;

    if (state.passengerPhase === 'taxi_to_gate') {
      if (state.onGround && gateDist <= BOARDING_GATE_RADIUS && groundSpdKts < 12) {
        state.passengerPhase = 'boarding';
      }
    } else if (state.passengerPhase === 'boarding') {
      if (!state.onGround || gateDist > BOARDING_GATE_RADIUS + 14) {
        state.passengerPhase = 'taxi_to_gate';
      } else {
        state.velocity.multiplyScalar(Math.max(0, 1 - dt * 6));
        state.boardingProgress = Math.min(1, state.boardingProgress + dt / 5.5);
        if (state.boardingProgress >= 1) {
          state.passengerPhase = 'enroute';
          onWaypoint?.();
        }
      }
    } else if (state.passengerPhase === 'enroute') {
      const onDest = isOnDestRunwaySurface(state.position.x, state.position.z);
      if (state.onGround && onDest && groundSpdKts < 25) {
        state.passengerPhase = 'completed';
        onWaypoint?.();
      }
    }
  }

  // Race / Sky-Gate Waypoint Check
  if ((flightMode === 'race' || flightMode === 'cruise') && !state.crashed) {
    if (flightMode === 'race' && !state.raceFinished) {
      state.raceTimeSec += dt;
    }
    if (state.waypointsCleared < waypointPositions.length) {
      const targetWp = waypointPositions[state.waypointsCleared];
      if (state.position.distanceTo(targetWp) < 62) {
        state.waypointsCleared += 1;
        onWaypoint?.();
        if (flightMode === 'race' && state.waypointsCleared >= waypointPositions.length && !state.raceFinished) {
          state.raceFinished = true;
          const finishedAhead = aiPlanes.filter((a) => a.isRacer && a.finished).length;
          state.raceFinishRank = finishedAhead + 1;
        }
      }
    }
  }

  const gForce = Math.max(0.1, liftForceMag / (spec.massKg * GRAVITY) + (accelY / GRAVITY) * 0.15);
  return buildTelemetry(
    state,
    spec,
    weather,
    sceneId,
    input,
    forwardAirspeed,
    aoaDeg,
    state.onGround ? 1.0 : gForce,
    totalWindMs,
    waypointPositions.length,
    aiPlanes,
  );
}

function computeBearingDeg(fromX: number, fromZ: number, toX: number, toZ: number): number {
  let deg = THREE.MathUtils.radToDeg(Math.atan2(toX - fromX, -(toZ - fromZ)));
  if (deg < 0) deg += 360;
  return deg;
}

function buildTelemetry(
  state: FlightPhysicsState,
  spec: AircraftSpec,
  weather: WeatherPreset,
  sceneId: SceneId,
  input: FlightControlInput,
  forwardAirspeed: number,
  aoaDeg: number,
  gForce: number,
  totalWindMs: number,
  totalWaypoints: number,
  aiPlanes: AiPlaneSnapshot[],
): FlightTelemetry {
  _forward.set(0, 0, -1).applyQuaternion(state.quaternion);
  _euler.setFromQuaternion(state.quaternion, 'YXZ');

  let headingDeg = THREE.MathUtils.radToDeg(Math.atan2(_forward.x, -_forward.z));
  if (headingDeg < 0) headingDeg += 360;

  const pitchDeg = THREE.MathUtils.radToDeg(_euler.x);
  const rollDeg = THREE.MathUtils.radToDeg(-_euler.z);

  const terrainY = getTerrainHeight(state.position.x, state.position.z, sceneId);
  const aglMeters = Math.max(0, state.position.y - terrainY - getGearClearance(spec, input.gearDown));

  const windFromRad = THREE.MathUtils.degToRad(weather.windDirectionDeg);
  const relWindAngle = windFromRad - THREE.MathUtils.degToRad(headingDeg);
  const windHeadKts = Math.cos(relWindAngle) * totalWindMs * MPS_TO_KTS;
  const windCrossKts = Math.sin(relWindAngle) * totalWindMs * MPS_TO_KTS;

  const flapsDeg = input.flapsIndex === 2 ? 30 : input.flapsIndex === 1 ? 15 : 0;
  const effectiveStallMs = spec.stallSpeedMs * (1 - input.flapsIndex * 0.085);
  const runwayDistNm = Math.hypot(state.position.x, state.position.z - 720) / 1852;
  const destDistNm =
    Math.hypot(state.position.x - DEST_AIRPORT_POS.x, state.position.z - DEST_AIRPORT_POS.z) / 1852;
  const destBearingDeg = computeBearingDeg(
    state.position.x,
    state.position.z,
    DEST_AIRPORT_POS.x,
    DEST_AIRPORT_POS.z,
  );
  const gateDistMeters = Math.hypot(
    state.position.x - BOARDING_GATE_POS.x,
    state.position.z - BOARDING_GATE_POS.z,
  );
  const gateBearingDeg = computeBearingDeg(
    state.position.x,
    state.position.z,
    BOARDING_GATE_POS.x,
    BOARDING_GATE_POS.z,
  );

  const racers = aiPlanes.filter((p) => p.isRacer);
  let aheadCount = 0;
  for (const r of racers) {
    if (r.finished && !state.raceFinished) aheadCount++;
    else if (r.gatesCleared > state.waypointsCleared) aheadCount++;
  }
  const raceRank = state.raceFinishRank ?? aheadCount + 1;

  return {
    airspeedKts: forwardAirspeed * MPS_TO_KTS,
    groundSpeedKts: Math.hypot(state.velocity.x, state.velocity.z) * MPS_TO_KTS,
    altitudeFt: Math.max(0, state.position.y * METERS_TO_FEET),
    aglFt: aglMeters * METERS_TO_FEET,
    verticalSpeedFpm: state.velocity.y * MPS_TO_FPM,
    headingDeg,
    pitchDeg,
    rollDeg,
    throttlePct: input.throttle * 100,
    flapsDeg,
    gearDown: input.gearDown,
    brakesOn: input.brakes,
    onGround: state.onGround,
    isStalling: !state.onGround && (forwardAirspeed < effectiveStallMs || Math.abs(aoaDeg) > 16.5),
    overspeed: forwardAirspeed > spec.maxSpeedMs * 1.03,
    gForce,
    aoaDeg,
    hullHealth: state.hullHealth,
    lastDamageReason: state.lastDamageReason,
    damageTimestamp: state.damageTimestamp,
    crashed: state.crashed,
    crashReason: state.crashReason,
    onRunway: isOnRunwaySurface(state.position.x, state.position.z),
    onDestRunway: isOnDestRunwaySurface(state.position.x, state.position.z),
    windCrossKts,
    windHeadKts,
    waypointsCleared: state.waypointsCleared,
    totalWaypoints,
    runwayDistNm,
    destDistNm,
    destBearingDeg,
    gateDistMeters,
    gateBearingDeg,
    passengerPhase: state.passengerPhase,
    passengersBoarded: Math.min(8, Math.floor(state.boardingProgress * 8 + 0.001)),
    passengersTotal: 8,
    boardingProgress: state.boardingProgress,
    raceRank,
    raceTotalRacers: racers.length + 1,
    raceTimeSec: state.raceTimeSec,
    raceFinished: state.raceFinished,
    raceFinishRank: state.raceFinishRank,
    playerX: state.position.x,
    playerZ: state.position.z,
    aiPlanes,
    lastLandingGrade: state.lastLandingGrade,
    fuelPct: Math.round((state.fuelKg / state.fuelCapKg) * 1000) / 10,
    fuelKg: state.fuelKg,
    engineFailed: state.engineFailed,
    autopilotOn: false,
  };
}
