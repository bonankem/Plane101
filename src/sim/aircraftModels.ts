import * as THREE from 'three';
import { AircraftSpec } from '../types/flight';

export interface BuiltAircraftRig {
  root: THREE.Group;
  exteriorGroup: THREE.Group;
  cockpitGroup: THREE.Group;
  propellers: THREE.Object3D[];
  afterburnerCone: THREE.Mesh | null;
  gearGroup: THREE.Group;
  leftAileron: THREE.Object3D | null;
  rightAileron: THREE.Object3D | null;
  elevator: THREE.Object3D | null;
  rudder: THREE.Object3D | null;
  flapsMeshes: THREE.Object3D[];
  yoke: THREE.Object3D | null;
  throttleLever: THREE.Object3D | null;
  flapsLever: THREE.Object3D | null;
  strobeLight: THREE.Mesh;
  landingLight: THREE.SpotLight;
  cockpitBacklight: THREE.PointLight;
  contactShadow: THREE.Mesh;
  cockpitHiddenMeshes: THREE.Object3D[];
  customExteriorHolder?: THREE.Group;
  customFallbackGroup?: THREE.Group;
  /** True once a registry GLB has replaced the procedural exterior. */
  glbOverride?: boolean;
}

function makeWingShape(span: number, rootChord: number, tipChord: number, sweepBack: number): THREE.ExtrudeGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(0, 0);
  shape.lineTo(span, sweepBack);
  shape.lineTo(span, sweepBack + tipChord);
  shape.lineTo(0, rootChord);
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: 0.14,
    bevelEnabled: true,
    bevelThickness: 0.04,
    bevelSize: 0.04,
    bevelSegments: 2,
  });
  geo.rotateX(Math.PI / 2);
  return geo;
}

