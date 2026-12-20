// audio.js — a small synthesized engine and chime set. No audio files:
// two detuned oscillators for the putter, filtered noise for the slipstream.

export class KiteAudio {
  constructor() {
    this.ctx = null;
    this.muted = false;
  }

  start() {
    if (this.ctx) { this.ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    this.ctx = new AC();
    const ctx = this.ctx;
    this.master = ctx.createGain();
    this.master.gain.value = 0.16;
    this.master.connect(ctx.destination);
    this.engine = ctx.createOscillator();
    this.engine.type = 'sawtooth';
    this.engine2 = ctx.createOscillator();
    this.engine2.type = 'square';
    this.engineFilter = ctx.createBiquadFilter();
    this.engineFilter.type = 'lowpass';
    this.engineFilter.frequency.value = 420;
    this.engineGain = ctx.createGain();
    this.engineGain.gain.value = 0.5;
    this.engine.connect(this.engineFilter);
    this.engine2.connect(this.engineFilter);
    this.engineFilter.connect(this.engineGain).connect(this.master);
    this.engine.start();
    this.engine2.start();
    const noise = ctx.createBufferSource();
    const buffer = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    noise.buffer = buffer;
    noise.loop = true;
    this.windFilter = ctx.createBiquadFilter();
    this.windFilter.type = 'bandpass';
    this.windFilter.frequency.value = 700;
    this.windGain = ctx.createGain();
    this.windGain.gain.value = 0.05;
    noise.connect(this.windFilter).connect(this.windGain).connect(this.master);
    noise.start();
  }

  update(f) {
    if (!this.ctx || this.muted) return;
    const rpm = 52 + f.throttle * 95 + (f.fuel <= 0 ? -38 : 0);
    this.engine.frequency.setTargetAtTime(rpm, this.ctx.currentTime, 0.08);
    this.engine2.frequency.setTargetAtTime(rpm * 1.5 + 3, this.ctx.currentTime, 0.08);
    this.engineFilter.frequency.setTargetAtTime(300 + f.throttle * 650, this.ctx.currentTime, 0.1);
    this.windGain.gain.setTargetAtTime(0.02 + Math.min(0.16, f.speed / 480), this.ctx.currentTime, 0.15);
    this.windFilter.frequency.setTargetAtTime(420 + f.speed * 9, this.ctx.currentTime, 0.15);
  }

  chime(notes = [880, 1320]) {
    if (!this.ctx || this.muted) return;
    notes.forEach((freq, i) => {
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.value = freq;
      const t = this.ctx.currentTime + i * 0.11;
      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.exponentialRampToValueAtTime(0.5, t + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.42);
      osc.connect(gain).connect(this.master);
      osc.start(t);
      osc.stop(t + 0.45);
    });
  }

  thud() {
    this.chime([110, 74]);
  }

  toggleMute() {
    this.muted = !this.muted;
    if (this.master) this.master.gain.value = this.muted ? 0 : 0.16;
    return this.muted;
  }
}
