// Tiny WebAudio synth: ambient drone + blips. No audio files.
export class Sfx {
  private ctx?: AudioContext;
  private master?: GainNode;
  private drone?: BiquadFilterNode;
  muted = false;

  start() {
    if (this.ctx) return;
    const ctx = (this.ctx = new AudioContext());
    this.master = ctx.createGain();
    this.master.gain.value = 0.5;
    this.master.connect(ctx.destination);

    // Detuned saws through a lowpass that opens with speed.
    this.drone = ctx.createBiquadFilter();
    this.drone.type = "lowpass";
    this.drone.frequency.value = 400;
    const g = ctx.createGain();
    g.gain.value = 0.06;
    this.drone.connect(g).connect(this.master);
    for (const f of [55, 55.4, 82.5]) {
      const o = ctx.createOscillator();
      o.type = "sawtooth";
      o.frequency.value = f;
      o.connect(this.drone);
      o.start();
    }
  }

  setIntensity(v: number) {
    if (this.drone && this.ctx) this.drone.frequency.setTargetAtTime(300 + v * 1400, this.ctx.currentTime, 0.2);
  }

  toggle() {
    this.muted = !this.muted;
    if (this.master && this.ctx) this.master.gain.setTargetAtTime(this.muted ? 0 : 0.5, this.ctx.currentTime, 0.05);
    return this.muted;
  }

  blip(freq = 880, dur = 0.12, type: OscillatorType = "sine", vol = 0.25) {
    if (!this.ctx || !this.master) return;
    const t = this.ctx.currentTime;
    const o = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    o.frequency.exponentialRampToValueAtTime(freq * 1.5, t + dur);
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(this.master);
    o.start(t);
    o.stop(t + dur);
  }

  hit() {
    this.blip(110, 0.35, "square", 0.3);
    this.blip(70, 0.5, "sawtooth", 0.25);
  }

  chord() {
    [440, 554, 659, 880].forEach((f, i) => setTimeout(() => this.blip(f, 1.2, "triangle", 0.12), i * 90));
  }
}