function buildCockpitInterior(
  spec: AircraftSpec,
  pfdTexture: THREE.Texture,
  navTexture: THREE.Texture,
  isFighter: boolean,
): {
  cockpitGroup: THREE.Group;
  yoke: THREE.Object3D;
  throttleLever: THREE.Object3D;
  flapsLever: THREE.Object3D;
  cockpitBacklight: THREE.PointLight;
} {
  const cockpitGroup = new THREE.Group();
  const [ex, ey, ez] = spec.cockpitEyeOffset;

  const dashMat = new THREE.MeshStandardMaterial({
    color: 0x111827,
    roughness: 0.85,
    metalness: 0.15,
  });
  const consoleMat = new THREE.MeshStandardMaterial({
    color: 0x1e293b,
    roughness: 0.72,
    metalness: 0.28,
  });
  const trimMat = new THREE.MeshStandardMaterial({
    color: 0x334155,
    roughness: 0.42,
    metalness: 0.65,
  });
  const knobMat = new THREE.MeshStandardMaterial({
    color: 0xf59e0b,
    roughness: 0.35,
    metalness: 0.2,
  });
  const pfdMat = new THREE.MeshBasicMaterial({ map: pfdTexture });
  const navMat = new THREE.MeshBasicMaterial({ map: navTexture });

  const w = isFighter ? 1.05 : (spec.base ?? spec.id) === 'airliner' ? 2.05 : 1.32;

  // Cockpit Floor & Bulkhead Tub
  const floor = new THREE.Mesh(new THREE.BoxGeometry(w + 0.2, 0.08, 1.85), dashMat);
  floor.position.set(ex, ey - 0.82, ez - 0.15);
  cockpitGroup.add(floor);

  const bulkhead = new THREE.Mesh(new THREE.BoxGeometry(w + 0.2, 1.05, 0.08), dashMat);
  bulkhead.position.set(ex, ey - 0.3, ez + 0.55);
  cockpitGroup.add(bulkhead);

  // Main Instrument Panel & Angled Glareshield Brow
  const mainPanel = new THREE.Mesh(new THREE.BoxGeometry(w, 0.44, 0.42), dashMat);
  mainPanel.position.set(ex, ey - 0.36, ez - 0.68);
  mainPanel.rotation.x = 0.12;
  cockpitGroup.add(mainPanel);

  const brow = new THREE.Mesh(new THREE.BoxGeometry(w + 0.06, 0.055, 0.54), consoleMat);
  brow.position.set(ex, ey - 0.14, ez - 0.68);
  brow.rotation.x = 0.05;
  cockpitGroup.add(brow);

  // Dual Glass Avionics Displays (Left PFD + Right Nav Radar MFD) with 3D Bezels
  const screenW = isFighter ? 0.36 : 0.44;
  const screenH = isFighter ? 0.24 : 0.28;
  const gap = isFighter ? 0.21 : 0.26;

  for (const [offsetX, mat] of [
    [-gap, pfdMat],
    [gap, navMat],
  ] as Array<[number, THREE.Material]>) {
    const bezel = new THREE.Mesh(new THREE.BoxGeometry(screenW + 0.035, screenH + 0.035, 0.03), trimMat);
    bezel.position.set(ex + offsetX, ey - 0.32, ez - 0.46);
    bezel.rotation.x = -0.14;

    const screen = new THREE.Mesh(new THREE.PlaneGeometry(screenW, screenH), mat);
    screen.position.set(ex + offsetX, ey - 0.32, ez - 0.442);
    screen.rotation.x = -0.14;
    cockpitGroup.add(bezel, screen);
  }

  // Backup Standby Compass on Glareshield Top
  const compassPod = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.04, 0.07, 12), trimMat);
  compassPod.position.set(ex, ey - 0.09, ez - 0.52);
  cockpitGroup.add(compassPod);

  // Center Pedestal & Throttle / Flaps Quadrant
  const pedestalX = isFighter ? ex - 0.42 : ex + 0.22;
  const pedestal = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.32, 0.72), consoleMat);
  pedestal.position.set(pedestalX, ey - 0.62, ez - 0.38);
  cockpitGroup.add(pedestal);

  // Throttle Lever Pivot
  const throttleLever = new THREE.Group();
  throttleLever.position.set(pedestalX - 0.03, ey - 0.46, ez - 0.38);
  const thrArm = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.014, 0.16, 8), trimMat);
  thrArm.position.y = 0.08;
  const thrKnob = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.024, 0.07, 10), dashMat);
  thrKnob.rotation.z = Math.PI / 2;
  thrKnob.position.y = 0.16;
  throttleLever.add(thrArm, thrKnob);
  cockpitGroup.add(throttleLever);

  // Flaps Lever Pivot
  const flapsLever = new THREE.Group();
  flapsLever.position.set(pedestalX + 0.06, ey - 0.46, ez - 0.35);
  const flpArm = new THREE.Mesh(new THREE.CylinderGeometry(0.01, 0.01, 0.14, 8), trimMat);
  flpArm.position.y = 0.07;
  const flpKnob = new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.025, 0.035), knobMat);
  flpKnob.position.y = 0.14;
  flapsLever.add(flpArm, flpKnob);
  cockpitGroup.add(flapsLever);

  // Left & Right Side Consoles + Illuminated Switch Strips
  for (const side of [-1, 1]) {
    const sideWall = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.46, 1.55), consoleMat);
    sideWall.position.set(ex + side * (w / 2 + 0.04), ey - 0.44, ez - 0.15);
    cockpitGroup.add(sideWall);

    // Subtle glowing avionics switch strip
    const strip = new THREE.Mesh(
      new THREE.BoxGeometry(0.06, 0.015, 0.55),
      new THREE.MeshBasicMaterial({ color: 0x38bdf8 }),
    );
    strip.position.set(ex + side * (w / 2 + 0.02), ey - 0.21, ez - 0.25);
    cockpitGroup.add(strip);
  }

  // Full Canopy / Windshield Frame & Overhead Switch Console
  const pillarGeo = new THREE.CylinderGeometry(0.024, 0.028, 0.96, 10);
  const leftPillar = new THREE.Mesh(pillarGeo, trimMat);
  leftPillar.position.set(ex - w * 0.44, ey + 0.14, ez - 0.52);
  leftPillar.rotation.z = -0.22;
  leftPillar.rotation.x = -0.56;

  const rightPillar = new THREE.Mesh(pillarGeo, trimMat);
  rightPillar.position.set(ex + w * 0.44, ey + 0.14, ez - 0.52);
  rightPillar.rotation.z = 0.22;
  rightPillar.rotation.x = -0.56;
  cockpitGroup.add(leftPillar, rightPillar);

  // Rear side window pillars
  for (const side of [-1, 1]) {
    const rearPillar = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.028, 0.85, 8), trimMat);
    rearPillar.position.set(ex + side * (w * 0.48), ey + 0.15, ez + 0.28);
    rearPillar.rotation.z = side * 0.18;
    cockpitGroup.add(rearPillar);
  }

  if (!isFighter) {
    // Overhead glare/switch header + center windshield divider
    const overheadPanel = new THREE.Mesh(new THREE.BoxGeometry(w * 0.84, 0.08, 0.45), consoleMat);
    overheadPanel.position.set(ex, ey + 0.48, ez - 0.18);
    overheadPanel.rotation.x = 0.22;

    const topBow = new THREE.Mesh(new THREE.BoxGeometry(w * 0.88, 0.04, 0.05), trimMat);
    topBow.position.set(ex, ey + 0.44, ez - 0.38);

    const centerMullion = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.016, 0.65, 8), trimMat);
    centerMullion.position.set(ex, ey + 0.16, ez - 0.56);
    centerMullion.rotation.x = -0.54;

    cockpitGroup.add(overheadPanel, topBow, centerMullion);
  } else {
    // Fighter arched canopy bow & HUD combiner frame
    const hudFrameL = new THREE.Mesh(new THREE.BoxGeometry(0.015, 0.22, 0.018), trimMat);
    hudFrameL.position.set(ex - 0.13, ey - 0.02, ez - 0.52);
    const hudFrameR = hudFrameL.clone();
    hudFrameR.position.x = ex + 0.13;

    const hudGlass = new THREE.Mesh(
      new THREE.PlaneGeometry(0.25, 0.22),
      new THREE.MeshPhysicalMaterial({
        color: 0x38bdf8,
        transparent: true,
        opacity: 0.18,
        roughness: 0.1,
        metalness: 0.1,
        side: THREE.DoubleSide,
        depthWrite: false,
      }),
    );
    hudGlass.position.set(ex, ey - 0.02, ez - 0.52);
    hudGlass.rotation.x = -0.32;
    cockpitGroup.add(hudFrameL, hudFrameR, hudGlass);
  }

  // Animated Control Yoke / Fighter Stick
  const yokePivot = new THREE.Group();
  yokePivot.position.set(ex, ey - 0.48, ez - 0.3);

  if (isFighter) {
    const stick = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.028, 0.28, 10), trimMat);
    stick.position.y = 0.13;
    const grip = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.1, 0.065), dashMat);
    grip.position.y = 0.25;
    yokePivot.add(stick, grip);
  } else {
    const column = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.024, 0.26, 10), trimMat);
    column.rotation.x = Math.PI / 2;
    column.position.z = -0.06;
    const wheelHub = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.045, 0.032), dashMat);
    wheelHub.position.z = 0.06;
    const leftGrip = new THREE.Mesh(new THREE.BoxGeometry(0.038, 0.14, 0.038), dashMat);
    leftGrip.position.set(-0.12, 0.05, 0.06);
    const rightGrip = new THREE.Mesh(new THREE.BoxGeometry(0.038, 0.14, 0.038), dashMat);
    rightGrip.position.set(0.12, 0.05, 0.06);
    yokePivot.add(column, wheelHub, leftGrip, rightGrip);
  }
  cockpitGroup.add(yokePivot);

  // Warm Cockpit Flood / Instrument Backlight (illuminates interior at night/dusk)
  const cockpitBacklight = new THREE.PointLight(0xfbbf24, 0.75, 2.8, 1.5);
  cockpitBacklight.position.set(ex, ey + 0.2, ez - 0.25);
  cockpitGroup.add(cockpitBacklight);

  return { cockpitGroup, yoke: yokePivot, throttleLever, flapsLever, cockpitBacklight };
}

