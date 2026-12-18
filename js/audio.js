// Procedural WebAudio SFX + Category Volume Mixer + Lobby-Only Background Music + Alien Cave Dweller Voices

export const DEFAULT_AUDIO = {
  master: 1.0,
  music: 0.72,
  weapons: 1.0,
  steps: 1.0,
  craft: 1.0,
  creatures: 1.0,
  vehicles: 1.0,
  players: 1.0,
};

export class Audio {
  constructor() {
    this.ctx = null;
    this.enabled = true;
    this.vols = { ...DEFAULT_AUDIO };
    this._windBase = 0.05;
    this._engOn = false;
    this._engSpeed = 0;
    this.spatial = true;
    this._lisX = 0; this._lisY = 0; this._lisZ = 0; this._lisYaw = 0; this._lisPitch = 0;
    this._sfxBuffers = {};
    this._sfxWindows = {};
    this._sfxLoading = false;
    this._activeSampleNodes = 0;

    // Lobby-ONLY background music (<audio src="./assets/lobby_music.mp3">)
    this._bgm = null;
    this._lobbyActive = false;
    this._inGame = false;
    this._bgmUnlocked = false;
    this._bindUnlockGesture();
  }

  _bindUnlockGesture() {
    if (typeof window === 'undefined' || !window.addEventListener) return;
    const unlock = () => {
      if (this._lobbyActive && !this._inGame) {
        this._tryPlayLobbyMusic();
      }
    };
    window.addEventListener('pointerdown', unlock, { passive: true });
    window.addEventListener('touchstart', unlock, { passive: true });
    window.addEventListener('keydown', unlock, { passive: true });
  }

  _ensureBgm() {
    if (this._bgm || typeof window === 'undefined' || typeof window.Audio !== 'function') return this._bgm;
    try {
      const a = new window.Audio('./assets/lobby_music.mp3');
      a.loop = true;
      a.preload = 'auto';
      a.volume = this._musicVolume();
      this._bgm = a;
    } catch {}
    return this._bgm;
  }

  _musicVolume() {
    const m = Math.max(0, Math.min(1, Number(this.vols.master ?? 1)));
    const mu = Math.max(0, Math.min(1, Number(this.vols.music ?? 0.72)));
    return Math.max(0, Math.min(1, m * mu));
  }

  _tryPlayLobbyMusic() {
    if (!this._lobbyActive || this._inGame) return;
    const bgm = this._ensureBgm();
    if (!bgm) return;
    const v = this._musicVolume();
    bgm.volume = v;
    if (v <= 0.001) {
      try { bgm.pause(); } catch {}
      return;
    }
    if (bgm.paused) {
      try {
        const p = bgm.play();
        if (p && typeof p.then === 'function') {
          p.then(() => { this._bgmUnlocked = true; }).catch(() => {});
        } else {
          this._bgmUnlocked = true;
        }
      } catch {}
    }
  }

  // Strictly enforces: Lobby music plays ONLY in Lobby and NEVER inside active gameplay!
  setLobbyMusicActive(active) {
    this._lobbyActive = !!active;
    if (active) {
      this._inGame = false;
      this._tryPlayLobbyMusic();
    } else {
      this.stopLobbyMusic();
    }
  }

  enterGameplay() {
    this._inGame = true;
    this._lobbyActive = false;
    this.stopLobbyMusic();
  }

  stopLobbyMusic() {
    if (!this._bgm) return;
    try {
      this._bgm.pause();
      this._bgm.currentTime = 0;
    } catch {}
  }

  isLobbyMusicPlaying() {
    return !!(this._lobbyActive && !this._inGame && this._bgm && !this._bgm.paused && this._musicVolume() > 0.001);
  }

  pauseApp() {
    if (this._bgm) { try { this._bgm.pause(); } catch {} }
    if (this.ctx && this.ctx.state === 'running') { try { this.ctx.suspend(); } catch {} }
  }

  resumeApp() {
    if (this.ctx && this.ctx.state === 'suspended') { try { this.ctx.resume(); } catch {} }
    if (this._lobbyActive && !this._inGame) this._tryPlayLobbyMusic();
  }

  applyVolumes(cfg = {}) {
    this.vols = { ...DEFAULT_AUDIO, ...this.vols, ...cfg };
    for (const k of Object.keys(DEFAULT_AUDIO)) {
      const n = Number(this.vols[k]);
      this.vols[k] = Number.isFinite(n) ? Math.max(0, Math.min(1, n)) : DEFAULT_AUDIO[k];
    }
    if (this.master && this.ctx) {
      this.master.gain.setTargetAtTime(0.65 * this.vols.master, this.t, 0.05);
    }
    if (this.windGain && this.ctx) {
      this.windGain.gain.setTargetAtTime(this._windBase * this.vols.steps, this.t, 0.1);
    }
    if (this.engGain && this.ctx) {
      this.setEngine(this._engOn, this._engSpeed);
    }
    const br = typeof window !== 'undefined' && window.AndroidBridge;
    if (br && typeof br.voiceSetVolume === 'function') {
      try { br.voiceSetVolume(Math.max(0, Math.min(1, this.vols.master * this.vols.players))); } catch {}
    }
    if (this._bgm) {
      const v = this._musicVolume();
      this._bgm.volume = v;
      if (this._lobbyActive && !this._inGame) {
        if (v <= 0.001) { try { this._bgm.pause(); } catch {} }
        else this._tryPlayLobbyMusic();
      } else {
        try { this._bgm.pause(); } catch {}
      }
    }
  }

  volFor(cat) {
    if (!this.enabled) return 0;
    const c = cat && this.vols[cat] !== undefined ? this.vols[cat] : 1;
    return Math.max(0, Math.min(1, c));
  }

