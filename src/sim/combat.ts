import * as THREE from 'three';
import { AiPlaneSnapshot, CombatTelemetry } from '../types/flight';
import { DestructionSystem } from './destruction';

const WAVES = [3, 4];
const GUN_SPEED = 900;
const ENEMY_BULLET_SPEED = 780;
const MAX_BULLETS = 160;
const MAX_MISSILES = 6;
const MAX_PUFFS = 90;
const START_MISSILES = 8;
const START_FLARES = 8;
const MAX_HOSTILE_MISSILES = 3;
const MAX_FLARES = 12;
const LOCK_TIME = 0.6; // seconds to acquire a lock
const ACQUIRE_CONE = 30; // deg: auto-acquire anything this close to the nose
const HOLD_CONE = 50; // deg: a lock sticks until the target leaves this cone
const START_ROUNDS = 600;

type EnemyMode = 'attack' | 'evade' | 'extend';

interface Enemy {
  id: number;
  callsign: string;
  group: THREE.Group;
  body: THREE.Group;
  burner: THREE.Mesh;
  pos: THREE.Vector3;
  quat: THREE.Quaternion;
  speed: number;
  hp: number;
  bank: number;
  mode: EnemyMode;
  modeT: number;
  fireCd: number;
  burst: number;
  burstT: number;
  smokeT: number;
  evadeDir: THREE.Vector3;
  alive: boolean;
  missileCd: number;
}

interface Flare {
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  life: number;
  active: boolean;
  puffT: number;
}

interface HostileMissile {
  mesh: THREE.Mesh;
  vel: THREE.Vector3;
  speed: number;
  life: number;
  age: number;
  trailT: number;
  decoy: Flare | null;
  active: boolean;
}

interface Bullet {
  pos: THREE.Vector3;
  prev: THREE.Vector3;
  vel: THREE.Vector3;
  life: number;
  enemy: boolean;
  active: boolean;
}

interface Missile {
  mesh: THREE.Mesh;
  vel: THREE.Vector3;
  life: number;
  age: number;
  target: Enemy | null;
  trailT: number;
  active: boolean;
}

interface Puff {
  s: THREE.Sprite;
  m: THREE.SpriteMaterial;
  v: THREE.Vector3;
  age: number;
  life: number;
  s0: number;
  s1: number;
  additive: boolean;
  alive: boolean;
}

export interface CombatInput {
  /** Dogfight active (mode selected) */
  enabled: boolean;
  /** Player alive and simulation running */
  active: boolean;
  pos: THREE.Vector3;
  quat: THREE.Quaternion;
  vel: THREE.Vector3;
  fireGun: boolean;
  fireMissile: boolean;
  /** Pop flares (edge-triggered by the caller) */
  dropFlare: boolean;
  terrain: (x: number, z: number) => number;
}

export type CombatEvent = 'gun' | 'missile' | 'hit' | 'kill' | 'wave' | 'win' | 'flare' | 'warn' | 'decoy' | 'missile_hit';

export interface CombatOutput {
  playerDamage: number;
  /** Hull points restored between waves */
  repair?: number;
  events: CombatEvent[];
}

const _a = new THREE.Vector3();
const _b = new THREE.Vector3();
const _c = new THREE.Vector3();
const _fwd = new THREE.Vector3();
const _q = new THREE.Quaternion();
const _axis = new THREE.Vector3();
const _m4 = new THREE.Matrix4();
const _up = new THREE.Vector3(0, 1, 0);

const rnd = (a: number, b: number) => a + Math.random() * (b - a);

/** Closest distance from point c to segment a→b. */
function segPointDist(a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3): number {
  _a.subVectors(b, a);
  const len2 = _a.lengthSq();
  const t = len2 > 1e-6 ? THREE.MathUtils.clamp(_b.subVectors(c, a).dot(_a) / len2, 0, 1) : 0;
  _c.copy(a).addScaledVector(_a, t);
  return _c.distanceTo(c);
}