function buildLandingGear(
  wheelPositions: Array<[number, number, number]>,
  strutHeight: number,
  wheelRadius: number,
): THREE.Group {
  const gearGroup = new THREE.Group();
  const strutMat = new THREE.MeshStandardMaterial({ color: 0xcbd5e1, metalness: 0.5, roughness: 0.5, envMapIntensity: 0.5 });
  const tireMat = new THREE.MeshStandardMaterial({ color: 0x18181b, metalness: 0.05, roughness: 0.88 });

  for (const [wx, wy, wz] of wheelPositions) {
    const leg = new THREE.Group();
    leg.position.set(wx, wy, wz);

    const strut = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.04, strutHeight, 8), strutMat);
    strut.position.y = -strutHeight / 2;
    strut.castShadow = true;

    const tire = new THREE.Mesh(new THREE.CylinderGeometry(wheelRadius, wheelRadius, wheelRadius * 0.65, 14), tireMat);
    tire.rotation.z = Math.PI / 2;
    tire.position.y = -strutHeight;
    tire.castShadow = true;

    leg.add(strut, tire);
    gearGroup.add(leg);
  }
  return gearGroup;
}

function createPropellerAssembly(radius: number): THREE.Group {
  const propGroup = new THREE.Group();
  const spinnerMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, metalness: 0.5, roughness: 0.4, envMapIntensity: 0.5 });
  const bladeMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, metalness: 0.3, roughness: 0.5 });

  const spinner = new THREE.Mesh(new THREE.ConeGeometry(radius * 0.2, radius * 0.45, 14), spinnerMat);
  spinner.rotation.x = -Math.PI / 2;
  propGroup.add(spinner);

  for (let i = 0; i < 3; i++) {
    const blade = new THREE.Mesh(new THREE.BoxGeometry(radius * 0.14, radius * 1.9, 0.025), bladeMat);
    blade.rotation.z = (i * Math.PI) / 3;
    propGroup.add(blade);
  }

  const disc = new THREE.Mesh(
    new THREE.CircleGeometry(radius * 0.96, 24),
    new THREE.MeshBasicMaterial({
      color: 0x94a3b8,
      transparent: true,
      opacity: 0.14,
      side: THREE.DoubleSide,
      depthWrite: false,
    }),
  );
  propGroup.add(disc);
  return propGroup;
}

/**
 * Adds procedural airframe detail to a material, in object space (no textures needed):
 * riveted panel seams, access-panel tone variation, a darker belly and soft grime, so
 * smooth primitive shapes read as sheet-metal skin instead of moulded plastic.
 */
