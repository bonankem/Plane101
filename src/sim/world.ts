import * as THREE from 'three';
import { PassengerPhase, SceneId } from '../types/flight';

export const RUNWAY_LENGTH = 2200;
export const RUNWAY_WIDTH = 52;
export const RUNWAY_ELEVATION = 2.0;

export const BOARDING_GATE_POS = new THREE.Vector3(165, RUNWAY_ELEVATION, -30);
export const BOARDING_GATE_RADIUS = 28;

export const DEST_AIRPORT_X = -2600;
export const DEST_AIRPORT_Z = -3400;
export const DEST_RUNWAY_LENGTH = 1650;
export const DEST_RUNWAY_WIDTH = 48;
export const DEST_AIRPORT_POS = new THREE.Vector3(DEST_AIRPORT_X, RUNWAY_ELEVATION, DEST_AIRPORT_Z);

export interface ObstacleCollider {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  minZ: number;
  maxZ: number;
  sceneId: SceneId | 'shared';
  label: string;
}

function hash2(x: number, z: number): number {
  const s = Math.sin(x * 127.1 + z * 311.7) * 43758.5453123;
  return s - Math.floor(s);
}

function noise2(x: number, z: number): number {
  const ix = Math.floor(x);
  const iz = Math.floor(z);
  const fx = x - ix;
  const fz = z - iz;
  const ux = fx * fx * (3 - 2 * fx);
  const uz = fz * fz * (3 - 2 * fz);

  const a = hash2(ix, iz);
  const b = hash2(ix + 1, iz);
  const c = hash2(ix, iz + 1);
  const d = hash2(ix + 1, iz + 1);

  return a + (b - a) * ux + (c - a) * uz + (a - b - c + d) * ux * uz;
}

function fbm(x: number, z: number): number {
  let val = 0;
  let amp = 0.5;
  let freq = 1;
  for (let i = 0; i < 4; i++) {
    val += amp * noise2(x * freq, z * freq);
    freq *= 2.04;
    amp *= 0.48;
  }
  return val;
}

export function getTerrainHeight(x: number, z: number, sceneId: SceneId = 'city'): number {
  const dxAirport = Math.max(0, Math.abs(x) - 270);
  const dzAirport = Math.max(0, Math.abs(z) - 1450);
  const airportDist = Math.hypot(dxAirport, dzAirport);
  const originBlend = THREE.MathUtils.smoothstep(airportDist, 0, 500);

  const dxDest = Math.max(0, Math.abs(x - DEST_AIRPORT_X) - 210);
  const dzDest = Math.max(0, Math.abs(z - DEST_AIRPORT_Z) - 1080);
  const destDist = Math.hypot(dxDest, dzDest);
  const destBlend = THREE.MathUtils.smoothstep(destDist, 0, 480);

  const airportBlend = Math.min(originBlend, destBlend);

  if (sceneId === 'city') {
    const bayDrop = x < -1100 ? THREE.MathUtils.smoothstep(-x, 1100, 1800) * 28 : 0;
    const eastHills =
      x > 2800 ? fbm(x * 0.00045, z * 0.00045) * THREE.MathUtils.smoothstep(x, 2800, 5200) * 320 : 0;
    const northHills =
      z < -3400 ? fbm(x * 0.00045, z * 0.00045) * THREE.MathUtils.smoothstep(-z, 3400, 5800) * 260 : 0;
    const raw = Math.max(-18, RUNWAY_ELEVATION + eastHills + northHills - bayDrop);
    return THREE.MathUtils.lerp(RUNWAY_ELEVATION, raw, airportBlend);
  }

  if (sceneId === 'canyon') {
    const riverX = -950 + Math.sin(z * 0.00095) * 420;
    const distRiver = Math.abs(x - riverX);
    const riverCarve = distRiver < 260 ? (1 - THREE.MathUtils.smoothstep(distRiver, 60, 260)) * 32 : 0;

    const mesaRaw = fbm(x * 0.00062 + 3.1, z * 0.00062 + 7.4);
    const stepped = Math.floor(mesaRaw * 5.2) / 5.2;
    const mesaBlend = THREE.MathUtils.lerp(mesaRaw, stepped, 0.72);
    const eastLift = x > 650 ? THREE.MathUtils.smoothstep(x, 650, 3200) * 380 : 0;
    const westLift = x < -1400 ? THREE.MathUtils.smoothstep(-x, 1400, 3800) * 290 : 0;
    const raw = Math.max(-14, 14 + mesaBlend * (160 + eastLift + westLift) - riverCarve);
    return THREE.MathUtils.lerp(RUNWAY_ELEVATION, raw, airportBlend);
  }

  const coastalDip = x < -1250 ? THREE.MathUtils.smoothstep(-x, 1250, 2400) * 65 : 0;
  const n1 = fbm(x * 0.00055 + 11.3, z * 0.00055 + 4.7);
  const ridgeRaw = Math.abs(n1 - 0.5) * 2.0;
  const mountainFactor = Math.pow(1 - ridgeRaw, 1.85);

  const eastLift = x > 800 ? THREE.MathUtils.smoothstep(x, 800, 4800) * 620 : 0;
  const northSouthLift =
    Math.abs(z) > 2200 ? THREE.MathUtils.smoothstep(Math.abs(z), 2200, 6200) * 520 : 0;

  const baseHills = n1 * 95 + mountainFactor * (140 + eastLift + northSouthLift);
  const rawHeight = Math.max(-18, baseHills - coastalDip);
  return THREE.MathUtils.lerp(RUNWAY_ELEVATION, rawHeight, airportBlend);
}

export function isOnRunwaySurface(x: number, z: number): boolean {
  return Math.abs(x) <= RUNWAY_WIDTH * 0.55 && Math.abs(z) <= RUNWAY_LENGTH * 0.51;
}

