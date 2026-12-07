// Procedural sound effects with WebAudio (no audio files needed).
export class Audio {
  constructor() { this.ctx = null; this.enabled = true; }
  init() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    this.ctx = new AC();
    this.master = this.ctx.createGain();
    this.master.gain.value = 0.6;
    this.master.connect(this.ctx.destination);
    const len = this.ctx.sampleRate * 2;
    this.noise = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const d = this.noise.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    // ambient wind
    const src = this.ctx.createBufferSource();
    src.buffer = this.noise; src.loop = true;
    const f = this.ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 400;
    this.windGain = this.ctx.createGain(); this.windGain.gain.value = 0.05;
    src.connect(f); f.connect(this.windGain); this.windGain.connect(this.master);
    src.start();
    // engine
    this.engOsc = this.ctx.createOscillator(); this.engOsc.type = 'sawtooth'; this.engOsc.frequency.value = 40;
    this.engOsc2 = this.ctx.createOscillator(); this.engOsc2.type = 'square'; this.engOsc2.frequency.value = 20;
    const ef = this.ctx.createBiquadFilter(); ef.type = 'lowpass'; ef.frequency.value = 500;
    this.engGain = this.ctx.createGain(); this.engGain.gain.value = 0;
    this.engOsc.connect(ef); this.engOsc2.connect(ef); ef.connect(this.engGain); this.engGain.connect(this.master);
    this.engOsc.start(); this.engOsc2.start();
  }
  get t() { return this.ctx.currentTime; }
  _noise(dur, freq, type = 'lowpass', vol = 0.5, q = 1, delay = 0) {
    if (!this.ctx || !this.enabled) return;
    const s = this.ctx.createBufferSource(); s.buffer = this.noise;
    const f = this.ctx.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q;
    const g = this.ctx.createGain();
    const t = this.t + delay;
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    s.connect(f); f.connect(g); g.connect(this.master);
    s.start(t, Math.random() * 1.5); s.stop(t + dur + 0.05);
  }
  _tone(freq, dur, type = 'sine', vol = 0.3, slide = 0, delay = 0) {
    if (!this.ctx || !this.enabled) return;
    const o = this.ctx.createOscillator(); o.type = type; o.frequency.value = freq;
    const g = this.ctx.createGain();
    const t = this.t + delay;
    if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(20, freq + slide), t + dur);
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    o.connect(g); g.connect(this.master);
    o.start(t); o.stop(t + dur + 0.05);
  }
  shot(kind) {
    if (kind === 'shotgun') { this._noise(0.5, 900, 'lowpass', 1.0); this._tone(70, 0.3, 'sine', 0.8, -40); }
    else if (kind === 'sniper') { this._noise(0.55, 1400, 'lowpass', 1.0); this._tone(95, 0.38, 'sawtooth', 0.55, -65); this._noise(0.2, 3200, 'highpass', 0.45); }
    else if (kind === 'm4') { this._noise(0.18, 2100, 'lowpass', 0.72); this._tone(160, 0.1, 'triangle', 0.28, -90); }
    else if (kind === 'm60') { this._noise(0.28, 1200, 'lowpass', 0.9); this._tone(85, 0.18, 'square', 0.35, -45); }
    else if (kind === 'rifle') { this._noise(0.25, 1600, 'lowpass', 0.8); this._tone(110, 0.15, 'square', 0.25, -60); }
    else if (kind === 'bow') { this._tone(300, 0.12, 'triangle', 0.25, -200); this._noise(0.1, 2000, 'bandpass', 0.2); }
    else { this._noise(0.22, 2200, 'lowpass', 0.75); this._tone(150, 0.1, 'square', 0.25, -90); }
  }
  empty() { this._tone(1200, 0.04, 'square', 0.15); }
  reload() { this._tone(600, 0.05, 'square', 0.15); this._tone(400, 0.06, 'square', 0.15, 0, 0.25); this._tone(900, 0.05, 'square', 0.15, 0, 0.6); }
  swing() { this._noise(0.18, 1200, 'bandpass', 0.25, 0.8); }
  hit() { this._noise(0.12, 500, 'lowpass', 0.6); this._tone(90, 0.1, 'sine', 0.4, -30); }
  chop() { this._noise(0.08, 1800, 'bandpass', 0.6, 3); this._tone(220, 0.08, 'triangle', 0.3, -80); }
  mine() { this._tone(1400, 0.12, 'triangle', 0.25, -300); this._noise(0.1, 3000, 'highpass', 0.3); }
  treeFall() { this._noise(1.2, 300, 'lowpass', 0.6); this._tone(60, 0.8, 'sine', 0.5, -20, 0.9); }
  pickup() { this._tone(700, 0.08, 'sine', 0.2, 300); this._tone(1100, 0.08, 'sine', 0.15, 200, 0.07); }
  craft() { this._noise(0.08, 1500, 'bandpass', 0.4, 2); this._noise(0.08, 1200, 'bandpass', 0.4, 2, 0.15); this._tone(880, 0.15, 'sine', 0.15, 0, 0.3); }
  place() { this._noise(0.15, 400, 'lowpass', 0.6); }
  hurt() { this._tone(180, 0.25, 'sawtooth', 0.25, -90); this._noise(0.15, 600, 'lowpass', 0.3); }
  eat() { for (let i = 0; i < 3; i++) this._noise(0.06, 1500, 'bandpass', 0.25, 2, i * 0.12); }
  drink() { for (let i = 0; i < 3; i++) this._tone(300 + i * 40, 0.08, 'sine', 0.2, 150, i * 0.15); }
  step(water) { this._noise(0.07, water ? 900 : 350 + Math.random() * 200, 'lowpass', water ? 0.15 : 0.12); }
  splat() { this._noise(0.2, 700, 'lowpass', 0.5); }
  carHit() { this._noise(0.4, 600, 'lowpass', 0.9); this._tone(80, 0.3, 'square', 0.3, -40); }
  groan(vol, pitch = 1) {
    if (!this.ctx || vol < 0.02) return;
    const o = this.ctx.createOscillator(); o.type = 'sawtooth';
    const base = (70 + Math.random() * 50) * pitch;
    const t = this.t, dur = 0.8 + Math.random() * 0.8;
    o.frequency.setValueAtTime(base, t);
    o.frequency.linearRampToValueAtTime(base * (0.7 + Math.random() * 0.5), t + dur);
    const f = this.ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 500 + Math.random() * 400; f.Q.value = 3;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol * 0.5, t + 0.15);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(f); f.connect(g); g.connect(this.master);
    o.start(t); o.stop(t + dur + 0.05);
  }
  scream(vol) { this._tone(500, 0.6, 'sawtooth', vol * 0.3, -250); }
  spit() { this._noise(0.3, 1200, 'bandpass', 0.3, 2); }
  cricket() { for (let i = 0; i < 3; i++) this._tone(4200 + Math.random() * 300, 0.04, 'sine', 0.025, 0, i * 0.07); }
  bird() { const f = 2000 + Math.random() * 1500; this._tone(f, 0.12, 'sine', 0.04, 600); this._tone(f * 1.2, 0.1, 'sine', 0.035, -400, 0.15); }
  setEngine(on, speed = 0) {
    if (!this.ctx) return;
    const t = this.t;
    this.engGain.gain.setTargetAtTime(on ? 0.12 + Math.min(Math.abs(speed), 30) * 0.004 : 0, t, 0.1);
    this.engOsc.frequency.setTargetAtTime(38 + Math.abs(speed) * 4.5, t, 0.1);
    this.engOsc2.frequency.setTargetAtTime(19 + Math.abs(speed) * 2.2, t, 0.1);
  }
  setWind(v) { if (this.ctx) this.windGain.gain.setTargetAtTime(v, this.t, 0.5); }
}
