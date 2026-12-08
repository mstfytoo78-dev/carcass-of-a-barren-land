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
    // Soft-clipping vocal-cord rasp waveshaper for organic zombie voice synthesis
    this._raspCurve = new Float32Array(256);
    for (let i = 0; i < 256; i++) {
      const x = (i / 127.5) - 1;
      this._raspCurve[i] = Math.tanh(x * 3.4);
    }
    this._lastVoiceT = 0;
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

  // Realistic human-monster vocal tract synthesis (glottal pulse + vocal fry + throat rattle + vowel formants + wet breath)
  _zombieVoice(vol, pitch = 1, mode = 'idle') {
    if (!this.ctx || !this.enabled || vol < 0.025) return;
    const t = this.t;
    if (mode === 'idle' && t - this._lastVoiceT < 0.32) return;
    if (mode !== 'scream' && t - this._lastVoiceT < 0.09) return;
    this._lastVoiceT = t;

    const p = Math.max(0.45, Math.min(1.65, pitch)) * (0.92 + Math.random() * 0.16);
    const cfg = {
      idle:   { f0: 84,  endF: 0.72, dur: 0.95 + Math.random() * 0.65, atk: 0.14, f1: [440, 290], f2: [1020, 720], f3: 2250, breath: 0.52, rattle: 24, jitter: 12, gain: 0.78 },
      aggro:  { f0: 108, endF: 0.62, dur: 0.85 + Math.random() * 0.35, atk: 0.05, f1: [640, 340], f2: [1320, 820], f3: 2550, breath: 0.78, rattle: 31, jitter: 22, gain: 0.95 },
      attack: { f0: 122, endF: 0.58, dur: 0.42 + Math.random() * 0.16, atk: 0.03, f1: [720, 380], f2: [1480, 900], f3: 2700, breath: 0.92, rattle: 36, jitter: 26, gain: 0.92 },
      hurt:   { f0: 132, endF: 0.68, dur: 0.28 + Math.random() * 0.12, atk: 0.02, f1: [580, 330], f2: [1180, 780], f3: 2150, breath: 0.68, rattle: 28, jitter: 18, gain: 0.72 },
      death:  { f0: 96,  endF: 0.42, dur: 1.15 + Math.random() * 0.35, atk: 0.06, f1: [500, 220], f2: [1040, 560], f3: 1850, breath: 0.85, rattle: 19, jitter: 15, gain: 0.85 },
      scream: { f0: 210, endF: 0.64, dur: 1.05 + Math.random() * 0.25, atk: 0.05, f1: [820, 520], f2: [1850, 1150], f3: 3100, breath: 0.95, rattle: 42, jitter: 38, gain: 1.0 },
    }[mode] || { f0: 84, endF: 0.72, dur: 1.0, atk: 0.12, f1: [440, 290], f2: [1020, 720], f3: 2250, breath: 0.55, rattle: 24, jitter: 12, gain: 0.8 };

    const dur = cfg.dur;
    const f0 = cfg.f0 * p;

    // 1. Vocal cords (primary glottal sawtooth + subharmonic vocal fry)
    const glot = this.ctx.createOscillator();
    glot.type = 'sawtooth';
    glot.frequency.setValueAtTime(f0 * (mode === 'aggro' || mode === 'scream' ? 1.15 : 1.0), t);
    glot.frequency.linearRampToValueAtTime(f0 * 1.06, t + dur * 0.22);
    glot.frequency.exponentialRampToValueAtTime(Math.max(26, f0 * cfg.endF), t + dur);

    const fry = this.ctx.createOscillator();
    fry.type = 'sawtooth';
    fry.frequency.setValueAtTime(Math.max(22, f0 * 0.505), t);
    fry.frequency.exponentialRampToValueAtTime(Math.max(18, f0 * 0.505 * cfg.endF), t + dur);
    const fryG = this.ctx.createGain();
    fryG.gain.value = 0.65;

    // Rough vocal-cord pitch jitter LFO (creates authentic shredded zombie growl)
    const lfo = this.ctx.createOscillator();
    lfo.type = 'triangle';
    lfo.frequency.setValueAtTime(cfg.rattle + Math.random() * 9, t);
    const lfoDepth = this.ctx.createGain();
    lfoDepth.gain.value = cfg.jitter * p;
    lfo.connect(lfoDepth);
    lfoDepth.connect(glot.frequency);
    lfoDepth.connect(fry.frequency);

    // 2. Breathy / phlegmy throat air noise
    const breath = this.ctx.createBufferSource();
    breath.buffer = this.noise;
    breath.loop = true;
    const breathF = this.ctx.createBiquadFilter();
    breathF.type = 'bandpass';
    breathF.frequency.value = mode === 'scream' ? 1900 : 1050;
    breathF.Q.value = 0.9;
    const breathG = this.ctx.createGain();
    breathG.gain.value = cfg.breath;

    // Mix excitation through soft-clipping rasp shaper
    const throatBus = this.ctx.createGain();
    throatBus.gain.value = 1.0;
    const shaper = this.ctx.createWaveShaper();
    shaper.curve = this._raspCurve;

    glot.connect(throatBus);
    fry.connect(fryG); fryG.connect(throatBus);
    breath.connect(breathF); breathF.connect(breathG); breathG.connect(throatBus);
    throatBus.connect(shaper);

    // 3. Parallel Human Vowel Formant Bank (F1 throat + F2 mouth + F3 nasal rasp)
    const out = this.ctx.createGain();
    out.gain.setValueAtTime(0.0001, t);
    out.gain.linearRampToValueAtTime(vol * cfg.gain, t + cfg.atk);
    out.gain.setValueAtTime(vol * cfg.gain * 0.88, t + dur * 0.45);
    out.gain.exponentialRampToValueAtTime(0.0001, t + dur);

    // Subtle chest rattle AM modulation
    const amOsc = this.ctx.createOscillator();
    amOsc.type = 'sine';
    amOsc.frequency.value = cfg.rattle * 0.72;
    const amDepth = this.ctx.createGain();
    amDepth.gain.value = vol * cfg.gain * 0.24;
    amOsc.connect(amDepth);
    amDepth.connect(out.gain);

    const formants = [
      { start: cfg.f1[0] * Math.sqrt(p), end: cfg.f1[1] * Math.sqrt(p), q: 4.2, g: 1.05 },
      { start: cfg.f2[0] * Math.sqrt(p), end: cfg.f2[1] * Math.sqrt(p), q: 5.5, g: 0.72 },
      { start: cfg.f3,                   end: cfg.f3 * 0.78,            q: 5.0, g: 0.34 },
    ];
    for (const fm of formants) {
      const bp = this.ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.Q.value = fm.q;
      bp.frequency.setValueAtTime(Math.min(5500, fm.start), t);
      bp.frequency.exponentialRampToValueAtTime(Math.max(120, fm.end), t + dur);
      const fg = this.ctx.createGain();
      fg.gain.value = fm.g;
      shaper.connect(bp);
      bp.connect(fg);
      fg.connect(out);
    }

    out.connect(this.master);

    glot.start(t); fry.start(t); lfo.start(t); amOsc.start(t);
    breath.start(t, Math.random() * 1.2);
    const stopAt = t + dur + 0.06;
    glot.stop(stopAt); fry.stop(stopAt); lfo.stop(stopAt); amOsc.stop(stopAt); breath.stop(stopAt);
  }

  groan(vol, pitch = 1, mode = 'idle') { this._zombieVoice(vol, pitch, mode); }
  zombieAttack(vol, pitch = 1) { this._zombieVoice(vol, pitch, 'attack'); }
  zombieHurt(vol, pitch = 1) { this._zombieVoice(vol, pitch, 'hurt'); }
  zombieDeath(vol, pitch = 1) { this._zombieVoice(vol, pitch, 'death'); }
  scream(vol) { this._zombieVoice(Math.min(1, vol * 1.1), 1.1, 'scream'); }
  spit() {
    this._zombieVoice(0.38, 1.15, 'hurt');
    this._noise(0.32, 1350, 'bandpass', 0.38, 2.2, 0.06);
  }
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
  toolBreak() {
    this._noise(0.18, 950, 'bandpass', 0.45, 1.4);
    this._tone(210, 0.14, 'sawtooth', 0.25, -150);
    this._tone(120, 0.22, 'triangle', 0.28, -70, 0.06);
  }
  heatWarn() {
    this._tone(880, 0.09, 'sine', 0.16, 140);
    this._noise(0.16, 3200, 'highpass', 0.18, 1.2, 0.03);
  }
  overheatHiss() {
    this._tone(320, 0.08, 'square', 0.2, -160);
    this._noise(0.68, 2800, 'highpass', 0.36, 1.0, 0.04);
    this._noise(0.55, 1600, 'bandpass', 0.25, 2.0, 0.08);
  }
  overheatClick() {
    this._tone(260, 0.05, 'square', 0.18, -80);
    this._noise(0.14, 3400, 'highpass', 0.15, 1.0, 0.02);
  }
  cactusSmash() {
    this._noise(0.22, 650, 'bandpass', 0.36, 1.3);
    this._tone(180, 0.12, 'triangle', 0.2, -100);
  }
}
