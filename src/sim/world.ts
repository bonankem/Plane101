import * as THREE from 'three';
import { TERRAIN_GRIDS } from '../data/terrainGrids';
import { PassengerPhase, SceneId } from '../types/flight';

export const RUNWAY_LENGTH = 2200;
export const RUNWAY_WIDTH = 52;
export const RUNWAY_ELEVATION = 2.0;

export const BOARDING_GATE_POS = new THREE.Vector3(165, RUNWAY_ELEVATION, -30);
export const BOARDING_GATE_RADIUS = 28;

type RealScene = 'alpine' | 'canyon' | 'island' | 'arctic';
interface RealCfg {
  /** Real elevation (m) that maps to runway level (relative scenes) */
  ref: number;
  /** Vertical compression so mountains stay flyable */
  vs: number;
  /** true: heights are absolute above sea level (coastal scenes) */
  abs: boolean;
  min: number;
}
const REAL_CFG: Record<RealScene, RealCfg> = {
  alpine: { ref: 800, vs: 0.15, abs: false, min: -18 },
  canyon: { ref: 2099, vs: 0.28, abs: false, min: -420 },
  island: { ref: 0, vs: 0.5, abs: true, min: -18 },
  arctic: { ref: 0, vs: 0.45, abs: true, min: -18 },
};

interface DecodedGrid {
  n: number;
  size: number;
  h: Int16Array;
  min: number;
}
const GRIDS: Record<string, DecodedGrid> = {};
for (const [id, g] of Object.entries(TERRAIN_GRIDS)) {
  const bin = atob(g.data);
  const u8 = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
  const h = new Int16Array(u8.buffer);
  let min = Infinity;
  for (let i = 0; i < h.length; i++) if (h[i] < min) min = h[i];
  GRIDS[id] = { n: g.n, size: g.sizeM, h, min };
}

function sampleGrid(id: RealScene, x: number, z: number): number {
  const g = GRIDS[id];
  const fx = THREE.MathUtils.clamp(((x + g.size / 2) / g.size) * (g.n - 1), 0, g.n - 1.001);
  const fz = THREE.MathUtils.clamp(((z + g.size / 2) / g.size) * (g.n - 1), 0, g.n - 1.001);
  const ix = Math.floor(fx);
  const iz = Math.floor(fz);
  const ux = fx - ix;
  const uz = fz - iz;
  const a = g.h[iz * g.n + ix];
  const b = g.h[iz * g.n + ix + 1];
  const c = g.h[(iz + 1) * g.n + ix];
  const d = g.h[(iz + 1) * g.n + ix + 1];
  return a + (b - a) * ux + (c - a) * uz + (a - b - c + d) * ux * uz;
}

/** Height of the water surface for a scene (the canyon river sits hundreds of metres below the rim). */
export function getWaterLevel(sceneId: SceneId): number {
  if (sceneId === 'canyon') {
    const c = REAL_CFG.canyon;
    return Math.max(c.min, 2 + (GRIDS.canyon.min - c.ref) * c.vs) + 3;
  }
  return 0;
}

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
  /** True for man-made structures that collapse when hit. */
  destructible?: boolean;
  destroyed?: boolean;
  /** Original vertical extent, so the collider can be restored. */
  origMaxY?: number;
  instance?: { mesh: THREE.InstancedMesh; index: number; matrix: THREE.Matrix4; beacon: number };
  object?: THREE.Object3D;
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

  const cfg = REAL_CFG[sceneId as RealScene];
  if (cfg) {
    const e = sampleGrid(sceneId as RealScene, x, z);
    const raw = Math.max(cfg.min, (cfg.abs ? 0 : RUNWAY_ELEVATION) + (e - cfg.ref) * cfg.vs);
    return THREE.MathUtils.lerp(RUNWAY_ELEVATION, raw, airportBlend);
  }
  return RUNWAY_ELEVATION;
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
  /** Begin collapsing a destructible structure; returns false if it can't be demolished. */
  demolish: (colliderIndex: number) => number;
  updateDemolition: (dt: number) => void;
  restoreAll: () => void;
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

