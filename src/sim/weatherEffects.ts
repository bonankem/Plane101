import * as THREE from 'three';
import { TimeOfDay, WeatherPreset } from '../types/flight';

export interface WeatherSystem {
  skyMesh: THREE.Mesh;
  cloudGroup: THREE.Group;
  precipPoints: THREE.Points;
  starPoints: THREE.Points;
  updateWeather: (
    dt: number,
    elapsed: number,
    preset: WeatherPreset,
    timeOfDay: TimeOfDay,
    cameraPos: THREE.Vector3,
    sunLight: THREE.DirectionalLight,
    hemiLight: THREE.HemisphereLight,
    scene: THREE.Scene,
  ) => { lightningFlash: number; nightFactor: number };
}

export function createWeatherSystem(
  scene: THREE.Scene,
  cloudSpriteTexture: THREE.Texture,
): WeatherSystem {
  // 1. Procedural Gradient Sky Dome with Sun / Moon Disc
  const skyUniforms = {
    topColor: { value: new THREE.Color(0x1d4ed8) },
    bottomColor: { value: new THREE.Color(0x93c5fd) },
    sunDir: { value: new THREE.Vector3(0.4, 0.7, 0.4).normalize() },
    sunColor: { value: new THREE.Color(0xfff5e4) },
    sunGlow: { value: 1.0 },
  };

  const skyMat = new THREE.ShaderMaterial({
    uniforms: skyUniforms,
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    vertexShader: `
      varying vec3 vWorldDirection;
      void main() {
        vec4 worldPos = modelMatrix * vec4(position, 1.0);
        vWorldDirection = normalize(position);
        gl_Position = projectionMatrix * viewMatrix * worldPos;
      }
    `,
    fragmentShader: `
      uniform vec3 topColor;
      uniform vec3 bottomColor;
      uniform vec3 sunDir;
      uniform vec3 sunColor;
      uniform float sunGlow;
      varying vec3 vWorldDirection;
      void main() {
        vec3 dir = normalize(vWorldDirection);
        float h = clamp(dir.y, 0.0, 1.0);
        vec3 col = mix(bottomColor, topColor, pow(h, 0.5));
        // atmospheric haze band: the sky washes out toward the horizon, like real scattering
        float haze = pow(1.0 - h, 5.0);
        col = mix(col, bottomColor * 1.1 + vec3(0.05), haze * 0.65);
        float sunAmt = max(dot(dir, normalize(sunDir)), 0.0);
        col += sunColor * pow(sunAmt, 6.0) * 0.12 * sunGlow;
        col += sunColor * pow(sunAmt, 42.0) * 0.5 * sunGlow;
        col += sunColor * smoothstep(0.9986, 0.9996, sunAmt) * 1.35 * sunGlow;
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });

  const skyMesh = new THREE.Mesh(new THREE.SphereGeometry(12000, 24, 16), skyMat);
  scene.add(skyMesh);

  // 2. Night starfield: round, soft-cored stars with a realistic magnitude spread, colour
  // temperatures, twinkle and a faint Milky Way band (not square GL points).
  const starCount = 4200;
  const starPos = new Float32Array(starCount * 3);
  const starSize = new Float32Array(starCount);
  const starColor = new Float32Array(starCount * 3);
  const starPhase = new Float32Array(starCount);
  const bandAxis = new THREE.Vector3(0.35, 0.8, 0.5).normalize();
  const bandU = new THREE.Vector3().crossVectors(bandAxis, new THREE.Vector3(0, 1, 0)).normalize();
  const bandV = new THREE.Vector3().crossVectors(bandAxis, bandU).normalize();
  const rnd = (i: number, k: number) => {
    const x = Math.sin(i * 127.1 + k * 311.7) * 43758.5453;
    return x - Math.floor(x);
  };
  const tmpDir = new THREE.Vector3();
  for (let i = 0; i < starCount; i++) {
    const inBand = i < starCount * 0.45;
    if (inBand) {
      // great circle around bandAxis, gaussian spread across it
      const ang = rnd(i, 1) * Math.PI * 2;
      const spread = (rnd(i, 2) + rnd(i, 3) + rnd(i, 4) - 1.5) * 0.28;
      tmpDir
        .copy(bandU).multiplyScalar(Math.cos(ang))
        .addScaledVector(bandV, Math.sin(ang))
        .addScaledVector(bandAxis, spread)
        .normalize();
      if (tmpDir.y < 0.04) tmpDir.y = -tmpDir.y + 0.05;
      tmpDir.normalize();
    } else {
      const theta = rnd(i, 5) * Math.PI * 2;
      const phi = Math.acos(0.06 + rnd(i, 6) * 0.94);
      tmpDir.set(Math.sin(phi) * Math.cos(theta), Math.cos(phi), Math.sin(phi) * Math.sin(theta));
    }
    starPos[i * 3] = tmpDir.x * 9500;
    starPos[i * 3 + 1] = tmpDir.y * 9500;
    starPos[i * 3 + 2] = tmpDir.z * 9500;

    // magnitude: most stars faint, very few bright
    const m = Math.pow(rnd(i, 7), 5.5);
    starSize[i] = inBand ? 1.1 + m * 2.2 : 1.4 + m * 6.5;
    const temp = rnd(i, 8);
    const c = temp < 0.18 ? [1.0, 0.82, 0.62] : temp < 0.72 ? [0.92, 0.95, 1.0] : [0.65, 0.78, 1.0];
    const bright = inBand ? 0.45 + m * 0.6 : 0.6 + m * 0.7;
    starColor[i * 3] = c[0] * bright;
    starColor[i * 3 + 1] = c[1] * bright;
    starColor[i * 3 + 2] = c[2] * bright;
    starPhase[i] = rnd(i, 9) * 6.2831;
  }
  const starGeo = new THREE.BufferGeometry();
  starGeo.setAttribute('position', new THREE.BufferAttribute(starPos, 3));
  starGeo.setAttribute('aSize', new THREE.BufferAttribute(starSize, 1));
  starGeo.setAttribute('aColor', new THREE.BufferAttribute(starColor, 3));
  starGeo.setAttribute('aPhase', new THREE.BufferAttribute(starPhase, 1));
  const starMat = new THREE.ShaderMaterial({
    uniforms: {
      uOpacity: { value: 0 },
      uTime: { value: 0 },
      uScale: { value: typeof window !== 'undefined' ? Math.min(window.devicePixelRatio || 1, 2) : 1 },
    },
    vertexShader: `
      attribute float aSize;
      attribute vec3 aColor;
      attribute float aPhase;
      uniform float uTime;
      uniform float uScale;
      varying vec3 vColor;
      varying float vBig;
      void main() {
        float tw = 0.82 + 0.18 * sin(uTime * (1.3 + aPhase * 0.4) + aPhase * 9.0);
        vColor = aColor * tw;
        vBig = smoothstep(4.0, 7.0, aSize);
        gl_PointSize = aSize * uScale * (0.92 + 0.08 * tw) * 1.6;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform float uOpacity;
      varying vec3 vColor;
      varying float vBig;
      void main() {
        vec2 p = gl_PointCoord - 0.5;
        float d = length(p) * 2.0;
        if (d > 1.0) discard;
        float core = exp(-d * d * 14.0);
        float halo = exp(-d * 4.5) * 0.35;
        // faint 4-point diffraction spikes on the brightest stars
        float spike = (exp(-abs(p.x) * 38.0) * exp(-abs(p.y) * 3.2) + exp(-abs(p.y) * 38.0) * exp(-abs(p.x) * 3.2)) * 0.55 * vBig;
        float a = clamp(core + halo + spike, 0.0, 1.0) * uOpacity;
        gl_FragColor = vec4(vColor * (0.6 + core), a);
      }
    `,
    transparent: true,
    depthWrite: false,
    fog: false,
    blending: THREE.AdditiveBlending,
  });
  const starPoints = new THREE.Points(starGeo, starMat);
  starPoints.frustumCulled = false;
  scene.add(starPoints);

  // 3. Volumetric Cloud Deck
  const cloudGroup = new THREE.Group();
  const cloudMat = new THREE.SpriteMaterial({
    map: cloudSpriteTexture,
    color: 0xffffff,
    transparent: true,
    opacity: 0.65,
    depthWrite: false,
  });

  const cloudSprites: Array<{ sprite: THREE.Sprite; baseX: number; baseY: number; baseZ: number; speed: number }> = [];
  for (let i = 0; i < 95; i++) {
    const sprite = new THREE.Sprite(cloudMat);
    const angle = (i / 95) * Math.PI * 2 + (i % 7) * 0.4;
    const radius = 750 + ((i * 537) % 5800);
    const bx = Math.cos(angle) * radius;
    const bz = Math.sin(angle) * radius;
    const by = 520 + ((i * 193) % 480);
    const scaleW = 480 + ((i * 227) % 620);
    const scaleH = scaleW * (0.34 + (i % 4) * 0.06);
    sprite.position.set(bx, by, bz);
    sprite.scale.set(scaleW, scaleH, 1);
    cloudGroup.add(sprite);
    cloudSprites.push({ sprite, baseX: bx, baseY: by, baseZ: bz, speed: 6 + (i % 5) * 2 });
  }
  scene.add(cloudGroup);

  // 4. Precipitation Particle Box (Rain / Snow)
  const precipCount = 2400;
  const boxSpan = 160;
  const positions = new Float32Array(precipCount * 3);
  for (let i = 0; i < precipCount; i++) {
    positions[i * 3] = (Math.random() - 0.5) * boxSpan;
    positions[i * 3 + 1] = (Math.random() - 0.5) * boxSpan;
    positions[i * 3 + 2] = (Math.random() - 0.5) * boxSpan;
  }
  const precipGeo = new THREE.BufferGeometry();
  precipGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));

  const precipMat = new THREE.PointsMaterial({
    color: 0xcbd5e1,
    size: 0.65,
    transparent: true,
    opacity: 0.72,
    depthWrite: false,
  });

  const precipPoints = new THREE.Points(precipGeo, precipMat);
  precipPoints.frustumCulled = false;
  scene.add(precipPoints);

  const targetTop = new THREE.Color();
  const targetHoriz = new THREE.Color();
  const targetFog = new THREE.Color();
  const targetSun = new THREE.Color();
  const targetHemiSky = new THREE.Color();
  const targetHemiGnd = new THREE.Color();
  const targetCloud = new THREE.Color();
  const sunVec = new THREE.Vector3();

  let lightningTimer = 2.5;
  let lightningFlash = 0;
  let smoothNightFactor = 0;

  const updateWeather = (
    dt: number,
    elapsed: number,
    preset: WeatherPreset,
    timeOfDay: TimeOfDay,
    cameraPos: THREE.Vector3,
    sunLight: THREE.DirectionalLight,
    hemiLight: THREE.HemisphereLight,
    targetScene: THREE.Scene,
  ) => {
    const blend = 1 - Math.exp(-dt * 2.5);

    skyMesh.position.copy(cameraPos);
    starPoints.position.copy(cameraPos);

    if (preset.lightning) {
      lightningTimer -= dt;
      if (lightningTimer <= 0) {
        lightningFlash = 1.0;
        lightningTimer = 3.5 + Math.random() * 6.5;
      }
    }
    lightningFlash = Math.max(0, lightningFlash - dt * 4.5);

    const targetNight = timeOfDay === 'night' ? 1.0 : timeOfDay === 'dusk' ? 0.42 : 0.0;
    smoothNightFactor = THREE.MathUtils.lerp(smoothNightFactor, targetNight, blend);

    targetTop.set(preset.skyTopColor);
    targetHoriz.set(preset.skyHorizonColor);
    targetFog.set(preset.fogColor);
    targetSun.set(preset.sunColor);
    targetHemiSky.set(preset.hemiSkyColor);
    targetHemiGnd.set(preset.hemiGroundColor);
    targetCloud.set(preset.cloudTint);

    let desiredSunInt = preset.sunIntensity;
    let desiredHemiInt = preset.hemiIntensity;
    let sunElev = preset.sunElevationDeg;
    let sunAzim = preset.sunAzimuthDeg;

    if (timeOfDay === 'dusk') {
      targetTop.lerp(new THREE.Color('#1e1b4b'), 0.72);
      targetHoriz.lerp(new THREE.Color('#f97316'), 0.68);
      targetFog.lerp(new THREE.Color('#9a3412'), 0.62);
      targetSun.set('#fb923c');
      targetHemiSky.lerp(new THREE.Color('#fb923c'), 0.6);
      targetHemiGnd.set('#1e293b');
      targetCloud.lerp(new THREE.Color('#fdba74'), 0.65);
      desiredSunInt = Math.min(preset.sunIntensity, 1.85);
      desiredHemiInt = 0.68;
      sunElev = 7;
      sunAzim = 262;
    } else if (timeOfDay === 'night') {
      targetTop.set('#020617');
      targetHoriz.lerp(new THREE.Color('#0f172a'), 0.9);
      targetFog.lerp(new THREE.Color('#0b1120'), 0.92);
      targetSun.set('#cbd5e1'); // Silver moonlight
      targetHemiSky.set('#1e293b');
      targetHemiGnd.set('#090d16');
      targetCloud.set('#1e293b');
      desiredSunInt = 0.58;
      desiredHemiInt = 0.42;
      sunElev = 32;
      sunAzim = 145;
    }

    if (lightningFlash > 0.05) {
      targetHoriz.lerp(new THREE.Color(0xe0f2fe), lightningFlash * 0.65);
      targetTop.lerp(new THREE.Color(0x93c5fd), lightningFlash * 0.55);
    }

    skyUniforms.topColor.value.lerp(targetTop, blend);
    skyUniforms.bottomColor.value.lerp(targetHoriz, blend);
    skyUniforms.sunColor.value.lerp(targetSun, blend);
    skyUniforms.sunGlow.value = THREE.MathUtils.lerp(
      skyUniforms.sunGlow.value,
      preset.precipitation === 'none' && preset.fogDensity < 0.0007
        ? timeOfDay === 'night'
          ? 0.65
          : 1.0
        : 0.2,
      blend,
    );

    const clearVisibility = preset.fogDensity < 0.0005 && preset.precipitation === 'none';
    const starTargetOpacity =
      timeOfDay === 'night'
        ? clearVisibility
          ? 0.92
          : 0.3
        : timeOfDay === 'dusk' && clearVisibility
          ? 0.25
          : 0;
    starMat.uniforms.uOpacity.value = THREE.MathUtils.lerp(starMat.uniforms.uOpacity.value as number, starTargetOpacity, blend);
    starMat.uniforms.uTime.value = elapsed;
    starPoints.visible = (starMat.uniforms.uOpacity.value as number) > 0.02;

    const elevRad = THREE.MathUtils.degToRad(sunElev);
    const azimRad = THREE.MathUtils.degToRad(sunAzim);
    sunVec
      .set(
        Math.cos(elevRad) * Math.sin(azimRad),
        Math.sin(elevRad),
        Math.cos(elevRad) * Math.cos(azimRad),
      )
      .normalize();
    skyUniforms.sunDir.value.copy(sunVec);
    sunLight.position.copy(sunVec).multiplyScalar(800);
    sunLight.color.lerp(targetSun, blend);
    sunLight.intensity = THREE.MathUtils.lerp(
      sunLight.intensity,
      desiredSunInt + lightningFlash * 3.2,
      blend,
    );

    hemiLight.color.lerp(targetHemiSky, blend);
    hemiLight.groundColor.lerp(targetHemiGnd, blend);
    hemiLight.intensity = THREE.MathUtils.lerp(
      hemiLight.intensity,
      desiredHemiInt + lightningFlash * 1.4,
      blend,
    );

    if (targetScene.fog instanceof THREE.FogExp2) {
      targetScene.fog.color.lerp(targetFog, blend);
      targetScene.fog.density = THREE.MathUtils.lerp(targetScene.fog.density, preset.fogDensity, blend);
    }
    if (targetScene.background instanceof THREE.Color) {
      targetScene.background.lerp(targetFog, blend);
    }

    cloudMat.color.lerp(targetCloud, blend);
    cloudMat.opacity = THREE.MathUtils.lerp(
      cloudMat.opacity,
      (0.25 + preset.cloudCoverage * 0.55) * (timeOfDay === 'night' ? 0.55 : 1.0),
      blend,
    );
    const visibleClouds = Math.floor(cloudSprites.length * preset.cloudCoverage);
    for (let i = 0; i < cloudSprites.length; i++) {
      const c = cloudSprites[i];
      c.sprite.visible = i < visibleClouds;
      c.sprite.position.x = ((c.baseX + elapsed * c.speed + 6000) % 12000) - 6000;
    }

    if (preset.precipitation === 'none') {
      precipPoints.visible = false;
    } else {
      precipPoints.visible = true;
      const isSnow = preset.precipitation === 'snow';
      precipMat.size = isSnow ? 0.85 : 0.48;
      precipMat.color.setHex(isSnow ? 0xf8fafc : 0xbae6fd);
      precipMat.opacity = (isSnow ? 0.82 : 0.58) * preset.precipitationDensity;

      const fallSpeed = isSnow ? 14 : 68;
      const windX = Math.sin(THREE.MathUtils.degToRad(preset.windDirectionDeg)) * preset.windSpeedKts * 0.45;
      const windZ = Math.cos(THREE.MathUtils.degToRad(preset.windDirectionDeg)) * preset.windSpeedKts * 0.45;

      const attr = precipGeo.attributes.position as THREE.BufferAttribute;
      const arr = attr.array as Float32Array;
      const half = boxSpan * 0.5;

      for (let i = 0; i < precipCount; i++) {
        const idx = i * 3;
        arr[idx] -= windX * dt;
        arr[idx + 1] -= fallSpeed * dt;
        arr[idx + 2] -= windZ * dt;

        if (arr[idx + 1] < cameraPos.y - half) arr[idx + 1] += boxSpan;
        if (arr[idx + 1] > cameraPos.y + half) arr[idx + 1] -= boxSpan;
        if (arr[idx] < cameraPos.x - half) arr[idx] += boxSpan;
        if (arr[idx] > cameraPos.x + half) arr[idx] -= boxSpan;
        if (arr[idx + 2] < cameraPos.z - half) arr[idx + 2] += boxSpan;
        if (arr[idx + 2] > cameraPos.z + half) arr[idx + 2] -= boxSpan;
      }
      attr.needsUpdate = true;
    }

    return { lightningFlash, nightFactor: smoothNightFactor };
  };

  return {
    skyMesh,
    cloudGroup,
    precipPoints,
    starPoints,
    updateWeather,
  };
}
