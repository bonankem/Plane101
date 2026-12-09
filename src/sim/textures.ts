import * as THREE from 'three';
import { FlightTelemetry } from '../types/flight';

export function createRunwayTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 2048;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#262b33';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  for (let i = 0; i < 6500; i++) {
    const x = Math.random() * canvas.width;
    const y = Math.random() * canvas.height;
    const v = 32 + Math.floor(Math.random() * 26);
    ctx.fillStyle = `rgb(${v},${v + 2},${v + 5})`;
    ctx.fillRect(x, y, 2, 2);
  }

  const drawSkids = (yCenter: number) => {
    for (let i = 0; i < 45; i++) {
      const offset = (Math.random() - 0.5) * 90;
      const len = 40 + Math.random() * 140;
      ctx.fillStyle = 'rgba(10, 12, 16, 0.25)';
      ctx.fillRect(canvas.width / 2 + offset - 3, yCenter - len / 2, 6, len);
    }
  };
  drawSkids(380);
  drawSkids(canvas.height - 380);

  ctx.fillStyle = '#e2e8f0';
  ctx.fillRect(24, 24, 10, canvas.height - 48);
  ctx.fillRect(canvas.width - 34, 24, 10, canvas.height - 48);

  const drawThreshold = (yStart: number) => {
    const bars = 8;
    const spacing = (canvas.width - 100) / bars;
    for (let i = 0; i < bars; i++) {
      if (i === 3 || i === 4) continue;
      ctx.fillStyle = '#f8fafc';
      ctx.fillRect(58 + i * spacing, yStart, 24, 95);
    }
  };
  drawThreshold(42);
  drawThreshold(canvas.height - 137);

  ctx.fillStyle = '#f8fafc';
  ctx.font = '700 68px "Chakra Petch", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  ctx.save();
  ctx.translate(canvas.width / 2, 210);
  ctx.rotate(Math.PI);
  ctx.fillText('18', 0, 0);
  ctx.restore();

  ctx.fillText('36', canvas.width / 2, canvas.height - 210);

  ctx.fillRect(108, 320, 44, 120);
  ctx.fillRect(canvas.width - 152, 320, 44, 120);
  ctx.fillRect(108, canvas.height - 440, 44, 120);
  ctx.fillRect(canvas.width - 152, canvas.height - 440, 44, 120);

  for (let y = 290; y < canvas.height - 320; y += 92) {
    ctx.fillStyle = '#f8fafc';
    ctx.fillRect(canvas.width / 2 - 6, y, 12, 52);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  tex.needsUpdate = true;
  return tex;
}