export function isOnDestRunwaySurface(x: number, z: number): boolean {
  return (
    Math.abs(x - DEST_AIRPORT_X) <= DEST_RUNWAY_WIDTH * 0.65 &&
    Math.abs(z - DEST_AIRPORT_Z) <= DEST_RUNWAY_LENGTH * 0.54
  );
}

export interface WorldHandles {
  group: THREE.Group;
  waypointPositions: THREE.Vector3[];
  colliders: ObstacleCollider[];
  updateWorldVisuals: (
    time: number,
    planePos: THREE.Vector3,
    sceneId: SceneId,
    lightsOn: boolean,
    nightFactor: number,
    windDirDeg: number,
    windSpeedKts: number,
    clearedCount: number,
    showRings: boolean,
    passengerMode: boolean,
    passengerPhase: PassengerPhase,
    boardingProgress: number,
  ) => void;
}

function buildTerrainMesh(sceneId: SceneId, detailTex: THREE.Texture): THREE.Mesh {
  const worldSize = 18000;
  const segments = 165;
  const geo = new THREE.PlaneGeometry(worldSize, worldSize, segments, segments);
  geo.rotateX(-Math.PI / 2);

  const posAttr = geo.attributes.position as THREE.BufferAttribute;
  const colors = new Float32Array(posAttr.count * 3);
  const tmpColor = new THREE.Color();

  for (let i = 0; i < posAttr.count; i++) {
    const x = posAttr.getX(i);
    const z = posAttr.getZ(i);
    const h = getTerrainHeight(x, z, sceneId);
    posAttr.setY(i, h);

    if (sceneId === 'city') {
      if (h < 0.8) {
        tmpColor.setHex(0x94a3b8);
      } else if (h < 10) {
        const isPark = noise2(x * 0.002, z * 0.002) > 0.58;
        tmpColor.setHex(isPark ? 0x3f6212 : 0x334155);
      } else if (h < 120) {
        tmpColor.setHex(0x365314).lerp(new THREE.Color(0x4d7c0f), hash2(x * 0.01, z * 0.01) * 0.5);
      } else {
        tmpColor.setHex(0x475569);
      }
    } else if (sceneId === 'canyon') {
      if (h < 1.5) {
        tmpColor.setHex(0x9a3412);
      } else if (h < 35) {
        tmpColor.setHex(0xd97706).lerp(new THREE.Color(0xb45309), hash2(x * 0.01, z * 0.01) * 0.6);
      } else if (h < 130) {
        const band = Math.sin(h * 0.22) * 0.5 + 0.5;
        tmpColor.setHex(0xc2410c).lerp(new THREE.Color(0xea580c), band);
      } else {
        tmpColor.setHex(0x9a3412).lerp(new THREE.Color(0xfdba74), THREE.MathUtils.smoothstep(h, 130, 320));
      }
    } else {
      if (h < 0.8) {
        tmpColor.setHex(0xc2b280);
      } else if (h < 18) {
        tmpColor.setHex(0x3f6212).lerp(new THREE.Color(0x4d7c0f), hash2(x * 0.01, z * 0.01) * 0.6);
      } else if (h < 160) {
        tmpColor.setHex(0x365314).lerp(new THREE.Color(0x57534e), THREE.MathUtils.smoothstep(h, 40, 160));
      } else if (h < 390) {
        tmpColor.setHex(0x57534e).lerp(new THREE.Color(0x78716c), THREE.MathUtils.smoothstep(h, 160, 390));
      } else {
        tmpColor.setHex(0x94a3b8).lerp(new THREE.Color(0xf8fafc), THREE.MathUtils.smoothstep(h, 390, 520));
      }
    }

    colors[i * 3] = tmpColor.r;
    colors[i * 3 + 1] = tmpColor.g;
    colors[i * 3 + 2] = tmpColor.b;
  }

  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.computeVertexNormals();

  const mat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    map: detailTex,
    roughness: 0.92,
    metalness: 0.04,
  });

  const mesh = new THREE.Mesh(geo, mat);
  mesh.receiveShadow = true;
  return mesh;
}

function createPassengerFigure(shirtColor: number, pantsColor: number): THREE.Group {
  const person = new THREE.Group();
  const skinMat = new THREE.MeshStandardMaterial({ color: 0xf1c27d, roughness: 0.7 });
  const shirtMat = new THREE.MeshStandardMaterial({ color: shirtColor, roughness: 0.8 });
  const pantsMat = new THREE.MeshStandardMaterial({ color: pantsColor, roughness: 0.85 });

  const head = new THREE.Mesh(new THREE.SphereGeometry(0.18, 10, 10), skinMat);
  head.position.y = 1.56;

  const torso = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.56, 0.24), shirtMat);
  torso.position.y = 1.12;
  torso.castShadow = true;

  const leftLeg = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.68, 0.16), pantsMat);
  leftLeg.position.set(-0.1, 0.44, 0);
  const rightLeg = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.68, 0.16), pantsMat);
  rightLeg.position.set(0.1, 0.44, 0);

  const bag = new THREE.Mesh(
    new THREE.BoxGeometry(0.16, 0.36, 0.26),
    new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.5 }),
  );
  bag.position.set(0.28, 0.24, 0);

  person.add(head, torso, leftLeg, rightLeg, bag);
  person.userData = { leftLeg, rightLeg };
  return person;
}

