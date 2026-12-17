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
    this._lisX = 0; this._lisY = 0; this._lisZ = 0; this._lisYaw = 0;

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
  shot3D(kind, dist = 10) {
    if (dist > 135) return;
    const atten = Math.max(0.08, Math.min(0.95, 1.0 - (Math.max(0, dist - 5) / 135)));
    this.shot(kind, atten * atten * 0.95 + 0.08);
  }
  swing3D(dist = 4) {
    if (dist > 28) return;
    const g = Math.max(0.06, (1 - dist / 28) * 0.25);
    this._noise(0.18, 1200, 'bandpass', g, 0.8, 0, 'weapons');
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
  hit() { this._noise(0.12, 500, 'lowpass', 0.6, 1, 0, 'weapons'); this._tone(90, 0.1, 'sine', 0.4, -30, 0, 'weapons'); }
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
  setSpatial(enabled) {
    this.spatial = !!enabled;
  }
  setListener(x, y, z, yaw) {
    this._lisX = x || 0; this._lisY = y || 0; this._lisZ = z || 0; this._lisYaw = yaw || 0;
  }
  _spatialWrap(x, y, z, dur = 0.6) {
    if (!this.ctx || !this.master || !this.spatial || x === undefined) return this.master;
    const dx = x - this._lisX, dy = (y || 0) - this._lisY, dz = z - this._lisZ;
    const dist = Math.hypot(dx, dy, dz);
    const atten = Math.max(0.08, Math.min(1, 1 / (1 + dist * 0.045)));
    // Right vector for player facing (-sin(yaw), -cos(yaw)) is (cos(yaw), -sin(yaw))
    const rx = Math.cos(this._lisYaw), rz = -Math.sin(this._lisYaw);
    const panVal = dist > 0.2 ? Math.max(-0.92, Math.min(0.92, (dx * rx + dz * rz) / dist)) : 0;
    const g = this.ctx.createGain();
    g.gain.value = atten;
    if (typeof this.ctx.createStereoPanner === 'function') {
      const p = this.ctx.createStereoPanner();
      p.pan.value = panVal;
      g.connect(p);
      p.connect(this.master);
    } else {
      g.connect(this.master);
    }
    return g;
  }
  glassCrack(x, y, z) {
    const prevM = this.master;
    if (x !== undefined) this.master = this._spatialWrap(x, y, z, 0.25);
    this._noise(0.06, 6200, 'highpass', 0.26, 1.2, 0, 'weapons');
    this._tone(3100, 0.05, 'triangle', 0.14, -600, 0, 'weapons');
    this.master = prevM;
  }
  glassBreak(x, y, z) {
    const prevM = this.master;
    if (x !== undefined) this.master = this._spatialWrap(x, y, z, 0.45);
    this._noise(0.18, 5200, 'highpass', 0.45, 0.8, 0, 'weapons');
    this._tone(2400, 0.07, 'triangle', 0.22, -900, 0, 'weapons');
    this._tone(3400, 0.09, 'sine', 0.18, -1400, 0.04, 'weapons');
    this._tone(1850, 0.11, 'triangle', 0.16, -700, 0.08, 'weapons');
    this.master = prevM;
  }
  explosion(x, y, z) {
    const prevM = this.master;
    if (x !== undefined) this.master = this._spatialWrap(x, y, z, 0.8);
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

  // Realistic human-monster vocal tract synthesis for Zombies
  _zombieVoice(vol, pitch = 1, mode = 'idle') {
    const cVol = vol * this.volFor('creatures');
    if (!this.ctx || !this.enabled || cVol < 0.02) return;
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
    out.gain.linearRampToValueAtTime(cVol * cfg.gain, t + cfg.atk);
    out.gain.setValueAtTime(cVol * cfg.gain * 0.88, t + dur * 0.45);
    out.gain.exponentialRampToValueAtTime(0.0001, t + dur);

    const amOsc = this.ctx.createOscillator();
    amOsc.type = 'sine';
    amOsc.frequency.value = cfg.rattle * 0.72;
    const amDepth = this.ctx.createGain();
    amDepth.gain.value = cVol * cfg.gain * 0.24;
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
    this._noise(0.32, 1350, 'bandpass', 0.38, 2.2, 0.06, 'creatures');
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

  goblinChatter(vol = 0.5, alert = false) {
    const cVol = vol * this.volFor('creatures');
    if (!this.ctx || !this.enabled || cVol < 0.02) return;
    const now = this.t;
    if (now - this._lastGoblinT < 0.35) return;
    this._lastGoblinT = now;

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
  }

  goblinAttack(vol = 0.65) {
    const cVol = vol * this.volFor('creatures');
    if (!this.ctx || !this.enabled || cVol < 0.02) return;
    const now = this.t;
    // Sharp fierce shrieking alien battle-cry ("SKRAAK-TIK!")
    this._goblinSyllable(now, 680 + Math.random() * 180, 0.14, cVol * 0.9, 64, 180, 1950);
    this._goblinSyllable(now + 0.11, 520 + Math.random() * 150, 0.16, cVol * 0.85, 52, 160, 1550);
    this._noise(0.11, 2900, 'bandpass', cVol * 0.4, 3.2, 0.02, 'creatures');
  }

  goblinHurt(vol = 0.55) {
    const cVol = vol * this.volFor('creatures');
    if (!this.ctx || !this.enabled || cVol < 0.02) return;
    const now = this.t;
    this._goblinSyllable(now, 820 + Math.random() * 160, 0.13, cVol * 0.82, 46, 150, 2100);
    this._goblinSyllable(now + 0.09, 430, 0.11, cVol * 0.6, 30, 90, 1200);
  }

  goblinDeath(vol = 0.65) {
    const cVol = vol * this.volFor('creatures');
    if (!this.ctx || !this.enabled || cVol < 0.02) return;
    const now = this.t;
    // Descending eerie warbling death gibberish fading out in cave echo
    this._goblinSyllable(now, 740, 0.18, cVol * 0.85, 42, 140, 1850);
    this._goblinSyllable(now + 0.17, 510, 0.22, cVol * 0.72, 28, 110, 1300);
    this._goblinSyllable(now + 0.36, 310, 0.34, cVol * 0.58, 18, 70, 820);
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

  doorKnock(isMetal = false, vol = 1.0) {
    const g = Math.max(0.15, Math.min(1.0, vol));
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
  }

  doorBreak() {
    this._noise(0.32, 650, 'bandpass', 0.44, 1.1, 0, 'creatures');
    this._tone(120, 0.26, 'sawtooth', 0.32, 38, 0, 'creatures');
    this._noise(0.22, 1300, 'highpass', 0.24, 1.0, 0.08, 'creatures');
  }

  fuelPump() {
    this._tone(140, 0.12, 'sine', 0.12, 165, 0, 'craft');
    this._noise(0.12, 950, 'bandpass', 0.10, 2.5, 0.02, 'craft');
  }

  boneCrunch(vol = 0.8) {
    const g = Math.max(0.15, Math.min(1.0, vol));
    this._noise(0.16, 1350, 'bandpass', 0.42 * g, 2.2, 0, 'creatures');
    this._tone(145, 0.18, 'sawtooth', 0.30 * g, 42, 0, 'creatures');
    this._noise(0.11, 2400, 'highpass', 0.24 * g, 1.4, 0.03, 'creatures');
  }

  fleshTear(vol = 0.85) {
    const g = Math.max(0.15, Math.min(1.0, vol));
    this._noise(0.28, 720, 'bandpass', 0.44 * g, 1.6, 0, 'creatures');
    this._noise(0.20, 1850, 'bandpass', 0.28 * g, 2.4, 0.07, 'creatures');
    this._tone(110, 0.24, 'sawtooth', 0.26 * g, 48, 0.02, 'creatures');
  }

  cowHit(vol = 0.8) {
    const g = Math.max(0.15, Math.min(1.0, vol));
    // Deep bovine impact bellow + heavy body thud
    this._tone(138, 0.42, 'sawtooth', 0.30 * g, 92, 0.02, 'creatures');
    this._tone(210, 0.34, 'triangle', 0.18 * g, 128, 0.04, 'creatures');
    this._noise(0.18, 460, 'lowpass', 0.34 * g, 1.2, 0, 'creatures');
  }
}
