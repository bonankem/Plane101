import React, { useEffect, useMemo, useRef } from 'react';
import { Maximize2, Minimize2, Navigation } from 'lucide-react';
import { FlightMode, FlightTelemetry, SceneId, SceneSpec } from '../types/flight';
import {
  BOARDING_GATE_POS,
  DEST_AIRPORT_X,
  DEST_AIRPORT_Z,
  getTerrainHeight,
  getWaterLevel,
} from '../sim/world';

interface FlightMapProps {
  telemetry: FlightTelemetry;
  scene: SceneSpec;
  flightMode: FlightMode;
  waypoints: Array<{ x: number; z: number }>;
  expanded: boolean;
  onToggleExpand: () => void;
}

// Chart world bounds in meters
const MAP_MIN_X = -4600;
const MAP_MAX_X = 3400;
const MAP_MIN_Z = -5000;
const MAP_MAX_Z = 3000;
const MAP_SPAN_X = MAP_MAX_X - MAP_MIN_X;
const MAP_SPAN_Z = MAP_MAX_Z - MAP_MIN_Z;

function worldToNorm(x: number, z: number): { nx: number; nz: number } {
  const nx = Math.max(0.03, Math.min(0.97, (x - MAP_MIN_X) / MAP_SPAN_X));
  const nz = Math.max(0.03, Math.min(0.97, (z - MAP_MIN_Z) / MAP_SPAN_Z));
  return { nx, nz };
}

