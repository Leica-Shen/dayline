import { clamp, damp } from '../core/math.js';

function makeNoise(ctx, seconds = 3) {
  const buffer = ctx.createBuffer(1, ctx.sampleRate * seconds, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  let b0 = 0;
  let b1 = 0;
  let b2 = 0;
  for (let i = 0; i < data.length; i++) {
    const white = Math.random() * 2 - 1;
    // Cheap pink-ish noise.
    b0 = 0.99765 * b0 + white * 0.099;
    b1 = 0.963 * b1 + white * 0.2965;
    b2 = 0.57 * b2 + white * 1.0526;
    data[i] = (b0 + b1 + b2 + white * 0.1848) * 0.18;
  }
  return buffer;
}

export class AudioManager {
  constructor() {
    this.ctx = null;
    this.muted = localStorage.getItem('dayline.muted') === '1';
    this.started = false;
    this.nodes = null;
    this.lastHorn = 0;
  }

  async start() {
    if (this.started) {
      if (this.ctx?.state === 'suspended') await this.ctx.resume();
      return;
    }
    const AudioContext = window.AudioContext || window.webkitAudioContext;
    if (!AudioContext) return;
    const ctx = new AudioContext();
    this.ctx = ctx;
    this.master = ctx.createGain();
    this.master.gain.value = this.muted ? 0 : 0.7;
    this.master.connect(ctx.destination);

    const noise = makeNoise(ctx, 4);
    const windSrc = ctx.createBufferSource();
    windSrc.buffer = noise;
    windSrc.loop = true;
    const windFilter = ctx.createBiquadFilter();
    windFilter.type = 'bandpass';
    windFilter.frequency.value = 900;
    windFilter.Q.value = 0.45;
    const windGain = ctx.createGain();
    windGain.gain.value = 0.03;
    windSrc.connect(windFilter).connect(windGain).connect(this.master);

    const rumbleSrc = ctx.createBufferSource();
    rumbleSrc.buffer = noise;
    rumbleSrc.loop = true;
    rumbleSrc.playbackRate.value = 0.7;
    const rumbleFilter = ctx.createBiquadFilter();
    rumbleFilter.type = 'lowpass';
    rumbleFilter.frequency.value = 110;
    const rumbleGain = ctx.createGain();
    rumbleGain.gain.value = 0.0;
    rumbleSrc.connect(rumbleFilter).connect(rumbleGain).connect(this.master);

    const motorGain = ctx.createGain();
    motorGain.gain.value = 0.0;
    const motorFilter = ctx.createBiquadFilter();
    motorFilter.type = 'lowpass';
    motorFilter.frequency.value = 800;
    const oscA = ctx.createOscillator();
    oscA.type = 'sawtooth';
    oscA.frequency.value = 46;
    const oscB = ctx.createOscillator();
    oscB.type = 'sine';
    oscB.frequency.value = 92;
    const oscGainB = ctx.createGain();
    oscGainB.gain.value = 0.25;
    oscA.connect(motorFilter);
    oscB.connect(oscGainB).connect(motorFilter);
    motorFilter.connect(motorGain).connect(this.master);

    // A very quiet, slow chord for the landscape. It only becomes audible
    // when the train is coasting or stopped.
    const padGain = ctx.createGain();
    padGain.gain.value = 0.012;
    const padFilter = ctx.createBiquadFilter();
    padFilter.type = 'lowpass';
    padFilter.frequency.value = 480;
    const freqs = [130.81, 196.0, 261.63, 329.63];
    const pads = freqs.map((f, i) => {
      const o = ctx.createOscillator();
      o.type = 'sine';
      o.frequency.value = f;
      o.detune.value = (i - 1.5) * 4;
      const g = ctx.createGain();
      g.gain.value = 0.22;
      o.connect(g).connect(padFilter);
      return o;
    });
    padFilter.connect(padGain).connect(this.master);

    windSrc.start();
    rumbleSrc.start();
    oscA.start();
    oscB.start();
    pads.forEach((p) => p.start());

    this.nodes = { windSrc, windFilter, windGain, rumbleSrc, rumbleGain, motorGain, motorFilter, oscA, oscB, padGain, padFilter };
    this.started = true;
    this.lastSpeed = 0;
    await ctx.resume();
  }

  setMuted(muted) {
    this.muted = muted;
    localStorage.setItem('dayline.muted', muted ? '1' : '0');
    if (this.master && this.ctx) this.master.gain.setTargetAtTime(muted ? 0 : 0.7, this.ctx.currentTime, 0.08);
  }

  toggleMuted() {
    this.setMuted(!this.muted);
    return this.muted;
  }

  update(speedKmh, throttle, brake) {
    if (!this.started || !this.ctx) return;
    const n = this.nodes;
    const t = this.ctx.currentTime;
    const speedN = clamp(speedKmh / 350);
    const wind = 0.035 + Math.pow(speedN, 1.4) * 0.22;
    n.windGain.gain.setTargetAtTime(wind, t, 0.25);
    n.windFilter.frequency.setTargetAtTime(720 + speedN * 2400, t, 0.35);
    const rumble = speedN * 0.12;
    n.rumbleGain.gain.setTargetAtTime(rumble, t, 0.3);
    const motorFreq = 42 + speedN * 110 + (throttle ? 16 : 0);
    n.oscA.frequency.setTargetAtTime(motorFreq, t, 0.4);
    n.oscB.frequency.setTargetAtTime(motorFreq * 2.03, t, 0.4);
    n.motorFilter.frequency.setTargetAtTime(240 + speedN * 1400, t, 0.4);
    const motorGain = (0.008 + throttle * 0.035 + speedN * 0.03) * (brake > 0.05 ? 0.4 : 1);
    n.motorGain.gain.setTargetAtTime(motorGain, t, 0.25);
    n.padGain.gain.setTargetAtTime((1 - speedN * 0.75) * 0.012, t, 2.5);
  }

  chime(kind = 'station') {
    if (!this.ctx || this.muted) return;
    const ctx = this.ctx;
    const now = ctx.currentTime;
    const notes = kind === 'gift' ? [523.25, 659.25, 783.99, 1046.5] : kind === 'station' ? [659.25, 987.77] : [880, 1174.66];
    notes.forEach((freq, i) => {
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      o.type = 'sine';
      o.frequency.value = freq;
      g.gain.value = 0;
      o.connect(g).connect(this.master);
      const start = now + i * 0.16;
      g.gain.setValueAtTime(0, start);
      g.gain.linearRampToValueAtTime(0.075, start + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, start + 1.7);
      o.start(start);
      o.stop(start + 1.9);
    });
  }

  switchClunk() {
    if (!this.ctx || this.muted) return;
    const ctx = this.ctx;
    const now = ctx.currentTime;
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = 'square';
    o.frequency.setValueAtTime(78, now);
    o.frequency.exponentialRampToValueAtTime(38, now + 0.09);
    g.gain.setValueAtTime(0.08, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.1);
    o.connect(g).connect(this.master);
    o.start(now);
    o.stop(now + 0.12);
  }

  horn() {
    if (!this.ctx || this.muted) return;
    const now = this.ctx.currentTime;
    if (now - this.lastHorn < 1.2) return;
    this.lastHorn = now;
    for (const freq of [311.13, 392.0]) {
      const o = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      o.type = 'sawtooth';
      o.frequency.value = freq;
      const filter = this.ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 1300;
      g.gain.setValueAtTime(0, now);
      g.gain.linearRampToValueAtTime(0.055, now + 0.06);
      g.gain.setValueAtTime(0.055, now + 0.7);
      g.gain.exponentialRampToValueAtTime(0.0001, now + 1.5);
      o.connect(filter).connect(g).connect(this.master);
      o.start(now);
      o.stop(now + 1.6);
    }
  }

  uiClick() {
    if (!this.ctx || this.muted) return;
    const now = this.ctx.currentTime;
    const o = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    o.type = 'sine';
    o.frequency.value = 870;
    g.gain.setValueAtTime(0.025, now);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.08);
    o.connect(g).connect(this.master);
    o.start(now);
    o.stop(now + 0.09);
  }
}
