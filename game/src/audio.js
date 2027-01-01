// audio.js — synthesized rink sound: granite rumble while a stone runs,
// the clack of stone on stone, brush noise while sweeping, and a soft
// arena murmur. No audio files; everything is WebAudio oscillators and
// filtered noise, started on the first user gesture.

export class RinkAudio {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.rumbleGain = null;
    this.brushGain = null;
  }

  ensure() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    this.ctx = new AC();
    const ctx = this.ctx;
    this.master = ctx.createGain();
    this.master.gain.value = 0.5;
    this.master.connect(ctx.destination);
    // Looping noise buffer shared by rumble, brush and murmur.
    const len = ctx.sampleRate * 2;
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    let last = 0;
    for (let i = 0; i < len; i++) {
      const white = Math.random() * 2 - 1;
      last = (last + 0.02 * white) / 1.02;   // pinkish
      data[i] = last * 3.2;
    }
    this.noiseBuf = buf;
    const loop = (type, freq, q) => {
      const src = ctx.createBufferSource();
      src.buffer = buf; src.loop = true;
      const filter = ctx.createBiquadFilter();
      filter.type = type; filter.frequency.value = freq; filter.Q.value = q;
      const gain = ctx.createGain(); gain.gain.value = 0;
      src.connect(filter).connect(gain).connect(this.master);
      src.start();
      return gain;
    };
    this.rumbleGain = loop('lowpass', 220, 0.6);
    this.brushGain = loop('bandpass', 2400, 0.8);
    this.murmurGain = loop('lowpass', 480, 0.4);
    this.murmurGain.gain.value = 0.012;
  }

  setMuted(m) {
    this.muted = m;
    if (this.master) this.master.gain.value = m ? 0 : 0.5;
  }

  // Called every frame with the running stone's speed and sweep effort.
  update(speed, sweeping) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const rumble = Math.min(0.16, speed * 0.035);
    this.rumbleGain.gain.setTargetAtTime(rumble, t, 0.08);
    this.brushGain.gain.setTargetAtTime(sweeping > 0.05 ? 0.05 + sweeping * 0.09 : 0, t, 0.05);
  }

  clack(impact) {
    if (!this.ctx) return;
    const ctx = this.ctx, t = ctx.currentTime;
    const vol = Math.min(0.5, 0.08 + impact * 0.16);
    // Granite knock: short noise burst plus two inharmonic partials.
    const src = ctx.createBufferSource(); src.buffer = this.noiseBuf;
    const bp = ctx.createBiquadFilter(); bp.type = 'bandpass';
    bp.frequency.value = 1800 + Math.random() * 500; bp.Q.value = 2.5;
    const g = ctx.createGain();
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.09);
    src.connect(bp).connect(g).connect(this.master);
    src.start(t, Math.random()); src.stop(t + 0.12);
    for (const f of [1240, 2870]) {
      const osc = ctx.createOscillator(); osc.type = 'sine'; osc.frequency.value = f;
      const og = ctx.createGain();
      og.gain.setValueAtTime(vol * 0.35, t);
      og.gain.exponentialRampToValueAtTime(0.001, t + 0.16);
      osc.connect(og).connect(this.master);
      osc.start(t); osc.stop(t + 0.18);
    }
  }

  cheer(big = false) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.murmurGain.gain.cancelScheduledValues(t);
    this.murmurGain.gain.setValueAtTime(big ? 0.11 : 0.06, t);
    this.murmurGain.gain.exponentialRampToValueAtTime(0.012, t + (big ? 2.4 : 1.4));
  }

  uiClick() {
    if (!this.ctx) return;
    const ctx = this.ctx, t = ctx.currentTime;
    const osc = ctx.createOscillator(); osc.type = 'triangle'; osc.frequency.value = 660;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.06, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.07);
    osc.connect(g).connect(this.master);
    osc.start(t); osc.stop(t + 0.08);
  }
}