function slopeAt(x: number, z: number, sceneId: SceneId): number {
  const e = 60;
  const dx = getTerrainHeight(x + e, z, sceneId) - getTerrainHeight(x - e, z, sceneId);
  const dz = getTerrainHeight(x, z + e, sceneId) - getTerrainHeight(x, z - e, sceneId);
  return Math.hypot(dx, dz) / (2 * e);
}

// CC0 Poly Haven PBR sets (greyscale albedo so biome vertex colours still show), see public/textures/terrain
const PBR_SET: Record<SceneId, string> = {
  city: 'grass',
  alpine: 'rock',
  canyon: 'sand',
  island: 'grass',
  arctic: 'snow',
};
const pbrCache = new Map<string, { albedo: THREE.Texture; normal: THREE.Texture; rough: THREE.Texture }>();
function applyTerrainPbr(mat: THREE.MeshStandardMaterial, set: string) {
  let entry = pbrCache.get(set);
  if (!entry) {
    const loader = new THREE.TextureLoader();
    const prep = (t: THREE.Texture, srgb: boolean) => {
      t.wrapS = t.wrapT = THREE.RepeatWrapping;
      t.repeat.set(480, 480);
      t.anisotropy = 8;
      t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
      return t;
    };
    entry = {
      albedo: prep(loader.load(`/textures/terrain/${set}_albedo.jpg`, () => (mat.needsUpdate = true)), true),
      normal: prep(loader.load(`/textures/terrain/${set}_normal.jpg`), false),
      rough: prep(loader.load(`/textures/terrain/${set}_rough.jpg`), false),
    };
    pbrCache.set(set, entry);
  }
  mat.map = entry.albedo;
  mat.normalMap = entry.normal;
  mat.normalScale.set(0.9, 0.9);
  mat.roughnessMap = entry.rough;
  mat.roughness = 1;
  mat.color.setScalar(1.5);
  mat.envMapIntensity = 0.5;
  mat.needsUpdate = true;
}

const _dryGrass = new THREE.Color(0x8a8a47);
const _deepGreen = new THREE.Color(0x2c4a1e);

