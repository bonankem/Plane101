import { AircraftSpec, FlightTelemetry, WeatherPreset } from '../types/flight';

export class FlightAudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;

  // Prop / Piston layers
  private propSubOsc: OscillatorNode | null = null;
  private propHarmOsc: OscillatorNode | null = null;
  private propOscGain: GainNode | null = null;
  private propChopLfo: OscillatorNode | null = null;
  private propChopDepth: GainNode | null = null;
  private propNoiseGain: GainNode | null = null;
  private propNoiseFilter: BiquadFilterNode | null = null;

  // Jet / Turbine layers
  private jetRoarFilter: BiquadFilterNode | null = null;
  private jetRoarGain: GainNode | null = null;
  private jetSpoolOsc: OscillatorNode | null = null;
  private jetSpoolGain: GainNode | null = null;

  // Airframe & Environment layers
  private windFilter: BiquadFilterNode | null = null;
  private windGain: GainNode | null = null;
  private rainGain: GainNode | null = null;

  // Avionics Stall Horn
  private stallOsc: OscillatorNode | null = null;
  private stallGain: GainNode | null = null;

  private pinkBuffer: AudioBuffer | null = null;
  private brownBuffer: AudioBuffer | null = null;
  private enabled = false;

  public isEnabled(): boolean {
    return this.enabled;
  }

  public setEnabled(active: boolean) {
    this.enabled = active;
    if (active && !this.ctx) {
      this.init();
    }
    if (this.ctx && this.masterGain) {
      if (active && this.ctx.state === 'suspended') {
        void this.ctx.resume();
      }
      this.masterGain.gain.setTargetAtTime(active ? 0.55 : 0.0, this.ctx.currentTime, 0.1);
    }
  }

  private createPinkNoiseBuffer(ctx: AudioContext, seconds = 3): AudioBuffer {
    const size = Math.floor(ctx.sampleRate * seconds);
    const buf = ctx.createBuffer(1, size, ctx.sampleRate);
    const out = buf.getChannelData(0);
    let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
    for (let i = 0; i < size; i++) {
      const white = Math.random() * 2 - 1;
      b0 = 0.99886 * b0 + white * 0.0555179;
      b1 = 0.99332 * b1 + white * 0.0750759;
      b2 = 0.96900 * b2 + white * 0.1538520;
      b3 = 0.86650 * b3 + white * 0.3104856;
      b4 = 0.55000 * b4 + white * 0.5329522;
      b5 = -0.7616 * b5 - white * 0.0168980;
      out[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.08;
      b6 = white * 0.115926;
    }
    return buf;
  }

  private createBrownNoiseBuffer(ctx: AudioContext, seconds = 3): AudioBuffer {
    const size = Math.floor(ctx.sampleRate * seconds);
    const buf = ctx.createBuffer(1, size, ctx.sampleRate);
    const out = buf.getChannelData(0);
    let lastOut = 0;
    for (let i = 0; i < size; i++) {
      const white = Math.random() * 2 - 1;
      lastOut = (lastOut + 0.03 * white) / 1.03;
      out[i] = Math.max(-1, Math.min(1, lastOut * 2.8));
    }
    return buf;
  }

  private init() {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;

    const ctx = new AudioCtx();
    this.ctx = ctx;

    const compressor = ctx.createDynamicsCompressor();
    compressor.threshold.value = -14;
    compressor.knee.value = 12;
    compressor.ratio.value = 6;
    compressor.attack.value = 0.005;
    compressor.release.value = 0.18;

    const master = ctx.createGain();
    master.gain.value = 0;
    master.connect(compressor);
    compressor.connect(ctx.destination);
    this.masterGain = master;

    this.pinkBuffer = this.createPinkNoiseBuffer(ctx, 3);
    this.brownBuffer = this.createBrownNoiseBuffer(ctx, 3);

    // 1. Propeller / Piston Engine (warm low-passed thrum + LFO-chopped blade air noise)
    const propSubFilter = ctx.createBiquadFilter();
    propSubFilter.type = 'lowpass';
    propSubFilter.frequency.value = 145;
    propSubFilter.Q.value = 1.2;

    const propOscGain = ctx.createGain();
    propOscGain.gain.value = 0;

    const propSubOsc = ctx.createOscillator();
    propSubOsc.type = 'triangle';
    propSubOsc.frequency.value = 34;

    const propHarmOsc = ctx.createOscillator();
    propHarmOsc.type = 'sine';
    propHarmOsc.frequency.value = 68;

    propSubOsc.connect(propSubFilter);
    propHarmOsc.connect(propSubFilter);
    propSubFilter.connect(propOscGain);
    propOscGain.connect(master);
    propSubOsc.start();
    propHarmOsc.start();

    this.propSubOsc = propSubOsc;
    this.propHarmOsc = propHarmOsc;
    this.propOscGain = propOscGain;

    // Propeller Blade Chop Layer (pink noise modulated by blade-pass LFO)
    const propNoiseSrc = ctx.createBufferSource();
    propNoiseSrc.buffer = this.pinkBuffer;
    propNoiseSrc.loop = true;

    const propNoiseFilter = ctx.createBiquadFilter();
    propNoiseFilter.type = 'lowpass';
    propNoiseFilter.frequency.value = 360;

    const propNoiseGain = ctx.createGain();
    propNoiseGain.gain.value = 0;

    const propChopLfo = ctx.createOscillator();
    propChopLfo.type = 'sine';
    propChopLfo.frequency.value = 22;

    const propChopDepth = ctx.createGain();
    propChopDepth.gain.value = 0.08;
    propChopLfo.connect(propChopDepth);
    propChopDepth.connect(propNoiseGain.gain);

    propNoiseSrc.connect(propNoiseFilter);
    propNoiseFilter.connect(propNoiseGain);
    propNoiseGain.connect(master);
    propNoiseSrc.start();
    propChopLfo.start();

    this.propNoiseFilter = propNoiseFilter;
    this.propNoiseGain = propNoiseGain;
    this.propChopLfo = propChopLfo;
    this.propChopDepth = propChopDepth;

    // 2. Jet / Turbofan Engine (deep brown-noise exhaust roar + smooth subtle N1 spool sine)
    const jetRoarSrc = ctx.createBufferSource();
    jetRoarSrc.buffer = this.brownBuffer;
    jetRoarSrc.loop = true;

    const jetRoarFilter = ctx.createBiquadFilter();
    jetRoarFilter.type = 'lowpass';
    jetRoarFilter.frequency.value = 240;
    jetRoarFilter.Q.value = 0.7;

    const jetRoarGain = ctx.createGain();
    jetRoarGain.gain.value = 0;

    jetRoarSrc.connect(jetRoarFilter);
    jetRoarFilter.connect(jetRoarGain);
    jetRoarGain.connect(master);
    jetRoarSrc.start();

    this.jetRoarFilter = jetRoarFilter;
    this.jetRoarGain = jetRoarGain;

    const jetSpoolOsc = ctx.createOscillator();
    jetSpoolOsc.type = 'sine';
    jetSpoolOsc.frequency.value = 580;

    const jetSpoolGain = ctx.createGain();
    jetSpoolGain.gain.value = 0;
    jetSpoolOsc.connect(jetSpoolGain);
    jetSpoolGain.connect(master);
    jetSpoolOsc.start();

    this.jetSpoolOsc = jetSpoolOsc;
    this.jetSpoolGain = jetSpoolGain;

    // 3. Smooth Airframe Wind Rush (pink noise bandpass)
    const windSrc = ctx.createBufferSource();
    windSrc.buffer = this.pinkBuffer;
    windSrc.loop = true;

    const windFilter = ctx.createBiquadFilter();
    windFilter.type = 'bandpass';
    windFilter.frequency.value = 340;
    windFilter.Q.value = 0.65;

    const windGain = ctx.createGain();
    windGain.gain.value = 0;

    windSrc.connect(windFilter);
    windFilter.connect(windGain);
    windGain.connect(master);
    windSrc.start();

    this.windFilter = windFilter;
    this.windGain = windGain;

    // 4. Rain Cockpit Patter (warm filtered pink noise)
    const rainSrc = ctx.createBufferSource();
    rainSrc.buffer = this.pinkBuffer;
    rainSrc.loop = true;

    const rainFilter = ctx.createBiquadFilter();
    rainFilter.type = 'lowpass';
    rainFilter.frequency.value = 650;

    const rainGain = ctx.createGain();
    rainGain.gain.value = 0;

    rainSrc.connect(rainFilter);
    rainFilter.connect(rainGain);
    rainGain.connect(master);
    rainSrc.start();
    this.rainGain = rainGain;

    // 5. Realistic Cockpit Stall Reed Horn (warm low-passed 390Hz reed pulse)
    const stallOsc = ctx.createOscillator();
    stallOsc.type = 'triangle';
    stallOsc.frequency.value = 390;

    const stallFilter = ctx.createBiquadFilter();
    stallFilter.type = 'lowpass';
    stallFilter.frequency.value = 780;

    const stallGain = ctx.createGain();
    stallGain.gain.value = 0;

    stallOsc.connect(stallFilter);
    stallFilter.connect(stallGain);
    stallGain.connect(master);
    stallOsc.start();
    this.stallOsc = stallOsc;
    this.stallGain = stallGain;
  }

  public update(telemetry: FlightTelemetry, spec: AircraftSpec, weather: WeatherPreset, elapsed: number) {
    if (!this.ctx || !this.enabled) return;
    const t = this.ctx.currentTime;
    const thr = Math.max(0, Math.min(1, telemetry.throttlePct / 100));
    const isProp = spec.engineType === 'prop' || spec.engineType === 'twin-prop';
    const crashedMute = telemetry.crashed ? 0 : 1;

    if (
      this.propSubOsc &&
      this.propHarmOsc &&
      this.propOscGain &&
      this.propNoiseGain &&
      this.propNoiseFilter &&
      this.propChopLfo &&
      this.propChopDepth
    ) {
      if (isProp) {
        const baseHz = spec.engineType === 'prop' ? 24 + thr * 34 : 28 + thr * 40;
        this.propSubOsc.frequency.setTargetAtTime(baseHz, t, 0.1);
        this.propHarmOsc.frequency.setTargetAtTime(baseHz * 2.0, t, 0.1);
        this.propOscGain.gain.setTargetAtTime((0.12 + thr * 0.18) * crashedMute, t, 0.1);

        // Propeller blade chop rate & aerodynamic noise
        this.propChopLfo.frequency.setTargetAtTime(14 + thr * 28, t, 0.1);
        this.propNoiseFilter.frequency.setTargetAtTime(240 + thr * 420, t, 0.1);
        this.propChopDepth.gain.setTargetAtTime((0.04 + thr * 0.08) * crashedMute, t, 0.1);
        this.propNoiseGain.gain.setTargetAtTime((0.08 + thr * 0.22) * crashedMute, t, 0.1);
      } else {
        this.propOscGain.gain.setTargetAtTime(0, t, 0.1);
        this.propNoiseGain.gain.setTargetAtTime(0, t, 0.1);
        this.propChopDepth.gain.setTargetAtTime(0, t, 0.1);
      }
    }

    if (this.jetRoarFilter && this.jetRoarGain && this.jetSpoolOsc && this.jetSpoolGain) {
      if (!isProp) {
        const afterburner = (spec.base ?? spec.id) === 'falcon' && thr > 0.9 ? 1.45 : 1.0;
        this.jetRoarFilter.frequency.setTargetAtTime((140 + thr * 420) * afterburner, t, 0.12);
        this.jetRoarGain.gain.setTargetAtTime((0.14 + thr * 0.42) * afterburner * crashedMute, t, 0.12);

        const spoolFreq = (spec.base ?? spec.id) === 'airliner' ? 420 + thr * 460 : 540 + thr * 680;
        this.jetSpoolOsc.frequency.setTargetAtTime(spoolFreq, t, 0.18);
        this.jetSpoolGain.gain.setTargetAtTime((0.012 + thr * 0.032) * crashedMute, t, 0.15);
      } else {
        this.jetRoarGain.gain.setTargetAtTime(0, t, 0.1);
        this.jetSpoolGain.gain.setTargetAtTime(0, t, 0.1);
      }
    }

    // Airspeed Wind Rush (quiet on ground, ramps naturally in flight)
    if (this.windFilter && this.windGain) {
      const speedNorm = Math.min(1, telemetry.airspeedKts / 340);
      this.windFilter.frequency.setTargetAtTime(220 + speedNorm * 620, t, 0.12);
      this.windGain.gain.setTargetAtTime(speedNorm * speedNorm * 0.28 * crashedMute, t, 0.12);
    }

    // Weather Rain
    if (this.rainGain) {
      const rainVol = weather.precipitation === 'rain' ? 0.14 * weather.precipitationDensity : 0;
      this.rainGain.gain.setTargetAtTime(rainVol, t, 0.2);
    }

    // Cockpit Stall Reed Warning Horn
    if (this.stallGain && this.stallOsc) {
      const beepOn = telemetry.isStalling && !telemetry.crashed && Math.sin(elapsed * 11) > -0.1;
      this.stallGain.gain.setTargetAtTime(beepOn ? 0.085 : 0, t, 0.02);
    }
  }

  public playTouchdown() {
    if (!this.ctx || !this.enabled || !this.masterGain) return;
    const t = this.ctx.currentTime;

    // Suspension thump
    const thump = this.ctx.createOscillator();
    const tg = this.ctx.createGain();
    thump.type = 'sine';
    thump.frequency.setValueAtTime(92, t);
    thump.frequency.exponentialRampToValueAtTime(32, t + 0.16);
    tg.gain.setValueAtTime(0.45, t);
    tg.gain.exponentialRampToValueAtTime(0.001, t + 0.18);
    thump.connect(tg);
    tg.connect(this.masterGain);
    thump.start(t);
    thump.stop(t + 0.2);

    // Tire chirp on asphalt
    const chirp = this.ctx.createOscillator();
    const cg = this.ctx.createGain();
    chirp.type = 'triangle';
    chirp.frequency.setValueAtTime(1650, t);
    chirp.frequency.exponentialRampToValueAtTime(920, t + 0.06);
    cg.gain.setValueAtTime(0.08, t);
    cg.gain.exponentialRampToValueAtTime(0.001, t + 0.065);
    chirp.connect(cg);
    cg.connect(this.masterGain);
    chirp.start(t);
    chirp.stop(t + 0.07);
  }

  public playImpact(fatal: boolean) {
    if (!this.ctx || !this.enabled || !this.masterGain || !this.brownBuffer) return;
    const t = this.ctx.currentTime;

    // Structural Crunch Burst
    const noise = this.ctx.createBufferSource();
    noise.buffer = this.brownBuffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(fatal ? 950 : 620, t);
    filter.frequency.exponentialRampToValueAtTime(120, t + (fatal ? 0.7 : 0.32));

    const ng = this.ctx.createGain();
    ng.gain.setValueAtTime(fatal ? 0.75 : 0.45, t);
    ng.gain.exponentialRampToValueAtTime(0.001, t + (fatal ? 0.75 : 0.35));

    noise.connect(filter);
    filter.connect(ng);
    ng.connect(this.masterGain);
    noise.start(t);
    noise.stop(t + (fatal ? 0.8 : 0.38));

    // Sub-bass impact boom
    const boom = this.ctx.createOscillator();
    const bg = this.ctx.createGain();
    boom.type = 'sine';
    boom.frequency.setValueAtTime(110, t);
    boom.frequency.exponentialRampToValueAtTime(24, t + (fatal ? 0.55 : 0.25));
    bg.gain.setValueAtTime(fatal ? 0.65 : 0.38, t);
    bg.gain.exponentialRampToValueAtTime(0.001, t + (fatal ? 0.58 : 0.28));
    boom.connect(bg);
    bg.connect(this.masterGain);
    boom.start(t);
    boom.stop(t + (fatal ? 0.6 : 0.3));
  }

  /** Short cannon burst. */
  public playGun() {
    if (!this.ctx || !this.enabled || !this.masterGain || !this.brownBuffer) return;
    const t = this.ctx.currentTime;
    const n = this.ctx.createBufferSource();
    n.buffer = this.brownBuffer;
    const f = this.ctx.createBiquadFilter();
    f.type = 'bandpass';
    f.frequency.value = 900;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.28, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.07);
    n.connect(f);
    f.connect(g);
    g.connect(this.masterGain);
    n.start(t);
    n.stop(t + 0.08);
  }

  /** Missile launch whoosh. */
  public playMissile() {
    if (!this.ctx || !this.enabled || !this.masterGain || !this.brownBuffer) return;
    const t = this.ctx.currentTime;
    const n = this.ctx.createBufferSource();
    n.buffer = this.brownBuffer;
    const f = this.ctx.createBiquadFilter();
    f.type = 'highpass';
    f.frequency.setValueAtTime(300, t);
    f.frequency.exponentialRampToValueAtTime(2400, t + 1.1);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.5, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 1.2);
    n.connect(f);
    f.connect(g);
    g.connect(this.masterGain);
    n.start(t);
    n.stop(t + 1.25);
  }

  /** Big fireball: sub-bass thump, long rumble, then crackle of burning wreckage. */
  public playExplosion(scale: number, water: boolean) {
    if (!this.ctx || !this.enabled || !this.masterGain || !this.brownBuffer) return;
    const ctx = this.ctx;
    const t = ctx.currentTime;
    const dur = water ? 1.6 : 3.4;

    const rumble = ctx.createBufferSource();
    rumble.buffer = this.brownBuffer;
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(water ? 1800 : 1100, t);
    lp.frequency.exponentialRampToValueAtTime(70, t + dur);
    const rg = ctx.createGain();
    rg.gain.setValueAtTime(Math.min(1, 0.9 * scale), t);
    rg.gain.exponentialRampToValueAtTime(0.001, t + dur);
    rumble.connect(lp);
    lp.connect(rg);
    rg.connect(this.masterGain);
    rumble.start(t);
    rumble.stop(t + dur + 0.05);

    const boom = ctx.createOscillator();
    const bg = ctx.createGain();
    boom.type = 'sine';
    boom.frequency.setValueAtTime(82, t);
    boom.frequency.exponentialRampToValueAtTime(16, t + 1.5);
    bg.gain.setValueAtTime(0.95, t);
    bg.gain.exponentialRampToValueAtTime(0.001, t + 1.6);
    boom.connect(bg);
    bg.connect(this.masterGain);
    boom.start(t);
    boom.stop(t + 1.7);

    if (!water) {
      // Delayed secondary fuel blast + crackle
      for (const [delay, gain] of [[0.9, 0.5], [2.1, 0.3]] as Array<[number, number]>) {
        const n = ctx.createBufferSource();
        n.buffer = this.brownBuffer;
        const f = ctx.createBiquadFilter();
        f.type = 'lowpass';
        f.frequency.setValueAtTime(700, t + delay);
        f.frequency.exponentialRampToValueAtTime(80, t + delay + 1.1);
        const g = ctx.createGain();
        g.gain.setValueAtTime(0.0001, t);
        g.gain.setValueAtTime(gain, t + delay);
        g.gain.exponentialRampToValueAtTime(0.001, t + delay + 1.1);
        n.connect(f);
        f.connect(g);
        g.connect(this.masterGain);
        n.start(t + delay);
        n.stop(t + delay + 1.2);
      }
    }
  }

  public playWaypointChime() {
    if (!this.ctx || !this.enabled || !this.masterGain) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(587.33, t);
    osc.frequency.setValueAtTime(880, t + 0.08);
    g.gain.setValueAtTime(0.16, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.28);
    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(t);
    osc.stop(t + 0.3);
  }

  public dispose() {
    if (this.ctx) {
      void this.ctx.close();
      this.ctx = null;
    }
  }
}