function addAirframeDetail(mat: THREE.MeshStandardMaterial, panel = 1.0, belly = 0.28): void {
  mat.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vAfPos;\nvarying vec3 vAfN;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvAfPos = position;\nvAfN = normal;');
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        varying vec3 vAfPos;
        varying vec3 vAfN;
        float afHash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
        // returns x: seam darkness, y: per-panel tone, z: rivet highlight
        vec3 afPanel(vec2 p){
          vec2 cell = vec2(1.35, 0.85) / PANELK;
          vec2 q = p / cell;
          vec2 id = floor(q);
          vec2 f = fract(q);
          float seam = 1.0 - smoothstep(0.0, 0.035, min(min(f.x, 1.0 - f.x), min(f.y, 1.0 - f.y)) * 0.55 + 0.0);
          float tone = afHash(id) - 0.5;
          vec2 rv = abs(fract(q * vec2(6.0, 4.0)) - 0.5);
          float rivet = (1.0 - smoothstep(0.04, 0.09, length(rv))) * step(f.y, 0.1) * 0.0
                      + (1.0 - smoothstep(0.05, 0.12, length(rv))) * seam * 0.0;
          return vec3(seam, tone, rivet);
        }`.replace(/PANELK/g, panel.toFixed(3)),
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        {
          vec3 an = pow(abs(normalize(vAfN)), vec3(6.0));
          an /= (an.x + an.y + an.z + 1e-4);
          vec3 a = afPanel(vAfPos.zy) * an.x + afPanel(vAfPos.xz) * an.y + afPanel(vAfPos.xy) * an.z;
          diffuseColor.rgb *= 1.0 - a.x * 0.34;
          diffuseColor.rgb *= 1.0 + a.y * 0.10;
          // belly shading + faint streaky grime toward the rear
          float under = smoothstep(0.1, -0.55, vAfN.y);
          diffuseColor.rgb *= 1.0 - under * BELLY;
          diffuseColor.rgb *= 1.0 - 0.07 * smoothstep(0.0, 3.0, vAfPos.y * 0.0 + abs(vAfPos.z) * 0.15);
        }`.replace(/BELLY/g, belly.toFixed(3)),
      );
  };
  mat.customProgramCacheKey = () => `af-${panel}-${belly}`;
}

/** Smooth fuselage of revolution (axis Y: nose at -y, tail at +y) with a cabin swell. */
function fuselageGeo(rTail: number, rNose: number, length: number, swell = 0.1): THREE.LatheGeometry {
  const pts: THREE.Vector2[] = [];
  const n = 36;
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    const base = THREE.MathUtils.lerp(rNose, rTail, t);
    const bulge = 1 + swell * Math.pow(Math.sin(Math.PI * Math.min(1, t * 1.05)), 0.9);
    pts.push(new THREE.Vector2(base * bulge, (t - 0.5) * length));
  }
  return new THREE.LatheGeometry(pts, 28);
}