function renderTerrainChart(sceneId: SceneId, size: number): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const img = ctx.createImageData(size, size);
  const data = img.data;

  for (let py = 0; py < size; py++) {
    const wz = MAP_MIN_Z + (py / size) * MAP_SPAN_Z;
    for (let px = 0; px < size; px++) {
      const wx = MAP_MIN_X + (px / size) * MAP_SPAN_X;
      const h = getTerrainHeight(wx, wz, sceneId);
      const idx = (py * size + px) * 4;

      let r = 15;
      let g = 23;
      let b = 42;

      if (h < getWaterLevel(sceneId) + 0.6) {
        // Water (harbor bay / fjord / canyon river)
        r = 10;
        g = 46;
        b = 82;
      } else if (sceneId === 'city') {
        if (h < 14) {
          r = 30;
          g = 41;
          b = 59;
        } else {
          const t = Math.min(1, h / 240);
          r = Math.round(34 + t * 38);
          g = Math.round(58 + t * 44);
          b = Math.round(42 + t * 25);
        }
      } else if (sceneId === 'canyon') {
        const t = Math.max(0, Math.min(1, (h + 380) / 410));
        r = Math.round(70 + t * 90);
        g = Math.round(40 + t * 50);
        b = Math.round(24 + t * 26);
      } else if (sceneId === 'island') {
        const t = Math.min(1, h / 260);
        r = Math.round(46 + t * 40);
        g = Math.round(96 + t * 20);
        b = Math.round(48 + t * 14);
      } else if (sceneId === 'arctic') {
        const t = Math.min(1, h / 380);
        r = Math.round(70 + t * 150);
        g = Math.round(76 + t * 150);
        b = Math.round(80 + t * 150);
      } else {
        // Alpine
        if (h > 360) {
          r = 148;
          g = 163;
          b = 184;
        } else {
          const t = Math.min(1, h / 320);
          r = Math.round(28 + t * 62);
          g = Math.round(56 + t * 52);
          b = Math.round(36 + t * 42);
        }
      }

      data[idx] = r;
      data[idx + 1] = g;
      data[idx + 2] = b;
      data[idx + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);

  // Subtle nautical coordinate grid
  ctx.strokeStyle = 'rgba(148, 163, 184, 0.14)';
  ctx.lineWidth = 1;
  for (let i = 1; i < 4; i++) {
    const p = (size * i) / 4;
    ctx.beginPath();
    ctx.moveTo(p, 0);
    ctx.lineTo(p, size);
    ctx.moveTo(0, p);
    ctx.lineTo(size, p);
    ctx.stroke();
  }

  return canvas;
}

export const FlightMap: React.FC<FlightMapProps> = ({
  telemetry,
  scene,
  flightMode,
  waypoints,
  expanded,
  onToggleExpand,
}) => {
  const miniCanvasRef = useRef<HTMLCanvasElement>(null);
  const fullCanvasRef = useRef<HTMLCanvasElement>(null);

  const terrainBackdrop = useMemo(() => renderTerrainChart(scene.id, 260), [scene.id]);

  useEffect(() => {
    const targetCanvas = expanded ? fullCanvasRef.current : miniCanvasRef.current;
    if (!targetCanvas) return;
    const ctx = targetCanvas.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, targetCanvas.width, targetCanvas.height);
    ctx.drawImage(terrainBackdrop, 0, 0, targetCanvas.width, targetCanvas.height);
  }, [terrainBackdrop, expanded]);

  const size = expanded ? 460 : 176;
  const player = worldToNorm(telemetry.playerX, telemetry.playerZ);
  const origin = worldToNorm(0, 0);
  const gate = worldToNorm(BOARDING_GATE_POS.x, BOARDING_GATE_POS.z);
  const dest = worldToNorm(DEST_AIRPORT_X, DEST_AIRPORT_Z);

  // Determine active mission objective coordinates for route guidance line
  let targetNorm: { nx: number; nz: number } | null = null;
  let targetColor = '#f59e0b';
  if (flightMode === 'passenger') {
    if (telemetry.passengerPhase === 'taxi_to_gate' || telemetry.passengerPhase === 'boarding') {
      targetNorm = gate;
      targetColor = '#10b981';
    } else if (telemetry.passengerPhase === 'enroute') {
      targetNorm = dest;
      targetColor = '#f59e0b';
    }
  } else if (waypoints.length > 0 && telemetry.waypointsCleared < waypoints.length) {
    const wp = waypoints[telemetry.waypointsCleared];
    targetNorm = worldToNorm(wp.x, wp.z);
    targetColor = '#f59e0b';
  }

  const renderSvgOverlay = (dim: number, isFull: boolean) => {
    const px = player.nx * dim;
    const pz = player.nz * dim;
    const ox = origin.nx * dim;
    const oz = origin.nz * dim;
    const gx = gate.nx * dim;
    const gz = gate.nz * dim;
    const dx = dest.nx * dim;
    const dz = dest.nz * dim;

    return (
      <svg
        width={dim}
        height={dim}
        viewBox={`0 0 ${dim} ${dim}`}
        className="pointer-events-none absolute inset-0"
      >
        {/* Origin Runway 36 */}
        <line
          x1={ox}
          y1={oz - (isFull ? 22 : 9)}
          x2={ox}
          y2={oz + (isFull ? 22 : 9)}
          stroke="#e2e8f0"
          strokeWidth={isFull ? 3.5 : 2}
        />
        {isFull && (
          <text
            x={ox + 8}
            y={oz + 4}
            fill="#cbd5e1"
            fontSize="10"
            fontFamily="JetBrains Mono, monospace"
          >
            {scene.airportName.split('(')[0].trim()}
          </text>
        )}

        {/* Passenger Boarding Gate A1 */}
        {flightMode === 'passenger' && (
          <g transform={`translate(${gx}, ${gz})`}>
            <circle r={isFull ? 6 : 3.5} fill="#10b981" fillOpacity="0.9" stroke="#ecfdf5" strokeWidth="1" />
            {isFull && (
              <text x="9" y="4" fill="#6ee7b7" fontSize="10" fontFamily="JetBrains Mono, monospace">
                Gate A1
              </text>
            )}
          </g>
        )}

        {/* Destination Regional Airport */}
        <g transform={`translate(${dx}, ${dz})`}>
          <line
            x1={0}
            y1={isFull ? -16 : -7}
            x2={0}
            y2={isFull ? 16 : 7}
            stroke="#f59e0b"
            strokeWidth={isFull ? 3.5 : 2.2}
          />
          <circle
            r={isFull ? 10 : 5.5}
            fill="none"
            stroke="#f59e0b"
            strokeWidth="1.4"
            strokeOpacity={flightMode === 'passenger' && telemetry.passengerPhase === 'enroute' ? 0.95 : 0.55}
          />
          {isFull && (
            <text x="13" y="4" fill="#fcd34d" fontSize="10" fontFamily="JetBrains Mono, monospace" fontWeight="600">
              DEST · {scene.destAirportName.split('(')[0].trim()}
            </text>
          )}
        </g>

        {/* Race / Circuit Waypoints */}
        {(flightMode === 'race' || flightMode === 'cruise') &&
          waypoints.map((wp, idx) => {
            if (idx < telemetry.waypointsCleared) return null;
            const n = worldToNorm(wp.x, wp.z);
            const wx = n.nx * dim;
            const wz = n.nz * dim;
            const isNext = idx === telemetry.waypointsCleared;
            return (
              <g key={idx} transform={`translate(${wx}, ${wz})`}>
                <circle
                  r={isFull ? (isNext ? 6 : 4) : isNext ? 3.2 : 2}
                  fill={isNext ? '#f59e0b' : '#38bdf8'}
                  fillOpacity={isNext ? 0.95 : 0.55}
                />
                {isFull && (
                  <text
                    x="7"
                    y="3"
                    fill={isNext ? '#fcd34d' : '#7dd3fc'}
                    fontSize="9"
                    fontFamily="JetBrains Mono, monospace"
                  >
                    G{idx + 1}
                  </text>
                )}
              </g>
            );
          })}

        {/* Active Navigation Vector Line */}
        {targetNorm && (
          <line
            x1={px}
            y1={pz}
            x2={targetNorm.nx * dim}
            y2={targetNorm.nz * dim}
            stroke={targetColor}
            strokeWidth={isFull ? 1.8 : 1.3}
            strokeDasharray="4 4"
            strokeOpacity="0.85"
          />
        )}

        {/* Other Planes in the Air (Ambient Traffic & Race Opponents) */}
        {telemetry.aiPlanes.map((plane) => {
          const ap = worldToNorm(plane.x, plane.z);
          const ax = ap.nx * dim;
          const az = ap.nz * dim;
          const color = plane.hostile ? '#ef4444' : plane.isRacer ? '#fb7185' : '#38bdf8';
          return (
            <g key={plane.id} transform={`translate(${ax}, ${az})`}>
              <g transform={`rotate(${plane.headingDeg})`}>
                <polygon
                  points={isFull ? '0,-6 4,4 0,2 -4,4' : '0,-4 2.8,3 0,1.5 -2.8,3'}
                  fill={color}
                  stroke="#020617"
                  strokeWidth="0.6"
                />
              </g>
              {isFull && (
                <text
                  x="7"
                  y="3"
                  fill={color}
                  fontSize="9"
                  fontFamily="JetBrains Mono, monospace"
                >
                  {plane.callsign}
                </text>
              )}
            </g>
          );
        })}

        {/* Player Aircraft Icon */}
        <g transform={`translate(${px}, ${pz}) rotate(${telemetry.headingDeg})`}>
          <polygon
            points={isFull ? '0,-9 6.5,6 0,3 -6.5,6' : '0,-6 4.5,4.5 0,2 -4.5,4.5'}
            fill="#f8fafc"
            stroke="#f59e0b"
            strokeWidth="1.2"
          />
        </g>
      </svg>
    );
  };

  return (
    <>
      {/* Compact Tactical Minimap (always accessible) */}
      {!expanded && (
        <div className="game-panel pointer-events-auto absolute top-20 right-3.5 z-10 flex flex-col border border-cyan-400/30 bg-slate-950/92 p-1.5 shadow-xl">
          <div className="mb-1 flex items-center justify-between px-1 text-[11px] text-slate-300">
            <span className="font-display text-[10px] font-bold tracking-wider text-cyan-300 uppercase">
              Radar
            </span>
            <button
              type="button"
              onClick={(e) => {
                e.currentTarget.blur();
                onToggleExpand();
              }}
              className="game-btn flex items-center gap-1 bg-slate-900 px-1.5 py-0.5 font-mono-hud text-[10px] text-amber-300 hover:bg-slate-800"
              title="Expand Map (M)"
            >
              <Maximize2 className="h-3 w-3" />
              <span>M</span>
            </button>
          </div>

          <button
            type="button"
            onClick={(e) => {
              e.currentTarget.blur();
              onToggleExpand();
            }}
            className="relative overflow-hidden border border-cyan-400/20"
            style={{ width: size, height: size }}
            title="Click to expand aviation chart"
          >
            <canvas ref={miniCanvasRef} width={size} height={size} className="block" />
            {renderSvgOverlay(size, false)}
          </button>

          <div className="mt-1 flex items-center justify-between px-1 font-mono-hud text-[10px] text-slate-400">
            <span>
              {flightMode === 'passenger' && telemetry.passengerPhase === 'taxi_to_gate'
                ? `Gate ${Math.round(telemetry.gateDistMeters)}m`
                : `Dest ${telemetry.destDistNm.toFixed(1)}nm`}
            </span>
            <span className="text-sky-300">{telemetry.aiPlanes.length} Traffic</span>
          </div>
        </div>
      )}

      {/* Expanded Area Aviation Chart Modal */}
      {expanded && (
        <div className="pointer-events-auto fixed inset-0 z-30 flex items-center justify-center bg-slate-950/85 p-4">
          <div className="game-panel w-full max-w-2xl border border-cyan-400/35 bg-slate-900 p-5 shadow-2xl">
            <div className="mb-3 flex items-center justify-between gap-4 border-b border-cyan-400/20 pb-3">
              <div>
                <h2 className="font-display text-lg font-bold tracking-wider text-white uppercase">
                  {scene.name} // Sectional Chart
                </h2>
                <div className="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-slate-400">
                  <span>Origin: {scene.airportName}</span>
                  <span aria-hidden="true">·</span>
                  <span className="text-amber-300">Dest: {scene.destAirportName}</span>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono-hud text-cyan-300">
                    {telemetry.aiPlanes.length} Traffic
                  </span>
                </div>
              </div>
              <button
                type="button"
                onClick={(e) => {
                  e.currentTarget.blur();
                  onToggleExpand();
                }}
                className="game-btn flex items-center gap-1.5 border border-cyan-400/35 bg-slate-800 px-3 py-1.5 font-display text-[11px] font-bold tracking-wider text-white uppercase hover:bg-slate-700"
              >
                <Minimize2 className="h-3.5 w-3.5" />
                <span>Close [M]</span>
              </button>
            </div>

            <div className="flex flex-col md:flex-row gap-4 items-center md:items-start">
              <div
                className="relative shrink-0 overflow-hidden border border-cyan-400/25"
                style={{ width: 460, height: 460 }}
              >
                <canvas ref={fullCanvasRef} width={460} height={460} className="block" />
                {renderSvgOverlay(460, true)}
              </div>

              <div className="flex-1 w-full space-y-3 text-xs">
                <div className="rounded-lg border border-white/10 bg-slate-950/80 p-3 space-y-2">
                  <div className="font-display text-sm font-semibold text-white flex items-center gap-1.5">
                    <Navigation className="h-3.5 w-3.5 text-amber-400" />
                    <span>Route Bearings</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-400">Origin RWY 36</span>
                    <span className="font-mono-hud text-slate-200">{telemetry.runwayDistNm.toFixed(1)} nm</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-400">Destination Airport</span>
                    <span className="font-mono-hud text-amber-300">
                      {String(Math.round(telemetry.destBearingDeg)).padStart(3, '0')}° · {telemetry.destDistNm.toFixed(1)} nm
                    </span>
                  </div>
                  {flightMode === 'passenger' && (
                    <div className="flex justify-between">
                      <span className="text-slate-400">Boarding Gate A1</span>
                      <span className="font-mono-hud text-emerald-300">
                        {String(Math.round(telemetry.gateBearingDeg)).padStart(3, '0')}° · {Math.round(telemetry.gateDistMeters)} m
                      </span>
                    </div>
                  )}
                </div>

                <div className="rounded-lg border border-white/10 bg-slate-950/80 p-3 space-y-1.5">
                  <div className="font-display text-sm font-semibold text-white">Chart Legend</div>
                  <div className="flex items-center justify-between text-slate-300">
                    <span>Your Aircraft</span>
                    <span className="font-mono-hud text-white">White Triangle</span>
                  </div>
                  <div className="flex items-center justify-between text-slate-300">
                    <span>Air Traffic</span>
                    <span className="font-mono-hud text-sky-400">Sky Triangles</span>
                  </div>
                  {flightMode === 'race' && (
                    <div className="flex items-center justify-between text-slate-300">
                      <span>Race Opponents</span>
                      <span className="font-mono-hud text-rose-400">Red Triangles</span>
                    </div>
                  )}
                  <div className="flex items-center justify-between text-slate-300">
                    <span>Destination Airport</span>
                    <span className="font-mono-hud text-amber-400">Amber Ring</span>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
};
