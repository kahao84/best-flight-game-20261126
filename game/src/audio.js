// Synthesized sound: engine hum, wind, ring chimes, coin blips, crash and
// delivery jingle. Everything is WebAudio; no audio files. Silent until the
// player presses a key or clicks (browsers require a gesture), and off in
// screenshot mode.

export class AudioEngine {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.engineOsc = null;
    this.engineGain = null;
    this.windGain = null;
    this.started = false;
  }

  ensure() {
    if (this.started) return;
    try {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (!Ctx) return;
      this.ctx = new Ctx();
      this.started = true;
      // Engine: two detuned saws through a lowpass, pitch follows throttle.
      this.engineOsc = this.ctx.createOscillator();
      this.engineOsc.type = 'sawtooth';
      this.engineOsc.frequency.value = 62;
      const osc2 = this.ctx.createOscillator();
      osc2.type = 'sawtooth';
      osc2.frequency.value = 93;
      const filter = this.ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 420;
      this.engineGain = this.ctx.createGain();
      this.engineGain.gain.value = 0.0;
      this.engineOsc.connect(filter);
      osc2.connect(filter);
      filter.connect(this.engineGain);
      this.engineGain.connect(this.ctx.destination);
      this.engineOsc.start();
      osc2.start();
      this.engineOsc2 = osc2;
      // Wind: looping noise buffer through a bandpass.
      const len = this.ctx.sampleRate * 2;
      const buffer = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < len; i += 1) data[i] = Math.random() * 2 - 1;
      const noise = this.ctx.createBufferSource();
      noise.buffer = buffer;
      noise.loop = true;
      const band = this.ctx.createBiquadFilter();
      band.type = 'bandpass';
      band.frequency.value = 700;
      band.Q.value = 0.6;
      this.windGain = this.ctx.createGain();
      this.windGain.gain.value = 0.0;
      noise.connect(band);
      band.connect(this.windGain);
      this.windGain.connect(this.ctx.destination);
      noise.start();
    } catch {
      this.ctx = null;
    }
  }

  setMuted(muted) {
    this.muted = muted;
    if (this.engineGain) this.engineGain.gain.value = muted ? 0 : 0.05;
    if (this.windGain) this.windGain.gain.value = muted ? 0 : 0.02;
  }

  /** Called every frame while flying; throttle 0..1, speed m/s. */
  update(throttle, speed, flying) {
    if (!this.ctx || this.muted) return;
    const target = flying ? 0.035 + throttle * 0.05 : 0;
    this.engineGain.gain.setTargetAtTime(target, this.ctx.currentTime, 0.1);
    const freq = 52 + throttle * 55 + speed * 0.12;
    this.engineOsc.frequency.setTargetAtTime(freq, this.ctx.currentTime, 0.08);
    this.engineOsc2.frequency.setTargetAtTime(freq * 1.5, this.ctx.currentTime, 0.08);
    this.windGain.gain.setTargetAtTime(flying ? 0.012 + speed * 0.00012 : 0, this.ctx.currentTime, 0.15);
  }

  blip(freq, dur, type = 'sine', vol = 0.12, when = 0) {
    if (!this.ctx || this.muted) return;
    const t0 = this.ctx.currentTime + when;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = type;
    osc.frequency.value = freq;
    gain.gain.setValueAtTime(vol, t0);
    gain.gain.exponentialRampToValueAtTime(0.001, t0 + dur);
    osc.connect(gain);
    gain.connect(this.ctx.destination);
    osc.start(t0);
    osc.stop(t0 + dur + 0.02);
  }

  ring(combo) {
    const base = 660 + Math.min(combo, 5) * 60;
    this.blip(base, 0.35, 'sine', 0.16);
    this.blip(base * 1.5, 0.4, 'sine', 0.12, 0.06);
  }

  coin() {
    this.blip(1320, 0.12, 'square', 0.05);
    this.blip(1760, 0.18, 'square', 0.05, 0.07);
  }

  pickup() {
    this.blip(520, 0.15, 'triangle', 0.12);
    this.blip(780, 0.2, 'triangle', 0.12, 0.08);
  }

  deliver() {
    [523, 659, 784, 1046].forEach((f, i) => this.blip(f, 0.3, 'triangle', 0.13, i * 0.09));
  }

  warn() {
    this.blip(220, 0.25, 'square', 0.07);
    this.blip(220, 0.25, 'square', 0.07, 0.3);
  }

  crash() {
    if (!this.ctx || this.muted) return;
    const t0 = this.ctx.currentTime;
    const len = this.ctx.sampleRate * 0.5;
    const buffer = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < len; i += 1) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
    const src = this.ctx.createBufferSource();
    src.buffer = buffer;
    const gain = this.ctx.createGain();
    gain.gain.value = 0.3;
    src.connect(gain);
    gain.connect(this.ctx.destination);
    src.start(t0);
    this.blip(90, 0.5, 'sawtooth', 0.2);
  }

  sector() {
    [392, 523, 659].forEach((f, i) => this.blip(f, 0.25, 'sine', 0.1, i * 0.08));
  }
}