export function buildAircraftModel(
  spec: AircraftSpec,
  pfdTexture: THREE.Texture,
  navTexture: THREE.Texture,
  contactShadowTexture: THREE.Texture,
): BuiltAircraftRig {
  const root = new THREE.Group();
  const exteriorGroup = new THREE.Group();
  root.add(exteriorGroup);

  const primaryMat = new THREE.MeshPhysicalMaterial({
    color: spec.primaryColor,
    roughness: 0.58,
    metalness: (spec.base ?? spec.id) === 'falcon' ? 0.3 : 0.08,
    clearcoat: (spec.base ?? spec.id) === 'falcon' ? 0.08 : 0.22,
    clearcoatRoughness: 0.45,
    envMapIntensity: 0.5,
  });
  const accentMat = new THREE.MeshStandardMaterial({
    color: spec.accentColor,
    roughness: 0.6,
    metalness: 0.15,
    envMapIntensity: 0.5,
  });
  const darkMetalMat = new THREE.MeshStandardMaterial({
    color: 0x1e293b,
    roughness: 0.62,
    metalness: 0.45,
    envMapIntensity: 0.5,
  });
  const glassMat = new THREE.MeshPhysicalMaterial({
    color: 0x0ea5e9,
    roughness: 0.25,
    metalness: 0.05,
    transparent: true,
    opacity: 0.42,
    clearcoat: 0.3,
    envMapIntensity: 0.4,
  });

  addAirframeDetail(primaryMat, 1.0, 0.3);
  addAirframeDetail(accentMat, 1.2, 0.18);

  const propellers: THREE.Object3D[] = [];
  const flapsMeshes: THREE.Object3D[] = [];
  const cockpitHiddenMeshes: THREE.Object3D[] = [];
  let afterburnerCone: THREE.Mesh | null = null;
  let gearGroup: THREE.Group;
  let leftAileron: THREE.Object3D | null = null;
  let rightAileron: THREE.Object3D | null = null;
  let elevator: THREE.Object3D | null = null;
  let rudder: THREE.Object3D | null = null;
  let customExteriorHolder: THREE.Group | undefined;
  let customFallbackGroup: THREE.Group | undefined;

  if ((spec.base ?? spec.id) === 'custom') {
    customExteriorHolder = new THREE.Group();
    cockpitHiddenMeshes.push(customExteriorHolder);
    exteriorGroup.add(customExteriorHolder);

    // Sleek procedural sport-jet placeholder shown until a user .GLB/.GLTF is loaded
    customFallbackGroup = new THREE.Group();
    const fuselage = new THREE.Mesh(fuselageGeo(0.55, 0.72, 7.6), primaryMat);
    fuselage.rotation.x = Math.PI / 2;
    fuselage.castShadow = true;
    const nose = new THREE.Mesh(new THREE.ConeGeometry(0.55, 2.4, 18), accentMat);
    nose.rotation.x = -Math.PI / 2;
    nose.position.z = -5.0;
    const canopy = new THREE.Mesh(new THREE.SphereGeometry(0.52, 16, 12), glassMat);
    canopy.scale.set(0.95, 0.75, 2.5);
    canopy.position.set(0, 0.52, -1.8);
    const wingGeo = makeWingShape(5.0, 2.8, 0.9, 1.8);
    const rightWing = new THREE.Mesh(wingGeo, primaryMat);
    rightWing.position.set(0.4, 0, -0.8);
    rightWing.castShadow = true;
    const leftWing = rightWing.clone();
    leftWing.scale.x = -1;
    leftWing.position.x = -0.4;
    const vStab = new THREE.Mesh(new THREE.BoxGeometry(0.12, 2.1, 1.5), accentMat);
    vStab.position.set(0, 1.2, 3.1);
    vStab.rotation.x = -0.28;
    customFallbackGroup.add(fuselage, nose, canopy, rightWing, leftWing, vStab);
    customExteriorHolder.add(customFallbackGroup);

    gearGroup = buildLandingGear(
      [
        [0, -0.45, -2.5],
        [-1.3, -0.45, 0.6],
        [1.3, -0.45, 0.6],
      ],
      0.95,
      0.26,
    );
    exteriorGroup.add(gearGroup);
  } else if ((spec.base ?? spec.id) === 'skyhawk') {
    const fuselage = new THREE.Mesh(fuselageGeo(0.45, 0.62, 4.4), primaryMat);
    fuselage.rotation.x = Math.PI / 2;
    fuselage.castShadow = true;
    cockpitHiddenMeshes.push(fuselage);
    exteriorGroup.add(fuselage);

    const noseCowl = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.56, 1.3, 16), accentMat);
    noseCowl.rotation.x = Math.PI / 2;
    noseCowl.position.z = -2.6;
    noseCowl.castShadow = true;
    exteriorGroup.add(noseCowl);

    const tailCone = new THREE.Mesh(new THREE.ConeGeometry(0.45, 2.5, 16), primaryMat);
    tailCone.rotation.x = Math.PI / 2;
    tailCone.position.z = 3.45;
    tailCone.castShadow = true;
    exteriorGroup.add(tailCone);

    const canopy = new THREE.Mesh(new THREE.BoxGeometry(1.06, 0.58, 1.85), glassMat);
    canopy.position.set(0, 0.42, -0.55);
    cockpitHiddenMeshes.push(canopy);
    exteriorGroup.add(canopy);

    const wingGeo = makeWingShape(5.2, 1.45, 1.0, 0.15);
    const rightWing = new THREE.Mesh(wingGeo, primaryMat);
    rightWing.position.set(0, 0.72, -0.95);
    rightWing.castShadow = true;
    const leftWing = rightWing.clone();
    leftWing.scale.x = -1;
    exteriorGroup.add(rightWing, leftWing);

    for (const side of [-1, 1]) {
      const strut = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 2.25, 6), darkMetalMat);
      strut.position.set(side * 1.45, 0.25, -0.35);
      strut.rotation.z = side * 1.15;
      exteriorGroup.add(strut);
    }

    const ailGeo = new THREE.BoxGeometry(1.5, 0.06, 0.3);
    leftAileron = new THREE.Mesh(ailGeo, accentMat);
    leftAileron.position.set(-4.0, 0.68, 0.45);
    rightAileron = new THREE.Mesh(ailGeo, accentMat);
    rightAileron.position.set(4.0, 0.68, 0.45);
    exteriorGroup.add(leftAileron, rightAileron);

    const flapGeo = new THREE.BoxGeometry(1.8, 0.06, 0.34);
    const lf = new THREE.Mesh(flapGeo, accentMat);
    lf.position.set(-1.7, 0.68, 0.48);
    const rf = new THREE.Mesh(flapGeo, accentMat);
    rf.position.set(1.7, 0.68, 0.48);
    flapsMeshes.push(lf, rf);
    exteriorGroup.add(lf, rf);

    const hStab = new THREE.Mesh(new THREE.BoxGeometry(3.2, 0.08, 0.8), primaryMat);
    hStab.position.set(0, 0.08, 4.1);
    elevator = new THREE.Mesh(new THREE.BoxGeometry(3.0, 0.06, 0.25), accentMat);
    elevator.position.set(0, 0.08, 4.55);

    const vStab = new THREE.Mesh(new THREE.BoxGeometry(0.1, 1.35, 1.15), accentMat);
    vStab.position.set(0, 0.72, 4.05);
    rudder = new THREE.Mesh(new THREE.BoxGeometry(0.08, 1.25, 0.36), primaryMat);
    rudder.position.set(0, 0.72, 4.72);
    exteriorGroup.add(hStab, elevator, vStab, rudder);

    const prop = createPropellerAssembly(0.95);
    prop.position.set(0, 0, -3.35);
    propellers.push(prop);
    exteriorGroup.add(prop);

    gearGroup = buildLandingGear(
      [
        [0, -0.35, -2.1],
        [-1.15, -0.35, 0.2],
        [1.15, -0.35, 0.2],
      ],
      0.9,
      0.24,
    );
    exteriorGroup.add(gearGroup);
  } else if ((spec.base ?? spec.id) === 'baron') {
    const fuselage = new THREE.Mesh(fuselageGeo(0.55, 0.74, 5.8), primaryMat);
    fuselage.rotation.x = Math.PI / 2;
    fuselage.castShadow = true;
    cockpitHiddenMeshes.push(fuselage);
    exteriorGroup.add(fuselage);

    const nose = new THREE.Mesh(new THREE.ConeGeometry(0.58, 1.9, 18), accentMat);
    nose.rotation.x = -Math.PI / 2;
    nose.position.z = -3.85;
    nose.castShadow = true;
    exteriorGroup.add(nose);

    const tailCone = new THREE.Mesh(new THREE.ConeGeometry(0.55, 2.8, 16), primaryMat);
    tailCone.rotation.x = Math.PI / 2;
    tailCone.position.z = 4.3;
    exteriorGroup.add(tailCone);

    const canopy = new THREE.Mesh(new THREE.BoxGeometry(1.18, 0.56, 2.4), glassMat);
    canopy.position.set(0, 0.48, -1.1);
    cockpitHiddenMeshes.push(canopy);
    exteriorGroup.add(canopy);

    const wingGeo = makeWingShape(6.2, 1.75, 0.95, 0.35);
    const rightWing = new THREE.Mesh(wingGeo, primaryMat);
    rightWing.position.set(0, -0.25, -0.8);
    rightWing.castShadow = true;
    const leftWing = rightWing.clone();
    leftWing.scale.x = -1;
    exteriorGroup.add(rightWing, leftWing);

    for (const side of [-1, 1]) {
      const nacelle = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.36, 2.2, 14), darkMetalMat);
      nacelle.rotation.x = Math.PI / 2;
      nacelle.position.set(side * 2.15, -0.2, -1.1);
      nacelle.castShadow = true;
      exteriorGroup.add(nacelle);

      const prop = createPropellerAssembly(1.02);
      prop.position.set(side * 2.15, -0.2, -2.28);
      propellers.push(prop);
      exteriorGroup.add(prop);
    }

    const ailGeo = new THREE.BoxGeometry(1.7, 0.07, 0.3);
    leftAileron = new THREE.Mesh(ailGeo, accentMat);
    leftAileron.position.set(-4.8, -0.22, 0.8);
    rightAileron = new THREE.Mesh(ailGeo, accentMat);
    rightAileron.position.set(4.8, -0.22, 0.8);
    exteriorGroup.add(leftAileron, rightAileron);

    const flapGeo = new THREE.BoxGeometry(1.6, 0.07, 0.35);
    const lf = new THREE.Mesh(flapGeo, accentMat);
    lf.position.set(-1.4, -0.24, 0.85);
    const rf = new THREE.Mesh(flapGeo, accentMat);
    rf.position.set(1.4, -0.24, 0.85);
    flapsMeshes.push(lf, rf);
    exteriorGroup.add(lf, rf);

    const hStab = new THREE.Mesh(new THREE.BoxGeometry(4.0, 0.08, 0.95), primaryMat);
    hStab.position.set(0, 0.1, 4.9);
    elevator = new THREE.Mesh(new THREE.BoxGeometry(3.8, 0.06, 0.28), accentMat);
    elevator.position.set(0, 0.1, 5.45);
    const vStab = new THREE.Mesh(new THREE.BoxGeometry(0.12, 1.6, 1.35), accentMat);
    vStab.position.set(0, 0.88, 4.8);
    rudder = new THREE.Mesh(new THREE.BoxGeometry(0.08, 1.45, 0.4), primaryMat);
    rudder.position.set(0, 0.88, 5.55);
    exteriorGroup.add(hStab, elevator, vStab, rudder);

    gearGroup = buildLandingGear(
      [
        [0, -0.4, -2.9],
        [-2.0, -0.35, -0.2],
        [2.0, -0.35, -0.2],
      ],
      1.0,
      0.28,
    );
    exteriorGroup.add(gearGroup);
  } else if ((spec.base ?? spec.id) === 'falcon') {
    const fuselage = new THREE.Mesh(fuselageGeo(0.62, 0.78, 8.2), primaryMat);
    fuselage.rotation.x = Math.PI / 2;
    fuselage.castShadow = true;
    cockpitHiddenMeshes.push(fuselage);
    exteriorGroup.add(fuselage);

    const radome = new THREE.Mesh(new THREE.ConeGeometry(0.62, 2.7, 18), darkMetalMat);
    radome.rotation.x = -Math.PI / 2;
    radome.position.z = -5.45;
    radome.castShadow = true;
    exteriorGroup.add(radome);

    const intake = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.55, 3.8), darkMetalMat);
    intake.position.set(0, -0.58, -1.3);
    exteriorGroup.add(intake);

    const canopy = new THREE.Mesh(new THREE.SphereGeometry(0.56, 18, 14), glassMat);
    canopy.scale.set(0.95, 0.78, 2.8);
    canopy.position.set(0, 0.62, -2.1);
    cockpitHiddenMeshes.push(canopy);
    exteriorGroup.add(canopy);

    const wingGeo = makeWingShape(4.8, 3.6, 0.95, 2.1);
    const rightWing = new THREE.Mesh(wingGeo, primaryMat);
    rightWing.position.set(0.45, 0, -0.8);
    rightWing.castShadow = true;
    const leftWing = rightWing.clone();
    leftWing.scale.x = -1;
    leftWing.position.x = -0.45;
    exteriorGroup.add(rightWing, leftWing);

    for (const side of [-1, 1]) {
      const rail = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 2.1, 8), accentMat);
      rail.rotation.x = Math.PI / 2;
      rail.position.set(side * 5.25, 0.02, 1.5);
      exteriorGroup.add(rail);
    }

    const ailGeo = new THREE.BoxGeometry(1.8, 0.06, 0.35);
    leftAileron = new THREE.Mesh(ailGeo, accentMat);
    leftAileron.position.set(-3.4, 0.02, 2.65);
    rightAileron = new THREE.Mesh(ailGeo, accentMat);
    rightAileron.position.set(3.4, 0.02, 2.65);
    exteriorGroup.add(leftAileron, rightAileron);

    const lf = new THREE.Mesh(new THREE.BoxGeometry(1.3, 0.06, 0.35), darkMetalMat);
    lf.position.set(-1.5, 0.02, 2.75);
    const rf = lf.clone();
    rf.position.x = 1.5;
    flapsMeshes.push(lf, rf);
    exteriorGroup.add(lf, rf);

    const hStab = new THREE.Mesh(makeWingShape(2.4, 1.4, 0.55, 0.9), primaryMat);
    hStab.position.set(0.4, 0, 3.2);
    const hStabL = hStab.clone();
    hStabL.scale.x = -1;
    hStabL.position.x = -0.4;
    elevator = new THREE.Group();
    elevator.add(hStab, hStabL);

    const vStab = new THREE.Mesh(new THREE.BoxGeometry(0.12, 2.35, 1.75), accentMat);
    vStab.position.set(0, 1.35, 3.4);
    vStab.rotation.x = -0.28;
    rudder = new THREE.Mesh(new THREE.BoxGeometry(0.09, 1.9, 0.45), darkMetalMat);
    rudder.position.set(0, 1.3, 4.35);
    rudder.rotation.x = -0.28;
    exteriorGroup.add(elevator, vStab, rudder);

    const nozzle = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.44, 0.95, 16), darkMetalMat);
    nozzle.rotation.x = Math.PI / 2;
    nozzle.position.z = 4.45;
    exteriorGroup.add(nozzle);

    afterburnerCone = new THREE.Mesh(
      new THREE.ConeGeometry(0.42, 3.4, 14),
      new THREE.MeshBasicMaterial({
        color: 0xf59e0b,
        transparent: true,
        opacity: 0.78,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    );
    afterburnerCone.rotation.x = Math.PI / 2;
    afterburnerCone.position.z = 6.35;
    exteriorGroup.add(afterburnerCone);

    gearGroup = buildLandingGear(
      [
        [0, -0.5, -2.8],
        [-1.35, -0.45, 0.8],
        [1.35, -0.45, 0.8],
      ],
      1.05,
      0.28,
    );
    exteriorGroup.add(gearGroup);
  } else {
    const fuselage = new THREE.Mesh(fuselageGeo(1.35, 1.35, 13.5), primaryMat);
    fuselage.rotation.x = Math.PI / 2;
    fuselage.castShadow = true;
    cockpitHiddenMeshes.push(fuselage);
    exteriorGroup.add(fuselage);

    const nose = new THREE.Mesh(new THREE.SphereGeometry(1.35, 22, 16), primaryMat);
    nose.scale.set(1, 0.95, 2.1);
    nose.position.z = -6.7;
    nose.castShadow = true;
    cockpitHiddenMeshes.push(nose);
    exteriorGroup.add(nose);

    const cockpitGlass = new THREE.Mesh(new THREE.BoxGeometry(1.75, 0.55, 1.15), glassMat);
    cockpitGlass.position.set(0, 0.65, -7.25);
    cockpitGlass.rotation.x = 0.25;
    cockpitHiddenMeshes.push(cockpitGlass);
    exteriorGroup.add(cockpitGlass);

    const tailCone = new THREE.Mesh(new THREE.ConeGeometry(1.35, 4.5, 20), primaryMat);
    tailCone.rotation.x = Math.PI / 2;
    tailCone.position.z = 8.95;
    exteriorGroup.add(tailCone);

    const wingGeo = makeWingShape(11.8, 3.8, 1.25, 3.8);
    const rightWing = new THREE.Mesh(wingGeo, primaryMat);
    rightWing.position.set(0.8, -0.55, -2.0);
    rightWing.castShadow = true;
    const leftWing = rightWing.clone();
    leftWing.scale.x = -1;
    leftWing.position.x = -0.8;
    exteriorGroup.add(rightWing, leftWing);

    for (const side of [-1, 1]) {
      const winglet = new THREE.Mesh(new THREE.BoxGeometry(0.12, 1.25, 0.9), accentMat);
      winglet.position.set(side * 12.6, 0.05, 2.35);
      winglet.rotation.z = -side * 0.22;
      exteriorGroup.add(winglet);

      const pylon = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.7, 1.8), darkMetalMat);
      pylon.position.set(side * 4.2, -0.85, -1.6);
      const pod = new THREE.Mesh(new THREE.CylinderGeometry(0.68, 0.62, 3.1, 18), primaryMat);
      pod.rotation.x = Math.PI / 2;
      pod.position.set(side * 4.2, -1.35, -2.0);
      pod.castShadow = true;
      const fanCore = new THREE.Mesh(new THREE.CylinderGeometry(0.56, 0.56, 0.2, 16), darkMetalMat);
      fanCore.rotation.x = Math.PI / 2;
      fanCore.position.set(side * 4.2, -1.35, -3.5);
      exteriorGroup.add(pylon, pod, fanCore);
    }

    const ailGeo = new THREE.BoxGeometry(3.2, 0.1, 0.45);
    leftAileron = new THREE.Mesh(ailGeo, accentMat);
    leftAileron.position.set(-10.2, -0.5, 2.2);
    rightAileron = new THREE.Mesh(ailGeo, accentMat);
    rightAileron.position.set(10.2, -0.5, 2.2);
    exteriorGroup.add(leftAileron, rightAileron);

    const flapGeo = new THREE.BoxGeometry(3.8, 0.1, 0.55);
    const lf = new THREE.Mesh(flapGeo, accentMat);
    lf.position.set(-3.4, -0.55, 1.5);
    const rf = new THREE.Mesh(flapGeo, accentMat);
    rf.position.set(3.4, -0.55, 1.5);
    flapsMeshes.push(lf, rf);
    exteriorGroup.add(lf, rf);

    const hStab = new THREE.Mesh(makeWingShape(4.4, 1.9, 0.7, 1.25), primaryMat);
    hStab.position.set(0.5, 0.2, 7.6);
    const hStabL = hStab.clone();
    hStabL.scale.x = -1;
    hStabL.position.x = -0.5;
    elevator = new THREE.Group();
    elevator.add(hStab, hStabL);

    const vStab = new THREE.Mesh(new THREE.BoxGeometry(0.18, 3.6, 2.8), accentMat);
    vStab.position.set(0, 2.1, 7.8);
    vStab.rotation.x = -0.35;
    rudder = new THREE.Mesh(new THREE.BoxGeometry(0.14, 3.1, 0.7), primaryMat);
    rudder.position.set(0, 2.1, 9.2);
    rudder.rotation.x = -0.35;
    exteriorGroup.add(elevator, vStab, rudder);

    gearGroup = buildLandingGear(
      [
        [0, -1.1, -6.2],
        [-2.8, -1.0, 0.4],
        [2.8, -1.0, 0.4],
      ],
      1.35,
      0.42,
    );
    exteriorGroup.add(gearGroup);
  }

  // Wingtip navigation lights (Red Port, Green Starboard) + Tail Strobe
  const wingSpanX = (spec.base ?? spec.id) === 'airliner' ? 12.6 : (spec.base ?? spec.id) === 'baron' ? 6.2 : 5.2;
  const wingZ = (spec.base ?? spec.id) === 'airliner' ? 2.4 : (spec.base ?? spec.id) === 'falcon' ? 1.8 : 0.2;
  const wingY = (spec.base ?? spec.id) === 'skyhawk' ? 0.72 : (spec.base ?? spec.id) === 'airliner' ? 0.4 : -0.1;

  const portLight = new THREE.Mesh(
    new THREE.SphereGeometry(0.12, 8, 8),
    new THREE.MeshBasicMaterial({ color: 0xef4444 }),
  );
  portLight.position.set(-wingSpanX, wingY, wingZ);
  const stbdLight = new THREE.Mesh(
    new THREE.SphereGeometry(0.12, 8, 8),
    new THREE.MeshBasicMaterial({ color: 0x22c55e }),
  );
  stbdLight.position.set(wingSpanX, wingY, wingZ);

  const strobeLight = new THREE.Mesh(
    new THREE.SphereGeometry(0.14, 8, 8),
    new THREE.MeshBasicMaterial({ color: 0xffffff }),
  );
  strobeLight.position.set(0, (spec.base ?? spec.id) === 'airliner' ? 3.8 : 1.7, (spec.base ?? spec.id) === 'airliner' ? 8.5 : 4.3);
  exteriorGroup.add(portLight, stbdLight, strobeLight);

  // Nose Landing Light (SpotLight pointing down-forward when gear is down at dusk/night)
  const landingLight = new THREE.SpotLight(0xfffbeb, 0, 260, Math.PI / 7, 0.55, 1.3);
  landingLight.position.set(0, -0.35, (spec.base ?? spec.id) === 'airliner' ? -6.5 : -2.6);
  landingLight.target.position.set(0, -18, -95);
  root.add(landingLight, landingLight.target);

  // Soft ground contact shadow plane
  const shadowSize = (spec.base ?? spec.id) === 'airliner' ? 22 : 11;
  const contactShadow = new THREE.Mesh(
    new THREE.PlaneGeometry(shadowSize, shadowSize),
    new THREE.MeshBasicMaterial({
      map: contactShadowTexture,
      transparent: true,
      opacity: 0.45,
      depthWrite: false,
    }),
  );
  contactShadow.rotation.x = -Math.PI / 2;
  root.add(contactShadow);

  // Full 3D Cockpit Interior Rig
  const { cockpitGroup, yoke, throttleLever, flapsLever, cockpitBacklight } = buildCockpitInterior(
    spec,
    pfdTexture,
    navTexture,
    (spec.base ?? spec.id) === 'falcon',
  );
  cockpitGroup.visible = false;
  root.add(cockpitGroup);

  return {
    root,
    exteriorGroup,
    cockpitGroup,
    propellers,
    afterburnerCone,
    gearGroup,
    leftAileron,
    rightAileron,
    elevator,
    rudder,
    flapsMeshes,
    yoke,
    throttleLever,
    flapsLever,
    strobeLight,
    landingLight,
    cockpitBacklight,
    contactShadow,
    cockpitHiddenMeshes,
    customExteriorHolder,
    customFallbackGroup,
  };
}