export function createSkyscraperTextures(maxAnisotropy: number): {
  map: THREE.CanvasTexture;
  emissiveMap: THREE.CanvasTexture;
} {
  // One tile = 6 window bays x 16 floors. world.ts maps it at a fixed real-world size
  // (24 m x 60 m) so windows keep their proportions on every building.
  const w = 512;
  const h = 1024;
  const colorCanvas = document.createElement('canvas');
  colorCanvas.width = w;
  colorCanvas.height = h;
  const cCtx = colorCanvas.getContext('2d')!;

  const emCanvas = document.createElement('canvas');
  emCanvas.width = w;
  emCanvas.height = h;
  const eCtx = emCanvas.getContext('2d')!;

  // Concrete facade with subtle weathering
  cCtx.fillStyle = '#7b8594';
  cCtx.fillRect(0, 0, w, h);
  for (let i = 0; i < 2600; i++) {
    const g = 110 + Math.random() * 50;
    cCtx.fillStyle = `rgba(${g},${g + 4},${g + 12},0.10)`;
    cCtx.fillRect(Math.random() * w, Math.random() * h, 2 + Math.random() * 10, 2 + Math.random() * 14);
  }
  eCtx.fillStyle = '#000000';
  eCtx.fillRect(0, 0, w, h);

  const cols = 6;
  const rows = 16;
  const cellW = w / cols;
  const cellH = h / rows;

  for (let r = 0; r < rows; r++) {
    const isMech = r % 16 === 0;
    for (let c = 0; c < cols; c++) {
      const wx = c * cellW + 7;
      const wy = r * cellH + 9;
      const ww = cellW - 14;
      const wh = cellH - 20;

      if (isMech) {
        // Louvred mechanical band
        cCtx.fillStyle = '#3b4350';
        cCtx.fillRect(c * cellW, r * cellH + 4, cellW, cellH - 8);
        cCtx.fillStyle = 'rgba(0,0,0,0.35)';
        for (let ly = 0; ly < cellH - 8; ly += 5) cCtx.fillRect(c * cellW, r * cellH + 4 + ly, cellW, 1.5);
        continue;
      }

      // Window recess shadow (under the lintel)
      cCtx.fillStyle = 'rgba(0,0,0,0.35)';
      cCtx.fillRect(wx - 2, wy - 2, ww + 4, wh + 4);

      // Glass: sky-reflection gradient, darker toward the sill
      const tone = 0.75 + Math.random() * 0.25;
      const grad = cCtx.createLinearGradient(0, wy, 0, wy + wh);
      grad.addColorStop(0, `rgb(${Math.floor(150 * tone)},${Math.floor(185 * tone)},${Math.floor(215 * tone)})`);
      grad.addColorStop(1, `rgb(${Math.floor(55 * tone)},${Math.floor(78 * tone)},${Math.floor(105 * tone)})`);
      cCtx.fillStyle = grad;
      cCtx.fillRect(wx, wy, ww, wh);

      // Mullion + diagonal glint
      cCtx.fillStyle = 'rgba(30,38,50,0.8)';
      cCtx.fillRect(wx + ww / 2 - 1, wy, 2, wh);
      cCtx.fillStyle = 'rgba(255,255,255,0.12)';
      cCtx.beginPath();
      cCtx.moveTo(wx, wy + wh * 0.55);
      cCtx.lineTo(wx + ww * 0.45, wy);
      cCtx.lineTo(wx + ww * 0.7, wy);
      cCtx.lineTo(wx, wy + wh * 0.85);
      cCtx.fill();

      // Occasional drawn blind
      if (Math.random() > 0.8) {
        cCtx.fillStyle = 'rgba(226,220,205,0.75)';
        cCtx.fillRect(wx, wy, ww, wh * (0.3 + Math.random() * 0.5));
      }

      // Sill highlight
      cCtx.fillStyle = 'rgba(255,255,255,0.22)';
      cCtx.fillRect(wx - 2, wy + wh + 2, ww + 4, 2);

      // Lit office window mask for night/dusk
      const litRoll = Math.random();
      if (litRoll > 0.42) {
        const warm = litRoll > 0.65;
        eCtx.fillStyle = warm
          ? `rgba(253, 224, 138, ${0.55 + Math.random() * 0.45})`
          : `rgba(186, 230, 253, ${0.45 + Math.random() * 0.4})`;
        eCtx.fillRect(wx, wy, ww, wh);
      }
    }
  }

  const map = new THREE.CanvasTexture(colorCanvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.anisotropy = maxAnisotropy;

  const emissiveMap = new THREE.CanvasTexture(emCanvas);
  emissiveMap.colorSpace = THREE.SRGBColorSpace;
  emissiveMap.wrapS = THREE.RepeatWrapping;
  emissiveMap.wrapT = THREE.RepeatWrapping;
  emissiveMap.anisotropy = maxAnisotropy;

  return { map, emissiveMap };
}

export function createTerrainDetailTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#e8e8e8';
  ctx.fillRect(0, 0, 256, 256);

  for (let i = 0; i < 4500; i++) {
    const x = Math.random() * 256;
    const y = Math.random() * 256;
    const shade = 205 + Math.floor(Math.random() * 48);
    ctx.fillStyle = `rgb(${shade},${shade},${shade})`;
    ctx.fillRect(x, y, 2 + Math.random() * 3, 2 + Math.random() * 3);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(95, 95);
  tex.anisotropy = maxAnisotropy;
  return tex;
}

export function createCloudSpriteTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;

  const grad = ctx.createRadialGradient(128, 128, 12, 128, 128, 122);
  grad.addColorStop(0, 'rgba(255, 255, 255, 0.85)');
  grad.addColorStop(0.42, 'rgba(248, 250, 252, 0.55)');
  grad.addColorStop(0.76, 'rgba(226, 232, 240, 0.16)');
  grad.addColorStop(1, 'rgba(226, 232, 240, 0)');

  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 256, 256);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