function buildEnemyJet() {
  const group = new THREE.Group();
  const body = new THREE.Group();
  group.add(body);

  const hull = new THREE.MeshStandardMaterial({ color: 0x374151, roughness: 0.6, metalness: 0.3, envMapIntensity: 0.5 });
  const red = new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.55, metalness: 0.2, envMapIntensity: 0.5 });
  const glass = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.25, metalness: 0.4, envMapIntensity: 0.4 });

  const fus = new THREE.Mesh(new THREE.CylinderGeometry(0.75, 0.95, 9.5, 10), hull);
  fus.rotation.x = Math.PI / 2;
  const nose = new THREE.Mesh(new THREE.ConeGeometry(0.75, 4, 10), red);
  nose.rotation.x = -Math.PI / 2;
  nose.position.z = -6.7;
  const canopy = new THREE.Mesh(new THREE.SphereGeometry(0.7, 10, 8), glass);
  canopy.scale.set(0.9, 0.7, 2.6);
  canopy.position.set(0, 0.65, -2.2);

  const wingGeo = new THREE.BoxGeometry(5.8, 0.16, 3.4);
  const wingL = new THREE.Mesh(wingGeo, hull);
  wingL.position.set(-3.4, -0.1, 1.2);
  wingL.rotation.y = 0.55;
  const wingR = new THREE.Mesh(wingGeo, hull);
  wingR.position.set(3.4, -0.1, 1.2);
  wingR.rotation.y = -0.55;
  const tipL = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.2, 1.6), red);
  tipL.position.set(-6.1, -0.1, 2.6);
  const tipR = tipL.clone();
  tipR.position.x = 6.1;

  const finGeo = new THREE.BoxGeometry(0.16, 2.2, 2.2);
  const finL = new THREE.Mesh(finGeo, red);
  finL.position.set(-0.9, 1.3, 4);
  finL.rotation.z = 0.25;
  const finR = new THREE.Mesh(finGeo, red);
  finR.position.set(0.9, 1.3, 4);
  finR.rotation.z = -0.25;
  const stabL = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.14, 1.6), hull);
  stabL.position.set(-1.9, 0, 4.4);
  const stabR = stabL.clone();
  stabR.position.x = 1.9;

  const burner = new THREE.Mesh(
    new THREE.ConeGeometry(0.7, 4.5, 10),
    new THREE.MeshBasicMaterial({ color: 0xfb923c, transparent: true, opacity: 0.8, blending: THREE.AdditiveBlending, depthWrite: false }),
  );
  burner.rotation.x = Math.PI / 2;
  burner.position.z = 7.2;

  body.add(fus, nose, canopy, wingL, wingR, tipL, tipR, finL, finR, stabL, stabR, burner);
  body.traverse((o) => {
    if ((o as THREE.Mesh).isMesh && o !== burner) (o as THREE.Mesh).castShadow = true;
  });
  group.scale.setScalar(1.15);
  return { group, body, burner };
}

function makePuffTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d')!;
  const grad = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  grad.addColorStop(0, 'rgba(255,255,255,1)');
  grad.addColorStop(0.5, 'rgba(255,255,255,0.45)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 64, 64);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export function createCombatSystem(scene: THREE.Scene, airFx: DestructionSystem) {
  const root = new THREE.Group();
  root.name = 'combat';
  scene.add(root);

  const enemies: Enemy[] = [];
  for (let i = 0; i < 4; i++) {
    const j = buildEnemyJet();
    j.group.visible = false;
    root.add(j.group);
    enemies.push({
      id: i,
      callsign: ['RAVEN-1', 'VIPER-2', 'KRAIT-3', 'SABRE-4'][i],
      group: j.group,
      body: j.body,
      burner: j.burner,
      pos: new THREE.Vector3(),
      quat: new THREE.Quaternion(),
      speed: 170,
      hp: 0,
      bank: 0,
      mode: 'attack',
      modeT: 0,
      fireCd: 2,
      burst: 0,
      burstT: 0,
      smokeT: 0,
      evadeDir: new THREE.Vector3(),
      alive: false,
      missileCd: 10,
    });
  }

  // Tracer pool (instanced streaks)
  const bulletGeo = new THREE.BoxGeometry(0.28, 0.28, 9);
  const playerTracer = new THREE.InstancedMesh(
    bulletGeo,
    new THREE.MeshBasicMaterial({ color: 0xfde047, toneMapped: false }),
    MAX_BULLETS,
  );
  const enemyTracer = new THREE.InstancedMesh(
    bulletGeo,
    new THREE.MeshBasicMaterial({ color: 0xff4d3d, toneMapped: false }),
    MAX_BULLETS,
  );
  for (const m of [playerTracer, enemyTracer]) {
    m.frustumCulled = false;
    m.count = 0;
    root.add(m);
  }
  const bullets: Bullet[] = Array.from({ length: MAX_BULLETS * 2 }, () => ({
    pos: new THREE.Vector3(),
    prev: new THREE.Vector3(),
    vel: new THREE.Vector3(),
    life: 0,
    enemy: false,
    active: false,
  }));

  // Missiles
  const missileGeo = new THREE.CylinderGeometry(0.22, 0.22, 3.2, 8);
  missileGeo.rotateX(Math.PI / 2);
  const missileMat = new THREE.MeshStandardMaterial({ color: 0xe5e7eb, roughness: 0.4, metalness: 0.4 });
  const missiles: Missile[] = [];
  for (let i = 0; i < MAX_MISSILES; i++) {
    const mesh = new THREE.Mesh(missileGeo, missileMat);
    mesh.visible = false;
    root.add(mesh);
    missiles.push({ mesh, vel: new THREE.Vector3(), life: 0, age: 0, target: null, trailT: 0, active: false });
  }

  // Enemy missiles + player flares
  const hostileMat = new THREE.MeshStandardMaterial({ color: 0xf87171, emissive: 0x7f1d1d, roughness: 0.4, metalness: 0.4 });
  const hostile: HostileMissile[] = [];
  for (let i = 0; i < MAX_HOSTILE_MISSILES; i++) {
    const mesh = new THREE.Mesh(missileGeo, hostileMat);
    mesh.visible = false;
    root.add(mesh);
    hostile.push({ mesh, vel: new THREE.Vector3(), speed: 0, life: 0, age: 0, trailT: 0, decoy: null, active: false });
  }
  const flares: Flare[] = Array.from({ length: MAX_FLARES }, () => ({
    pos: new THREE.Vector3(),
    vel: new THREE.Vector3(),
    life: 0,
    active: false,
    puffT: 0,
  }));

  // Smoke / flash puffs
  const puffTex = makePuffTexture();
  const puffs: Puff[] = [];
  const spawnPuff = (pos: THREE.Vector3, vel: THREE.Vector3, life: number, s0: number, s1: number, additive: boolean, color: number) => {
    let p = puffs.find((x) => !x.alive);
    if (!p) {
      if (puffs.length >= MAX_PUFFS) return;
      const m = new THREE.SpriteMaterial({ map: puffTex, transparent: true, depthWrite: false });
      const s = new THREE.Sprite(m);
      s.frustumCulled = false;
      root.add(s);
      p = { s, m, v: new THREE.Vector3(), age: 0, life: 1, s0: 1, s1: 1, additive, alive: false };
      puffs.push(p);
    }
    p.age = 0;
    p.life = life;
    p.s0 = s0;
    p.s1 = s1;
    p.additive = additive;
    p.v.copy(vel);
    p.s.position.copy(pos);
    p.m.blending = additive ? THREE.AdditiveBlending : THREE.NormalBlending;
    p.m.color.setHex(color);
    p.s.visible = true;
    p.alive = true;
  };

  // State
  let wave = 0;
  let started = false;
  let won = false;
  let kills = 0;
  let missileCount = START_MISSILES;
  let rounds = START_ROUNDS;
  let timeSec = 0;
  let nextWaveIn = 0;
  let gunCd = 0;
  let missileCd = 0;
  let lockTarget: Enemy | null = null;
  let lockT = 0;
  let flareCount = START_FLARES;
  let flareCd = 0;
  let warning: 'none' | 'radar' | 'missile' = 'none';
  let threatDist = 0;
  let threatEta = 0;
  let threatBearing = 0;

  const aliveEnemies = () => enemies.filter((e) => e.alive);

  const spawnWave = (n: number, input: CombatInput) => {
    const count = WAVES[n - 1];
    for (let i = 0; i < enemies.length; i++) {
      const e = enemies[i];
      if (i >= count) {
        e.alive = false;
        e.group.visible = false;
        continue;
      }
      const az = (i / count) * Math.PI * 2 + rnd(-0.4, 0.4) + n;
      const dist = rnd(1700, 2500);
      e.pos.set(input.pos.x + Math.sin(az) * dist, 0, input.pos.z + Math.cos(az) * dist);
      const ground = input.terrain(e.pos.x, e.pos.z);
      e.pos.y = Math.max(input.pos.y + rnd(-60, 160), ground + 220);
      _fwd.subVectors(input.pos, e.pos).normalize();
      e.quat.setFromUnitVectors(new THREE.Vector3(0, 0, -1), _fwd);
      e.speed = rnd(165, 190) + n * 6;
      e.hp = 100;
      e.bank = 0;
      e.mode = 'attack';
      e.modeT = 0;
      e.fireCd = rnd(3, 6);
      e.missileCd = rnd(9, 15);
      e.burst = 0;
      e.alive = true;
      e.group.visible = true;
      e.group.position.copy(e.pos);
      e.group.quaternion.copy(e.quat);
    }
    wave = n;
    nextWaveIn = 0;
  };

  const killEnemy = (e: Enemy, input: CombatInput, out: CombatOutput) => {
    e.alive = false;
    e.group.visible = false;
    kills++;
    out.events.push('kill');
    _fwd.set(0, 0, -1).applyQuaternion(e.quat).multiplyScalar(e.speed);
    airFx.trigger({
      position: e.pos.clone(),
      velocity: _fwd.clone(),
      kind: 'air',
      scale: 1,
      primary: '#374151',
      accent: '#dc2626',
      groundY: input.terrain(e.pos.x, e.pos.z),
    });
  };

  const spawnBullet = (pos: THREE.Vector3, vel: THREE.Vector3, enemy: boolean) => {
    const b = bullets.find((x) => !x.active);
    if (!b) return;
    b.active = true;
    b.enemy = enemy;
    b.pos.copy(pos);
    b.prev.copy(pos);
    b.vel.copy(vel);
    b.life = enemy ? 1.8 : 1.4;
  };

  const reset = () => {
    started = false;
    won = false;
    wave = 0;
    kills = 0;
    missileCount = START_MISSILES;
    rounds = START_ROUNDS;
    timeSec = 0;
    nextWaveIn = 0;
    gunCd = 0;
    missileCd = 0;
    lockTarget = null;
    lockT = 0;
    flareCount = START_FLARES;
    flareCd = 0;
    warning = 'none';
    for (const hm of hostile) {
      hm.active = false;
      hm.mesh.visible = false;
      hm.decoy = null;
    }
    for (const f of flares) f.active = false;
    for (const e of enemies) {
      e.alive = false;
      e.group.visible = false;
    }
    for (const b of bullets) b.active = false;
    for (const m of missiles) {
      m.active = false;
      m.mesh.visible = false;
    }
    for (const p of puffs) {
      p.alive = false;
      p.s.visible = false;
    }
    playerTracer.count = 0;
    enemyTracer.count = 0;
  };

  const update = (dt: number, input: CombatInput): CombatOutput => {
    const out: CombatOutput = { playerDamage: 0, events: [] };
    root.visible = input.enabled;
    if (!input.enabled) {
      if (started) reset();
      return out;
    }
    if (!started) {
      started = true;
      spawnWave(1, input);
    }
    if (dt <= 0) return out;
    if (input.active && !won) timeSec += dt;

    _fwd.set(0, 0, -1).applyQuaternion(input.quat);

    // --- Player weapons
    gunCd -= dt;
    missileCd -= dt;
    if (input.active && !won) {
      if (input.fireGun && rounds > 0 && gunCd <= 0) {
        gunCd = 1 / 15;
        rounds--;
        _a.copy(input.pos).addScaledVector(_fwd, 12);
        _a.x += rnd(-0.6, 0.6);
        _a.y += rnd(-0.4, 0.4);
        _b.copy(_fwd).multiplyScalar(GUN_SPEED).add(input.vel);
        // Aim assist: bend shots toward the lead point of the locked jet
        if (lockTarget && lockTarget.alive) {
          _c.subVectors(lockTarget.pos, _a);
          const dd = _c.length();
          if (dd < 2500 && _fwd.angleTo(_c.clone().normalize()) < THREE.MathUtils.degToRad(HOLD_CONE)) {
            const tof = Math.max(0.05, dd / GUN_SPEED);
            _q.copy(lockTarget.quat);
            _c.add(_axis.set(0, 0, -1).applyQuaternion(_q).multiplyScalar(lockTarget.speed * tof));
            _c.multiplyScalar(1 / tof);
            _b.lerp(_c, 0.88);
          }
        }
        _b.x += rnd(-2.5, 2.5);
        _b.y += rnd(-2.5, 2.5);
        _b.z += rnd(-2.5, 2.5);
        spawnBullet(_a, _b, false);
        out.events.push('gun');
      }
      if (input.fireMissile && missileCount > 0 && missileCd <= 0) {
        const m = missiles.find((x) => !x.active);
        if (m) {
          missileCd = 1.2;
          missileCount--;
          m.active = true;
          m.age = 0;
          m.life = 8;
          m.trailT = 0;
          m.target = lockTarget && lockT >= LOCK_TIME * 0.5 ? lockTarget : null;
          m.mesh.visible = true;
          m.mesh.position.copy(input.pos).addScaledVector(_fwd, 6).addScaledVector(_up, -1.2);
          m.vel.copy(input.vel).addScaledVector(_fwd, 60);
          out.events.push('missile');
        }
      }
    }

        // --- Countermeasures: flares seduce incoming missiles
    flareCd -= dt;
    if (input.active && !won && input.dropFlare && flareCount > 0 && flareCd <= 0) {
      flareCd = 0.3;
      flareCount--;
      out.events.push('flare');
      for (let k = 0; k < 2; k++) {
        const f = flares.find((x) => !x.active);
        if (!f) break;
        f.active = true;
        f.life = 4.6;
        f.puffT = 0;
        f.pos.copy(input.pos).addScaledVector(_fwd, -9);
        f.vel.copy(input.vel).multiplyScalar(0.55);
        f.vel.x += rnd(-28, 28);
        f.vel.y += rnd(-22, -6);
        f.vel.z += rnd(-28, 28);
        // each incoming missile has a good chance to bite on the hotter decoy
        for (const hm of hostile) {
          if (!hm.active || hm.decoy) continue;
          if (hm.mesh.position.distanceTo(input.pos) < 2200 && Math.random() < 0.8) hm.decoy = f;
        }
      }
    }
    for (const f of flares) {
      if (!f.active) continue;
      f.life -= dt;
      f.vel.y -= 5 * dt;
      f.vel.multiplyScalar(Math.max(0, 1 - 0.5 * dt));
      f.pos.addScaledVector(f.vel, dt);
      f.puffT -= dt;
      if (f.puffT <= 0) {
        f.puffT = 0.035;
        spawnPuff(f.pos, _a.set(0, 0, 0), 0.4, 7, 2.5, true, 0xfff1c2);
        spawnPuff(f.pos, _a.set(0, 0.6, 0), 1.6, 3, 9, false, 0xc9ced6);
      }
      if (f.life <= 0) f.active = false;
    }

    // --- Lock-on: nearest enemy within a 14° cone and 3 km
    let best: Enemy | null = null;
    let bestAng = THREE.MathUtils.degToRad(ACQUIRE_CONE);
    for (const e of enemies) {
      if (!e.alive) continue;
      _a.subVectors(e.pos, input.pos);
      const d = _a.length();
      if (d > 3000) continue;
      const ang = _fwd.angleTo(_a.normalize());
      if (ang < bestAng) {
        bestAng = ang;
        best = e;
      }
    }
    // Sticky lock: keep the current target until it dies or leaves the wide hold cone
    if (lockTarget && lockTarget.alive) {
      _a.subVectors(lockTarget.pos, input.pos);
      if (_a.length() < 4000 && _fwd.angleTo(_a.normalize()) < THREE.MathUtils.degToRad(HOLD_CONE)) best = lockTarget;
    }
    if (best && best === lockTarget) lockT = Math.min(1.5, lockT + dt);
    else {
      lockTarget = best;
      lockT = 0;
    }

    // --- Enemy AI
    for (const e of enemies) {
      if (!e.alive) continue;
      _a.subVectors(input.pos, e.pos);
      const dist = _a.length();
      const toPlayer = _b.copy(_a).normalize();
      const f = _fwd.set(0, 0, -1).applyQuaternion(e.quat).clone();

      e.modeT -= dt;
      if (e.mode !== 'attack' && e.modeT <= 0) e.mode = 'attack';

      // Is the player lining up a shot on this enemy?
      const pf = new THREE.Vector3(0, 0, -1).applyQuaternion(input.quat);
      const threatened = dist < 1000 && pf.angleTo(_c.copy(toPlayer).negate()) < THREE.MathUtils.degToRad(12);
      if (e.mode === 'attack' && threatened && Math.random() < dt * 0.5) {
        e.mode = 'evade';
        e.modeT = rnd(1.6, 2.6);
        e.evadeDir
          .set(rnd(-1, 1), rnd(-0.6, 0.8), rnd(-1, 1))
          .cross(f)
          .normalize()
          .addScaledVector(f, 0.35)
          .normalize();
      } else if (e.mode === 'attack' && dist < 140) {
        e.mode = 'extend';
        e.modeT = rnd(2.2, 3.2);
      }

      const dir = new THREE.Vector3();
      if (e.mode === 'attack') {
        const leadT = Math.min(2.5, dist / ENEMY_BULLET_SPEED);
        dir.copy(input.pos).addScaledVector(input.vel, leadT * 0.6).sub(e.pos).normalize();
      } else if (e.mode === 'evade') {
        dir.copy(e.evadeDir);
      } else {
        dir.copy(f);
        dir.y += 0.12;
        dir.normalize();
      }

      // Stay out of the terrain
      const ground = input.terrain(e.pos.x, e.pos.z);
      const clearance = e.pos.y - ground;
      if (clearance < 200) {
        const pull = THREE.MathUtils.clamp((200 - clearance) / 140, 0, 1);
        dir.y = Math.max(dir.y, 0.15 + pull * 0.85);
        dir.normalize();
      }

      const ang = f.angleTo(dir);
      if (ang > 1e-4) {
        _axis.crossVectors(f, dir);
        if (_axis.lengthSq() < 1e-8) _axis.copy(_up);
        _axis.normalize();
        const turnRate = e.mode === 'evade' ? 1.6 : 1.15;
        const step = Math.min(ang, turnRate * dt);
        _q.setFromAxisAngle(_axis, step);
        e.quat.premultiply(_q);
        e.quat.normalize();
        const bankTarget = THREE.MathUtils.clamp(_axis.y * (step / Math.max(dt, 1e-3)) * 0.8, -1.25, 1.25);
        e.bank = THREE.MathUtils.damp(e.bank, bankTarget, 4, dt);
      } else {
        e.bank = THREE.MathUtils.damp(e.bank, 0, 3, dt);
      }

      _fwd.set(0, 0, -1).applyQuaternion(e.quat);
      const targetSpeed = e.mode === 'evade' ? 195 : dist < 400 ? 150 : 185;
      e.speed = THREE.MathUtils.damp(e.speed, targetSpeed, 0.8, dt);
      e.pos.addScaledVector(_fwd, e.speed * dt);

      e.group.position.copy(e.pos);
      e.group.quaternion.copy(e.quat);
      e.body.rotation.z = e.bank;
      const flick = 0.85 + Math.sin(timeSec * 40 + e.id) * 0.15;
      e.burner.scale.set(1, flick, 1);

      // Shooting: burst when the nose is on the player
      e.fireCd -= dt;
      const aim = _a.copy(toPlayer).angleTo(_fwd);
      if (e.mode === 'attack' && input.active && dist < 950 && aim < THREE.MathUtils.degToRad(3.5) && e.fireCd <= 0 && e.burst <= 0) {
        e.burst = 8;
        e.fireCd = rnd(2.6, 4);
      }
      if (e.burst > 0) {
        e.burstT -= dt;
        if (e.burstT <= 0) {
          e.burstT = 0.07;
          e.burst--;
          _a.copy(e.pos).addScaledVector(_fwd, 12);
          _c.copy(_fwd).multiplyScalar(ENEMY_BULLET_SPEED);
          _c.x += rnd(-14, 14);
          _c.y += rnd(-14, 14);
          _c.z += rnd(-14, 14);
          spawnBullet(_a, _c, true);
        }
      }

      // Missile launch: needs a decent firing solution and a long cooldown
      e.missileCd -= dt;
      const activeHostile = hostile.filter((h) => h.active).length;
      if (
        e.mode === 'attack' &&
        input.active &&
        !won &&
        dist > 650 &&
        dist < 2600 &&
        aim < THREE.MathUtils.degToRad(18) &&
        e.missileCd <= 0 &&
        activeHostile < 2
      ) {
        const hm = hostile.find((h) => !h.active);
        if (hm) {
          hm.active = true;
          hm.age = 0;
          hm.life = 9;
          hm.trailT = 0;
          hm.decoy = null;
          hm.speed = e.speed + 70;
          hm.vel.copy(_fwd).multiplyScalar(hm.speed);
          hm.mesh.position.copy(e.pos).addScaledVector(_fwd, 8);
          hm.mesh.visible = true;
          e.missileCd = rnd(11, 17);
          spawnPuff(hm.mesh.position, _a.set(0, 0, 0), 0.5, 4, 14, true, 0xffd9a0);
          out.events.push('warn');
        }
      }

      // Damaged jets trail smoke
      if (e.hp < 50) {
        e.smokeT -= dt;
        if (e.smokeT <= 0) {
          e.smokeT = 0.05;
          _a.set(rnd(-1, 1), rnd(0, 1.5), rnd(-1, 1));
          spawnPuff(e.pos, _a, 1.6, 3, 11, false, e.hp < 25 ? 0x111111 : 0x3a3a3a);
          if (e.hp < 25) spawnPuff(e.pos, _a.set(0, 0.3, 0), 0.35, 3, 1.5, true, 0xfb923c);
        }
      }
    }

    // --- Bullets
    let pc = 0;
    let ec = 0;
    for (const b of bullets) {
      if (!b.active) continue;
      b.prev.copy(b.pos);
      b.pos.addScaledVector(b.vel, dt);
      b.life -= dt;
      if (b.life <= 0 || b.pos.y < input.terrain(b.pos.x, b.pos.z)) {
        b.active = false;
        continue;
      }
      if (b.enemy) {
        if (input.active && segPointDist(b.prev, b.pos, input.pos) < 5) {
          b.active = false;
          out.playerDamage += 2.5;
          out.events.push('hit');
          spawnPuff(b.pos, _a.set(0, 0, 0), 0.25, 3, 7, true, 0xfb923c);
          continue;
        }
      } else {
        let hit = false;
        for (const e of enemies) {
          if (!e.alive) continue;
          if (segPointDist(b.prev, b.pos, e.pos) < 13) {
            e.hp -= 14;
            hit = true;
            spawnPuff(b.pos, _a.set(0, 0, 0), 0.3, 3, 8, true, 0xfde68a);
            if (e.hp <= 0) killEnemy(e, input, out);
            break;
          }
        }
        if (hit) {
          b.active = false;
          continue;
        }
      }
      _m4.lookAt(_a.set(0, 0, 0), b.vel, _up);
      _q.setFromRotationMatrix(_m4);
      _m4.compose(b.pos, _q, _b.set(1, 1, 1));
      if (b.enemy) enemyTracer.setMatrixAt(ec++, _m4);
      else playerTracer.setMatrixAt(pc++, _m4);
    }
    playerTracer.count = Math.min(pc, MAX_BULLETS);
    enemyTracer.count = Math.min(ec, MAX_BULLETS);
    playerTracer.instanceMatrix.needsUpdate = true;
    enemyTracer.instanceMatrix.needsUpdate = true;

    // --- Missiles
    for (const m of missiles) {
      if (!m.active) continue;
      m.age += dt;
      m.life -= dt;
      const tgt = m.target && m.target.alive ? m.target : null;
      if (tgt && m.age > 0.35) {
        _a.subVectors(tgt.pos, m.mesh.position);
        const d = _a.length();
        // fly toward the predicted intercept point
        const tof = d / Math.max(200, m.vel.length());
        _fwd.set(0, 0, -1).applyQuaternion(tgt.quat).multiplyScalar(tgt.speed * tof);
        _a.add(_fwd).normalize();
        _b.copy(m.vel);
        const speed = Math.min(430, _b.length() + 230 * dt);
        _b.normalize();
        const turn = Math.min(_b.angleTo(_a), 2.6 * dt);
        if (turn > 1e-5) {
          _axis.crossVectors(_b, _a).normalize();
          _b.applyAxisAngle(_axis, turn);
        }
        m.vel.copy(_b).multiplyScalar(speed);
      } else {
        m.vel.multiplyScalar(1 + (m.age < 1.5 ? 0.9 * dt : 0));
      }
      m.mesh.position.addScaledVector(m.vel, dt);
      _m4.lookAt(_a.set(0, 0, 0), _b.copy(m.vel).negate(), _up);
      m.mesh.quaternion.setFromRotationMatrix(_m4);

      m.trailT -= dt;
      if (m.trailT <= 0) {
        m.trailT = 0.02;
        spawnPuff(m.mesh.position, _a.set(0, 0, 0), 1.2, 2.4, 7, false, 0xd1d5db);
        spawnPuff(m.mesh.position, _a.set(0, 0, 0), 0.12, 2.5, 1.2, true, 0xfdba74);
      }

      // Proximity fuse / ground impact / timeout
      let detonate = m.life <= 0 || m.mesh.position.y < input.terrain(m.mesh.position.x, m.mesh.position.z);
      if (!detonate) {
        for (const e of enemies) {
          if (e.alive && e.pos.distanceTo(m.mesh.position) < 24) {
            detonate = true;
            break;
          }
        }
      }
      if (detonate) {
        m.active = false;
        m.mesh.visible = false;
        spawnPuff(m.mesh.position, _a.set(0, 0, 0), 0.5, 10, 46, true, 0xffb066);
        for (const e of enemies) {
          if (!e.alive) continue;
          const d = e.pos.distanceTo(m.mesh.position);
          if (d < 45) {
            e.hp -= 110 * (1 - d / 45);
            if (e.hp <= 0) killEnemy(e, input, out);
          }
        }
      }
    }

    // --- Puffs
    for (const p of puffs) {
      if (!p.alive) continue;
      p.age += dt;
      if (p.age >= p.life) {
        p.alive = false;
        p.s.visible = false;
        continue;
      }
      const u = p.age / p.life;
      p.s.position.addScaledVector(p.v, dt);
      p.s.scale.setScalar(THREE.MathUtils.lerp(p.s0, p.s1, Math.sqrt(u)));
      p.m.opacity = (p.additive ? 1 : 0.6) * (1 - u) * (1 - u * 0.3);
    }

    // --- Enemy missiles (pure pursuit, limited turn rate: a hard break or a flare beats them)
    threatDist = 0;
    threatEta = 0;
    let missileThreat = false;
    for (const hm of hostile) {
      if (!hm.active) continue;
      hm.age += dt;
      hm.life -= dt;
      if (hm.decoy && !hm.decoy.active) hm.decoy = null;
      const tgt = hm.decoy ? hm.decoy.pos : input.pos;
      _a.subVectors(tgt, hm.mesh.position);
      const d = _a.length();
      _a.normalize();
      hm.speed = Math.min(380, hm.speed + 120 * dt);
      _b.copy(hm.vel).normalize();
      const maxTurn = (hm.age < 0.6 ? 0.1 : 1.35) * dt;
      const turn = Math.min(_b.angleTo(_a), maxTurn);
      if (turn > 1e-5) {
        _axis.crossVectors(_b, _a).normalize();
        _b.applyAxisAngle(_axis, turn);
      }
      hm.vel.copy(_b).multiplyScalar(hm.speed);
      hm.mesh.position.addScaledVector(hm.vel, dt);
      _m4.lookAt(_c.set(0, 0, 0), _a.copy(hm.vel).negate(), _up);
      hm.mesh.quaternion.setFromRotationMatrix(_m4);

      hm.trailT -= dt;
      if (hm.trailT <= 0) {
        hm.trailT = 0.025;
        spawnPuff(hm.mesh.position, _a.set(0, 0, 0), 1.3, 1.4, 7, false, 0xe5e7eb);
        spawnPuff(hm.mesh.position, _a.set(0, 0, 0), 0.12, 2.6, 1.2, true, 0xfca5a5);
      }

      let boom = false;
      if (hm.decoy) {
        if (hm.mesh.position.distanceTo(hm.decoy.pos) < 35) {
          boom = true;
          out.events.push('decoy');
        }
      } else if (input.active && hm.mesh.position.distanceTo(input.pos) < 24) {
        boom = true;
        out.playerDamage += 30;
        out.events.push('missile_hit');
      }
      if (hm.life <= 0 || hm.mesh.position.y < input.terrain(hm.mesh.position.x, hm.mesh.position.z)) boom = true;
      if (boom) {
        hm.active = false;
        hm.mesh.visible = false;
        hm.decoy = null;
        spawnPuff(hm.mesh.position, _a.set(0, 0, 0), 0.55, 8, 40, true, 0xffb066);
        spawnPuff(hm.mesh.position, _a.set(0, 3, 0), 2.4, 10, 34, false, 0x4b5563);
        continue;
      }

      if (!hm.decoy && input.active) {
        missileThreat = true;
        if (threatDist === 0 || d < threatDist) {
          threatDist = d;
          threatEta = d / Math.max(120, hm.speed);
          _c.subVectors(hm.mesh.position, input.pos).applyQuaternion(_q.copy(input.quat).invert());
          threatBearing = THREE.MathUtils.radToDeg(Math.atan2(_c.x, -_c.z));
        }
      }
    }

    // Radar lock warning: an enemy nose-on and in range
    let radar = false;
    if (!missileThreat && input.active) {
      for (const e of enemies) {
        if (!e.alive || e.mode !== 'attack') continue;
        _a.subVectors(input.pos, e.pos);
        const dd = _a.length();
        if (dd > 2400) continue;
        _fwd.set(0, 0, -1).applyQuaternion(e.quat);
        if (_fwd.angleTo(_a.normalize()) < THREE.MathUtils.degToRad(14)) radar = true;
      }
    }
    warning = missileThreat ? 'missile' : radar ? 'radar' : 'none';

    // --- Wave flow
    if (!won && started) {
      const left = aliveEnemies().length;
      if (left === 0) {
        if (wave >= WAVES.length) {
          won = true;
          out.events.push('win');
        } else if (nextWaveIn <= 0) {
          nextWaveIn = 4;
        } else {
          nextWaveIn -= dt;
          if (nextWaveIn <= 0) {
            out.repair = 25;
            flareCount = Math.min(10, flareCount + 4);
            missileCount = Math.min(8, missileCount + 3);
            rounds = START_ROUNDS;
            spawnWave(wave + 1, input);
            out.events.push('wave');
          }
        }
      }
    }
    return out;
  };

  const getTelemetry = (camera: THREE.Camera): CombatTelemetry | undefined => {
    if (!started) return undefined;
    const targets = enemies
      .filter((e) => e.alive)
      .map((e) => {
        _a.copy(e.pos).project(camera);
        const behind = _a.z > 1;
        const x = _a.x * 0.5 + 0.5;
        const y = -_a.y * 0.5 + 0.5;
        return {
          x,
          y,
          distM: Math.round(e.pos.distanceTo(camera.position)),
          hp: Math.max(0, Math.round(e.hp)),
          locked: e === lockTarget && lockT >= LOCK_TIME,
          offscreen: behind || x < 0.02 || x > 0.98 || y < 0.02 || y > 0.98,
          callsign: e.callsign,
        };
      });
    return {
      wave: Math.max(1, wave),
      totalWaves: WAVES.length,
      enemiesLeft: targets.length + (wave < WAVES.length ? WAVES[wave] : 0),
      kills,
      missiles: missileCount,
      rounds,
      lock: lockTarget ? (lockT >= LOCK_TIME ? 'locked' : 'locking') : 'none',
      lockProgress: Math.min(1, lockT / LOCK_TIME),
      targets,
      won,
      timeSec,
      nextWaveIn: Math.max(0, nextWaveIn),
      flares: flareCount,
      warning,
      threatDistM: Math.round(threatDist),
      threatEtaSec: Math.round(threatEta * 10) / 10,
      threatBearingDeg: Math.round(threatBearing),
    };
  };

  const getSnapshots = (): AiPlaneSnapshot[] =>
    enemies
      .filter((e) => e.alive)
      .map((e) => {
        _fwd.set(0, 0, -1).applyQuaternion(e.quat);
        let hdg = THREE.MathUtils.radToDeg(Math.atan2(_fwd.x, -_fwd.z));
        if (hdg < 0) hdg += 360;
        return {
          id: `enemy-${e.id}`,
          callsign: e.callsign,
          x: e.pos.x,
          y: e.pos.y,
          z: e.pos.z,
          headingDeg: hdg,
          isRacer: false,
          gatesCleared: 0,
          finished: false,
          hostile: true,
        };
      });

  const dispose = () => {
    reset();
    puffTex.dispose();
    bulletGeo.dispose();
    missileGeo.dispose();
    scene.remove(root);
  };

  return { update, reset, getTelemetry, getSnapshots, dispose };
}

export type CombatSystem = ReturnType<typeof createCombatSystem>;
