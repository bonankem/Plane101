import * as THREE from 'three';
import { AiPlaneSnapshot, AircraftSpec, FlightMode, SceneId } from '../types/flight';
import { getTerrainHeight } from './world';

interface TrafficUnit {
  id: string;
  callsign: string;
  isRacer: boolean;
  mesh: THREE.Group;
  propeller: THREE.Object3D | null;
  position: THREE.Vector3;
  headingRad: number;
  speedMs: number;
  speedScale: number;
  orbitCenter?: THREE.Vector2;
  orbitRadiusX?: number;
  orbitRadiusZ?: number;
  orbitAlt?: number;
  orbitPhase?: number;
  orbitDir?: number;
  gatesCleared: number;
  finished: boolean;
}

function buildCompactAiAircraft(primaryHex: number, accentHex: number, isJet: boolean): {
  group: THREE.Group;
  propeller: THREE.Object3D | null;
} {
  const group = new THREE.Group();
  const bodyMat = new THREE.MeshStandardMaterial({ color: primaryHex, roughness: 0.35, metalness: 0.35 });
  const accentMat = new THREE.MeshStandardMaterial({ color: accentHex, roughness: 0.35, metalness: 0.45 });
  const darkMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.4, metalness: 0.7 });

  const fuselage = new THREE.Mesh(
    new THREE.CylinderGeometry(isJet ? 0.58 : 0.65, isJet ? 0.48 : 0.72, isJet ? 8.2 : 6.4, 12),
    bodyMat,
  );
  fuselage.rotation.x = Math.PI / 2;
  fuselage.castShadow = true;

  const nose = new THREE.Mesh(new THREE.ConeGeometry(isJet ? 0.58 : 0.62, 2.2, 12), accentMat);
  nose.rotation.x = -Math.PI / 2;
  nose.position.z = isJet ? -5.1 : -4.2;

  const wings = new THREE.Mesh(
    new THREE.BoxGeometry(isJet ? 9.2 : 11.4, 0.14, isJet ? 2.4 : 1.5),
    bodyMat,
  );
  wings.position.set(0, isJet ? 0 : 0.25, -0.4);
  wings.castShadow = true;

  const tailH = new THREE.Mesh(new THREE.BoxGeometry(3.8, 0.1, 0.9), accentMat);
  tailH.position.set(0, 0.2, isJet ? 3.5 : 2.9);

  const tailV = new THREE.Mesh(new THREE.BoxGeometry(0.14, 1.8, 1.3), accentMat);
  tailV.position.set(0, 1.0, isJet ? 3.5 : 2.8);

  const canopy = new THREE.Mesh(new THREE.BoxGeometry(0.85, 0.45, 1.8), darkMat);
  canopy.position.set(0, 0.55, -1.6);

  // Navigation Wingtip Lights + Strobe (visible especially at night/dusk)
  const port = new THREE.Mesh(
    new THREE.SphereGeometry(0.18, 6, 6),
    new THREE.MeshBasicMaterial({ color: 0xef4444 }),
  );
  port.position.set(isJet ? -4.6 : -5.7, 0.1, -0.4);

  const stbd = new THREE.Mesh(
    new THREE.SphereGeometry(0.18, 6, 6),
    new THREE.MeshBasicMaterial({ color: 0x22c55e }),
  );
  stbd.position.set(isJet ? 4.6 : 5.7, 0.1, -0.4);

  const strobe = new THREE.Mesh(
    new THREE.SphereGeometry(0.22, 6, 6),
    new THREE.MeshBasicMaterial({ color: 0xffffff }),
  );
  strobe.position.set(0, 1.9, isJet ? 3.6 : 2.9);

  group.add(fuselage, nose, wings, tailH, tailV, canopy, port, stbd, strobe);

  let propeller: THREE.Object3D | null = null;
  if (!isJet) {
    const prop = new THREE.Group();
    prop.position.set(0, 0, -5.3);
    const blade = new THREE.Mesh(new THREE.BoxGeometry(0.18, 2.2, 0.04), darkMat);
    const blade2 = blade.clone();
    blade2.rotation.z = Math.PI / 2;
    prop.add(blade, blade2);
    group.add(prop);
    propeller = prop;
  } else {
    const glow = new THREE.Mesh(
      new THREE.ConeGeometry(0.42, 2.4, 10),
      new THREE.MeshBasicMaterial({ color: 0xf59e0b, transparent: true, opacity: 0.72 }),
    );
    glow.rotation.x = Math.PI / 2;
    glow.position.z = 5.2;
    group.add(glow);
  }

  return { group, propeller };
}