  init() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    this.ctx = new AC();
    this.master = this.ctx.createGain();
    this.master.gain.value = 0.65 * this.vols.master;
    this.master.connect(this.ctx.destination);
    const len = this.ctx.sampleRate * 2;
    this.noise = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const d = this.noise.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    // ambient wind
    const src = this.ctx.createBufferSource();
    src.buffer = this.noise; src.loop = true;
    const f = this.ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 400;
    this.windGain = this.ctx.createGain();
    this.windGain.gain.value = this._windBase * this.vols.steps;
    src.connect(f); f.connect(this.windGain); this.windGain.connect(this.master);
    src.start();
    // engine
    this.engOsc = this.ctx.createOscillator(); this.engOsc.type = 'sawtooth'; this.engOsc.frequency.value = 40;
    this.engOsc2 = this.ctx.createOscillator(); this.engOsc2.type = 'square'; this.engOsc2.frequency.value = 20;
    const ef = this.ctx.createBiquadFilter(); ef.type = 'lowpass'; ef.frequency.value = 500;
    this.engGain = this.ctx.createGain(); this.engGain.gain.value = 0;
    this.engOsc.connect(ef); this.engOsc2.connect(ef); ef.connect(this.engGain); this.engGain.connect(this.master);
    this.engOsc.start(); this.engOsc2.start();
    // Soft-clipping vocal-cord rasp waveshaper
    this._raspCurve = new Float32Array(256);
    for (let i = 0; i < 256; i++) {
      const x = (i / 127.5) - 1;
      this._raspCurve[i] = Math.tanh(x * 3.4);
    }
    this._lastVoiceT = 0;
    this._lastGoblinT = 0;
    this._syncListener3D();
    this._preloadSfxSamples();
  }

  get t() { return this.ctx.currentTime; }

  _noise(dur, freq, type = 'lowpass', vol = 0.5, q = 1, delay = 0, cat = 'weapons') {
    if (!this.ctx || !this.enabled) return;
    const scaled = vol * this.volFor(cat);
    if (scaled < 0.002) return;
    const s = this.ctx.createBufferSource(); s.buffer = this.noise;
    const f = this.ctx.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q;
    const g = this.ctx.createGain();
    const t = this.t + delay;
    g.gain.setValueAtTime(scaled, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    s.connect(f); f.connect(g); g.connect(this.master);
    s.start(t, Math.random() * 1.5); s.stop(t + dur + 0.05);
  }

  _tone(freq, dur, type = 'sine', vol = 0.3, slide = 0, delay = 0, cat = 'weapons') {
    if (!this.ctx || !this.enabled) return;
    const scaled = vol * this.volFor(cat);
    if (scaled < 0.002) return;
    const o = this.ctx.createOscillator(); o.type = type; o.frequency.value = freq;
    const g = this.ctx.createGain();
    const t = this.t + delay;
    if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(20, freq + slide), t + dur);
    g.gain.setValueAtTime(scaled, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    o.connect(g); g.connect(this.master);
    o.start(t); o.stop(t + dur + 0.05);
  }

  // ----- Weapons & Combat ('weapons') -----
  shot(kind, gainScale = 1.0) {
    const g = Math.max(0.05, Math.min(1.0, Number(gainScale) || 1.0));
    if (kind === 'shotgun') { this._noise(0.5, 900, 'lowpass', 1.0 * g, 1, 0, 'weapons'); this._tone(70, 0.3, 'sine', 0.8 * g, -40, 0, 'weapons'); }
    else if (kind === 'sniper') { this._noise(0.55, 1400, 'lowpass', 1.0 * g, 1, 0, 'weapons'); this._tone(95, 0.38, 'sawtooth', 0.55 * g, -65, 0, 'weapons'); this._noise(0.2, 3200, 'highpass', 0.45 * g, 1, 0, 'weapons'); }
    else if (kind === 'm4') { this._noise(0.18, 2100, 'lowpass', 0.72 * g, 1, 0, 'weapons'); this._tone(160, 0.1, 'triangle', 0.28 * g, -90, 0, 'weapons'); }
    else if (kind === 'm60') { this._noise(0.28, 1200, 'lowpass', 0.9 * g, 1, 0, 'weapons'); this._tone(85, 0.18, 'square', 0.35 * g, -45, 0, 'weapons'); }
    else if (kind === 'rifle') { this._noise(0.25, 1600, 'lowpass', 0.8 * g, 1, 0, 'weapons'); this._tone(110, 0.15, 'square', 0.25 * g, -60, 0, 'weapons'); }
    else if (kind === 'bow') { this._tone(300, 0.12, 'triangle', 0.25 * g, -200, 0, 'weapons'); this._noise(0.1, 2000, 'bandpass', 0.2 * g, 1, 0, 'weapons'); }
    else { this._noise(0.22, 2200, 'lowpass', 0.75 * g, 1, 0, 'weapons'); this._tone(150, 0.1, 'square', 0.25 * g, -90, 0, 'weapons'); }
  }
  shot3D(kind, dist = 10, x, y, z) {
    if (x !== undefined) {
      const bus = this._create3DBus(x, y, z, 10.0, 140.0);
      if (!bus) return;
      const prevM = this.master;
      this.master = bus.input;
      this.shot(kind, 0.98);
      this.master = prevM;
      return;
    }
    if (dist > 135) return;
    const g = this.calcDistanceGain(dist, 10.0, 135.0);
    if (g < 0.02) return;
    this.shot(kind, Math.max(0.06, g * 0.96));
  }
  swing3D(dist = 4, x, y, z) {
    if (x !== undefined) {
      const bus = this._create3DBus(x, y, z, 3.5, 28.0);
      if (!bus) return;
      const prevM = this.master;
      this.master = bus.input;
      this._noise(0.18, 1200, 'bandpass', 0.28, 0.8, 0, 'weapons');
      this.master = prevM;
      return;
    }
    if (dist > 28) return;
    const g = this.calcDistanceGain(dist, 3.5, 28.0) * 0.28;
    if (g > 0.01) this._noise(0.18, 1200, 'bandpass', g, 0.8, 0, 'weapons');
  }
  empty() { this._tone(1200, 0.04, 'square', 0.15, 0, 0, 'weapons'); }
  inspectClick(metallic = true) {
    if (metallic) {
      this._tone(1350, 0.035, 'triangle', 0.11, -300, 0, 'weapons');
      this._noise(0.045, 2400, 'bandpass', 0.14, 3.0, 0.02, 'weapons');
    } else {
      this._noise(0.08, 900, 'bandpass', 0.12, 1.4, 0, 'weapons');
    }
  }
  reload() {
    this._tone(600, 0.05, 'square', 0.15, 0, 0, 'weapons');
    this._tone(400, 0.06, 'square', 0.15, 0, 0.25, 'weapons');
    this._tone(900, 0.05, 'square', 0.15, 0, 0.6, 'weapons');
  }
  swing() { this._noise(0.18, 1200, 'bandpass', 0.25, 0.8, 0, 'weapons'); }
  hit(x, y, z) {
    const prevM = this.master;
    if (x !== undefined) {
      const bus = this._create3DBus(x, y, z, 4.0, 32.0);
      if (!bus) return;
      this.master = bus.input;
    }
    this._noise(0.12, 500, 'lowpass', 0.6, 1, 0, 'weapons');
    this._tone(90, 0.1, 'sine', 0.4, -30, 0, 'weapons');
    this.master = prevM;
  }
  hurt() { this._tone(180, 0.25, 'sawtooth', 0.25, -90, 0, 'weapons'); this._noise(0.15, 600, 'lowpass', 0.3, 1, 0, 'weapons'); }
  toolBreak() {
    this._noise(0.18, 950, 'bandpass', 0.45, 1.4, 0, 'weapons');
    this._tone(210, 0.14, 'sawtooth', 0.25, -150, 0, 'weapons');
    this._tone(120, 0.22, 'triangle', 0.28, -70, 0.06, 'weapons');
  }
  heatWarn() {
    this._tone(880, 0.09, 'sine', 0.16, 140, 0, 'weapons');
    this._noise(0.16, 3200, 'highpass', 0.18, 1.2, 0.03, 'weapons');
  }
  overheatHiss() {
    this._tone(320, 0.08, 'square', 0.2, -160, 0, 'weapons');
    this._noise(0.68, 2800, 'highpass', 0.36, 1.0, 0.04, 'weapons');
    this._noise(0.55, 1600, 'bandpass', 0.25, 2.0, 0.08, 'weapons');
  }
  overheatClick() {
    this._tone(260, 0.05, 'square', 0.18, -80, 0, 'weapons');
    this._noise(0.14, 3400, 'highpass', 0.15, 1.0, 0.02, 'weapons');
  }

  // ----- Eating, Drinking, Crafting, Building & Harvesting ('craft') -----
  chop() { this._noise(0.08, 1800, 'bandpass', 0.6, 3, 0, 'craft'); this._tone(220, 0.08, 'triangle', 0.3, -80, 0, 'craft'); }
  mine() { this._tone(1400, 0.12, 'triangle', 0.25, -300, 0, 'craft'); this._noise(0.1, 3000, 'highpass', 0.3, 1, 0, 'craft'); }
  treeFall() { this._noise(1.2, 300, 'lowpass', 0.6, 1, 0, 'craft'); this._tone(60, 0.8, 'sine', 0.5, -20, 0.9, 'craft'); }
  pickup() { this._tone(700, 0.08, 'sine', 0.2, 300, 0, 'craft'); this._tone(1100, 0.08, 'sine', 0.15, 200, 0.07, 'craft'); }

  // ==================== v1.7.9.7 TRUE 3D SURROUND SOUND & REAL M4A SFX ENGINE ====================
  setSpatial(enabled) {
    this.spatial = !!enabled;
  }

  setListener(x, y, z, yaw, pitch = 0) {
    this._lisX = x || 0;
    this._lisY = y || 0;
    this._lisZ = z || 0;
    this._lisYaw = yaw || 0;
    this._lisPitch = pitch || 0;
    this._syncListener3D();
  }

  _syncListener3D() {
    if (!this.ctx || !this.ctx.listener) return;
    const L = this.ctx.listener;
    const cp = Math.cos(this._lisPitch || 0);
    const sp = Math.sin(this._lisPitch || 0);
    const fx = -Math.sin(this._lisYaw || 0) * cp;
    const fy = sp;
    const fz = -Math.cos(this._lisYaw || 0) * cp;
    try {
      if (L.positionX) {
        const now = this.ctx.currentTime;
        L.positionX.setValueAtTime(this._lisX, now);
        L.positionY.setValueAtTime(this._lisY, now);
        L.positionZ.setValueAtTime(this._lisZ, now);
        L.forwardX.setValueAtTime(fx, now);
        L.forwardY.setValueAtTime(fy, now);
        L.forwardZ.setValueAtTime(fz, now);
        L.upX.setValueAtTime(0, now);
        L.upY.setValueAtTime(1, now);
        L.upZ.setValueAtTime(0, now);
      } else {
        if (typeof L.setPosition === 'function') L.setPosition(this._lisX, this._lisY, this._lisZ);
        if (typeof L.setOrientation === 'function') L.setOrientation(fx, fy, fz, 0, 1, 0);
      }
    } catch {}
  }

  // Physical inverse-distance loudness curve:
  //   Close (0..refDist): 100% loud & crisp
  //   Medium (~8..22m):   smooth mid-level drop
  //   Far (~22..maxDist): soft distant & low-pass air-damped
  //   Beyond maxDist:     0 (silent)
  calcDistanceGain(dist, refDist = 5.0, maxDist = 48.0, rolloff = 0.65) {
    const d = Math.max(0, Number(dist) || 0);
    if (d <= refDist) return 1.0;
    if (d >= maxDist) return 0.0;
    const inv = refDist / (refDist + rolloff * (d - refDist));
    const edge = Math.max(0, 1 - (d - refDist) / Math.max(0.1, maxDist - refDist));
    return Math.max(0, Math.min(1, inv * (0.25 + 0.75 * edge)));
  }

  // Computes exact 3D acoustic parameters (distance rolloff, left/right pan, front/back rear-head shadowing, air lowpass)
  computeSpatialParams(x, y, z, refDist = 5.0, maxDist = 48.0) {
    const dx = (x || 0) - this._lisX;
    const dy = (y !== undefined ? y : this._lisY) - this._lisY;
    const dz = (z || 0) - this._lisZ;
    const dist = Math.hypot(dx, dy, dz);
    const gain = this.calcDistanceGain(dist, refDist, maxDist);
    const ux = dist > 0.05 ? dx / dist : 0;
    const uy = dist > 0.05 ? dy / dist : 0;
    const uz = dist > 0.05 ? dz / dist : -1;
    const fx = -Math.sin(this._lisYaw || 0), fz = -Math.cos(this._lisYaw || 0);
    const rx = Math.cos(this._lisYaw || 0), rz = -Math.sin(this._lisYaw || 0);
    const pan = dist > 0.25 ? Math.max(-0.95, Math.min(0.95, ux * rx + uz * rz)) : 0;
    const frontDot = dist > 0.25 ? Math.max(-1, Math.min(1, ux * fx + uz * fz)) : 1;
    // Realistic atmospheric treble absorption with distance + head-pinna shadowing when source is behind you!
    const distFrac = Math.min(1, Math.max(0, (dist - refDist) / Math.max(1, maxDist - refDist)));
    let cutoff = 18000 * Math.pow(1450 / 18000, distFrac * 0.85);
    if (frontDot < 0) cutoff *= (1 + frontDot * 0.36); // behind player -> slightly warmer/darker!
    cutoff = Math.max(1150, Math.min(18000, cutoff));
    // Subtle elevation + rear distance cue
    const rearGain = frontDot < -0.25 ? (1 + (frontDot + 0.25) * 0.14) : 1.0;
    return { dist, gain: gain * rearGain, pan, frontDot, cutoff, ux, uy, uz };
  }

  _create3DBus(x, y, z, refDist = 5.0, maxDist = 48.0) {
    if (!this.ctx || !this.master) return null;
    if (!this.spatial || x === undefined) return { input: this.master, distGain: 1 };
    const sp = this.computeSpatialParams(x, y, z, refDist, maxDist);
    if (sp.gain < 0.003) return null;

    // 1. Air Absorption & Rear-Head Shadowing Low-Pass Filter
    const lpf = this.ctx.createBiquadFilter();
    lpf.type = 'lowpass';
    lpf.frequency.value = sp.cutoff;
    lpf.Q.value = 0.65;

    // 2. Physical Distance Gain
    const g = this.ctx.createGain();
    g.gain.value = sp.gain;

    // 3. True 3D Binaural HRTF Panner (Left/Right/Front/Back/Up/Down!), with StereoPanner fallback
    if (typeof this.ctx.createPanner === 'function') {
      try {
        const pn = this.ctx.createPanner();
        pn.panningModel = 'HRTF';
        pn.distanceModel = 'linear';
        pn.refDistance = 2.0;
        pn.maxDistance = 1000;
        pn.rolloffFactor = 0; // we control exact physical rolloff via `g` so volume is 100% predictable!
        const px = this._lisX + sp.ux * 2.0;
        const py = this._lisY + sp.uy * 2.0;
        const pz = this._lisZ + sp.uz * 2.0;
        if (pn.positionX) {
          const now = this.ctx.currentTime;
          pn.positionX.setValueAtTime(px, now);
          pn.positionY.setValueAtTime(py, now);
          pn.positionZ.setValueAtTime(pz, now);
        } else if (typeof pn.setPosition === 'function') {
          pn.setPosition(px, py, pz);
        }
        lpf.connect(pn);
        pn.connect(g);
        g.connect(this.master);
        return { input: lpf, distGain: sp.gain, params: sp };
      } catch {}
    }
    if (typeof this.ctx.createStereoPanner === 'function') {
      const p = this.ctx.createStereoPanner();
      p.pan.value = sp.pan;
      lpf.connect(p);
      p.connect(g);
      g.connect(this.master);
      return { input: lpf, distGain: sp.gain, params: sp };
    }
    lpf.connect(g);
    g.connect(this.master);
    return { input: lpf, distGain: sp.gain, params: sp };
  }

  _spatialWrap(x, y, z, dur = 0.6, refDist = 5.0, maxDist = 48.0) {
    const bus = this._create3DBus(x, y, z, refDist, maxDist);
    return bus ? bus.input : null;
  }

  // Scan decoded AudioBuffer PCM waveform to extract all non-silent loud vocal/gore bursts automatically!
  _scanActiveWindows(buffer, minDur = 0.45, maxDur = 2.1) {
    const sr = buffer.sampleRate || 44100;
    const dur = buffer.duration || 0;
    if (dur <= maxDur + 0.15) return [[0, Math.max(0.15, dur)]];
    const ch = buffer.getChannelData(0);
    const step = Math.max(1, Math.floor(sr * 0.05)); // 50ms analysis blocks
    const blocks = Math.floor(ch.length / step);
    const rmsArr = new Float32Array(blocks);
    let peak = 0;
    for (let b = 0; b < blocks; b++) {
      let sum = 0;
      const off = b * step;
      for (let i = 0; i < step; i += 4) {
        const v = ch[off + i];
        sum += v * v;
      }
      const r = Math.sqrt(sum / (step / 4));
      rmsArr[b] = r;
      if (r > peak) peak = r;
    }
    const thresh = Math.max(0.012, peak * 0.14);
    const raw = [];
    let inSeg = false, s0 = 0;
    for (let b = 0; b < blocks; b++) {
      if (rmsArr[b] >= thresh) {
        if (!inSeg) { inSeg = true; s0 = b * 0.05; }
      } else if (inSeg) {
        const s1 = b * 0.05;
        const mergeGap = minDur >= 1.2 ? 0.38 : 0.22;
        if (raw.length && s0 - (raw[raw.length - 1][0] + raw[raw.length - 1][1]) < mergeGap) {
          raw[raw.length - 1][1] = s1 - raw[raw.length - 1][0];
        } else {
          raw.push([s0, s1 - s0]);
        }
        inSeg = false;
      }
    }
    if (inSeg) raw.push([s0, dur - s0]);
    // Split long bursts into clean usable slices and discard tiny blips
    const out = [];
    for (const [st, d] of raw) {
      if (d < 0.22) continue;
      if (d <= maxDur) {
        out.push([Math.max(0, st - 0.03), Math.min(dur - st, Math.max(minDur, d + 0.08))]);
      } else {
        const stride = minDur >= 1.2 ? Math.max(1.15, maxDur * 0.62) : (maxDur * 0.78);
        for (let off = st; off < st + d - 0.35; off += stride) {
          const sl = Math.min(maxDur, (st + d) - off);
          if (sl >= minDur * 0.72) out.push([Math.max(0, off - 0.02), Math.min(dur - off, sl)]);
        }
      }
    }
    return out.length ? out : [[0, Math.min(dur, maxDur)]];
  }

  _preloadSfxSamples() {
    if (this._sfxLoading || !this.ctx || typeof fetch !== 'function') return;
    this._sfxLoading = true;
    const files = {
      zombie: { url: './assets/sfx/zombie_voice.m4a',    minDur: 1.55, maxDur: 3.60 },
      bone:   { url: './assets/sfx/flesh_bone_tear.m4a', minDur: 0.75, maxDur: 2.10 },
      flesh:  { url: './assets/sfx/flesh_tear.m4a',      minDur: 0.45, maxDur: 1.05 },
      blood:  { url: './assets/sfx/flesh_blood.m4a',     minDur: 0.70, maxDur: 1.85 },
    };
    for (const [key, cfg] of Object.entries(files)) {
      if (this._sfxBuffers[key]) continue;
      fetch(cfg.url)
        .then(r => (r.ok ? r.arrayBuffer() : null))
        .then(ab => (ab && this.ctx ? this.ctx.decodeAudioData(ab.slice(0)) : null))
        .then(buf => {
          if (!buf) return;
          this._sfxBuffers[key] = buf;
          this._sfxWindows[key] = this._scanActiveWindows(buf, cfg.minDur, cfg.maxDur);
        })
        .catch(() => {});
    }
  }

  _pickNonRepeatingWindow(key, wins) {
    if (!wins || !wins.length) return -1;
    if (wins.length === 1) return 0;
    if (!this._recentSampleIdx) this._recentSampleIdx = {};
    const hist = this._recentSampleIdx[key] || (this._recentSampleIdx[key] = []);
    const keepN = Math.min(6, Math.max(1, wins.length - 1));
    const fresh = [];
    for (let i = 0; i < wins.length; i++) {
      if (!hist.includes(i)) fresh.push(i);
    }
    const pool = fresh.length ? fresh : wins.map((_, i) => i);
    const chosen = pool[Math.floor(Math.random() * pool.length)];
    hist.push(chosen);
    while (hist.length > keepN) hist.shift();
    return chosen;
  }

  _playSample(key, opts = {}) {
    if (!this.ctx || !this.enabled) return 0;
    const buf = this._sfxBuffers[key];
    if (!buf) return 0;
    if (this._activeSampleNodes >= 14) return 0.9; // cap polyphony cleanly without falling back to synth

    const cat = opts.cat || 'creatures';
    const baseVol = Math.max(0, Math.min(1.35, Number(opts.vol ?? 0.85))) * this.volFor(cat);
    if (baseVol < 0.004) return 0.9;

    let dest = this.master;
    if (opts.x !== undefined && this.spatial) {
      const bus = this._create3DBus(opts.x, opts.y, opts.z, opts.refDist || 5.0, opts.maxDist || 48.0);
      if (!bus) return 0.9; // beyond hearing radius -> stay silent!
      dest = bus.input;
    }

    const wins = this._sfxWindows[key];
    let start = 0, playDur = Math.min(buf.duration, opts.maxDur || buf.duration);
    if (wins && wins.length) {
      const idx = this._pickNonRepeatingWindow(key, wins);
      const pick = wins[idx >= 0 ? idx : 0];
      start = pick[0];
      const capDur = opts.maxDur || pick[1];
      const minD = opts.minDur || 0.35;
      // Add slight organic duration variety so repeated cries never feel robotic!
      const variedCap = capDur > minD ? (minD + Math.random() * (capDur - minD)) : capDur;
      playDur = Math.max(minD, Math.min(Math.max(pick[1], minD), variedCap));
      if (start + playDur > buf.duration) {
        start = Math.max(0, buf.duration - playDur);
        playDur = Math.max(0.18, buf.duration - start);
      }
    }

    try {
      const src = this.ctx.createBufferSource();
      src.buffer = buf;
      const rate = Math.max(0.55, Math.min(1.65, Number(opts.pitch || 1.0)));
      src.playbackRate.value = rate;

      const env = this.ctx.createGain();
      const now = this.ctx.currentTime + (opts.delay || 0);
      const realDur = playDur / rate;
      const fadeIn = Math.min(0.036, realDur * 0.14);
      const fadeOut = Math.min(0.14, realDur * 0.22);

      env.gain.setValueAtTime(0.0001, now);
      env.gain.linearRampToValueAtTime(baseVol, now + fadeIn);
      env.gain.setValueAtTime(baseVol, Math.max(now + fadeIn, now + realDur - fadeOut));
      env.gain.exponentialRampToValueAtTime(0.0001, now + realDur);

      // Optional per-zombie-type acoustic tone shaping so brute/runner/spitter/screamer/walker each sound distinct!
      let chainOut = src;
      if (opts.eq && typeof this.ctx.createBiquadFilter === 'function') {
        const eq = this.ctx.createBiquadFilter();
        eq.type = opts.eq.type || 'peaking';
        if (eq.frequency) eq.frequency.value = opts.eq.freq || 800;
        if (opts.eq.q && eq.Q) eq.Q.value = opts.eq.q;
        if (opts.eq.gain !== undefined && eq.gain) eq.gain.value = opts.eq.gain;
        chainOut.connect(eq);
        chainOut = eq;
      }
      if (opts.lpFreq && typeof this.ctx.createBiquadFilter === 'function') {
        const lp = this.ctx.createBiquadFilter();
        lp.type = 'lowpass';
        lp.frequency.value = opts.lpFreq;
        chainOut.connect(lp);
        chainOut = lp;
      }

      chainOut.connect(env);
      env.connect(dest);
      this._activeSampleNodes++;
      src.onended = () => { this._activeSampleNodes = Math.max(0, this._activeSampleNodes - 1); };
      src.start(now, start, playDur + 0.02);
      return realDur;
    } catch {
      return 0;
    }
  }
  glassCrack(x, y, z) {
    const prevM = this.master;
    if (x !== undefined) {
      const bus = this._spatialWrap(x, y, z, 0.25, 4.0, 42.0);
      if (!bus) return;
      this.master = bus;
    }
    this._noise(0.06, 6200, 'highpass', 0.26, 1.2, 0, 'weapons');
    this._tone(3100, 0.05, 'triangle', 0.14, -600, 0, 'weapons');
    this.master = prevM;
  }
  glassBreak(x, y, z) {
    const prevM = this.master;
    if (x !== undefined) {
      const bus = this._spatialWrap(x, y, z, 0.45, 5.0, 56.0);
      if (!bus) return;
      this.master = bus;
    }
    this._noise(0.18, 5200, 'highpass', 0.45, 0.8, 0, 'weapons');
    this._tone(2400, 0.07, 'triangle', 0.22, -900, 0, 'weapons');
    this._tone(3400, 0.09, 'sine', 0.18, -1400, 0.04, 'weapons');
    this._tone(1850, 0.11, 'triangle', 0.16, -700, 0.08, 'weapons');
    this.master = prevM;
  }
  explosion(x, y, z) {
    const prevM = this.master;
    if (x !== undefined) {
      const bus = this._spatialWrap(x, y, z, 0.8, 12.0, 125.0);
      if (!bus) return;
      this.master = bus;
    }
    this._noise(0.55, 220, 'lowpass', 0.85, 0.7, 0, 'weapons');
    this._tone(95, 0.42, 'sawtooth', 0.55, -70, 0, 'weapons');
    this.master = prevM;
  }
  flareLaunch() {
    if (!this.ctx || !this.master) return;
    const t = this.ctx.currentTime;
    // Deep pneumatic thoomp
    const o = this.ctx.createOscillator(), g = this.ctx.createGain();
    o.type = 'triangle';
    o.frequency.setValueAtTime(195, t);
    o.frequency.exponentialRampToValueAtTime(52, t + 0.22);
    g.gain.setValueAtTime(0.45, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.28);
    o.connect(g); g.connect(this.master);
    o.start(t); o.stop(t + 0.29);
    // Rising pyrotechnic flare whistle
    const w = this.ctx.createOscillator(), wg = this.ctx.createGain();
    w.type = 'sine';
    w.frequency.setValueAtTime(640, t + 0.05);
    w.frequency.exponentialRampToValueAtTime(1480, t + 1.15);
    wg.gain.setValueAtTime(0.001, t);
    wg.gain.linearRampToValueAtTime(0.14, t + 0.16);
    wg.gain.exponentialRampToValueAtTime(0.001, t + 1.25);
    w.connect(wg); wg.connect(this.master);
    w.start(t + 0.04); w.stop(t + 1.28);
  }
  planeFlyover() {
    this._noise(2.2, 180, 'bandpass', 0.26, 0.6, 0, 'ambient');
    this._tone(78, 2.0, 'sawtooth', 0.12, -14, 0, 'ambient');
  }
  craft() {
    this._noise(0.08, 1500, 'bandpass', 0.4, 2, 0, 'craft');
    this._noise(0.08, 1200, 'bandpass', 0.4, 2, 0.15, 'craft');
    this._tone(880, 0.15, 'sine', 0.15, 0, 0.3, 'craft');
  }
  place() { this._noise(0.15, 420, 'lowpass', 0.6, 1, 0, 'craft'); this._tone(190, 0.09, 'triangle', 0.25, -60, 0, 'craft'); }
  hammerBuild(mat = 'wood') {
    if (mat === 'iron') {
      this._tone(920, 0.14, 'triangle', 0.26, -180, 0, 'craft');
      this._tone(1420, 0.1, 'sine', 0.16, -240, 0.04, 'craft');
      this._noise(0.09, 2600, 'bandpass', 0.35, 2.2, 0, 'craft');
    } else if (mat === 'stone') {
      this._tone(240, 0.12, 'triangle', 0.3, -110, 0, 'craft');
      this._noise(0.14, 900, 'bandpass', 0.52, 1.5, 0, 'craft');
    } else {
      this._tone(310, 0.08, 'triangle', 0.26, -120, 0, 'craft');
      this._tone(360, 0.08, 'triangle', 0.22, -130, 0.11, 'craft');
      this._noise(0.09, 1400, 'bandpass', 0.42, 2.0, 0, 'craft');
    }
  }
  eat() { for (let i = 0; i < 3; i++) this._noise(0.06, 1500, 'bandpass', 0.25, 2, i * 0.12, 'craft'); }
  drink() { for (let i = 0; i < 3; i++) this._tone(300 + i * 40, 0.08, 'sine', 0.2, 150, i * 0.15, 'craft'); }
  cactusSmash() {
    this._noise(0.22, 650, 'bandpass', 0.36, 1.3, 0, 'craft');
    this._tone(180, 0.12, 'triangle', 0.2, -100, 0, 'craft');
  }

  // ----- Footsteps & Nature ('steps') -----
  step(water) { this._noise(0.07, water ? 900 : 350 + Math.random() * 200, 'lowpass', water ? 0.15 : 0.12, 1, 0, 'steps'); }
  cricket() { for (let i = 0; i < 3; i++) this._tone(4200 + Math.random() * 300, 0.04, 'sine', 0.025, 0, i * 0.07, 'steps'); }
  bird() {
    const f = 2000 + Math.random() * 1500;
    this._tone(f, 0.12, 'sine', 0.04, 600, 0, 'steps');
    this._tone(f * 1.2, 0.1, 'sine', 0.035, -400, 0.15, 'steps');
  }
  setWind(v) {
    this._windBase = v;
    if (this.ctx && this.windGain) this.windGain.gain.setTargetAtTime(v * this.vols.steps, this.t, 0.5);
  }

  // ----- Vehicles & Engine ('vehicles') -----
  carHit() { this._noise(0.4, 600, 'lowpass', 0.9, 1, 0, 'vehicles'); this._tone(80, 0.3, 'square', 0.3, -40, 0, 'vehicles'); }
  setEngine(on, speed = 0) {
    this._engOn = on;
    this._engSpeed = speed;
    if (!this.ctx || !this.engGain) return;
    const t = this.t;
    const vScale = this.vols.vehicles;
    this.engGain.gain.setTargetAtTime(on ? (0.12 + Math.min(Math.abs(speed), 30) * 0.004) * vScale : 0, t, 0.1);
    this.engOsc.frequency.setTargetAtTime(38 + Math.abs(speed) * 4.5, t, 0.1);
    this.engOsc2.frequency.setTargetAtTime(19 + Math.abs(speed) * 2.2, t, 0.1);
  }

  // ----- Creatures: Zombies & Cave Dwellers ('creatures') -----
  splat() { this._noise(0.2, 700, 'lowpass', 0.5, 1, 0, 'creatures'); }

  // Real zombie_voice.m4a sample playback routed through true 3D HRTF surround + distance rolloff!
  // Longer natural cries/growls (~1.6–3.6s), distinct per-type timbre (walker/runner/brute/spitter/screamer),
  // non-repeating clip rotation, and returns exact spoken duration (seconds) so AI pauses ~1s before speaking again!
  _zombieVoice(vol, pitch = 1, mode = 'idle', x, y, z, zType = 'walker') {
    const cVol = vol * this.volFor('creatures');
    if (!this.ctx || !this.enabled || cVol < 0.015) return 0;
    const t = this.t;
    if (mode === 'idle' && t - this._lastVoiceT < 0.20) return 0;
    if (mode !== 'scream' && t - this._lastVoiceT < 0.06) return 0;
    this._lastVoiceT = t;

    const modeCfg = {
      idle:   { minDur: 1.65, maxDur: 3.05, pMul: 0.96, refDist: 5.0, maxDist: 48.0, gain: 0.96 },
      aggro:  { minDur: 1.85, maxDur: 3.35, pMul: 1.04, refDist: 6.2, maxDist: 54.0, gain: 1.08 },
      attack: { minDur: 0.80, maxDur: 1.45, pMul: 1.10, refDist: 5.5, maxDist: 44.0, gain: 1.10 },
      hurt:   { minDur: 0.55, maxDur: 1.10, pMul: 1.14, refDist: 5.0, maxDist: 40.0, gain: 0.94 },
      death:  { minDur: 1.35, maxDur: 2.35, pMul: 0.80, refDist: 5.5, maxDist: 46.0, gain: 1.04 },
      scream: { minDur: 2.15, maxDur: 3.70, pMul: 1.18, refDist: 8.5, maxDist: 66.0, gain: 1.16 },
    }[mode] || { minDur: 1.65, maxDur: 3.05, pMul: 1.0, refDist: 5.0, maxDist: 48.0, gain: 0.96 };

    const typeProfiles = {
      walker:   { pBias: 1.00, eq: { type: 'peaking',   freq: 720,  q: 1.1, gain: 3.2 } },
      runner:   { pBias: 1.14, eq: { type: 'highshelf', freq: 1650, gain: 5.2 } },
      brute:    { pBias: 0.78, eq: { type: 'lowshelf',  freq: 320,  gain: 8.0 }, lpFreq: 1450 },
      spitter:  { pBias: 1.08, eq: { type: 'peaking',   freq: 1380, q: 2.1, gain: 7.2 } },
      screamer: { pBias: 1.24, eq: { type: 'peaking',   freq: 2350, q: 1.8, gain: 7.5 } },
    };
    const tp = typeProfiles[zType] || typeProfiles.walker;

    // When 3D world coordinates (x, y, z) are supplied, let _create3DBus compute exact physical
    // close/medium/far attenuation so close zombies sound loud & crisp and distant zombies sound soft!
    const sampleVol = x !== undefined ? Math.min(1.25, Math.max(0.48, vol) * modeCfg.gain) : (vol * modeCfg.gain);
    const rate = Math.max(0.58, Math.min(1.58, pitch * modeCfg.pMul * tp.pBias * (0.91 + Math.random() * 0.18)));
    const playedDur = this._playSample('zombie', {
      vol: sampleVol,
      pitch: rate,
      cat: 'creatures',
      x, y, z,
      refDist: modeCfg.refDist,
      maxDist: modeCfg.maxDist,
      minDur: modeCfg.minDur,
      maxDur: modeCfg.maxDur,
      eq: tp.eq,
      lpFreq: tp.lpFreq,
      zType,
    });
    if (playedDur > 0) {
      return playedDur;
    }

    // Fallback vocal-tract synth (routed through 3D spatial bus if coordinates supplied!)
    let dest = this.master;
    if (x !== undefined) {
      dest = this._spatialWrap(x, y, z, 1.2, modeCfg.refDist, modeCfg.maxDist);
      if (!dest) return 0;
    }

    const p = Math.max(0.45, Math.min(1.65, pitch * tp.pBias)) * (0.90 + Math.random() * 0.20);
    const cfg = {
      idle:   { f0: 84,  endF: 0.70, dur: 1.75 + Math.random() * 1.05, atk: 0.16, f1: [440, 290], f2: [1020, 720], f3: 2250, breath: 0.52, rattle: 24, jitter: 14, gain: 0.78 },
      aggro:  { f0: 108, endF: 0.60, dur: 1.90 + Math.random() * 1.15, atk: 0.06, f1: [640, 340], f2: [1320, 820], f3: 2550, breath: 0.78, rattle: 31, jitter: 24, gain: 0.95 },
      attack: { f0: 122, endF: 0.58, dur: 0.78 + Math.random() * 0.38, atk: 0.03, f1: [720, 380], f2: [1480, 900], f3: 2700, breath: 0.92, rattle: 36, jitter: 26, gain: 0.92 },
      hurt:   { f0: 132, endF: 0.68, dur: 0.52 + Math.random() * 0.26, atk: 0.02, f1: [580, 330], f2: [1180, 780], f3: 2150, breath: 0.68, rattle: 28, jitter: 18, gain: 0.72 },
      death:  { f0: 96,  endF: 0.42, dur: 1.45 + Math.random() * 0.65, atk: 0.06, f1: [500, 220], f2: [1040, 560], f3: 1850, breath: 0.85, rattle: 19, jitter: 15, gain: 0.85 },
      scream: { f0: 210, endF: 0.64, dur: 2.10 + Math.random() * 0.90, atk: 0.05, f1: [820, 520], f2: [1850, 1150], f3: 3100, breath: 0.95, rattle: 42, jitter: 38, gain: 1.0 },
    }[mode] || { f0: 84, endF: 0.70, dur: 1.85, atk: 0.14, f1: [440, 290], f2: [1020, 720], f3: 2250, breath: 0.55, rattle: 24, jitter: 14, gain: 0.8 };

    const dur = cfg.dur;
    const f0 = cfg.f0 * p;
    const effVol = x !== undefined ? Math.max(0.45, vol) * this.volFor('creatures') : cVol;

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

    const lfo = this.ctx.createOscillator();
    lfo.type = 'triangle';
    lfo.frequency.setValueAtTime(cfg.rattle + Math.random() * 9, t);
    const lfoDepth = this.ctx.createGain();
    lfoDepth.gain.value = cfg.jitter * p;
    lfo.connect(lfoDepth);
    lfoDepth.connect(glot.frequency);
    lfoDepth.connect(fry.frequency);

    const breath = this.ctx.createBufferSource();
    breath.buffer = this.noise;
    breath.loop = true;
    const breathF = this.ctx.createBiquadFilter();
    breathF.type = 'bandpass';
    breathF.frequency.value = mode === 'scream' ? 1900 : 1050;
    breathF.Q.value = 0.9;
    const breathG = this.ctx.createGain();
    breathG.gain.value = cfg.breath;

    const throatBus = this.ctx.createGain();
    throatBus.gain.value = 1.0;
    const shaper = this.ctx.createWaveShaper();
    shaper.curve = this._raspCurve;

    glot.connect(throatBus);
    fry.connect(fryG); fryG.connect(throatBus);
    breath.connect(breathF); breathF.connect(breathG); breathG.connect(throatBus);
    throatBus.connect(shaper);

    const out = this.ctx.createGain();
    out.gain.setValueAtTime(0.0001, t);
    out.gain.linearRampToValueAtTime(effVol * cfg.gain, t + cfg.atk);
    out.gain.setValueAtTime(effVol * cfg.gain * 0.88, t + dur * 0.45);
    out.gain.exponentialRampToValueAtTime(0.0001, t + dur);

    const amOsc = this.ctx.createOscillator();
    amOsc.type = 'sine';
    amOsc.frequency.value = cfg.rattle * 0.72;
    const amDepth = this.ctx.createGain();
    amDepth.gain.value = effVol * cfg.gain * 0.24;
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

    out.connect(dest);
    glot.start(t); fry.start(t); lfo.start(t); amOsc.start(t);
    breath.start(t, Math.random() * 1.2);
    const stopAt = t + dur + 0.06;
    glot.stop(stopAt); fry.stop(stopAt); lfo.stop(stopAt); amOsc.stop(stopAt); breath.stop(stopAt);
    return dur;
  }

  groan(vol, pitch = 1, mode = 'idle', x, y, z, zType = 'walker') { return this._zombieVoice(vol, pitch, mode, x, y, z, zType); }
  zombieAttack(vol, pitch = 1, x, y, z, zType = 'walker') { return this._zombieVoice(vol, pitch, 'attack', x, y, z, zType); }
  zombieHurt(vol, pitch = 1, x, y, z, zType = 'walker') { return this._zombieVoice(vol, pitch, 'hurt', x, y, z, zType); }
  zombieDeath(vol, pitch = 1, x, y, z, zType = 'walker') { return this._zombieVoice(vol, pitch, 'death', x, y, z, zType); }
  scream(vol, x, y, z, zType = 'screamer') { return this._zombieVoice(Math.min(1.15, vol * 1.1), 1.1, 'scream', x, y, z, zType); }
  spit(x, y, z) {
    this._zombieVoice(0.55, 1.15, 'hurt', x, y, z, 'spitter');
    const prevM = this.master;
    if (x !== undefined) {
      const bus = this._spatialWrap(x, y, z, 0.35, 5.0, 42.0);
      if (!bus) return;
      this.master = bus;
    }
    this._noise(0.32, 1350, 'bandpass', 0.38, 2.2, 0.06, 'creatures');
    this.master = prevM;
  }

  // Strange, eerie, incomprehensible alien/goblin cave dialect for Green Cave Dwellers (NOT zombie groans!)
  _goblinSyllable(tStart, baseF, dur, vol, fmRate, fmDepth, nasalF) {
    if (!this.ctx) return;
    const car = this.ctx.createOscillator();
    car.type = 'triangle';
    const mod = this.ctx.createOscillator();
    mod.type = 'sine';
    const modG = this.ctx.createGain();
    mod.frequency.setValueAtTime(fmRate, tStart);
    modG.gain.setValueAtTime(fmDepth, tStart);
    mod.connect(modG);
    modG.connect(car.frequency);

    const endF = Math.max(180, baseF * (0.68 + Math.random() * 0.72));
    car.frequency.setValueAtTime(baseF, tStart);
    car.frequency.exponentialRampToValueAtTime(endF, tStart + dur);

    // Nasal alien formant resonator
    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(nasalF, tStart);
    bp.frequency.exponentialRampToValueAtTime(Math.max(400, nasalF * (0.7 + Math.random() * 0.6)), tStart + dur);
    bp.Q.value = 5.5;

    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, tStart);
    g.gain.linearRampToValueAtTime(vol, tStart + Math.min(0.018, dur * 0.25));
    g.gain.exponentialRampToValueAtTime(0.0001, tStart + dur);

    car.connect(bp); bp.connect(g); g.connect(this.master);
    car.start(tStart); mod.start(tStart);
    car.stop(tStart + dur + 0.03); mod.stop(tStart + dur + 0.03);
  }

  goblinChatter(vol = 0.5, alert = false, x, y, z) {
    const cVol = (x !== undefined ? 0.82 : vol) * this.volFor('creatures');
    if (!this.ctx || !this.enabled || cVol < 0.02) return;
    const now = this.t;
    if (now - this._lastGoblinT < 0.35) return;
    this._lastGoblinT = now;

    const prevM = this.master;
    if (x !== undefined) {
      const bus = this._spatialWrap(x, y, z, 0.7, 5.0, 42.0);
      if (!bus) return;
      this.master = bus;
    }

    // Rapid 3-5 syllable alien/goblin phrase ("krik-taka-zree-klo!") with tongue clicks
    const count = alert ? 4 + Math.floor(Math.random() * 2) : 3 + Math.floor(Math.random() * 2);
    let offset = 0;
    for (let i = 0; i < count; i++) {
      const dur = alert ? (0.065 + Math.random() * 0.055) : (0.08 + Math.random() * 0.08);
      const baseF = (alert ? 480 : 350) + Math.random() * 440;
      const nasalF = 1150 + Math.random() * 1400;
      const fmRate = 28 + Math.random() * 48;
      const fmDepth = 75 + Math.random() * 120;
      this._goblinSyllable(now + offset, baseF, dur, cVol * 0.72, fmRate, fmDepth, nasalF);
      // Occasional alien consonant click between syllables
      if (Math.random() < 0.55) {
        this._noise(0.028, 2400 + Math.random() * 1200, 'bandpass', cVol * 0.35, 4.5, offset, 'creatures');
      }
      offset += dur + (alert ? 0.025 : 0.045) + Math.random() * 0.035;
    }
    this.master = prevM;
  }

  goblinAttack(vol = 0.65, x, y, z) {
    const cVol = (x !== undefined ? 0.85 : vol) * this.volFor('creatures');
    if (!this.ctx || !this.enabled || cVol < 0.02) return;
    const prevM = this.master;
    if (x !== undefined) {
      const bus = this._spatialWrap(x, y, z, 0.4, 5.0, 40.0);
      if (!bus) return;
      this.master = bus;
    }
    const now = this.t;
    // Sharp fierce shrieking alien battle-cry ("SKRAAK-TIK!")
    this._goblinSyllable(now, 680 + Math.random() * 180, 0.14, cVol * 0.9, 64, 180, 1950);
    this._goblinSyllable(now + 0.11, 520 + Math.random() * 150, 0.16, cVol * 0.85, 52, 160, 1550);
    this._noise(0.11, 2900, 'bandpass', cVol * 0.4, 3.2, 0.02, 'creatures');
    this.master = prevM;
  }

  goblinHurt(vol = 0.55, x, y, z) {
    const cVol = (x !== undefined ? 0.80 : vol) * this.volFor('creatures');
    if (!this.ctx || !this.enabled || cVol < 0.02) return;
    const prevM = this.master;
    if (x !== undefined) {
      const bus = this._spatialWrap(x, y, z, 0.3, 5.0, 40.0);
      if (!bus) return;
      this.master = bus;
    }
    const now = this.t;
    this._goblinSyllable(now, 820 + Math.random() * 160, 0.13, cVol * 0.82, 46, 150, 2100);
    this._goblinSyllable(now + 0.09, 430, 0.11, cVol * 0.6, 30, 90, 1200);
    this.master = prevM;
  }

  goblinDeath(vol = 0.65, x, y, z) {
    const cVol = (x !== undefined ? 0.85 : vol) * this.volFor('creatures');
    if (!this.ctx || !this.enabled || cVol < 0.02) return;
    const prevM = this.master;
    if (x !== undefined) {
      const bus = this._spatialWrap(x, y, z, 0.7, 5.0, 42.0);
      if (!bus) return;
      this.master = bus;
    }
    const now = this.t;
    // Descending eerie warbling death gibberish fading out in cave echo
    this._goblinSyllable(now, 740, 0.18, cVol * 0.85, 42, 140, 1850);
    this._goblinSyllable(now + 0.17, 510, 0.22, cVol * 0.72, 28, 110, 1300);
    this._goblinSyllable(now + 0.36, 310, 0.34, cVol * 0.58, 18, 70, 820);
    this.master = prevM;
  }

  achievement() {
    this._tone(587.3, 0.12, 'triangle', 0.24, 0, 0, 'craft');
    this._tone(880.0, 0.16, 'triangle', 0.26, 0, 0.09, 'craft');
    this._tone(1174.7, 0.24, 'sine', 0.24, 0, 0.18, 'craft');
  }

  levelUp() {
    this._tone(523.3, 0.12, 'triangle', 0.28, 0, 0, 'craft');
    this._tone(659.3, 0.12, 'triangle', 0.28, 0, 0.09, 'craft');
    this._tone(784.0, 0.14, 'triangle', 0.30, 0, 0.18, 'craft');
    this._tone(1046.5, 0.32, 'sine', 0.32, 0, 0.27, 'craft');
  }

  doorOpen(isMetal = false, opening = true) {
    if (isMetal) {
      this._tone(opening ? 190 : 145, 0.16, 'sawtooth', 0.22, opening ? 240 : 110, 0, 'craft');
      this._noise(0.10, 1400, 'bandpass', 0.18, 4.0, 0.05, 'craft');
    } else {
      this._tone(opening ? 240 : 185, 0.15, 'triangle', 0.20, opening ? 310 : 140, 0, 'craft');
      this._noise(0.08, 700, 'bandpass', 0.14, 2.2, 0.03, 'craft');
    }
  }

  doorKnock(isMetal = false, vol = 1.0, x, y, z) {
    const prevM = this.master;
    if (x !== undefined) {
      const bus = this._spatialWrap(x, y, z, 0.35, 5.0, 42.0);
      if (!bus) return;
      this.master = bus;
    }
    const g = Math.max(0.15, Math.min(1.0, x !== undefined ? 0.95 : vol));
    if (isMetal) {
      // Heavy metallic bang + resonant iron clang (indestructible iron door!)
      this._tone(165, 0.22, 'triangle', 0.34 * g, 95, 0, 'creatures');
      this._tone(520, 0.26, 'square', 0.16 * g, 420, 0.01, 'creatures');
      this._noise(0.12, 2200, 'bandpass', 0.28 * g, 3.8, 0, 'creatures');
    } else {
      // Hollow heavy wooden thud
      this._tone(115, 0.14, 'sine', 0.32 * g, 52, 0, 'creatures');
      this._noise(0.09, 550, 'bandpass', 0.26 * g, 1.8, 0, 'creatures');
    }
    this.master = prevM;
  }

  doorBreak(x, y, z) {
    const prevM = this.master;
    if (x !== undefined) {
      const bus = this._spatialWrap(x, y, z, 0.45, 6.0, 50.0);
      if (!bus) return;
      this.master = bus;
    }
    this._noise(0.32, 650, 'bandpass', 0.44, 1.1, 0, 'creatures');
    this._tone(120, 0.26, 'sawtooth', 0.32, 38, 0, 'creatures');
    this._noise(0.22, 1300, 'highpass', 0.24, 1.0, 0.08, 'creatures');
    this.master = prevM;
  }

  fuelPump() {
    this._tone(140, 0.12, 'sine', 0.12, 165, 0, 'craft');
    this._noise(0.12, 950, 'bandpass', 0.10, 2.5, 0.02, 'craft');
  }

  // Real bone crunch & flesh tearing (تمزيق لحم و عضام.m4a) with 3D spatial audio & synth fallback!
  boneCrunch(vol = 0.85, x, y, z, maxDur = 1.55) {
    const g = Math.max(0.18, Math.min(1.15, vol));
    if (this._playSample('bone', {
      vol: g * 1.05,
      pitch: 0.94 + Math.random() * 0.12,
      cat: 'creatures',
      x, y, z,
      refDist: 5.0,
      maxDist: 38.0,
      minDur: 0.70,
      maxDur,
    })) {
      return;
    }
    const prevM = this.master;
    if (x !== undefined) {
      const bus = this._spatialWrap(x, y, z, 0.3, 5.0, 38.0);
      if (!bus) return;
      this.master = bus;
    }
    this._noise(0.16, 1350, 'bandpass', 0.42 * g, 2.2, 0, 'creatures');
    this._tone(145, 0.18, 'sawtooth', 0.30 * g, 42, 0, 'creatures');
    this._noise(0.11, 2400, 'highpass', 0.24 * g, 1.4, 0.03, 'creatures');
    this.master = prevM;
  }

  // Real sudden flesh rip (تمزيق لحم.m4a) with 3D spatial audio & synth fallback!
  fleshTear(vol = 0.90, x, y, z, maxDur = 1.05) {
    const g = Math.max(0.18, Math.min(1.15, vol));
    if (this._playSample('flesh', {
      vol: g * 1.05,
      pitch: 0.92 + Math.random() * 0.16,
      cat: 'creatures',
      x, y, z,
      refDist: 5.0,
      maxDist: 36.0,
      minDur: 0.45,
      maxDur,
    })) {
      return;
    }
    const prevM = this.master;
    if (x !== undefined) {
      const bus = this._spatialWrap(x, y, z, 0.35, 5.0, 36.0);
      if (!bus) return;
      this.master = bus;
    }
    this._noise(0.28, 720, 'bandpass', 0.44 * g, 1.6, 0, 'creatures');
    this._noise(0.20, 1850, 'bandpass', 0.28 * g, 2.4, 0.07, 'creatures');
    this._tone(110, 0.24, 'sawtooth', 0.26 * g, 48, 0.02, 'creatures');
    this.master = prevM;
  }

  // Real wet flesh & blood squelching / head-blood drinking / devouring (لحم و دم.m4a) in 3D surround!
  fleshBlood(vol = 0.88, x, y, z, maxDur = 1.50) {
    const g = Math.max(0.18, Math.min(1.15, vol));
    if (this._playSample('blood', {
      vol: g * 1.05,
      pitch: 0.93 + Math.random() * 0.14,
      cat: 'creatures',
      x, y, z,
      refDist: 4.5,
      maxDist: 34.0,
      minDur: 0.65,
      maxDur,
    })) {
      return;
    }
    const prevM = this.master;
    if (x !== undefined) {
      const bus = this._spatialWrap(x, y, z, 0.35, 4.5, 34.0);
      if (!bus) return;
      this.master = bus;
    }
    this._noise(0.24, 580, 'bandpass', 0.38 * g, 2.0, 0, 'creatures');
    this._noise(0.18, 1450, 'bandpass', 0.24 * g, 3.0, 0.06, 'creatures');
    this.master = prevM;
  }

  cowHit(vol = 0.8, x, y, z) {
    const prevM = this.master;
    if (x !== undefined) {
      const bus = this._spatialWrap(x, y, z, 0.5, 6.0, 44.0);
      if (!bus) return;
      this.master = bus;
    }
    const g = Math.max(0.15, Math.min(1.0, vol));
    // Deep bovine impact bellow + heavy body thud
    this._tone(138, 0.42, 'sawtooth', 0.30 * g, 92, 0.02, 'creatures');
    this._tone(210, 0.34, 'triangle', 0.18 * g, 128, 0.04, 'creatures');
    this._noise(0.18, 460, 'lowpass', 0.34 * g, 1.2, 0, 'creatures');
    this.master = prevM;
  }
}
