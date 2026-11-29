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

function makeImpulse(ctx, seconds = 2.6, decay = 2.2) {
  const length = Math.floor(ctx.sampleRate * seconds);
  const buffer = ctx.createBuffer(2, length, ctx.sampleRate);
  for (let ch = 0; ch < 2; ch++) {
    const data = buffer.getChannelData(ch);
    let last = 0;
    for (let i = 0; i < length; i++) {
      const t = i / length;
      const env = Math.pow(1 - t, decay) * Math.exp(-t * 1.6);
      last = last * 0.82 + (Math.random() * 2 - 1) * 0.18;
      data[i] = last * env;
    }
  }
  return buffer;
}

function makeJointBuffer(ctx) {
  const length = Math.floor(ctx.sampleRate * 0.16);
  const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < length; i++) {
    const t = i / length;
    data[i] = (Math.random() * 2 - 1) * Math.exp(-t * 14) * 0.6
      + Math.sin(t * 1500) * Math.exp(-t * 24) * 0.3;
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
    this.cabinMode = 'chase';
    this.jointDistance = 0;
    this.lastUpdate = 0;
    this.jointSide = 1;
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
    this.spaceFilter = ctx.createBiquadFilter();
    this.spaceFilter.type = 'lowpass';
    this.spaceFilter.frequency.value = 16000;
    this.spaceFilter.Q.value = 0.4;
    this.compressor = ctx.createDynamicsCompressor();
    this.compressor.threshold.value = -15;
    this.compressor.knee.value = 18;
    this.compressor.ratio.value = 3.2;
    this.compressor.attack.value = 0.008;
    this.compressor.release.value = 0.28;
    this.master.connect(this.spaceFilter).connect(this.compressor).connect(ctx.destination);
    this.reverb = ctx.createConvolver();
    this.reverb.buffer = makeImpulse(ctx);
    this.reverbGain = ctx.createGain();
    this.reverbGain.gain.value = 0.16;
    this.reverb.connect(this.reverbGain).connect(this.master);
    this.reverbSend = ctx.createGain();
    this.reverbSend.gain.value = 0.3;
    this.reverbSend.connect(this.reverb);
    this.jointBuffer = makeJointBuffer(ctx);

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
    windGain.connect(this.reverbSend);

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
    rumbleGain.connect(this.reverbSend);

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
    motorGain.connect(this.reverbSend);

    // High, thin traction-inverter harmonic.
    const inverter = ctx.createOscillator();
    inverter.type = 'triangle';
    inverter.frequency.value = 880;
    const inverterGain = ctx.createGain();
    inverterGain.gain.value = 0;
    inverter.connect(inverterGain).connect(this.master);
    inverterGain.connect(this.reverbSend);

    // Brake squeal: a narrow, high band that appears only under sustained
    // braking and low speed.
    const squeal = ctx.createOscillator();
    squeal.type = 'sine';
    squeal.frequency.value = 2800;
    const squealFilter = ctx.createBiquadFilter();
    squealFilter.type = 'bandpass';
    squealFilter.frequency.value = 3100;
    squealFilter.Q.value = 18;
    const squealGain = ctx.createGain();
    squealGain.gain.value = 0;
    squeal.connect(squealFilter).connect(squealGain).connect(this.master);
    squealGain.connect(this.reverbSend);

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
    inverter.start();
    squeal.start();
    pads.forEach((p) => p.start());

    this.nodes = { windSrc, windFilter, windGain, rumbleSrc, rumbleGain, motorGain, motorFilter, oscA, oscB, padGain, padFilter, inverter, inverterGain, squeal, squealGain, squealFilter };
    this.started = true;
    this.lastSpeed = 0;
    this.lastUpdate = ctx.currentTime;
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

  setCameraMode(mode) {
    this.cabinMode = mode;
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const interior = mode === 'cab' || mode === 'passenger';
    const cutoff = interior ? 2100 : 16000;
    const send = interior ? 0.38 : 0.24;
    this.spaceFilter.frequency.setTargetAtTime(cutoff, t, 0.25);
    this.reverbSend.gain.setTargetAtTime(send, t, 0.3);
    this.reverbGain.gain.setTargetAtTime(interior ? 0.26 : 0.14, t, 0.3);
  }

  jointClack(speedN) {
    if (!this.ctx || this.muted || !this.jointBuffer) return;
    const ctx = this.ctx;
    const now = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = this.jointBuffer;
    src.playbackRate.value = 0.88 + Math.random() * 0.18;
    const pan = ctx.createStereoPanner();
    pan.pan.value = this.jointSide * 0.42;
    this.jointSide *= -1;
    const g = ctx.createGain();
    g.gain.value = 0.028 + speedN * 0.022;
    src.connect(g).connect(pan).connect(this.master);
    pan.connect(this.reverbSend);
    src.start(now);
    src.stop(now + 0.18);
  }

  update(speedKmh, throttle, brake) {
    if (!this.started || !this.ctx) return;
    const n = this.nodes;
    const t = this.ctx.currentTime;
    const cabin = this.cabinMode === 'cab' || this.cabinMode === 'passenger';
    const speedN = clamp(speedKmh / 350);
    const wind = (0.035 + Math.pow(speedN, 1.4) * 0.22) * (cabin ? 0.62 : 1);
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
    n.padGain.gain.setTargetAtTime((1 - speedN * 0.75) * 0.012 * (cabin ? 0.7 : 1), t, 2.5);
    n.inverter.frequency.setTargetAtTime(420 + speedN * 900 + (throttle ? 140 : 0), t, 0.3);
    n.inverterGain.gain.setTargetAtTime((0.002 + throttle * 0.004 + speedN * 0.0025) * (cabin ? 0.45 : 1), t, 0.3);
    const squealAmount = brake > 0.25 && speedN < 0.7 ? (1 - speedN / 0.7) * (0.006 + brake * 0.006) : 0;
    n.squeal.frequency.setTargetAtTime(2200 + speedN * 1800 + brake * 500, t, 0.35);
    n.squealFilter.frequency.setTargetAtTime(2600 + speedN * 2200, t, 0.35);
    n.squealGain.gain.setTargetAtTime(squealAmount, t, 0.18);
    const now = t;
    const dt = clamp(now - this.lastUpdate, 0, 0.12);
    this.lastUpdate = now;
    const jointSpacing = 27;
    this.jointDistance += (speedKmh / 3.6) * dt;
    if (this.jointDistance > jointSpacing) {
      this.jointDistance -= jointSpacing;
      this.jointClack(speedN);
    }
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
      g.connect(this.reverbSend);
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
    g.connect(this.reverbSend);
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
      g.connect(this.reverbSend);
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
