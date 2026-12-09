// Headless landing regression test: npx tsx tools/landing-sim.ts
import * as THREE from 'three';
import { AIRCRAFT_BY_ID } from '../src/data/aircraft';
import { WEATHER_BY_ID } from '../src/data/weather';
import { createInitialFlightState, stepFlightPhysics } from '../src/sim/physics';

function run(id: string, mode: 'hands-off' | 'pilot', weather = 'clear', thr = 0.55, scene = 'city') {
  const spec = AIRCRAFT_BY_ID[id as keyof typeof AIRCRAFT_BY_ID];
  const st = createInitialFlightState(spec, 'approach');
  const v = spec.stallSpeedMs * 1.42;
  st.position.set(0, 60, 1700);
  st.velocity.set(0, -v * 0.05, -v);
  let landed = '';
  let crash = '';
  let throttle = thr;
  let last: any = null;
  for (let i = 0; i < 60 * 240; i++) {
    const t = last;
    let pitch = 0;
    if (mode === 'pilot' && t) {
      const wantVs = t.aglFt > 60 ? -500 : -180; // fpm
      const err = wantVs - t.verticalSpeedFpm;
      pitch = THREE.MathUtils.clamp(err * 0.0012 + (t.pitchDeg - (t.aglFt > 60 ? -1 : 4)) * -0.02, -0.5, 0.6);
      if (t.airspeedKts < spec.stallSpeedMs * 1.9438 * 1.25) throttle = Math.min(1, throttle + 0.002);
      else if (t.aglFt < 40) throttle = Math.max(0, throttle - 0.004);
    }
    last = stepFlightPhysics(st, spec, WEATHER_BY_ID[weather as 'clear'], scene as 'city', 'Scene', 'cruise',
      { pitch, roll: 0, yaw: 0, throttle, gearDown: true, flapsIndex: 1, brakes: false },
      1 / 60, i / 60, [], [], [],
      (ev) => { landed = `${ev.grade} ${ev.verticalSpeedFpm}fpm rwy=${ev.onRunway}`; },
      (f, r) => { crash = r; });
    if (st.crashed || (st.onGround && !st.wasAirborne && i > 600)) break;
  }
  console.log(scene, id, mode, weather, '=>', st.crashed ? 'CRASH: ' + crash : 'ok', landed, 'pos', st.position.z.toFixed(0), 'hull', st.hullHealth);
}
for (const scene of ['city', 'alpine', 'canyon', 'island', 'arctic']) {
  for (const id of ['skyhawk', 'airliner']) { run(id, 'hands-off', 'clear', 0.5, scene); run(id, 'pilot', 'clear', 0.5, scene); }
}