export function buildFlightWorld(
  runwayTexture: THREE.Texture,
  skyscraperTextures: { map: THREE.CanvasTexture; emissiveMap: THREE.CanvasTexture },
  terrainDetailTex: THREE.Texture,
): WorldHandles {
  const group = new THREE.Group();
  const colliders: ObstacleCollider[] = [];

  const addBoxCollider = (
    cx: number,
    cy: number,
    cz: number,
    w: number,
    h: number,
    d: number,
    sceneId: SceneId | 'shared',
    label: string,
  ) => {
    colliders.push({
      minX: cx - w * 0.5,
      maxX: cx + w * 0.5,
      minY: cy - h * 0.5,
      maxY: cy + h * 0.5,
      minZ: cz - d * 0.5,
      maxZ: cz + d * 0.5,
      sceneId,
      label,
    });
  };

  // 1. Pre-built Terrains per Scene
  const cityTerrain = buildTerrainMesh('city', terrainDetailTex);
  const alpineTerrain = buildTerrainMesh('alpine', terrainDetailTex);
  const canyonTerrain = buildTerrainMesh('canyon', terrainDetailTex);

  const cityGroup = new THREE.Group();
  const alpineGroup = new THREE.Group();
  const canyonGroup = new THREE.Group();

  cityGroup.add(cityTerrain);
  alpineGroup.add(alpineTerrain);
  canyonGroup.add(canyonTerrain);
  group.add(cityGroup, alpineGroup, canyonGroup);

  // 2. Shared Water Plane
  const waterGeo = new THREE.PlaneGeometry(18000, 18000);
  waterGeo.rotateX(-Math.PI / 2);
  const waterMat = new THREE.MeshPhysicalMaterial({
    color: 0x0369a1,
    roughness: 0.16,
    metalness: 0.38,
    clearcoat: 0.85,
    clearcoatRoughness: 0.12,
  });
  const waterMesh = new THREE.Mesh(waterGeo, waterMat);
  waterMesh.position.y = 0;
  waterMesh.receiveShadow = true;
  group.add(waterMesh);

  // 3. Origin Airport Runway 36/18 + Apron + Passenger Boarding Terminal
  const runwayMat = new THREE.MeshStandardMaterial({
    map: runwayTexture,
    roughness: 0.78,
    metalness: 0.06,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  const runwayMesh = new THREE.Mesh(new THREE.PlaneGeometry(RUNWAY_WIDTH, RUNWAY_LENGTH), runwayMat);
  runwayMesh.rotation.x = -Math.PI / 2;
  runwayMesh.position.set(0, RUNWAY_ELEVATION + 0.06, 0);
  runwayMesh.receiveShadow = true;
  group.add(runwayMesh);

  const tarmacMat = new THREE.MeshStandardMaterial({
    color: 0x334155,
    roughness: 0.85,
    metalness: 0.05,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  const taxiway = new THREE.Mesh(new THREE.PlaneGeometry(24, RUNWAY_LENGTH - 200), tarmacMat);
  taxiway.rotation.x = -Math.PI / 2;
  taxiway.position.set(95, RUNWAY_ELEVATION + 0.04, 0);
  taxiway.receiveShadow = true;
  group.add(taxiway);

  for (const zConn of [-850, -30, 320, 850]) {
    const conn = new THREE.Mesh(new THREE.PlaneGeometry(88, 22), tarmacMat);
    conn.rotation.x = -Math.PI / 2;
    conn.position.set(55, RUNWAY_ELEVATION + 0.04, zConn);
    conn.receiveShadow = true;
    group.add(conn);
  }

  const apron = new THREE.Mesh(new THREE.PlaneGeometry(155, 520), tarmacMat);
  apron.rotation.x = -Math.PI / 2;
  apron.position.set(172, RUNWAY_ELEVATION + 0.04, 110);
  apron.receiveShadow = true;
  group.add(apron);

  const taxiStripeMat = new THREE.MeshBasicMaterial({ color: 0xf59e0b });
  const gateLeadLine = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 285), taxiStripeMat);
  gateLeadLine.rotation.x = -Math.PI / 2;
  gateLeadLine.position.set(165, RUNWAY_ELEVATION + 0.08, 102);
  group.add(gateLeadLine);

  const hangarBodyMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.55, metalness: 0.35 });
  const hangarRoofMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.45, metalness: 0.6 });
  for (let i = 0; i < 2; i++) {
    const hangar = new THREE.Group();
    const hz = 130 + i * 95;
    hangar.position.set(222, RUNWAY_ELEVATION, hz);
    const walls = new THREE.Mesh(new THREE.BoxGeometry(36, 13, 52), hangarBodyMat);
    walls.position.y = 6.5;
    walls.castShadow = true;
    walls.receiveShadow = true;
    const roof = new THREE.Mesh(new THREE.BoxGeometry(38, 2.2, 54), hangarRoofMat);
    roof.position.y = 13.6;
    roof.castShadow = true;
    const door = new THREE.Mesh(
      new THREE.BoxGeometry(0.6, 10, 36),
      new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.5, metalness: 0.5 }),
    );
    door.position.set(-18.1, 5, 0);
    hangar.add(walls, roof, door);
    group.add(hangar);
    addBoxCollider(222, RUNWAY_ELEVATION + 7, hz, 38, 14.5, 54, 'shared', 'Airport Hangar');
  }

  // Passenger Onboarding Terminal Building at (x = 224, z = -30)
  const terminalGroup = new THREE.Group();
  terminalGroup.position.set(224, RUNWAY_ELEVATION, -30);

  const termConcourse = new THREE.Mesh(new THREE.BoxGeometry(34, 11, 78), hangarBodyMat);
  termConcourse.position.y = 5.5;
  termConcourse.castShadow = true;
  termConcourse.receiveShadow = true;

  const termGlass = new THREE.Mesh(
    new THREE.BoxGeometry(1.2, 7.5, 68),
    new THREE.MeshStandardMaterial({
      color: 0x0ea5e9,
      emissive: 0x38bdf8,
      emissiveIntensity: 0.35,
      roughness: 0.15,
      metalness: 0.5,
    }),
  );
  termGlass.position.set(-17.1, 5.2, 0);

  const termRoof = new THREE.Mesh(new THREE.BoxGeometry(44, 1.8, 84), hangarRoofMat);
  termRoof.position.set(-3, 11.8, 0);
  termRoof.castShadow = true;

  const boardingWalkway = new THREE.Mesh(new THREE.BoxGeometry(24, 3.6, 5.2), hangarBodyMat);
  boardingWalkway.position.set(-28, 2.1, 0);
  boardingWalkway.castShadow = true;

  const gateSign = new THREE.Mesh(
    new THREE.BoxGeometry(1.5, 3.4, 14),
    new THREE.MeshBasicMaterial({ color: 0x10b981 }),
  );
  gateSign.position.set(-18.5, 10.2, 0);

  terminalGroup.add(termConcourse, termGlass, termRoof, boardingWalkway, gateSign);
  group.add(terminalGroup);
  addBoxCollider(224, RUNWAY_ELEVATION + 6.5, -30, 38, 13, 82, 'shared', 'Passenger Terminal');

  // Glowing Ground Ring & Beacon at Passenger Boarding Gate A1 (165, -30)
  const boardingZoneGroup = new THREE.Group();
  boardingZoneGroup.position.set(BOARDING_GATE_POS.x, RUNWAY_ELEVATION + 0.14, BOARDING_GATE_POS.z);

  const gateRingMat = new THREE.MeshBasicMaterial({
    color: 0x10b981,
    side: THREE.DoubleSide,
    transparent: true,
    opacity: 0.85,
  });
  const gateRing = new THREE.Mesh(new THREE.RingGeometry(15, 18.5, 36), gateRingMat);
  gateRing.rotation.x = -Math.PI / 2;

  const gateBeaconBeam = new THREE.Mesh(
    new THREE.CylinderGeometry(1.2, 4.5, 95, 16, 1, true),
    new THREE.MeshBasicMaterial({
      color: 0x10b981,
      transparent: true,
      opacity: 0.2,
      side: THREE.DoubleSide,
      depthWrite: false,
    }),
  );
  gateBeaconBeam.position.y = 47.5;
  boardingZoneGroup.add(gateRing, gateBeaconBeam);
  group.add(boardingZoneGroup);

  // 8 Animated 3D Passengers
  const passengerGroup = new THREE.Group();
  const passengerMeshes: THREE.Group[] = [];
  const shirtPalette = [0x38bdf8, 0xf59e0b, 0xec4899, 0x10b981, 0xa855f7, 0xef4444, 0xf97316, 0x14b8a6];
  const pantsPalette = [0x1e293b, 0x334155, 0x0f172a, 0x475569];

  for (let i = 0; i < 8; i++) {
    const p = createPassengerFigure(shirtPalette[i % shirtPalette.length], pantsPalette[i % pantsPalette.length]);
    const waitX = 197 + (i % 2) * 2.2;
    const waitZ = -38 + Math.floor(i / 2) * 5.2;
    p.position.set(waitX, RUNWAY_ELEVATION, waitZ);
    p.rotation.y = Math.PI / 2;
    p.userData.waitPos = new THREE.Vector3(waitX, RUNWAY_ELEVATION, waitZ);
    passengerMeshes.push(p);
    passengerGroup.add(p);
  }
  group.add(passengerGroup);

  // Origin Control Tower
  const towerGroup = new THREE.Group();
  towerGroup.position.set(170, RUNWAY_ELEVATION, -135);
  const shaft = new THREE.Mesh(new THREE.CylinderGeometry(3.8, 5.2, 34, 12), hangarBodyMat);
  shaft.position.y = 17;
  shaft.castShadow = true;
  const cabMat = new THREE.MeshStandardMaterial({
    color: 0x0ea5e9,
    emissive: 0x38bdf8,
    emissiveIntensity: 0.1,
    roughness: 0.2,
    metalness: 0.3,
  });
  const cab = new THREE.Mesh(new THREE.CylinderGeometry(8.5, 6.2, 6.5, 10), cabMat);
  cab.position.y = 36.5;
  const cabRoof = new THREE.Mesh(new THREE.ConeGeometry(9.6, 3.2, 10), hangarRoofMat);
  cabRoof.position.y = 41.2;
  const radarDish = new THREE.Mesh(
    new THREE.BoxGeometry(6.5, 0.9, 1.4),
    new THREE.MeshStandardMaterial({ color: 0xf59e0b, roughness: 0.3, metalness: 0.7 }),
  );
  radarDish.position.y = 43.4;
  towerGroup.add(shaft, cab, cabRoof, radarDish);
  group.add(towerGroup);
  addBoxCollider(170, RUNWAY_ELEVATION + 22, -135, 14, 44, 14, 'shared', 'Air Traffic Control Tower');

  // Windsock near Runway 36 threshold
  const sockGroup = new THREE.Group();
  sockGroup.position.set(-42, RUNWAY_ELEVATION, 960);
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.18, 9, 8), hangarBodyMat);
  pole.position.y = 4.5;
  const windsockCone = new THREE.Mesh(
    new THREE.ConeGeometry(0.65, 3.8, 12),
    new THREE.MeshStandardMaterial({ color: 0xf97316, roughness: 0.65 }),
  );
  windsockCone.rotation.x = Math.PI / 2;
  const sockPivot = new THREE.Group();
  sockPivot.position.set(0, 8.6, 0);
  windsockCone.position.set(0, 0, 1.9);
  sockPivot.add(windsockCone);
  sockGroup.add(pole, sockPivot);
  group.add(sockGroup);

  // Runway Lights + PAPI
  const runwayLightsGroup = new THREE.Group();
  const edgeMat = new THREE.MeshBasicMaterial({ color: 0xfef3c7 });
  const threshGreenMat = new THREE.MeshBasicMaterial({ color: 0x22c55e });
  const threshRedMat = new THREE.MeshBasicMaterial({ color: 0xef4444 });
  const lightGeo = new THREE.SphereGeometry(0.68, 6, 6);

  for (let z = -RUNWAY_LENGTH / 2; z <= RUNWAY_LENGTH / 2; z += 85) {
    for (const side of [-1, 1]) {
      const m = new THREE.Mesh(lightGeo, edgeMat);
      m.position.set(side * (RUNWAY_WIDTH / 2 + 2.2), RUNWAY_ELEVATION + 0.55, z);
      runwayLightsGroup.add(m);
    }
  }
  for (let x = -RUNWAY_WIDTH / 2; x <= RUNWAY_WIDTH / 2; x += 6.5) {
    const south = new THREE.Mesh(lightGeo, threshGreenMat);
    south.position.set(x, RUNWAY_ELEVATION + 0.55, RUNWAY_LENGTH / 2 + 2);
    const north = new THREE.Mesh(lightGeo, threshRedMat);
    north.position.set(x, RUNWAY_ELEVATION + 0.55, -RUNWAY_LENGTH / 2 - 2);
    runwayLightsGroup.add(south, north);
  }
  for (let z = RUNWAY_LENGTH / 2 + 60; z <= RUNWAY_LENGTH / 2 + 660; z += 60) {
    const lead = new THREE.Mesh(new THREE.SphereGeometry(0.95, 6, 6), new THREE.MeshBasicMaterial({ color: 0xf8fafc }));
    lead.position.set(0, RUNWAY_ELEVATION + 1.2, z);
    runwayLightsGroup.add(lead);
  }
  group.add(runwayLightsGroup);

  const papiLights: THREE.Mesh[] = [];
  for (let i = 0; i < 4; i++) {
    const housing = new THREE.Mesh(new THREE.BoxGeometry(2.6, 1.4, 2.0), hangarRoofMat);
    housing.position.set(-38 - i * 4.2, RUNWAY_ELEVATION + 0.7, 720);
    const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.85, 8, 8), new THREE.MeshBasicMaterial({ color: 0xffffff }));
    bulb.position.set(-38 - i * 4.2, RUNWAY_ELEVATION + 1.0, 721.1);
    papiLights.push(bulb);
    group.add(housing, bulb);
  }

  // 3B. DESTINATION REGIONAL AIRPORT
  const destGroup = new THREE.Group();
  destGroup.position.set(DEST_AIRPORT_X, 0, DEST_AIRPORT_Z);

  const destRunway = new THREE.Mesh(
    new THREE.PlaneGeometry(DEST_RUNWAY_WIDTH, DEST_RUNWAY_LENGTH),
    runwayMat,
  );
  destRunway.rotation.x = -Math.PI / 2;
  destRunway.position.set(0, RUNWAY_ELEVATION + 0.06, 0);
  destRunway.receiveShadow = true;
  destGroup.add(destRunway);

  const destApron = new THREE.Mesh(new THREE.PlaneGeometry(110, 240), tarmacMat);
  destApron.rotation.x = -Math.PI / 2;
  destApron.position.set(95, RUNWAY_ELEVATION + 0.04, 0);
  destApron.receiveShadow = true;
  destGroup.add(destApron);

  const destTerminal = new THREE.Mesh(new THREE.BoxGeometry(32, 10, 72), hangarBodyMat);
  destTerminal.position.set(140, RUNWAY_ELEVATION + 5, 0);
  destTerminal.castShadow = true;
  const destTower = new THREE.Mesh(new THREE.CylinderGeometry(3.5, 4.8, 30, 10), hangarBodyMat);
  destTower.position.set(130, RUNWAY_ELEVATION + 15, -65);
  const destCab = new THREE.Mesh(new THREE.CylinderGeometry(7.2, 5.2, 5.5, 10), cabMat);
  destCab.position.set(130, RUNWAY_ELEVATION + 32, -65);
  destGroup.add(destTerminal, destTower, destCab);

  addBoxCollider(DEST_AIRPORT_X + 140, RUNWAY_ELEVATION + 5, DEST_AIRPORT_Z, 32, 10, 72, 'shared', 'Destination Terminal');
  addBoxCollider(DEST_AIRPORT_X + 130, RUNWAY_ELEVATION + 18, DEST_AIRPORT_Z - 65, 13, 36, 13, 'shared', 'Destination Control Tower');

  const destLights = new THREE.Group();
  for (let z = -DEST_RUNWAY_LENGTH / 2; z <= DEST_RUNWAY_LENGTH / 2; z += 90) {
    for (const side of [-1, 1]) {
      const m = new THREE.Mesh(lightGeo, edgeMat);
      m.position.set(side * (DEST_RUNWAY_WIDTH / 2 + 2), RUNWAY_ELEVATION + 0.6, z);
      destLights.add(m);
    }
  }
  destGroup.add(destLights);

  const destBeaconSpire = new THREE.Mesh(
    new THREE.CylinderGeometry(2.5, 18, 420, 16, 1, true),
    new THREE.MeshBasicMaterial({
      color: 0xf59e0b,
      transparent: true,
      opacity: 0.22,
      side: THREE.DoubleSide,
      depthWrite: false,
    }),
  );
  destBeaconSpire.position.set(0, RUNWAY_ELEVATION + 210, 0);
  destGroup.add(destBeaconSpire);
  group.add(destGroup);

  // 4A. CITYSCAPE PROPS + BUILDING COLLIDERS
  const bldgCount = 240;
  const bldgGeo = new THREE.BoxGeometry(1, 1, 1);
  bldgGeo.translate(0, 0.5, 0);
  const bldgMat = new THREE.MeshStandardMaterial({
    map: skyscraperTextures.map,
    emissiveMap: skyscraperTextures.emissiveMap,
    emissive: new THREE.Color(0xffffff),
    emissiveIntensity: 0,
    roughness: 0.32,
    metalness: 0.62,
  });
  const bldgInstanced = new THREE.InstancedMesh(bldgGeo, bldgMat, bldgCount);
  bldgInstanced.castShadow = true;
  bldgInstanced.receiveShadow = true;

  const beaconGeo = new THREE.SphereGeometry(1.4, 6, 6);
  const beaconMat = new THREE.MeshBasicMaterial({ color: 0xef4444 });
  const beaconsInstanced = new THREE.InstancedMesh(beaconGeo, beaconMat, bldgCount);

  const dummy = new THREE.Object3D();
  const tmpColor = new THREE.Color();
  let bPlaced = 0;
  let bBeacons = 0;

  for (let i = 0; i < 1200 && bPlaced < bldgCount; i++) {
    const inMidtown = i % 3 === 0;
    const bx = inMidtown ? -980 + hash2(i, 1.7) * 560 : 440 + hash2(i, 2.3) * 1850;
    const bz = inMidtown ? -1950 + hash2(i, 3.1) * 2300 : -2350 + hash2(i, 4.9) * 3200;

    const gx = Math.round(bx / 115) * 115 + (hash2(i, 6.2) - 0.5) * 18;
    const gz = Math.round(bz / 115) * 115 + (hash2(i, 7.8) - 0.5) * 18;

    if (Math.abs(gx) < 380) continue;

    const distCore = Math.hypot(gx - 950, gz + 950);
    const coreFactor = Math.max(0.25, 1 - distCore / 2200);
    const height = 38 + Math.pow(hash2(i, 8.5), 1.6) * 245 * coreFactor;
    const width = 34 + hash2(i, 9.1) * 36;
    const depth = 34 + hash2(i, 5.4) * 36;
    const rotQuarter = Math.floor(hash2(i, 10.1) * 4);

    dummy.position.set(gx, RUNWAY_ELEVATION, gz);
    dummy.scale.set(width, height, depth);
    dummy.rotation.y = (rotQuarter * Math.PI) / 2;
    dummy.updateMatrix();
    bldgInstanced.setMatrixAt(bPlaced, dummy.matrix);

    const effW = rotQuarter % 2 === 1 ? depth : width;
    const effD = rotQuarter % 2 === 1 ? width : depth;
    addBoxCollider(
      gx,
      RUNWAY_ELEVATION + height * 0.5,
      gz,
      effW,
      height,
      effD,
      'city',
      height > 140 ? 'Downtown Skyscraper' : 'City Tower',
    );

    const tintRoll = hash2(i, 11.3);
    tmpColor.setHex(tintRoll > 0.6 ? 0xcbd5e1 : tintRoll > 0.3 ? 0x93c5fd : 0x94a3b8);
    bldgInstanced.setColorAt(bPlaced, tmpColor);

    if (height > 115) {
      dummy.position.set(gx, RUNWAY_ELEVATION + height + 2.2, gz);
      dummy.scale.setScalar(1);
      dummy.rotation.set(0, 0, 0);
      dummy.updateMatrix();
      beaconsInstanced.setMatrixAt(bBeacons, dummy.matrix);
      bBeacons++;
    }
    bPlaced++;
  }
  bldgInstanced.count = bPlaced;
  bldgInstanced.instanceMatrix.needsUpdate = true;
  if (bldgInstanced.instanceColor) bldgInstanced.instanceColor.needsUpdate = true;
  bldgInstanced.computeBoundingSphere();

  beaconsInstanced.count = bBeacons;
  beaconsInstanced.instanceMatrix.needsUpdate = true;
  beaconsInstanced.computeBoundingSphere();
  cityGroup.add(bldgInstanced, beaconsInstanced);

  // Suspension Bridge over Harbor Bay + Exact Bridge Deck & Tower Colliders
  const bridgeGroup = new THREE.Group();
  const bridgeSteelMat = new THREE.MeshStandardMaterial({ color: 0xd97706, roughness: 0.42, metalness: 0.65 });
  const bridgeDeckMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.8 });

  const bridgeDeck = new THREE.Mesh(new THREE.BoxGeometry(1900, 3.5, 28), bridgeDeckMat);
  bridgeDeck.position.set(-1950, 38, -850);
  bridgeDeck.castShadow = true;
  bridgeDeck.receiveShadow = true;
  bridgeGroup.add(bridgeDeck);
  addBoxCollider(-1950, 38, -850, 1900, 4.2, 28, 'city', 'Harbor Bridge Deck');

  for (const tx of [-1520, -2380]) {
    for (const tzOffset of [-12, 12]) {
      const leg = new THREE.Mesh(new THREE.BoxGeometry(12, 138, 10), bridgeSteelMat);
      leg.position.set(tx, 69, -850 + tzOffset);
      leg.castShadow = true;
      bridgeGroup.add(leg);
      addBoxCollider(tx, 69, -850 + tzOffset, 12, 138, 10, 'city', 'Harbor Bridge Pylon');
    }
    for (const cy of [72, 118]) {
      const cross = new THREE.Mesh(new THREE.BoxGeometry(10, 8, 28), bridgeSteelMat);
      cross.position.set(tx, cy, -850);
      bridgeGroup.add(cross);
    }
  }

  const bridgeLightsGroup = new THREE.Group();
  const bridgeLampMat = new THREE.MeshBasicMaterial({ color: 0xfde047 });
  for (let lx = -2820; lx <= -1080; lx += 80) {
    const l = new THREE.Mesh(new THREE.SphereGeometry(1.1, 6, 6), bridgeLampMat);
    l.position.set(lx, 41.5, -850);
    bridgeLightsGroup.add(l);
  }
  bridgeGroup.add(bridgeLightsGroup);
  cityGroup.add(bridgeGroup);

  const streetLampGeo = new THREE.SphereGeometry(1.0, 5, 5);
  const streetLampMat = new THREE.MeshBasicMaterial({ color: 0xfbbf24 });
  const streetLamps = new THREE.InstancedMesh(streetLampGeo, streetLampMat, 360);
  let sIdx = 0;
  for (let gx = -900; gx <= 2100 && sIdx < 360; gx += 230) {
    if (Math.abs(gx) < 320) continue;
    for (let gz = -2100; gz <= 900 && sIdx < 360; gz += 140) {
      dummy.position.set(gx + 55, RUNWAY_ELEVATION + 5.5, gz);
      dummy.scale.setScalar(1);
      dummy.updateMatrix();
      streetLamps.setMatrixAt(sIdx, dummy.matrix);
      sIdx++;
    }
  }
  streetLamps.count = sIdx;
  streetLamps.instanceMatrix.needsUpdate = true;
  streetLamps.computeBoundingSphere();
  cityGroup.add(streetLamps);

  // 4B. ALPINE VALLEY FOREST
  const treeCount = 950;
  const treeCrownGeo = new THREE.ConeGeometry(4.5, 16, 7);
  treeCrownGeo.translate(0, 8, 0);
  const treeMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.9, metalness: 0.02 });
  const treesInstanced = new THREE.InstancedMesh(treeCrownGeo, treeMat, treeCount);
  treesInstanced.receiveShadow = true;

  let tPlaced = 0;
  for (let attempt = 0; tPlaced < treeCount && attempt < 6000; attempt++) {
    const tx = (hash2(attempt, 1.3) - 0.5) * 9500;
    const tz = (hash2(attempt, 9.7) - 0.5) * 9500;
    if (Math.abs(tx) < 360 && Math.abs(tz) < 1650) continue;
    if (Math.abs(tx - DEST_AIRPORT_X) < 320 && Math.abs(tz - DEST_AIRPORT_Z) < 1200) continue;
    const ty = getTerrainHeight(tx, tz, 'alpine');
    if (ty < 3 || ty > 235) continue;

    const sc = 0.8 + hash2(attempt, 4.1) * 0.65;
    dummy.position.set(tx, ty - 0.5, tz);
    dummy.scale.set(sc, sc * (0.9 + hash2(attempt, 2.2) * 0.35), sc);
    dummy.rotation.y = hash2(attempt, 6.8) * Math.PI * 2;
    dummy.updateMatrix();
    treesInstanced.setMatrixAt(tPlaced, dummy.matrix);

    tmpColor.setHex(0x14532d).lerp(new THREE.Color(0x365314), hash2(attempt, 5.5));
    treesInstanced.setColorAt(tPlaced, tmpColor);
    tPlaced++;
  }
  treesInstanced.count = tPlaced;
  treesInstanced.instanceMatrix.needsUpdate = true;
  if (treesInstanced.instanceColor) treesInstanced.instanceColor.needsUpdate = true;
  treesInstanced.computeBoundingSphere();
  alpineGroup.add(treesInstanced);

  // 4C. RED ROCK CANYON SPIRES + COLLIDERS
  const rockCount = 320;
  const rockGeo = new THREE.CylinderGeometry(0.65, 1.0, 1, 7);
  rockGeo.translate(0, 0.5, 0);
  const rockMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.94, metalness: 0.03 });
  const rocksInstanced = new THREE.InstancedMesh(rockGeo, rockMat, rockCount);
  rocksInstanced.castShadow = true;
  rocksInstanced.receiveShadow = true;

  let rPlaced = 0;
  for (let attempt = 0; rPlaced < rockCount && attempt < 3000; attempt++) {
    const rx = (hash2(attempt, 3.3) - 0.5) * 8500;
    const rz = (hash2(attempt, 7.1) - 0.5) * 8500;
    if (Math.abs(rx) < 380 && Math.abs(rz) < 1650) continue;
    if (Math.abs(rx - DEST_AIRPORT_X) < 320 && Math.abs(rz - DEST_AIRPORT_Z) < 1200) continue;
    const ry = getTerrainHeight(rx, rz, 'canyon');
    if (ry < 6) continue;

    const rw = 16 + hash2(attempt, 2.7) * 34;
    const rh = 28 + hash2(attempt, 5.9) * 110;
    dummy.position.set(rx, ry - 4, rz);
    dummy.scale.set(rw, rh, rw * (0.8 + hash2(attempt, 4.4) * 0.4));
    dummy.rotation.y = hash2(attempt, 8.2) * Math.PI * 2;
    dummy.updateMatrix();
    rocksInstanced.setMatrixAt(rPlaced, dummy.matrix);

    addBoxCollider(rx, ry - 4 + rh * 0.5, rz, rw * 1.45, rh, rw * 1.45, 'canyon', 'Sandstone Spire');

    tmpColor.setHex(0xb45309).lerp(new THREE.Color(0x9a3412), hash2(attempt, 1.9));
    rocksInstanced.setColorAt(rPlaced, tmpColor);
    rPlaced++;
  }
  rocksInstanced.count = rPlaced;
  rocksInstanced.instanceMatrix.needsUpdate = true;
  if (rocksInstanced.instanceColor) rocksInstanced.instanceColor.needsUpdate = true;
  rocksInstanced.computeBoundingSphere();
  canyonGroup.add(rocksInstanced);

  // 5. 8-Gate Air Race Circuit
  const waypointPositions = [
    new THREE.Vector3(0, 175, -1300),
    new THREE.Vector3(-1250, 210, -1650),
    new THREE.Vector3(-2150, 175, -850),
    new THREE.Vector3(-1350, 260, 450),
    new THREE.Vector3(750, 320, 750),
    new THREE.Vector3(980, 340, -980),
    new THREE.Vector3(450, 250, -2400),
    new THREE.Vector3(0, 150, -1950),
  ];

  const waypointRings: THREE.Mesh[] = [];
  const ringGeo = new THREE.TorusGeometry(42, 2.6, 10, 36);
  for (let i = 0; i < waypointPositions.length; i++) {
    const mat = new THREE.MeshBasicMaterial({
      color: i === 0 ? 0xf59e0b : 0x38bdf8,
      transparent: true,
      opacity: 0.85,
    });
    const ring = new THREE.Mesh(ringGeo, mat);
    ring.position.copy(waypointPositions[i]);
    if (i < waypointPositions.length - 1) {
      ring.lookAt(waypointPositions[i + 1]);
    } else {
      ring.lookAt(0, RUNWAY_ELEVATION + 20, 0);
    }
    waypointRings.push(ring);
    group.add(ring);
  }

  const updateWorldVisuals = (
    time: number,
    planePos: THREE.Vector3,
    sceneId: SceneId,
    lightsOn: boolean,
    nightFactor: number,
    windDirDeg: number,
    windSpeedKts: number,
    clearedCount: number,
    showRings: boolean,
    passengerMode: boolean,
    passengerPhase: PassengerPhase,
    boardingProgress: number,
  ) => {
    cityGroup.visible = sceneId === 'city';
    alpineGroup.visible = sceneId === 'alpine';
    canyonGroup.visible = sceneId === 'canyon';

    radarDish.rotation.y = time * 1.1;

    const windRad = THREE.MathUtils.degToRad(windDirDeg);
    sockPivot.rotation.y = -windRad;
    const droop = THREE.MathUtils.clamp(1 - windSpeedKts / 28, 0.08, 0.72);
    windsockCone.rotation.x = Math.PI / 2 + droop;

    runwayLightsGroup.visible = lightsOn || nightFactor > 0.25;
    cabMat.emissiveIntensity = 0.1 + nightFactor * 0.85;

    if (sceneId === 'city') {
      bldgMat.emissiveIntensity = THREE.MathUtils.clamp(nightFactor * 1.35, 0, 1.35);
      beaconsInstanced.visible = nightFactor > 0.2 && Math.sin(time * 3.5) > 0.15;
      bridgeLightsGroup.visible = nightFactor > 0.2;
      streetLamps.visible = nightFactor > 0.2;
    }

    const showGateBeacon = passengerMode && passengerPhase === 'taxi_to_gate';
    boardingZoneGroup.visible = passengerMode && (passengerPhase === 'taxi_to_gate' || passengerPhase === 'boarding');
    gateBeaconBeam.visible = showGateBeacon;
    gateRingMat.color.setHex(passengerPhase === 'boarding' ? 0xf59e0b : 0x10b981);
    const pulse = 1 + Math.sin(time * 3.8) * 0.06;
    gateRing.scale.setScalar(pulse);

    passengerGroup.visible = passengerMode && (passengerPhase === 'taxi_to_gate' || passengerPhase === 'boarding');
    if (passengerGroup.visible) {
      const targetBoardPos = new THREE.Vector3(planePos.x + 2.5, RUNWAY_ELEVATION, planePos.z);
      for (let i = 0; i < passengerMeshes.length; i++) {
        const pm = passengerMeshes[i];
        const waitPos = pm.userData.waitPos as THREE.Vector3;
        const pStart = i * 0.095;
        const pEnd = pStart + 0.28;
        const localT = THREE.MathUtils.clamp((boardingProgress - pStart) / (pEnd - pStart), 0, 1);

        if (passengerPhase === 'taxi_to_gate' || localT === 0) {
          pm.visible = true;
          pm.position.copy(waitPos);
          pm.position.y = RUNWAY_ELEVATION + Math.abs(Math.sin(time * 2 + i)) * 0.03;
          const { leftLeg, rightLeg } = pm.userData as { leftLeg: THREE.Mesh; rightLeg: THREE.Mesh };
          leftLeg.rotation.x = 0;
          rightLeg.rotation.x = 0;
        } else if (localT >= 1) {
          pm.visible = false;
        } else {
          pm.visible = true;
          pm.position.lerpVectors(waitPos, targetBoardPos, localT);
          pm.lookAt(targetBoardPos.x, RUNWAY_ELEVATION, targetBoardPos.z);
          const stride = Math.sin(time * 10 + i * 1.4) * 0.45;
          const { leftLeg, rightLeg } = pm.userData as { leftLeg: THREE.Mesh; rightLeg: THREE.Mesh };
          leftLeg.rotation.x = stride;
          rightLeg.rotation.x = -stride;
        }
      }
    }

    destBeaconSpire.visible = passengerMode && passengerPhase === 'enroute';
    if (destBeaconSpire.visible) {
      (destBeaconSpire.material as THREE.MeshBasicMaterial).opacity = 0.16 + Math.sin(time * 2.5) * 0.08;
    }

    const distToTouchdown = Math.max(20, planePos.z - 720);
    const heightAboveTouch = Math.max(0, planePos.y - RUNWAY_ELEVATION);
    const glideAngleDeg = THREE.MathUtils.radToDeg(Math.atan2(heightAboveTouch, distToTouchdown));
    const thresholds = [2.45, 2.82, 3.18, 3.55];
    for (let i = 0; i < 4; i++) {
      const mat = papiLights[i].material as THREE.MeshBasicMaterial;
      const isWhite = glideAngleDeg >= thresholds[i];
      mat.color.setHex(isWhite ? 0xffffff : 0xef4444);
    }

    for (let i = 0; i < waypointRings.length; i++) {
      const ring = waypointRings[i];
      ring.visible = showRings && i >= clearedCount;
      const mat = ring.material as THREE.MeshBasicMaterial;
      if (i === clearedCount) {
        mat.color.setHex(0xf59e0b);
        mat.opacity = 0.92;
        ring.scale.setScalar(1 + Math.sin(time * 3.5) * 0.05);
      } else {
        mat.color.setHex(0x38bdf8);
        mat.opacity = 0.48;
        ring.scale.setScalar(1);
      }
    }
  };

  return {
    group,
    waypointPositions,
    colliders,
    updateWorldVisuals,
  };
}