export function createContactShadowTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;

  const grad = ctx.createRadialGradient(128, 128, 10, 128, 128, 120);
  grad.addColorStop(0, 'rgba(0, 0, 0, 0.72)');
  grad.addColorStop(0.55, 'rgba(0, 0, 0, 0.3)');
  grad.addColorStop(1, 'rgba(0, 0, 0, 0)');

  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 256, 256);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

export interface CockpitDisplayUpdater {
  pfdTexture: THREE.CanvasTexture;
  navTexture: THREE.CanvasTexture;
  update: (
    telemetry: FlightTelemetry,
    planePos: THREE.Vector3,
    nextWaypoint: THREE.Vector3 | null,
  ) => void;
}

export function createCockpitDisplayTexture(maxAnisotropy: number): CockpitDisplayUpdater {
  // Left screen: Primary Flight Display (PFD)
  const pfdCanvas = document.createElement('canvas');
  pfdCanvas.width = 384;
  pfdCanvas.height = 256;
  const pCtx = pfdCanvas.getContext('2d')!;
  const pfdTexture = new THREE.CanvasTexture(pfdCanvas);
  pfdTexture.colorSpace = THREE.SRGBColorSpace;
  pfdTexture.anisotropy = maxAnisotropy;

  // Right screen: Navigation Radar & Systems MFD
  const navCanvas = document.createElement('canvas');
  navCanvas.width = 384;
  navCanvas.height = 256;
  const nCtx = navCanvas.getContext('2d')!;
  const navTexture = new THREE.CanvasTexture(navCanvas);
  navTexture.colorSpace = THREE.SRGBColorSpace;
  navTexture.anisotropy = maxAnisotropy;

  let lastUpdateMs = 0;

  const update = (
    t: FlightTelemetry,
    planePos: THREE.Vector3,
    nextWaypoint: THREE.Vector3 | null,
  ) => {
    const now = performance.now();
    if (now - lastUpdateMs < 40) return;
    lastUpdateMs = now;

    // 1. Render PFD
    pCtx.fillStyle = '#060a10';
    pCtx.fillRect(0, 0, 384, 256);

    const cx = 192;
    const cy = 128;

    pCtx.save();
    pCtx.beginPath();
    pCtx.roundRect(78, 18, 228, 220, 12);
    pCtx.clip();

    pCtx.translate(cx, cy);
    pCtx.rotate((-t.rollDeg * Math.PI) / 180);
    const pitchOffset = (t.pitchDeg / 45) * 95;

    pCtx.fillStyle = '#0369a1';
    pCtx.fillRect(-260, -280 + pitchOffset, 520, 280);
    pCtx.fillStyle = '#713f12';
    pCtx.fillRect(-260, pitchOffset, 520, 280);

    pCtx.strokeStyle = '#ffffff';
    pCtx.lineWidth = 2.5;
    pCtx.beginPath();
    pCtx.moveTo(-220, pitchOffset);
    pCtx.lineTo(220, pitchOffset);
    pCtx.stroke();

    pCtx.lineWidth = 1.5;
    pCtx.font = '600 11px "JetBrains Mono", monospace';
    pCtx.fillStyle = '#e2e8f0';
    for (const deg of [-20, -10, 10, 20]) {
      const py = pitchOffset - (deg / 45) * 95;
      pCtx.beginPath();
      pCtx.moveTo(-30, py);
      pCtx.lineTo(30, py);
      pCtx.stroke();
      pCtx.fillText(String(Math.abs(deg)), 36, py + 4);
    }
    pCtx.restore();

    // Fixed Yellow Bore Sight
    pCtx.strokeStyle = '#f59e0b';
    pCtx.lineWidth = 3;
    pCtx.beginPath();
    pCtx.moveTo(cx - 26, cy);
    pCtx.lineTo(cx - 8, cy);
    pCtx.lineTo(cx - 8, cy + 7);
    pCtx.moveTo(cx + 26, cy);
    pCtx.lineTo(cx + 8, cy);
    pCtx.lineTo(cx + 8, cy + 7);
    pCtx.stroke();

    // Speed Tape (Left)
    pCtx.fillStyle = 'rgba(15, 23, 42, 0.9)';
    pCtx.fillRect(6, 22, 66, 212);
    pCtx.strokeStyle = '#334155';
    pCtx.strokeRect(6, 22, 66, 212);
    pCtx.fillStyle = '#94a3b8';
    pCtx.font = '600 11px "Chakra Petch", sans-serif';
    pCtx.fillText('IAS KTS', 14, 42);
    pCtx.fillStyle = t.isStalling ? '#ef4444' : '#38bdf8';
    pCtx.font = '700 24px "JetBrains Mono", monospace';
    pCtx.fillText(String(Math.round(t.airspeedKts)).padStart(3, '0'), 14, 134);

    // Altitude Tape (Right)
    pCtx.fillStyle = 'rgba(15, 23, 42, 0.9)';
    pCtx.fillRect(312, 22, 66, 212);
    pCtx.strokeStyle = '#334155';
    pCtx.strokeRect(312, 22, 66, 212);
    pCtx.fillStyle = '#94a3b8';
    pCtx.font = '600 11px "Chakra Petch", sans-serif';
    pCtx.fillText('ALT FT', 320, 42);
    pCtx.fillStyle = '#f8fafc';
    pCtx.font = '700 19px "JetBrains Mono", monospace';
    pCtx.fillText(String(Math.round(t.altitudeFt)), 318, 132);
    pCtx.fillStyle = t.verticalSpeedFpm < -800 ? '#f59e0b' : '#34d399';
    pCtx.font = '600 12px "JetBrains Mono", monospace';
    pCtx.fillText(`${t.verticalSpeedFpm >= 0 ? '+' : ''}${Math.round(t.verticalSpeedFpm / 10) * 10}`, 318, 218);

    pfdTexture.needsUpdate = true;

    // 2. Render Nav Radar & Engine MFD
    nCtx.fillStyle = '#060a10';
    nCtx.fillRect(0, 0, 384, 256);

    const radarCx = 128;
    const radarCy = 132;
    const radarR = 88;

    // Radar compass rings
    nCtx.strokeStyle = '#1e293b';
    nCtx.lineWidth = 1.5;
    for (const frac of [0.35, 0.68, 1.0]) {
      nCtx.beginPath();
      nCtx.arc(radarCx, radarCy, radarR * frac, 0, Math.PI * 2);
      nCtx.stroke();
    }

    // Rotating compass & Runway 36 + Next Waypoint blip
    const hdgRad = (t.headingDeg * Math.PI) / 180;
    nCtx.save();
    nCtx.translate(radarCx, radarCy);
    nCtx.rotate(-hdgRad);

    // Cardinal markers on rotating rose
    nCtx.fillStyle = '#94a3b8';
    nCtx.font = '700 11px "Chakra Petch", sans-serif';
    nCtx.textAlign = 'center';
    nCtx.fillText('N', 0, -radarR + 12);
    nCtx.fillText('S', 0, radarR - 5);
    nCtx.fillText('E', radarR - 9, 4);
    nCtx.fillText('W', -radarR + 9, 4);

    // Runway 36 vector line scaled into radar
    const rwyDx = (0 - planePos.x) * 0.015;
    const rwyDz = (0 - planePos.z) * 0.015;
    nCtx.strokeStyle = '#38bdf8';
    nCtx.lineWidth = 3;
    nCtx.beginPath();
    nCtx.moveTo(THREE.MathUtils.clamp(rwyDx, -radarR, radarR), THREE.MathUtils.clamp(rwyDz - 16, -radarR, radarR));
    nCtx.lineTo(THREE.MathUtils.clamp(rwyDx, -radarR, radarR), THREE.MathUtils.clamp(rwyDz + 16, -radarR, radarR));
    nCtx.stroke();

    // Next waypoint diamond
    if (nextWaypoint) {
      const wpDx = THREE.MathUtils.clamp((nextWaypoint.x - planePos.x) * 0.015, -radarR + 8, radarR - 8);
      const wpDz = THREE.MathUtils.clamp((nextWaypoint.z - planePos.z) * 0.015, -radarR + 8, radarR - 8);
      nCtx.fillStyle = '#f59e0b';
      nCtx.beginPath();
      nCtx.arc(wpDx, wpDz, 5, 0, Math.PI * 2);
      nCtx.fill();
    }
    nCtx.restore();

    // Fixed center plane triangle
    nCtx.fillStyle = '#f8fafc';
    nCtx.beginPath();
    nCtx.moveTo(radarCx, radarCy - 7);
    nCtx.lineTo(radarCx - 5, radarCy + 6);
    nCtx.lineTo(radarCx + 5, radarCy + 6);
    nCtx.closePath();
    nCtx.fill();

    // Top Heading Box
    nCtx.fillStyle = '#0f172a';
    nCtx.fillRect(92, 10, 72, 24);
    nCtx.strokeStyle = '#334155';
    nCtx.strokeRect(92, 10, 72, 24);
    nCtx.fillStyle = '#f8fafc';
    nCtx.font = '700 15px "JetBrains Mono", monospace';
    nCtx.textAlign = 'center';
    nCtx.fillText(`${String(Math.round(t.headingDeg)).padStart(3, '0')}°`, 128, 27);
    nCtx.textAlign = 'left';

    // Right Engine & Systems Panel
    const sx = 236;
    nCtx.fillStyle = '#0f172a';
    nCtx.fillRect(sx, 14, 136, 228);
    nCtx.strokeStyle = '#334155';
    nCtx.strokeRect(sx, 14, 136, 228);

    nCtx.fillStyle = '#94a3b8';
    nCtx.font = '600 11px "Chakra Petch", sans-serif';
    nCtx.fillText('ENGINE THR', sx + 12, 36);
    nCtx.fillStyle = '#f59e0b';
    nCtx.font = '700 22px "JetBrains Mono", monospace';
    nCtx.fillText(`${Math.round(t.throttlePct)}%`, sx + 12, 62);

    nCtx.fillStyle = '#1e293b';
    nCtx.fillRect(sx + 12, 72, 112, 10);
    nCtx.fillStyle = t.throttlePct > 90 ? '#f59e0b' : '#22c55e';
    nCtx.fillRect(sx + 12, 72, (112 * Math.min(100, t.throttlePct)) / 100, 10);

    nCtx.fillStyle = '#94a3b8';
    nCtx.font = '600 11px "Chakra Petch", sans-serif';
    nCtx.fillText('RWY 36 DIST', sx + 12, 106);
    nCtx.fillStyle = '#38bdf8';
    nCtx.font = '700 17px "JetBrains Mono", monospace';
    nCtx.fillText(`${t.runwayDistNm.toFixed(1)} NM`, sx + 12, 128);

    nCtx.fillStyle = t.gearDown ? '#34d399' : '#94a3b8';
    nCtx.font = '700 13px "JetBrains Mono", monospace';
    nCtx.fillText(t.gearDown ? 'GEAR: DOWN' : 'GEAR: UP', sx + 12, 166);

    nCtx.fillStyle = t.flapsDeg > 0 ? '#fbbf24' : '#94a3b8';
    nCtx.fillText(`FLAPS: ${t.flapsDeg}°`, sx + 12, 192);

    nCtx.fillStyle = t.brakesOn ? '#ef4444' : '#64748b';
    nCtx.fillText(t.brakesOn ? 'BRK: ENGAGED' : 'BRK: OFF', sx + 12, 218);

    navTexture.needsUpdate = true;
  };

  return { pfdTexture, navTexture, update };
}