export interface AiTrafficSystem {
  resetRace: (playerSpec: AircraftSpec) => void;
  update: (
    dt: number,
    elapsed: number,
    flightMode: FlightMode,
    playerSpec: AircraftSpec,
    raceGates: THREE.Vector3[],
    sceneId: SceneId,
  ) => AiPlaneSnapshot[];
}

export function createAiTrafficSystem(scene: THREE.Scene): AiTrafficSystem {
  const container = new THREE.Group();
  scene.add(container);

  const units: TrafficUnit[] = [];

  // 5 Ambient Air Traffic Aircraft patrolling airways, skyline, bay & destination corridor
  const ambientConfigs = [
    { id: 'amb-1', callsign: 'AAL-204', color: 0xf8fafc, accent: 0x0284c7, jet: true, cx: 400, cz: -850, rx: 1650, rz: 1950, alt: 340, spd: 88, dir: 1, phase: 0.4 },
    { id: 'amb-2', callsign: 'SKY-412', color: 0xfef3c7, accent: 0xd97706, jet: false, cx: -1450, cz: -1200, rx: 1200, rz: 1650, alt: 215, spd: 56, dir: -1, phase: 2.1 },
    { id: 'amb-3', callsign: 'HRZ-809', color: 0xe2e8f0, accent: 0x0f766e, jet: true, cx: -1200, cz: -2100, rx: 1950, rz: 1550, alt: 430, spd: 112, dir: 1, phase: 3.7 },
    { id: 'amb-4', callsign: 'N718BW', color: 0xf1f5f9, accent: 0xef4444, jet: false, cx: 950, cz: -400, rx: 950, rz: 1450, alt: 295, spd: 64, dir: -1, phase: 5.0 },
    { id: 'amb-5', callsign: 'EAG-06', color: 0x94a3b8, accent: 0xf59e0b, jet: true, cx: -600, cz: 300, rx: 1800, rz: 1250, alt: 380, spd: 96, dir: 1, phase: 1.4 },
  ];

  for (const cfg of ambientConfigs) {
    const built = buildCompactAiAircraft(cfg.color, cfg.accent, cfg.jet);
    container.add(built.group);
    units.push({
      id: cfg.id,
      callsign: cfg.callsign,
      isRacer: false,
      mesh: built.group,
      propeller: built.propeller,
      position: new THREE.Vector3(cfg.cx + cfg.rx, cfg.alt, cfg.cz),
      headingRad: 0,
      speedMs: cfg.spd,
      speedScale: 1,
      orbitCenter: new THREE.Vector2(cfg.cx, cfg.cz),
      orbitRadiusX: cfg.rx,
      orbitRadiusZ: cfg.rz,
      orbitAlt: cfg.alt,
      orbitPhase: cfg.phase,
      orbitDir: cfg.dir,
      gatesCleared: 0,
      finished: false,
    });
  }

  // 3 Competitive Race Opponents (visible in Race mode)
  const racerConfigs = [
    { id: 'rac-1', callsign: 'APEX-2', color: 0x38bdf8, accent: 0x0f172a, scale: 0.76, offsetX: -28 },
    { id: 'rac-2', callsign: 'NOVA-3', color: 0xf59e0b, accent: 0x1e293b, scale: 0.84, offsetX: 28 },
    { id: 'rac-3', callsign: 'VIPER-4', color: 0xef4444, accent: 0xf8fafc, scale: 0.91, offsetX: -54 },
  ];

  for (const r of racerConfigs) {
    const built = buildCompactAiAircraft(r.color, r.accent, true);
    built.group.visible = false;
    container.add(built.group);
    units.push({
      id: r.id,
      callsign: r.callsign,
      isRacer: true,
      mesh: built.group,
      propeller: built.propeller,
      position: new THREE.Vector3(r.offsetX, 175, -340),
      headingRad: 0,
      speedMs: 90,
      speedScale: r.scale,
      gatesCleared: 0,
      finished: false,
    });
  }

  const resetRace = (playerSpec: AircraftSpec) => {
    let idx = 0;
    for (const u of units) {
      if (!u.isRacer) continue;
      const cfg = racerConfigs[idx++];
      u.position.set(cfg.offsetX, 175, -340 - idx * 12);
      u.headingRad = 0;
      u.speedMs = playerSpec.maxSpeedMs * u.speedScale;
      u.gatesCleared = 0;
      u.finished = false;
    }
  };

  const _targetVec = new THREE.Vector3();
  const _lookEuler = new THREE.Euler(0, 0, 0, 'YXZ');

  const update = (
    dt: number,
    elapsed: number,
    flightMode: FlightMode,
    playerSpec: AircraftSpec,
    raceGates: THREE.Vector3[],
    sceneId: SceneId,
  ): AiPlaneSnapshot[] => {
    const snapshots: AiPlaneSnapshot[] = [];

    for (const u of units) {
      if (u.isRacer) {
        u.mesh.visible = flightMode === 'race';
        if (flightMode !== 'race') continue;

        if (!u.finished && raceGates.length > 0) {
          const gateIdx = Math.min(u.gatesCleared, raceGates.length - 1);
          const target = raceGates[gateIdx];
          const dx = target.x - u.position.x;
          const dy = target.y - u.position.y;
          const dz = target.z - u.position.z;
          const dist = Math.hypot(dx, dy, dz);

          const desiredYaw = Math.atan2(-dx, -dz);
          let diff = desiredYaw - u.headingRad;
          while (diff > Math.PI) diff -= Math.PI * 2;
          while (diff < -Math.PI) diff += Math.PI * 2;

          const turnRate = 1.45;
          const stepYaw = THREE.MathUtils.clamp(diff, -turnRate * dt, turnRate * dt);
          u.headingRad += stepYaw;

          const targetSpeed = playerSpec.maxSpeedMs * u.speedScale;
          u.speedMs = THREE.MathUtils.damp(u.speedMs, targetSpeed, 2.0, dt);

          const vx = -Math.sin(u.headingRad) * u.speedMs;
          const vz = -Math.cos(u.headingRad) * u.speedMs;
          const pitchSlope = THREE.MathUtils.clamp(dy / Math.max(80, dist), -0.35, 0.35);
          const vy = u.speedMs * pitchSlope;

          u.position.x += vx * dt;
          u.position.y += vy * dt;
          u.position.z += vz * dt;

          const bankAngle = THREE.MathUtils.clamp(-diff * 0.85, -0.78, 0.78);
          _lookEuler.set(pitchSlope * 0.7, u.headingRad, bankAngle, 'YXZ');
          u.mesh.quaternion.setFromEuler(_lookEuler);

          if (dist < 64) {
            u.gatesCleared += 1;
            if (u.gatesCleared >= raceGates.length) {
              u.finished = true;
            }
          }
        } else {
          // Cruise smoothly past finish gate
          const vx = -Math.sin(u.headingRad) * u.speedMs;
          const vz = -Math.cos(u.headingRad) * u.speedMs;
          u.position.x += vx * dt;
          u.position.z += vz * dt;
        }

        u.mesh.position.copy(u.position);
      } else {
        // Ambient Traffic Patrol Orbit (cleared from the sky during a dogfight)
        u.mesh.visible = flightMode !== 'dogfight';
        if (flightMode === 'dogfight') continue;
        const cx = u.orbitCenter!.x;
        const cz = u.orbitCenter!.y;
        const rx = u.orbitRadiusX!;
        const rz = u.orbitRadiusZ!;
        const dir = u.orbitDir!;
        const avgR = (rx + rz) * 0.5;
        const omega = (u.speedMs / avgR) * dir;
        const tAngle = u.orbitPhase! + elapsed * omega;

        const nextX = cx + Math.cos(tAngle) * rx;
        const nextZ = cz + Math.sin(tAngle) * rz;
        const tangentX = -Math.sin(tAngle) * rx * dir;
        const tangentZ = Math.cos(tAngle) * rz * dir;

        const minTerrain = getTerrainHeight(nextX, nextZ, sceneId) + 75;
        const targetY = Math.max(u.orbitAlt!, minTerrain);
        u.position.y = THREE.MathUtils.damp(u.position.y, targetY, 2.5, dt);
        u.position.x = nextX;
        u.position.z = nextZ;

        u.headingRad = Math.atan2(-tangentX, -tangentZ);
        const bank = dir * -0.24;
        _lookEuler.set(0, u.headingRad, bank, 'YXZ');
        u.mesh.position.copy(u.position);
        u.mesh.quaternion.setFromEuler(_lookEuler);
      }

      if (u.propeller) {
        u.propeller.rotation.z += 38 * dt;
      }

      let hdgDeg = THREE.MathUtils.radToDeg(-u.headingRad);
      if (hdgDeg < 0) hdgDeg += 360;
      hdgDeg %= 360;

      snapshots.push({
        id: u.id,
        callsign: u.callsign,
        x: u.position.x,
        y: u.position.y,
        z: u.position.z,
        headingDeg: hdgDeg,
        isRacer: u.isRacer,
        gatesCleared: u.gatesCleared,
        finished: u.finished,
      });
    }

    // Silence unused _targetVec warning cleanly
    void _targetVec;
    return snapshots;
  };

  return { resetRace, update };
}
