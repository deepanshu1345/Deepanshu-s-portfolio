// Generated nature soundscape: wind, birdsong, a soft random melody, footsteps. No audio files.
export class Sfx {
  private ctx?: AudioContext;
  private master?: GainNode;
  private noise?: AudioBuffer;
  muted = false;

  start() {
    if (this.ctx) return;
    const ctx = (this.ctx = new AudioContext());
    this.master = ctx.createGain();
    this.master.gain.value = 0.6;
    this.master.connect(ctx.destination);
    this.noise = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const d = this.noise.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;

    // Wind: band-passed noise with a slow gust LFO.
    const wind = ctx.createBufferSource();
    wind.buffer = this.noise;
    wind.loop = true;
    const bp = ctx.createBiquadFilter();
    bp.type = "bandpass";
    bp.frequency.value = 500;
    bp.Q.value = 0.6;
    const g = ctx.createGain();
    g.gain.value = 0.05;
    const lfo = ctx.createOscillator(), lfoG = ctx.createGain();
    lfo.frequency.value = 0.08;
    lfoG.gain.value = 0.035;
    lfo.connect(lfoG).connect(g.gain);
    wind.connect(bp).connect(g).connect(this.master);
    wind.start();
    lfo.start();

    const loop = (fn: () => void, min: number, max: number) => {
      const tick = () => (fn(), setTimeout(tick, min + Math.random() * (max - min)));
      setTimeout(tick, min);
    };
    loop(() => this.bird(), 1500, 5000);
    const scale = [392, 440, 523, 587, 659, 784, 880]; // G major pentatonic-ish
    loop(() => this.note(scale[Math.floor(Math.random() * scale.length)], 2.5, 0.05), 900, 2600);
  }

  toggle() {
    this.muted = !this.muted;
    if (this.master && this.ctx) this.master.gain.setTargetAtTime(this.muted ? 0 : 0.6, this.ctx.currentTime, 0.05);
    return this.muted;
  }

  note(freq: number, dur = 0.4, vol = 0.15, type: OscillatorType = "triangle") {
    if (!this.ctx || !this.master) return;
    const t = this.ctx.currentTime, o = this.ctx.createOscillator(), g = this.ctx.createGain();
    o.type = type;
    o.frequency.value = freq;
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(vol, t + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(this.master);
    o.start(t);
    o.stop(t + dur);
  }

  bird() {
    if (!this.ctx || !this.master) return;
    const n = 2 + Math.floor(Math.random() * 4), base = 2200 + Math.random() * 1800;
    for (let i = 0; i < n; i++) {
      const t = this.ctx.currentTime + i * 0.13, o = this.ctx.createOscillator(), g = this.ctx.createGain();
      o.frequency.setValueAtTime(base, t);
      o.frequency.exponentialRampToValueAtTime(base * (1.3 + Math.random() * 0.4), t + 0.08);
      g.gain.setValueAtTime(0, t);
      g.gain.linearRampToValueAtTime(0.03, t + 0.01);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.1);
      o.connect(g).connect(this.master);
      o.start(t);
      o.stop(t + 0.12);
    }
  }

  step(wet = false) {
    if (!this.ctx || !this.master || !this.noise) return;
    const t = this.ctx.currentTime, s = this.ctx.createBufferSource(), f = this.ctx.createBiquadFilter(), g = this.ctx.createGain();
    s.buffer = this.noise;
    f.type = wet ? "lowpass" : "highpass";
    f.frequency.value = wet ? 700 : 1800;
    g.gain.setValueAtTime(wet ? 0.12 : 0.05, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.09);
    s.connect(f).connect(g).connect(this.master);
    s.start(t, Math.random(), 0.1);
  }

  chord() {
    [523, 659, 784, 1046].forEach((f, i) => setTimeout(() => this.note(f, 1.4, 0.08), i * 90));
  }
}