function buildTerrainMesh(sceneId: SceneId, detailTex: THREE.Texture): THREE.Mesh {
  const worldSize = 18000;
  const segments = 200;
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

    const slope = sceneId === 'city' ? 0 : slopeAt(x, z, sceneId);
    const jitter = hash2(x * 0.01, z * 0.01);
    if (sceneId === 'city') {
      if (h < 0.8) {
        tmpColor.setHex(0x94a3b8);
      } else if (h < 10) {
        const isPark = noise2(x * 0.002, z * 0.002) > 0.58;
        tmpColor.setHex(isPark ? 0x3f6212 : 0x334155);
      } else if (h < 120) {
        tmpColor.setHex(0x365314).lerp(new THREE.Color(0x4d7c0f), jitter * 0.5);
      } else {
        tmpColor.setHex(0x475569);
      }
    } else if (sceneId === 'canyon') {
      // Real Grand Canyon: pale forested rim, banded red strata, green river banks
      if (h > -22) {
        tmpColor.setHex(0x4d6a2e).lerp(new THREE.Color(0xa8896a), THREE.MathUtils.smoothstep(slope, 0.15, 0.5));
      } else if (h < getWaterLevel('canyon') + 14) {
        tmpColor.setHex(0x56703a).lerp(new THREE.Color(0x8a6a48), jitter * 0.6);
      } else {
        const band = Math.sin(h * 0.28) * 0.5 + 0.5;
        tmpColor.setHex(0xb45309).lerp(new THREE.Color(0xe08a5a), band).lerp(new THREE.Color(0x7c2d12), slope > 0.9 ? 0.45 : 0);
      }
    } else if (sceneId === 'alpine') {
      if (h < 6) {
        tmpColor.setHex(0x5f8a2e).lerp(new THREE.Color(0x4d7c0f), jitter * 0.6);
      } else if (h < 190) {
        const forest = THREE.MathUtils.smoothstep(h, 8, 60);
        tmpColor.setHex(0x5f8a2e).lerp(new THREE.Color(0x2f4f1c), forest);
      } else if (h < 300) {
        tmpColor.setHex(0x5f6b3a).lerp(new THREE.Color(0x78716c), THREE.MathUtils.smoothstep(h, 190, 300));
      } else {
        const snow = THREE.MathUtils.smoothstep(h, 300, 360) * (1 - THREE.MathUtils.smoothstep(slope, 0.8, 1.3));
        tmpColor.setHex(0x78716c).lerp(new THREE.Color(0xf8fafc), snow);
      }
    } else if (sceneId === 'island') {
      if (h < 0.4) {
        tmpColor.setHex(0xd8c58f);
      } else if (h < 4) {
        tmpColor.setHex(0xe7d9a5).lerp(new THREE.Color(0x65a30d), THREE.MathUtils.smoothstep(h, 0.6, 1.8));
      } else if (h < 190) {
        tmpColor.setHex(0x3f7a1d).lerp(new THREE.Color(0x14532d), THREE.MathUtils.smoothstep(h, 10, 120) * (0.5 + jitter * 0.5));
      } else {
        tmpColor.setHex(0x3f6212).lerp(new THREE.Color(0x57534e), THREE.MathUtils.smoothstep(slope, 0.7, 1.4));
      }
    } else {
      // Arctic: dark shoreline rock, tundra, glaciers and snow
      if (h < 0.8) {
        tmpColor.setHex(0x44403c);
      } else if (h < 45) {
        tmpColor.setHex(0x6b6a58).lerp(new THREE.Color(0x57534e), jitter);
      } else if (h < 170) {
        tmpColor.setHex(0x78716c).lerp(new THREE.Color(0xe2e8f0), THREE.MathUtils.smoothstep(h, 90, 170) * (1 - THREE.MathUtils.smoothstep(slope, 0.6, 1.1)));
      } else {
        const snow = (1 - THREE.MathUtils.smoothstep(slope, 0.9, 1.5));
        tmpColor.setHex(0x78716c).lerp(new THREE.Color(0xf8fafc), snow);
      }
    }

    // Large-scale field/patch variation, dry-grass patches and a touch of desaturation so
    // the ground reads as land cover instead of one flat saturated colour.
    {
      const n1 = noise2(x * 0.0009 + 11.3, z * 0.0009 - 4.1);
      const n2 = noise2(x * 0.0055 - 7.7, z * 0.0055 + 2.9);
      const n3 = noise2(x * 0.03 + 3.3, z * 0.03 + 9.1);
      const isGreen = tmpColor.g > tmpColor.r * 1.05 && tmpColor.g > tmpColor.b * 1.2;
      if (isGreen) {
        tmpColor.lerp(_dryGrass, THREE.MathUtils.smoothstep(n2, 0.5, 0.85) * 0.55);
        tmpColor.lerp(_deepGreen, THREE.MathUtils.smoothstep(n1, 0.55, 0.9) * 0.4);
      }
      const shade = 0.8 + 0.34 * n1 + 0.12 * (n3 - 0.5);
      tmpColor.multiplyScalar(shade);
      const lum = tmpColor.r * 0.3 + tmpColor.g * 0.59 + tmpColor.b * 0.11;
      tmpColor.r += (lum - tmpColor.r) * 0.16;
      tmpColor.g += (lum - tmpColor.g) * 0.16;
      tmpColor.b += (lum - tmpColor.b) * 0.16;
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
  applyTerrainPbr(mat, PBR_SET[sceneId]);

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
    const collider: ObstacleCollider = {
      minX: cx - w * 0.5,
      maxX: cx + w * 0.5,
      minY: cy - h * 0.5,
      maxY: cy + h * 0.5,
      minZ: cz - d * 0.5,
      maxZ: cz + d * 0.5,
      sceneId,
      label,
    };
    collider.origMaxY = collider.maxY;
    collider.destructible = /Skyscraper|City Tower|Hangar|Terminal|Control Tower/.test(label);
    colliders.push(collider);
    return collider;
  };

  // 1. Pre-built Terrains per Scene
  const cityTerrain = buildTerrainMesh('city', terrainDetailTex);
  const alpineTerrain = buildTerrainMesh('alpine', terrainDetailTex);
  const canyonTerrain = buildTerrainMesh('canyon', terrainDetailTex);
  const islandTerrain = buildTerrainMesh('island', terrainDetailTex);
  const arcticTerrain = buildTerrainMesh('arctic', terrainDetailTex);

  const cityGroup = new THREE.Group();
  const alpineGroup = new THREE.Group();
  const canyonGroup = new THREE.Group();

  cityGroup.add(cityTerrain);
  alpineGroup.add(alpineTerrain);
  canyonGroup.add(canyonTerrain);
  const islandGroup = new THREE.Group();
  const arcticGroup = new THREE.Group();
  islandGroup.add(islandTerrain);
  arcticGroup.add(arcticTerrain);
  group.add(cityGroup, alpineGroup, canyonGroup, islandGroup, arcticGroup);

  // 2. Shared Water Plane
  const waterGeo = new THREE.PlaneGeometry(18000, 18000);
  waterGeo.rotateX(-Math.PI / 2);
  const waterMat = new THREE.MeshPhysicalMaterial({
    color: 0x0369a1,
    roughness: 0.38,
    metalness: 0.15,
    clearcoat: 0.25,
    clearcoatRoughness: 0.35,
    envMapIntensity: 0.4,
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

  const hangarBodyMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.7, metalness: 0.1, envMapIntensity: 0.4 });
  const hangarRoofMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.65, metalness: 0.3, envMapIntensity: 0.4 });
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
    addBoxCollider(222, RUNWAY_ELEVATION + 7, hz, 38, 14.5, 54, 'shared', 'Airport Hangar').object = hangar;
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
  addBoxCollider(224, RUNWAY_ELEVATION + 6.5, -30, 38, 13, 82, 'shared', 'Passenger Terminal').object = terminalGroup;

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
  addBoxCollider(170, RUNWAY_ELEVATION + 22, -135, 14, 44, 14, 'shared', 'Air Traffic Control Tower').object = towerGroup;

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
  const destTowerGroup = new THREE.Group();
  destTowerGroup.add(destTower, destCab);
  destGroup.add(destTerminal, destTowerGroup);

  addBoxCollider(DEST_AIRPORT_X + 140, RUNWAY_ELEVATION + 5, DEST_AIRPORT_Z, 32, 10, 72, 'shared', 'Destination Terminal').object = destTerminal;
  addBoxCollider(DEST_AIRPORT_X + 130, RUNWAY_ELEVATION + 18, DEST_AIRPORT_Z - 65, 13, 36, 13, 'shared', 'Destination Control Tower').object = destTowerGroup;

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
    roughness: 0.62,
    metalness: 0.2,
    envMapIntensity: 0.4,
  });
  // World-space facade UVs: windows keep a constant real-world size however the
  // instance is scaled (a unit box scaled to 40x200x40 would stretch the texture).
  bldgMat.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vBldgUv;')
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        vec3 bSc = vec3(length(instanceMatrix[0].xyz), length(instanceMatrix[1].xyz), length(instanceMatrix[2].xyz));
        vec3 bN = abs(normal);
        vec2 bUv;
        if (bN.y > 0.5) bUv = vec2(0.08, 0.969);                       // roof: plain mechanical-band cell
        else if (bN.x > 0.5) bUv = vec2(position.z * bSc.z / 24.0, position.y * bSc.y / 60.0);
        else bUv = vec2(position.x * bSc.x / 24.0, position.y * bSc.y / 60.0);
        vBldgUv = bUv;`,
      );
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vBldgUv;')
      .replace(
        '#include <map_fragment>',
        `vec4 sampledDiffuseColor = texture2D( map, vBldgUv );
        diffuseColor *= sampledDiffuseColor;`,
      )
      .replace(
        '#include <emissivemap_fragment>',
        `totalEmissiveRadiance *= texture2D( emissiveMap, vBldgUv ).rgb;`,
      );
  };
  const bldgInstanced = new THREE.InstancedMesh(bldgGeo, bldgMat, bldgCount);
  bldgInstanced.castShadow = true;
  bldgInstanced.receiveShadow = true;

  // Rooftop crowns (setback tier + plant room) break up the flat box silhouette.
  const bldgCrownGeo = new THREE.BoxGeometry(1, 1, 1);
  bldgCrownGeo.translate(0, 0.5, 0);
  const bldgCrownMat = new THREE.MeshStandardMaterial({ color: 0x8b95a1, roughness: 0.85, metalness: 0.05, envMapIntensity: 0.25 });
  const crownsInstanced = new THREE.InstancedMesh(bldgCrownGeo, bldgCrownMat, bldgCount * 2);
  crownsInstanced.castShadow = true;
  crownsInstanced.receiveShadow = true;
  const crownMats: THREE.Matrix4[][] = [];
  const origTints = new Map<number, THREE.Color>();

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
    const bMatrix = dummy.matrix.clone();

    // crown tiers: a setback block, plus a smaller plant room offset on tall towers
    const crownList: THREE.Matrix4[] = [];
    {
      const tier = 5 + hash2(i, 12.7) * 9;
      dummy.position.set(gx, RUNWAY_ELEVATION + height, gz);
      dummy.scale.set(width * 0.74, tier, depth * 0.74);
      dummy.rotation.set(0, (rotQuarter * Math.PI) / 2, 0);
      dummy.updateMatrix();
      crownsInstanced.setMatrixAt(bPlaced * 2, dummy.matrix);
      crownList.push(dummy.matrix.clone());
      const plantH = 3 + hash2(i, 13.9) * 5;
      dummy.position.set(gx + (hash2(i, 14.3) - 0.5) * width * 0.3, RUNWAY_ELEVATION + height + tier, gz + (hash2(i, 15.1) - 0.5) * depth * 0.3);
      dummy.scale.set(width * 0.32, plantH, depth * 0.32);
      dummy.updateMatrix();
      crownsInstanced.setMatrixAt(bPlaced * 2 + 1, dummy.matrix);
      crownList.push(dummy.matrix.clone());
      crownMats[bPlaced] = crownList;
    }

    const effW = rotQuarter % 2 === 1 ? depth : width;
    const effD = rotQuarter % 2 === 1 ? width : depth;
    const bColl = addBoxCollider(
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
    tmpColor.setHex(
      [0xe5e7eb, 0xcbd5e1, 0xd6cfc4, 0xb9a99a, 0xa8b8c8, 0x94a3b8, 0xc9b8a6][Math.floor(tintRoll * 6.999)],
    );
    bldgInstanced.setColorAt(bPlaced, tmpColor);
    origTints.set(bPlaced, tmpColor.clone());

    if (height > 115) {
      dummy.position.set(gx, RUNWAY_ELEVATION + height + 2.2 + 18, gz);
      dummy.scale.setScalar(1);
      dummy.rotation.set(0, 0, 0);
      dummy.updateMatrix();
      beaconsInstanced.setMatrixAt(bBeacons, dummy.matrix);
      bColl.instance = { mesh: bldgInstanced, index: bPlaced, matrix: bMatrix, beacon: bBeacons };
      bBeacons++;
    } else {
      bColl.instance = { mesh: bldgInstanced, index: bPlaced, matrix: bMatrix, beacon: -1 };
    }
    bPlaced++;
  }
  crownsInstanced.count = bPlaced * 2;
  crownsInstanced.instanceMatrix.needsUpdate = true;
  crownsInstanced.computeBoundingSphere();
  bldgInstanced.count = bPlaced;
  bldgInstanced.instanceMatrix.needsUpdate = true;
  if (bldgInstanced.instanceColor) bldgInstanced.instanceColor.needsUpdate = true;
  bldgInstanced.computeBoundingSphere();

  beaconsInstanced.count = bBeacons;
  beaconsInstanced.instanceMatrix.needsUpdate = true;
  beaconsInstanced.computeBoundingSphere();
  cityGroup.add(bldgInstanced, beaconsInstanced, crownsInstanced);

  // Suspension Bridge over Harbor Bay + Exact Bridge Deck & Tower Colliders
  const bridgeGroup = new THREE.Group();
  const bridgeSteelMat = new THREE.MeshStandardMaterial({ color: 0xd97706, roughness: 0.6, metalness: 0.3, envMapIntensity: 0.4 });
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
    if (ry < -380) continue;
    // buttes belong on slopes and inside the canyon, not on the flat forested rim
    if (ry > -30 && slopeAt(rx, rz, 'canyon') < 0.2) continue;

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

  // 4D. KAUAI PALMS (instanced trunk + crown)
  const palmCount = 1600;
  const trunkGeo = new THREE.CylinderGeometry(0.35, 0.6, 9, 5);
  trunkGeo.translate(0, 4.5, 0);
  const crownGeo = new THREE.SphereGeometry(4.6, 7, 5);
  crownGeo.scale(1, 0.4, 1);
  crownGeo.translate(0, 9.6, 0);
  const trunks = new THREE.InstancedMesh(trunkGeo, new THREE.MeshStandardMaterial({ color: 0x7c5a3a, roughness: 0.95 }), palmCount);
  const crowns = new THREE.InstancedMesh(crownGeo, new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.85 }), palmCount);
  let palmsPlaced = 0;
  for (let attempt = 0; palmsPlaced < palmCount && attempt < 12000; attempt++) {
    const px = (hash2(attempt, 12.3) - 0.5) * 9400;
    const pz = (hash2(attempt, 3.9) - 0.5) * 9400;
    if (Math.abs(px) < 360 && Math.abs(pz) < 1650) continue;
    if (Math.abs(px - DEST_AIRPORT_X) < 320 && Math.abs(pz - DEST_AIRPORT_Z) < 1200) continue;
    const py = getTerrainHeight(px, pz, 'island');
    if (py < 1.6 || py > 150 || slopeAt(px, pz, 'island') > 0.7) continue;
    const sc = 0.8 + hash2(attempt, 4.4) * 0.8;
    dummy.position.set(px, py - 0.3, pz);
    dummy.scale.set(sc, sc * (0.9 + hash2(attempt, 2.1) * 0.5), sc);
    dummy.rotation.set(0, hash2(attempt, 6.6) * 6.28, (hash2(attempt, 8.8) - 0.5) * 0.18);
    dummy.updateMatrix();
    trunks.setMatrixAt(palmsPlaced, dummy.matrix);
    crowns.setMatrixAt(palmsPlaced, dummy.matrix);
    tmpColor.setHex(0x2f7d32).lerp(new THREE.Color(0x65a30d), hash2(attempt, 9.2));
    crowns.setColorAt(palmsPlaced, tmpColor);
    palmsPlaced++;
  }
  for (const m of [trunks, crowns]) {
    m.count = palmsPlaced;
    m.instanceMatrix.needsUpdate = true;
    m.castShadow = true;
    m.computeBoundingSphere();
  }
  if (crowns.instanceColor) crowns.instanceColor.needsUpdate = true;
  islandGroup.add(trunks, crowns);

  // 4E. SVALBARD ICEBERGS drifting in the fjord
  const bergCount = 90;
  const bergGeo = new THREE.IcosahedronGeometry(1, 0);
  const bergs = new THREE.InstancedMesh(
    bergGeo,
    new THREE.MeshStandardMaterial({ color: 0xe0f2fe, roughness: 0.35, metalness: 0, envMapIntensity: 0.6 }),
    bergCount,
  );
  let bergsPlaced = 0;
  for (let attempt = 0; bergsPlaced < bergCount && attempt < 6000; attempt++) {
    const bx = (hash2(attempt, 21.3) - 0.5) * 9400;
    const bz = (hash2(attempt, 13.9) - 0.5) * 9400;
    if (getTerrainHeight(bx, bz, 'arctic') > -4) continue;
    const bs = 6 + Math.pow(hash2(attempt, 5.5), 2) * 34;
    dummy.position.set(bx, 0, bz);
    dummy.scale.set(bs, bs * 0.38, bs * (0.7 + hash2(attempt, 7.7) * 0.6));
    dummy.rotation.set(0, hash2(attempt, 1.1) * 6.28, 0);
    dummy.updateMatrix();
    bergs.setMatrixAt(bergsPlaced++, dummy.matrix);
  }
  bergs.count = bergsPlaced;
  bergs.instanceMatrix.needsUpdate = true;
  bergs.computeBoundingSphere();
  arcticGroup.add(bergs);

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

  // Race gates climb to clear real mountains in each scene
  const baseWaypointY = waypointPositions.map((p) => p.y);
  let waypointScene: SceneId | null = null;
  const fitWaypointsToScene = (sceneId: SceneId) => {
    waypointPositions.forEach((p, i) => {
      const ground = getTerrainHeight(p.x, p.z, sceneId);
      p.y = Math.max(baseWaypointY[i], ground + 95);
      waypointRings[i].position.copy(p);
    });
    waypointRings.forEach((ring, i) => {
      ring.lookAt(i < waypointPositions.length - 1 ? waypointPositions[i + 1] : new THREE.Vector3(0, RUNWAY_ELEVATION + 20, 0));
    });
  };

  const WATER_COLOR: Record<SceneId, number> = {
    city: 0x0369a1,
    alpine: 0x2b6f8f,
    canyon: 0x5a7a5c,
    island: 0x06a5b8,
    arctic: 0x1f4e69,
  };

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
    islandGroup.visible = sceneId === 'island';
    arcticGroup.visible = sceneId === 'arctic';
    if (waypointScene !== sceneId) {
      waypointScene = sceneId;
      fitWaypointsToScene(sceneId);
      waterMesh.position.y = getWaterLevel(sceneId);
      waterMat.color.setHex(WATER_COLOR[sceneId]);
    }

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

  // ---------------------------------------------------------------------
  // Structure demolition: buildings collapse into charred rubble on a fatal hit
  // ---------------------------------------------------------------------
  interface Demolition {
    c: ObstacleCollider;
    t: number;
    dur: number;
    lean: number;
    done: boolean;
    baseOrigin?: { y: number; scaleY: number; rotZ: number };
  }
  const demolitions = new Map<number, Demolition>();
  const charredMat = new THREE.MeshStandardMaterial({ color: 0x1c1917, roughness: 1, metalness: 0 });
  const _p = new THREE.Vector3();
  const _q = new THREE.Quaternion();
  const _s = new THREE.Vector3();
  const _qz = new THREE.Quaternion();
  const _m = new THREE.Matrix4();
  const _col = new THREE.Color(0x1f1a17);
  const _zero = new THREE.Matrix4().makeScale(0, 0, 0);
  const _zAxis = new THREE.Vector3(0, 0, 1);

  const applyCollapse = (d: Demolition, u: number) => {
    const c = d.c;
    const ease = Math.pow(u, 2.2);
    const sy = 1 - 0.93 * ease;
    const spread = 1 + 0.28 * ease;
    // brief shudder before the structure gives way
    const shudder = u < 0.15 ? Math.sin(u * 220) * 0.012 * (1 - u / 0.15) : 0;
    c.maxY = c.minY + ((c.origMaxY ?? c.maxY) - c.minY) * sy;
    if (c.instance) {
      const { mesh, index, matrix, beacon } = c.instance;
      matrix.decompose(_p, _q, _s);
      _qz.setFromAxisAngle(_zAxis, d.lean * ease + shudder);
      _q.premultiply(_qz);
      _s.set(_s.x * spread, _s.y * sy, _s.z * spread);
      _m.compose(_p, _q, _s);
      mesh.setMatrixAt(index, _m);
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh === bldgInstanced) {
        crownsInstanced.setMatrixAt(index * 2, _zero);
        crownsInstanced.setMatrixAt(index * 2 + 1, _zero);
        crownsInstanced.instanceMatrix.needsUpdate = true;
      }
      if (beacon >= 0) {
        const bm = c.instance.mesh === bldgInstanced ? beaconsInstanced : null;
        bm?.setMatrixAt(beacon, _zero);
        if (bm) bm.instanceMatrix.needsUpdate = true;
      }
    } else if (c.object && d.baseOrigin) {
      const o = c.object;
      const pivotDelta = c.minY - (o.parent ? o.parent.position.y + o.position.y : o.position.y);
      o.scale.y = d.baseOrigin.scaleY * sy;
      o.scale.x = o.scale.z = spread;
      o.position.y = d.baseOrigin.y + pivotDelta * (1 - sy);
      o.rotation.z = d.baseOrigin.rotZ + d.lean * ease + shudder;
    }
  };

  /** Starts the collapse and returns its duration in seconds (0 if nothing to demolish). */
  const demolish = (idx: number): number => {
    const c = colliders[idx];
    if (!c || !c.destructible || c.destroyed || demolitions.has(idx)) return 0;
    const d: Demolition = {
      c,
      t: 0,
      dur: c.instance ? 3.6 + Math.min(2.4, ((c.origMaxY ?? 0) - c.minY) / 90) : 2.6,
      lean: (hash2(idx, 3.3) - 0.5) * 0.22,
      done: false,
    };
    if (c.object) {
      d.baseOrigin = { y: c.object.position.y, scaleY: c.object.scale.y, rotZ: c.object.rotation.z };
      c.object.traverse((o) => {
        const m = o as THREE.Mesh;
        if (m.isMesh) {
          m.userData.origMat = m.material;
          m.material = charredMat;
        }
      });
    }
    if (c.instance) {
      c.instance.mesh.setColorAt(c.instance.index, _col);
      if (c.instance.mesh.instanceColor) c.instance.mesh.instanceColor.needsUpdate = true;
    }
    demolitions.set(idx, d);
    return d.dur;
  };

  const updateDemolition = (dt: number) => {
    demolitions.forEach((d) => {
      if (d.done) return;
      d.t += dt;
      const u = Math.min(1, d.t / d.dur);
      applyCollapse(d, u);
      if (u >= 1) {
        d.done = true;
        d.c.destroyed = true;
      }
    });
  };

  const restoreAll = () => {
    demolitions.forEach((d) => {
      const c = d.c;
      c.maxY = c.origMaxY ?? c.maxY;
      c.destroyed = false;
      if (c.instance) {
        const { mesh, index, matrix, beacon } = c.instance;
        mesh.setMatrixAt(index, matrix);
        mesh.instanceMatrix.needsUpdate = true;
        if (mesh === bldgInstanced && crownMats[index]) {
          crownsInstanced.setMatrixAt(index * 2, crownMats[index][0]);
          crownsInstanced.setMatrixAt(index * 2 + 1, crownMats[index][1]);
          crownsInstanced.instanceMatrix.needsUpdate = true;
        }
        mesh.setColorAt(index, origTints.get(index) ?? new THREE.Color(0xcbd5e1));
        if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
        if (beacon >= 0) {
          _p.set(matrix.elements[12], c.maxY + 2.2 + 18, matrix.elements[14]);
          _m.makeTranslation(_p.x, _p.y, _p.z);
          beaconsInstanced.setMatrixAt(beacon, _m);
          beaconsInstanced.instanceMatrix.needsUpdate = true;
        }
      }
      if (c.object && d.baseOrigin) {
        c.object.scale.set(1, d.baseOrigin.scaleY, 1);
        c.object.position.y = d.baseOrigin.y;
        c.object.rotation.z = d.baseOrigin.rotZ;
        c.object.traverse((o) => {
          const m = o as THREE.Mesh;
          if (m.isMesh && m.userData.origMat) {
            m.material = m.userData.origMat;
            delete m.userData.origMat;
          }
        });
      }
    });
    demolitions.clear();
  };

  return {
    group,
    waypointPositions,
    colliders,
    demolish,
    updateDemolition,
    restoreAll,
    updateWorldVisuals,
  };
}
