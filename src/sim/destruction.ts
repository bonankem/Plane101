import * as THREE from 'three';

export type CrashKind = 'ground' | 'water' | 'building' | 'air';

export interface CrashBox {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  minZ: number;
  maxZ: number;
}

export interface CrashEvent {
  position: THREE.Vector3;
  velocity: THREE.Vector3;
  kind: CrashKind;
  /** 1 = light aircraft, ~1.8 = airliner */
  scale: number;
  primary: string;
  accent: string;
  groundY: number;
  box?: CrashBox;
}

type PKind = 'fire' | 'smoke' | 'dust' | 'flash' | 'splash';

interface Particle {
  s: THREE.Sprite;
  m: THREE.SpriteMaterial;
  v: THREE.Vector3;
  age: number;
  life: number;
  s0: number;
  s1: number;
  kind: PKind;
  spin: number;
  rise: number;
  drag: number;
  peak: number;
  alive: boolean;
}

interface Debris {
  mesh: THREE.Mesh;
  v: THREE.Vector3;
  w: THREE.Vector3;
  half: number;
  resting: boolean;
  burning: boolean;
  trail: number;
}

interface Emitter {
  pos: THREE.Vector3;
  fire: number;
  smoke: number;
  life: number;
  size: number;
  sink?: { toY: number; from: number; t0: number; dur: number };
}

const MAX_PARTICLES = 420;
const FIRE_LIFE = 42;

function makePuffTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d')!;
  const grad = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  grad.addColorStop(0, 'rgba(255,255,255,1)');
  grad.addColorStop(0.35, 'rgba(255,255,255,0.7)');
  grad.addColorStop(0.7, 'rgba(255,255,255,0.22)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 128, 128);
  // a little lumpiness so puffs don't look like perfect discs
  for (let i = 0; i < 14; i++) {
    const x = 64 + (Math.random() - 0.5) * 56;
    const y = 64 + (Math.random() - 0.5) * 56;
    const r = 14 + Math.random() * 20;
    const gg = g.createRadialGradient(x, y, 0, x, y, r);
    gg.addColorStop(0, 'rgba(255,255,255,0.35)');
    gg.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gg;
    g.fillRect(0, 0, 128, 128);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

const _c = new THREE.Color();
const FIRE0 = new THREE.Color(1, 0.88, 0.55);
const FIRE1 = new THREE.Color(1, 0.38, 0.07);
const FIRE2 = new THREE.Color(0.18, 0.06, 0.02);

export function createDestructionSystem(scene: THREE.Scene, groundAt: (x: number, z: number) => number) {
  const root = new THREE.Group();
  root.name = 'destruction';
  scene.add(root);

  const puffTex = makePuffTexture();
  const parts: Particle[] = [];
  const free: Particle[] = [];

  const debris: Debris[] = [];
  const emitters: Emitter[] = [];
  const timers: Array<{ at: number; fn: () => void }> = [];
  const collapses: Array<{ box: CrashBox; t: number; dur: number; groundY: number }> = [];

  const boxGeo = new THREE.BoxGeometry(1, 1, 1);
  const debrisMats: THREE.MeshStandardMaterial[] = [];
  const makeDebrisMat = (color: string | number, charred = 0) => {
    const m = new THREE.MeshStandardMaterial({ color, roughness: 0.75, metalness: 0.15, envMapIntensity: 0.4 });
    if (charred) m.color.lerp(new THREE.Color(0x0c0a09), charred);
    debrisMats.push(m);
    return m;
  };

  // Scorched ground decal
  const scorchMat = new THREE.MeshBasicMaterial({
    color: 0x050403,
    transparent: true,
    opacity: 0,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -4,
    polygonOffsetUnits: -4,
  });
  const scorch = new THREE.Mesh(new THREE.CircleGeometry(1, 40), scorchMat);
  scorch.rotation.x = -Math.PI / 2;
  scorch.visible = false;
  root.add(scorch);

  // Shockwave ring
  const ringMat = new THREE.MeshBasicMaterial({
    color: 0xffd9a0,
    transparent: true,
    opacity: 0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const ring = new THREE.Mesh(new THREE.RingGeometry(0.88, 1, 64), ringMat);
  ring.rotation.x = -Math.PI / 2;
  ring.visible = false;
  root.add(ring);

  // Sparks
  const SPARKS = 160;
  const sparkPos = new Float32Array(SPARKS * 3);
  const sparkVel = new Float32Array(SPARKS * 3);
  const sparkLife = new Float32Array(SPARKS);
  const sparkGeo = new THREE.BufferGeometry();
  sparkGeo.setAttribute('position', new THREE.BufferAttribute(sparkPos, 3));
  const sparkMat = new THREE.PointsMaterial({
    color: 0xffc261,
    size: 1.1,
    transparent: true,
    opacity: 0.95,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const sparks = new THREE.Points(sparkGeo, sparkMat);
  sparks.frustumCulled = false;
  sparks.visible = false;
  root.add(sparks);

  // Fire light
  const fireLight = new THREE.PointLight(0xff7a1f, 0, 0, 2);
  root.add(fireLight);

  let t = 0;
  let active = false;
  let scale = 1;
  let kind: CrashKind = 'ground';
  const center = new THREE.Vector3();
  let focusRadius = 40;
  let groundY0 = 0;

  // ---------------------------------------------------------------- particles
  const spawn = (
    k: PKind,
    pos: THREE.Vector3,
    vel: THREE.Vector3,
    life: number,
    s0: number,
    s1: number,
    opts: { rise?: number; drag?: number; peak?: number } = {},
  ) => {
    let p = free.pop();
    if (!p) {
      if (parts.length >= MAX_PARTICLES) return;
      const m = new THREE.SpriteMaterial({ map: puffTex, transparent: true, depthWrite: false });
      const s = new THREE.Sprite(m);
      s.frustumCulled = false;
      root.add(s);
      p = {
        s,
        m,
        v: new THREE.Vector3(),
        age: 0,
        life: 1,
        s0: 1,
        s1: 1,
        kind: k,
        spin: 0,
        rise: 0,
        drag: 0,
        peak: 1,
        alive: false,
      };
      parts.push(p);
    }
    p.kind = k;
    p.age = 0;
    p.life = life;
    p.s0 = s0;
    p.s1 = s1;
    p.rise = opts.rise ?? 0;
    p.drag = opts.drag ?? 0.6;
    p.peak = opts.peak ?? 1;
    p.spin = (Math.random() - 0.5) * 1.4;
    p.v.copy(vel);
    p.s.position.copy(pos);
    p.s.scale.setScalar(s0);
    p.m.rotation = Math.random() * Math.PI * 2;
    p.m.blending = k === 'fire' || k === 'flash' ? THREE.AdditiveBlending : THREE.NormalBlending;
    p.s.visible = true;
    p.alive = true;
  };

  const _pos = new THREE.Vector3();
  const _vel = new THREE.Vector3();
  const rnd = (a: number, b: number) => a + Math.random() * (b - a);

  const randDir = (out: THREE.Vector3, upBias = 0.4) => {
    out.set(rnd(-1, 1), rnd(-0.2, 1) + upBias, rnd(-1, 1)).normalize();
    return out;
  };

  const updateParticle = (p: Particle, dt: number) => {
    p.age += dt;
    if (p.age >= p.life) {
      p.alive = false;
      p.s.visible = false;
      free.push(p);
      return;
    }
    const u = p.age / p.life;
    p.v.multiplyScalar(Math.exp(-p.drag * dt));
    p.v.y += p.rise * dt;
    if (p.kind === 'smoke') p.v.x += 0.7 * dt;
    p.s.position.addScaledVector(p.v, dt);
    p.s.scale.setScalar(THREE.MathUtils.lerp(p.s0, p.s1, Math.sqrt(u)));
    p.m.rotation += p.spin * dt;

    switch (p.kind) {
      case 'fire': {
        if (u < 0.35) _c.copy(FIRE0).lerp(FIRE1, u / 0.35);
        else _c.copy(FIRE1).lerp(FIRE2, (u - 0.35) / 0.65);
        p.m.color.copy(_c);
        p.m.opacity = Math.pow(1 - u, 0.8) * 0.95;
        break;
      }
      case 'smoke': {
        const g = 0.02 + u * 0.1; // linear space: keep it properly sooty
        p.m.color.setRGB(g, g, g * 1.04);
        p.m.opacity = p.peak * Math.sin(Math.min(u * 5, 1) * Math.PI * 0.5) * Math.pow(1 - u, 1.3);
        break;
      }
      case 'dust': {
        p.m.color.setRGB(0.2, 0.18, 0.16);
        p.m.opacity = 0.7 * Math.sin(Math.min(u * 6, 1) * Math.PI * 0.5) * (1 - u);
        break;
      }
      case 'flash': {
        p.m.color.setRGB(1, 0.95, 0.8);
        p.m.opacity = Math.pow(1 - u, 2);
        break;
      }
      case 'splash': {
        p.m.color.setRGB(0.85, 0.93, 1);
        p.m.opacity = 0.8 * (1 - u);
        p.v.y -= 16 * dt;
        break;
      }
    }
  };

  // ------------------------------------------------------------------- debris
  const addDebris = (
    pos: THREE.Vector3,
    vel: THREE.Vector3,
    size: THREE.Vector3,
    mat: THREE.Material,
    burning: boolean,
  ) => {
    const mesh = new THREE.Mesh(boxGeo, mat);
    mesh.scale.copy(size);
    mesh.position.copy(pos);
    mesh.rotation.set(Math.random() * 6, Math.random() * 6, Math.random() * 6);
    mesh.castShadow = true;
    root.add(mesh);
    debris.push({
      mesh,
      v: vel.clone(),
      w: new THREE.Vector3(rnd(-7, 7), rnd(-7, 7), rnd(-7, 7)),
      half: Math.min(size.x, size.y, size.z) * 0.5,
      resting: false,
      burning,
      trail: 0,
    });
  };

  const updateDebris = (dt: number) => {
    for (const d of debris) {
      if (d.resting) continue;
      d.v.y -= 22 * dt;
      d.v.multiplyScalar(Math.exp(-0.05 * dt));
      d.mesh.position.addScaledVector(d.v, dt);
      d.mesh.rotation.x += d.w.x * dt;
      d.mesh.rotation.y += d.w.y * dt;
      d.mesh.rotation.z += d.w.z * dt;

      const gy = groundAt(d.mesh.position.x, d.mesh.position.z) + d.half;
      if (d.mesh.position.y < gy) {
        d.mesh.position.y = gy;
        if (d.v.y < -3) {
          d.v.y *= -0.28;
          d.v.x *= 0.6;
          d.v.z *= 0.6;
          d.w.multiplyScalar(0.55);
          if (kind !== 'water') {
            _pos.copy(d.mesh.position);
            _vel.set(rnd(-2, 2), rnd(2, 6), rnd(-2, 2));
            spawn('dust', _pos, _vel, 1.4, 2, 7, { drag: 1.5 });
          }
        } else {
          d.v.set(0, 0, 0);
          d.w.set(0, 0, 0);
          d.resting = true;
        }
      }
      if (d.burning && !d.resting) {
        d.trail -= dt;
        if (d.trail <= 0) {
          d.trail = 0.06;
          _vel.set(rnd(-1, 1), rnd(0.5, 2), rnd(-1, 1));
          spawn('smoke', d.mesh.position, _vel, rnd(1.6, 2.8), 1.4, 5, { rise: 2, peak: 0.55 });
          _vel.set(0, 0.4, 0);
          spawn('fire', d.mesh.position, _vel, 0.5, 1.8, 0.8);
        }
      }
    }
  };

  // ------------------------------------------------------------------ trigger
  const planeDebris = (ev: CrashEvent, count: number) => {
    const s = ev.scale;
    const mats = [makeDebrisMat(ev.primary, 0.25), makeDebrisMat(ev.accent, 0.3), makeDebrisMat(0x1f2937, 0.4), makeDebrisMat(0x0c0a09)];
    // Large recognisable pieces: wings, tail, fuselage section
    const big: Array<[number, number, number, number]> = [
      [5.2 * s, 0.22, 1.9 * s, 0], // wing
      [5.2 * s, 0.22, 1.9 * s, 0], // wing
      [1.8 * s, 2.0 * s, 0.25, 1], // tail fin
      [1.1 * s, 1.1 * s, 3.2 * s, 2], // fuselage chunk
      [1.0 * s, 1.0 * s, 2.0 * s, 3], // engine / nose
    ];
    for (const [x, y, z, m] of big) {
      _pos.copy(ev.position).add(new THREE.Vector3(rnd(-2, 2), rnd(0.5, 2), rnd(-2, 2)));
      randDir(_vel, 0.6).multiplyScalar(rnd(14, 30) * Math.sqrt(s));
      _vel.addScaledVector(ev.velocity, 0.35);
      addDebris(_pos, _vel, new THREE.Vector3(x, y, z), mats[m], true);
    }
    for (let i = 0; i < count; i++) {
      _pos.copy(ev.position).add(new THREE.Vector3(rnd(-1.5, 1.5), rnd(0, 2), rnd(-1.5, 1.5)));
      randDir(_vel, 0.7).multiplyScalar(rnd(10, 46) * Math.sqrt(s));
      _vel.addScaledVector(ev.velocity, 0.3);
      const sz = rnd(0.3, 1.4) * s;
      addDebris(_pos, _vel, new THREE.Vector3(sz * rnd(0.6, 2), sz * rnd(0.2, 1), sz * rnd(0.6, 2)), mats[Math.floor(Math.random() * 4)], Math.random() < 0.3);
    }
  };

  const fireball = (pos: THREE.Vector3, s: number, big = 1) => {
    _vel.set(0, 0, 0);
    spawn('flash', pos, _vel, 0.4, 36 * s * big, 90 * s * big, { drag: 0 });
    const n = Math.round(18 * big);
    for (let i = 0; i < n; i++) {
      randDir(_vel, 0.5).multiplyScalar(rnd(6, 26) * s * big);
      spawn('fire', pos, _vel, rnd(0.9, 1.9), rnd(5, 9) * s * big, rnd(18, 34) * s * big, { rise: 9, drag: 1.1 });
    }
    for (let i = 0; i < Math.round(14 * big); i++) {
      randDir(_vel, 0.8).multiplyScalar(rnd(4, 18) * s);
      spawn('smoke', pos, _vel, rnd(3.5, 7), rnd(6, 10) * s, rnd(24, 48) * s, { rise: 4.5, drag: 0.7, peak: 0.8 });
    }
  };

  const burstSparks = (pos: THREE.Vector3, s: number) => {
    for (let i = 0; i < SPARKS; i++) {
      sparkPos[i * 3] = pos.x;
      sparkPos[i * 3 + 1] = pos.y;
      sparkPos[i * 3 + 2] = pos.z;
      randDir(_vel, 0.5).multiplyScalar(rnd(10, 60) * Math.sqrt(s));
      sparkVel[i * 3] = _vel.x;
      sparkVel[i * 3 + 1] = _vel.y;
      sparkVel[i * 3 + 2] = _vel.z;
      sparkLife[i] = rnd(0.8, 2.2);
    }
    sparks.visible = true;
    sparkMat.opacity = 0.95;
    (sparkGeo.attributes.position as THREE.BufferAttribute).needsUpdate = true;
  };

  const startRing = (x: number, y: number, z: number, color: number) => {
    ring.position.set(x, y + 0.4, z);
    ringMat.color.setHex(color);
    ring.visible = true;
    ringMat.opacity = 0.85;
    ring.scale.setScalar(1);
    ring.userData.t = 0;
  };

  const trigger = (ev: CrashEvent) => {
    reset();
    active = true;
    t = 0;
    scale = ev.scale;
    kind = ev.kind;
    center.copy(ev.position);
    groundY0 = ev.groundY;
    focusRadius = 38 * Math.sqrt(ev.scale);

    if (ev.kind === 'water') {
      // Splash + spray + ripple, no fire
      _pos.set(ev.position.x, ev.groundY + 0.5, ev.position.z);
      for (let i = 0; i < 46; i++) {
        _vel.set(rnd(-1, 1) * 12, rnd(10, 34), rnd(-1, 1) * 12);
        spawn('splash', _pos, _vel, rnd(1.2, 2.4), rnd(2, 4) * scale, rnd(5, 10) * scale, { drag: 0.3 });
      }
      _vel.set(0, 6, 0);
      spawn('splash', _pos, _vel, 1.6, 10 * scale, 36 * scale, { drag: 1 });
      startRing(_pos.x, _pos.y, _pos.z, 0xbfe6ff);
      planeDebris(ev, 10);
      return;
    }

    const impact = ev.position.clone();
    const base = new THREE.Vector3(ev.position.x, ev.groundY, ev.position.z);

    fireball(impact, scale);
    burstSparks(impact, scale);
    planeDebris(ev, Math.round(26 * scale));
    if (ev.kind !== 'air') startRing(base.x, base.y, base.z, 0xffd9a0);

    // scorch mark where the wreck lies
    scorch.position.set(base.x, ev.groundY + 0.06, base.z);
    scorch.scale.setScalar(13 * scale);
    scorchMat.opacity = 0;
    scorch.visible = ev.kind === 'ground';

    // Secondary fuel explosion + persistent fire
    timers.push({
      at: 0.9,
      fn: () => {
        fireball(impact.clone().add(new THREE.Vector3(rnd(-3, 3), 1, rnd(-3, 3))), scale * 0.75, 0.8);
        burstSparks(impact, scale * 0.6);
      },
    });
    timers.push({
      at: 2.1,
      fn: () => fireball(impact.clone().add(new THREE.Vector3(rnd(-4, 4), 0, rnd(-4, 4))), scale * 0.55, 0.6),
    });

    if (ev.kind === 'air') {
      // Mid-air kill: a brief burning cloud, the debris carries trails on its own
      emitters.push({ pos: impact.clone(), fire: 7, smoke: 9, life: 7, size: 1 });
    } else if (ev.kind === 'ground') {
      // Wreck pieces on the ground burn for a long time
      for (let i = 0; i < 4; i++) {
        emitters.push({
          pos: new THREE.Vector3(base.x + rnd(-5, 5) * scale, ev.groundY + 0.8, base.z + rnd(-5, 5) * scale),
          fire: 9,
          smoke: 5,
          life: FIRE_LIFE,
          size: 1,
        });
      }
    } else {
      // Fire & smoke at the impact wound; sinks with the building as it collapses
      emitters.push({
        pos: impact.clone(),
        fire: 14,
        smoke: 9,
        life: FIRE_LIFE,
        size: 1.6,
      });
      emitters.push({
        pos: new THREE.Vector3(impact.x, impact.y - 6, impact.z),
        fire: 8,
        smoke: 6,
        life: FIRE_LIFE,
        size: 1.2,
      });
    }
  };

  /** Called when the struck building starts to give way. */
  const startCollapse = (box: CrashBox, dur: number) => {
    collapses.push({ box, t: 0, dur, groundY: groundAt((box.minX + box.maxX) / 2, (box.minZ + box.maxZ) / 2) });
    const hgt = box.maxY - box.minY;
    for (const e of emitters) {
      if (kind === 'building') {
        e.sink = { toY: box.minY + 2, from: e.pos.y, t0: t, dur };
      }
    }
    focusRadius = Math.max(focusRadius, Math.min(150, hgt * 0.55));
    const cx = (box.minX + box.maxX) / 2;
    const cz = (box.minZ + box.maxZ) / 2;
    // Concrete & glass chunks tumble from the top as floors pancake
    const concrete = makeDebrisMat(0x6b6560);
    const glass = makeDebrisMat(0x38586b);
    const n = Math.min(46, Math.round(14 + hgt / 5));
    for (let i = 0; i < n; i++) {
      _pos.set(rnd(box.minX, box.maxX), rnd(box.minY + hgt * 0.35, box.maxY), rnd(box.minZ, box.maxZ));
      _vel.set(rnd(-1, 1) * 9, rnd(-4, 5), rnd(-1, 1) * 9);
      const sz = rnd(1.2, 4.2);
      addDebris(_pos, _vel, new THREE.Vector3(sz * rnd(0.8, 1.6), sz * rnd(0.3, 1), sz * rnd(0.8, 1.6)), Math.random() < 0.7 ? concrete : glass, Math.random() < 0.15);
    }
  };

  const reset = () => {
    active = false;
    t = 0;
    for (const p of parts) {
      if (p.alive) {
        p.alive = false;
        p.s.visible = false;
        free.push(p);
      }
    }
    // free list may hold duplicates after repeated resets; rebuild it
    free.length = 0;
    for (const p of parts) if (!p.alive) free.push(p);
    for (const d of debris) root.remove(d.mesh);
    debris.length = 0;
    for (const m of debrisMats) m.dispose();
    debrisMats.length = 0;
    emitters.length = 0;
    timers.length = 0;
    collapses.length = 0;
    scorch.visible = false;
    ring.visible = false;
    sparks.visible = false;
    fireLight.intensity = 0;
  };

  // ------------------------------------------------------------------- update
  const update = (dt: number) => {
    if (!active || dt <= 0) return;
    t += dt;

    for (let i = timers.length - 1; i >= 0; i--) {
      if (t >= timers[i].at) {
        timers[i].fn();
        timers.splice(i, 1);
      }
    }

    // Persistent fire & smoke emitters
    for (const e of emitters) {
      const age = t;
      const env = Math.max(0, 1 - age / e.life);
      if (env <= 0) continue;
      if (e.sink) {
        const k = Math.min(1, (t - e.sink.t0) / e.sink.dur);
        e.pos.y = THREE.MathUtils.lerp(e.sink.from, e.sink.toY, k * k);
      }
      const sc = e.size * scale;
      if (Math.random() < e.fire * dt * (0.4 + env * 0.6)) {
        _pos.set(e.pos.x + rnd(-2, 2) * sc, e.pos.y, e.pos.z + rnd(-2, 2) * sc);
        _vel.set(rnd(-1, 1), rnd(3, 8), rnd(-1, 1));
        spawn('fire', _pos, _vel, rnd(0.6, 1.2), rnd(3, 5) * sc, rnd(0.8, 1.8) * sc, { rise: 4, drag: 0.8 });
      }
      if (Math.random() < e.smoke * dt * (0.5 + env * 0.5)) {
        _pos.set(e.pos.x + rnd(-1.5, 1.5) * sc, e.pos.y + 1, e.pos.z + rnd(-1.5, 1.5) * sc);
        _vel.set(rnd(-1, 1), rnd(4, 9), rnd(-1, 1));
        spawn('smoke', _pos, _vel, rnd(6, 11), rnd(3, 5) * sc, rnd(16, 30) * sc, { rise: 1.2, drag: 0.35, peak: 0.7 * (0.5 + env * 0.5) });
      }
    }

    // Collapse dust clouds
    for (let i = collapses.length - 1; i >= 0; i--) {
      const c = collapses[i];
      c.t += dt;
      const u = Math.min(1, c.t / c.dur);
      const w = c.box.maxX - c.box.minX;
      const d = c.box.maxZ - c.box.minZ;
      const rate = 38 * (0.3 + u);
      const n = Math.floor(rate * dt + Math.random());
      for (let k = 0; k < n; k++) {
        const side = Math.random();
        const x = side < 0.5 ? rnd(c.box.minX, c.box.maxX) : Math.random() < 0.5 ? c.box.minX : c.box.maxX;
        const z = side < 0.5 ? (Math.random() < 0.5 ? c.box.minZ : c.box.maxZ) : rnd(c.box.minZ, c.box.maxZ);
        const hgtHere = c.groundY + rnd(0, 6) + (1 - u) * (c.box.maxY - c.box.minY) * 0.3 * Math.random();
        _pos.set(x, hgtHere, z);
        _vel.set((x - (c.box.minX + c.box.maxX) / 2) * 0.35 + rnd(-3, 3), rnd(1, 6), (z - (c.box.minZ + c.box.maxZ) / 2) * 0.35 + rnd(-3, 3));
        spawn('dust', _pos, _vel, rnd(4, 8), rnd(8, 14) + Math.max(w, d) * 0.12, rnd(30, 60) + Math.max(w, d) * 0.5, { rise: 1.4, drag: 0.55 });
      }
      if (c.t > c.dur + 0.2) collapses.splice(i, 1);
    }

    updateDebris(dt);
    for (const p of parts) if (p.alive) updateParticle(p, dt);

    // Sparks
    if (sparks.visible) {
      let alive = 0;
      for (let i = 0; i < SPARKS; i++) {
        if (sparkLife[i] <= 0) continue;
        sparkLife[i] -= dt;
        sparkVel[i * 3 + 1] -= 18 * dt;
        sparkPos[i * 3] += sparkVel[i * 3] * dt;
        sparkPos[i * 3 + 1] += sparkVel[i * 3 + 1] * dt;
        sparkPos[i * 3 + 2] += sparkVel[i * 3 + 2] * dt;
        const gy = groundAt(sparkPos[i * 3], sparkPos[i * 3 + 2]);
        if (sparkPos[i * 3 + 1] < gy) {
          sparkPos[i * 3 + 1] = gy;
          sparkVel[i * 3 + 1] *= -0.3;
        }
        alive++;
      }
      (sparkGeo.attributes.position as THREE.BufferAttribute).needsUpdate = true;
      if (!alive) sparks.visible = false;
    }

    // Shockwave
    if (ring.visible) {
      const rt = (ring.userData.t as number) + dt;
      ring.userData.t = rt;
      const k = rt / 1.5;
      ring.scale.setScalar(2 + k * 95 * scale);
      ringMat.opacity = Math.max(0, 0.85 * (1 - k));
      if (k >= 1) ring.visible = false;
    }

    scorchMat.opacity = Math.min(0.72, scorchMat.opacity + dt * 0.5);

    // Light: blinding flash → roaring fire flicker → embers
    const fireEnv = Math.max(0, 1 - t / FIRE_LIFE);
    const flash = Math.exp(-t * 2.6);
    fireLight.position.set(center.x, center.y + 4 * scale, center.z);
    fireLight.intensity =
      kind === 'water' ? 0 : (38000 * flash + 3800 * fireEnv * (0.75 + 0.25 * Math.sin(t * 31) * Math.sin(t * 17 + 1))) * scale;
  };

  const getFocus = () => (active ? { center, radius: focusRadius, kind, groundY: groundY0, age: t } : null);

  const dispose = () => {
    reset();
    puffTex.dispose();
    for (const p of parts) p.m.dispose();
    boxGeo.dispose();
    sparkGeo.dispose();
    sparkMat.dispose();
    scorchMat.dispose();
    ringMat.dispose();
    scene.remove(root);
  };

  return { trigger, startCollapse, update, reset, getFocus, dispose, isActive: () => active };
}

export type DestructionSystem = ReturnType<typeof createDestructionSystem>;
