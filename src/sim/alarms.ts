import { FlightMode, FlightTelemetry } from '../types/flight';

export type AlarmLevel = 'warning' | 'caution' | 'advisory';
export type AlarmTone = 'missile' | 'radar' | 'pullup' | 'stall' | 'overspeed' | 'caution' | 'fuel';

export interface Alarm {
  id: string;
  level: AlarmLevel;
  text: string;
  detail?: string;
  tone?: AlarmTone;
  /** Higher = more urgent */
  priority: number;
}

/** Pure function: derives every active alarm from telemetry (highest priority first). */
export function computeAlarms(t: FlightTelemetry, mode: FlightMode): Alarm[] {
  const out: Alarm[] = [];
  if (t.crashed) return out;
  const airborne = !t.onGround;

  const c = t.combat;
  if (mode === 'dogfight' && c) {
    if (c.warning === 'missile') {
      const side = Math.abs(c.threatBearingDeg) < 30 ? 'AHEAD' : c.threatBearingDeg > 0 ? 'RIGHT' : 'LEFT';
      const rear = Math.abs(c.threatBearingDeg) > 120 ? 'BEHIND' : side;
      out.push({
        id: 'missile',
        level: 'warning',
        text: 'MISSILE · BREAK + FLARES',
        detail: `${rear} · ${c.threatDistM} m · ${c.threatEtaSec.toFixed(1)} s${c.flares > 0 ? ' · press L for flares' : ' · OUT OF FLARES'}`,
        tone: 'missile',
        priority: 100,
      });
    } else if (c.warning === 'radar') {
      out.push({ id: 'radar', level: 'caution', text: 'RADAR LOCK', detail: 'Enemy tracking you · jink or break', tone: 'radar', priority: 70 });
    }
  }

  const agl = t.aglFt;
  const vs = t.verticalSpeedFpm;
  if (airborne && vs < -300 && agl > 5) {
    const ttg = (agl / -vs) * 60; // seconds to ground at the current sink
    const nearRunwayFinal = t.gearDown && t.runwayDistNm < 3.5 && vs > -1500;
    if (ttg < 7 && !nearRunwayFinal) {
      out.push({ id: 'pullup', level: 'warning', text: 'PULL UP · TERRAIN', detail: `${Math.round(ttg)} s to impact`, tone: 'pullup', priority: 95 });
    } else if (ttg < 13 && !nearRunwayFinal) {
      out.push({ id: 'sink', level: 'caution', text: 'SINK RATE', detail: `${Math.round(-vs)} fpm`, tone: 'caution', priority: 55 });
    }
  }
  if (t.isStalling && airborne) {
    out.push({ id: 'stall', level: 'warning', text: 'STALL', detail: 'Lower the nose · add power', tone: 'stall', priority: 90 });
  }
  if (t.overspeed) {
    out.push({ id: 'overspeed', level: 'caution', text: 'OVERSPEED', detail: 'Reduce thrust', tone: 'overspeed', priority: 60 });
  }
  if (t.engineFailed && t.fuelPct > 0) {
    out.push({ id: 'engine', level: 'warning', text: 'ENGINE FAILURE', detail: 'Glide to the nearest runway', tone: 'caution', priority: 85 });
  }
  if (t.fuelPct <= 0 && airborne) {
    out.push({ id: 'flameout', level: 'warning', text: 'FUEL EXHAUSTED', detail: 'Flameout', tone: 'caution', priority: 86 });
  } else if (t.fuelPct < 15 && airborne) {
    out.push({ id: 'fuel', level: 'caution', text: 'LOW FUEL', detail: `${Math.round(t.fuelPct)}% remaining`, tone: 'fuel', priority: 50 });
  }
  if (airborne && !t.gearDown && agl < 250 && t.airspeedKts < 160 && vs < 0 && mode !== 'dogfight') {
    out.push({ id: 'gear', level: 'caution', text: 'GEAR NOT DOWN', detail: 'Press G', tone: 'caution', priority: 65 });
  }
  if (airborne && Math.abs(t.rollDeg) > 60) {
    out.push({ id: 'bank', level: 'advisory', text: 'BANK ANGLE', detail: `${Math.round(Math.abs(t.rollDeg))}°`, priority: 20 });
  }
  if (t.hullHealth < 35) {
    out.push({ id: 'hull', level: 'caution', text: 'HULL DAMAGE', detail: `${Math.round(t.hullHealth)}% integrity`, tone: 'caution', priority: 45 });
  }
  return out.sort((a, b) => b.priority - a.priority);
}

/** Synthesised cockpit tones (WebAudio, no assets). */
export class AlarmSound {
  private ctx: AudioContext | null = null;
  private timer = 0;
  private current: AlarmTone | null = null;

  private ensure(): AudioContext | null {
    try {
      if (!this.ctx) this.ctx = new AudioContext();
      if (this.ctx.state === 'suspended') void this.ctx.resume();
      return this.ctx;
    } catch {
      return null;
    }
  }

  private beep(freq: number, dur: number, vol: number, type: OscillatorType = 'square') {
    const ctx = this.ensure();
    if (!ctx) return;
    const t = ctx.currentTime;
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = type;
    o.frequency.value = freq;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(ctx.destination);
    o.start(t);
    o.stop(t + dur + 0.02);
  }

  private pattern(tone: AlarmTone): { every: number; play: () => void } {
    switch (tone) {
      case 'missile':
        return { every: 160, play: () => this.beep(1750, 0.09, 0.16) }; // frantic rapid beeps
      case 'radar':
        return { every: 700, play: () => this.beep(880, 0.18, 0.12, 'triangle') };
      case 'pullup':
        return { every: 520, play: () => { this.beep(1100, 0.16, 0.15); window.setTimeout(() => this.beep(760, 0.2, 0.15), 170); } };
      case 'stall':
        return { every: 380, play: () => this.beep(1320, 0.14, 0.14) };
      case 'overspeed':
        return { every: 900, play: () => this.beep(520, 0.4, 0.1, 'sawtooth') };
      case 'fuel':
        return { every: 2400, play: () => this.beep(660, 0.25, 0.08, 'sine') };
      default:
        return { every: 1500, play: () => { this.beep(980, 0.1, 0.1, 'triangle'); window.setTimeout(() => this.beep(740, 0.14, 0.1, 'triangle'), 130); } };
    }
  }

  set(tone: AlarmTone | null, enabled: boolean) {
    const want = enabled ? tone : null;
    if (want === this.current) return;
    this.current = want;
    window.clearInterval(this.timer);
    if (!want) return;
    const p = this.pattern(want);
    p.play();
    this.timer = window.setInterval(p.play, p.every);
  }

  dispose() {
    window.clearInterval(this.timer);
    void this.ctx?.close();
    this.ctx = null;
  }
}
