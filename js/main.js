import * as THREE from 'three';
import { ColliderGrid, nextFrame } from './utils.js';
import { Terrain, WATER, LIMIT } from './terrain.js';
import { Sky, SHADOW_LEVELS, normalizeShadowLevel } from './sky.js';
import { Grass } from './grass.js';
import { Props } from './props.js';
import { WorldEvents } from './worldEvents.js';
import { Structures } from './structures.js';
import { Animals } from './animals.js';
import { Vehicles } from './vehicles.js';
import { Zombies } from './zombies.js';
import { Particles } from './particles.js';
import { Weapons } from './weapons.js';
import { Player } from './player.js';
import { Inventory } from './items.js';
import { Audio, DEFAULT_AUDIO } from './audio.js';
import { Updater } from './updater.js';
import { Caves } from './caves.js';
import { LobbyStage, loadProfile, saveProfile, getOutfit } from './lobby.js';
import { applyLanguage } from './i18n.js';
import { LightPool, GraphicsEngine } from './engine.js';
import { InputManager, DEFAULT_KEYBINDS, DEFAULT_PADBINDS } from './input.js';
import { CoopManager } from './coop.js';
import { MultiplayerManager } from './multiplayer.js';
import { AchievementManager } from './achievements.js';
import { AccountManager } from './account.js';
import { RankingsManager } from './rankings.js';
import { preloadAllWeaponGLBs } from './glb.js';
import { initWebPWA } from './pwa.js';
import { UI } from './ui.js';

export const QUALITY = {
  low:    { dpr: 0.85, shadowSize: 1024, shadowRange: 30, grassR: 2, grassN: 150, grassScale: 0.65, maxZombies: 18 },
  medium: { dpr: 1.15, shadowSize: 1536, shadowRange: 40, grassR: 2, grassN: 240, grassScale: 0.90, maxZombies: 24 },
  high:   { dpr: 1.32, shadowSize: 2048, shadowRange: 42, grassR: 3, grassN: 360, grassScale: 1.0,  maxZombies: 30 },
  ultra:  { dpr: 1.65, shadowSize: 2048, shadowRange: 34, grassR: 3, grassN: 520, grassScale: 1.0,  maxZombies: 38 },
};

const VIEW_MAP = { 50: 175, 75: 265, 100: 375 };
const WORLDS_KEY = 'zs_worlds_v2';
const LEGACY_SAVE_KEY = 'zs_save_v1';
const isTouchDevice = () => ('ontouchstart' in window) || navigator.maxTouchPoints > 0 || window.innerWidth < 960;

class Game {
  constructor() {
    this.started = false;
    this._loopGen = 0;
    this.activeWorld = null;
    this.profile = loadProfile();
    this.settings = this._loadSettings();
    this.quality = this._resolvedQuality();
    this.viewDist = VIEW_MAP[this.settings.viewDist] || 265;
    this._migrateLegacySave();
    // Preload all 6 real 3D GLB weapons in background!
    preloadAllWeaponGLBs();
    // Initialize Web / iPhone Safari / PC PWA loader, auto-updater & install prompt (no-op inside native Android APK)
    initWebPWA();

    this.renderer = new THREE.WebGLRenderer({
      antialias: this.settings.graphicsEngine !== 'ultra_smooth',
      powerPreference: 'high-performance',
    });
    if (this.renderer.domElement && this.renderer.domElement.style) {
      this.renderer.domElement.style.imageRendering = 'auto';
    }
    this.quality = this._resolvedQuality();
    this.renderer.setPixelRatio(this.quality.dpr);
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = this.settings.hdr ? 1.5 : 1.0;
    this.renderer.shadowMap.enabled = !!this.quality.shadows;
    this.renderer.shadowMap.type = this.settings.graphicsEngine === 'ultra_smooth' ? THREE.BasicShadowMap : (this.quality.shadowType || THREE.PCFSoftShadowMap);
    document.body.prepend(this.renderer.domElement);

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(this.settings.fov || 72, window.innerWidth / window.innerHeight, 0.08, 1200);
    this.scene.add(this.camera);

    this.lightPool = new LightPool(this.scene);
    this.engine = new GraphicsEngine(this);
    this.engine.apply(this.settings.graphicsEngine, this.settings.ramSaver);

    this.grid = new ColliderGrid(8);
    this.inv = new Inventory();
    this.audio = new Audio();
    this.audio.applyVolumes(this.settings.audio);
    this.updater = new Updater(this);
    this.input = new InputManager(this);
    this.coop = new CoopManager(this);
    this.ach = new AchievementManager(this);
    this.rankings = new RankingsManager(this);
    this.account = new AccountManager(this);
    this.mp = new MultiplayerManager(this);
    this.lobby = new LobbyStage(this);
    this.ui = new UI(this);

    applyLanguage(this.settings.lang || 'ar');

    window.addEventListener('resize', () => {
      this.camera.aspect = window.innerWidth / window.innerHeight;
      this.camera.updateProjectionMatrix();
      this.quality = this._resolvedQuality();
      this.renderer.setPixelRatio(this.quality.dpr);
      this.renderer.setSize(window.innerWidth, window.innerHeight);
      if (this.lobby) this.lobby.resize(window.innerWidth, window.innerHeight);
    });

    this._syncNativeRefreshRate();
    this.ui.hideLoading();
    this.ui.showMenu();
    this._startLobby();
    if (this.account.isFirstRun() && this.ui.startFirstRunOnboarding) {
      this.ui.startFirstRunOnboarding();
    }
    if (this.settings.updateNotify !== false) this.updater.requestNotificationPermission();
    this.updater.check(true);
    // Connect immediately to the live real-players Rankings server on startup!
    this.rankings.syncWithServer(true);
    if (this.account && typeof this.account.pullLatestIfLinked === 'function') {
      this.account.pullLatestIfLinked();
    }
    if (this.ui.syncMultiplayerUI) this.ui.syncMultiplayerUI();
    // Automatic world save whenever app backgrounds or closes (no manual save button needed!)
    window.addEventListener('pagehide', () => this.save());
    document.addEventListener('visibilitychange', () => { if (document.hidden) this.save(); });
  }

  saveProfile(skipCloud = false) {
    saveProfile(this.profile);
    if (this.lobby) {
      this.lobby.applyOutfit(this.profile.outfit);
      if (this.lobby.applyWeapon) this.lobby.applyWeapon(this.profile.lobbyWeapon || 'm4');
    }
    if (this.player) {
      this.player.applyOutfit(this.profile.outfit);
      if (this.engine && this.engine.isUltraSmooth && this.player.bodyRoot) this.engine.applyToObject(this.player.bodyRoot);
    }
    if (this.weapons && this.weapons.applyOutfit) {
      this.weapons.applyOutfit(getOutfit(this.profile.outfit));
    }
    if (this.vehicles) {
      this.vehicles.applyOutfit(this.profile.outfit);
      if (this.engine && this.engine.isUltraSmooth) {
        for (const v of this.vehicles.list) this.engine.applyToObject(v.root);
      }
    }
    if (this.ui && this.ui.renderSquadKillBar) this.ui.renderSquadKillBar();
    if (!skipCloud && this.account) this.account.scheduleSync();
    if (this.rankings) this.rankings.pushToServer(true);
    if (this.mp) this.mp.broadcastOutfitChange(this.profile.outfit);
  }

  _startLobby() {
    this.lobby.active = true;
    this.audio.setLobbyMusicActive(true);
    this._lobbyLast = performance.now();
    const tick = (now) => {
      if (this.started || !this.lobby.active) return;
      requestAnimationFrame(tick);
      const dt = Math.min(((now || performance.now()) - this._lobbyLast) / 1000, 0.05);
      this._lobbyLast = now || performance.now();
      if (this.input) this.input.update(dt);
      if (this.rankings) this.rankings.tick(dt);
      if (this.mp) this.mp.update(dt);
      this.lobby.render(dt);
    };
    requestAnimationFrame(tick);
  }

  // ----- Minecraft-style Multi-World Storage -----
  _migrateLegacySave() {
    try {
      const legacy = localStorage.getItem(LEGACY_SAVE_KEY);
      if (!legacy) return;
      const worlds = this.listWorlds();
      const parsed = JSON.parse(legacy);
      const id = 'w_legacy';
      if (!worlds.some(w => w.id === id)) {
        worlds.unshift({
          id,
          name: 'عالمي السابق',
          seed: parsed.seed || 123456,
          day: (parsed.sky && parsed.sky.day) || 1,
          kills: parsed.kills || 0,
          updatedAt: Date.now(),
        });
        localStorage.setItem(WORLDS_KEY, JSON.stringify(worlds));
        localStorage.setItem(`zs_world_${id}`, legacy);
      }
      localStorage.removeItem(LEGACY_SAVE_KEY);
    } catch {}
  }

  listWorlds() {
    try {
      const arr = JSON.parse(localStorage.getItem(WORLDS_KEY) || '[]');
      return Array.isArray(arr) ? arr.sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0)) : [];
    } catch {
      return [];
    }
  }

  _saveWorldsIndex(list) {
    try { localStorage.setItem(WORLDS_KEY, JSON.stringify(list)); } catch {}
  }

  async createWorld(name, customSeed, keepInventory = true) {
    const cleanName = (name || '').trim() || `عالم ${this.listWorlds().length + 1}`;
    let seed = parseInt(customSeed, 10);
    if (!Number.isFinite(seed) || seed <= 0) seed = Math.floor(Math.random() * 900000 + 100000);
    const id = `w_${Date.now()}`;
    const keepInv = keepInventory !== false;
    const meta = { id, name: cleanName, seed, keepInventory: keepInv, day: 1, kills: 0, updatedAt: Date.now() };
    const list = this.listWorlds();
    list.unshift(meta);
    this._saveWorldsIndex(list);
    this.activeWorld = meta;
    if (this.ach) this.ach.inc('worldsCreated', 1);
    await this._boot(null, seed);
    this.save(); // Auto-save immediately like Minecraft!
  }

  async loadWorld(id) {
    const list = this.listWorlds();
    const meta = list.find(w => w.id === id);
    if (!meta) return;
    let save = null;
    try { save = JSON.parse(localStorage.getItem(`zs_world_${id}`)); } catch {}
    if (meta.keepInventory === undefined) {
      meta.keepInventory = save && save.keepInventory !== undefined ? !!save.keepInventory : true;
    }
    this.activeWorld = meta;
    await this._boot(save, meta.seed);
  }

  deleteWorld(id) {
    const list = this.listWorlds().filter(w => w.id !== id);
    this._saveWorldsIndex(list);
    try { localStorage.removeItem(`zs_world_${id}`); } catch {}
    if (this.account && typeof this.account.scheduleSync === 'function') this.account.scheduleSync();
  }

  _loadSettings() {
    const lowMemDefault = (typeof navigator !== 'undefined' && navigator.deviceMemory && navigator.deviceMemory <= 4) ? true : false;
    const def = {
      quality: isTouchDevice() ? 'medium' : 'high',
      resolution: 1080,           // 480 | 720 | 1080 | 1440 | 2160 (4K)
      graphicsEngine: 'standard', // 'standard' | 'ultra_smooth' (Experimental BETA)
      ramSaver: lowMemDefault,    // RAM Pressure Relief (تخفيف الضغط على الذاكرة العشوائية)
      viewDist: 75,
      shadows: 'medium', // 'off' | 'low' | 'medium' | 'high' | 'ultra'
      hdr: false,        // High Dynamic Range (HDR) vivid tone & contrast boost
      fpsLimit: 0, // 0 = MAX (30, 45, 60, 120, 144, 165, 0)
      sens: 0.0024,
      fov: 72,
      vehCam: 7.8,
      touch: isTouchDevice(),
      updateNotify: true,
      lang: 'ar',
      audio: { ...DEFAULT_AUDIO },
      keybinds: { ...DEFAULT_KEYBINDS },
      padbinds: { ...DEFAULT_PADBINDS },
      padSens: 1.0,
      padDeadzone: 0.15,
      padStyle: 'auto', // 'auto' | 'xbox' | 'ps'
      layoutFoot: {},
      layoutDrive: {},
    };
    try {
      const s = JSON.parse(localStorage.getItem('zs_settings') || '{}');
      return {
        ...def,
        ...s,
        resolution: [480, 720, 1080, 1440, 2160].includes(Number(s.resolution)) ? Number(s.resolution) : def.resolution,
        graphicsEngine: s.graphicsEngine === 'ultra_smooth' ? 'ultra_smooth' : 'standard',
        ramSaver: s.ramSaver !== undefined ? !!s.ramSaver : def.ramSaver,
        viewDist: [50, 75, 100].includes(Number(s.viewDist)) ? Number(s.viewDist) : def.viewDist,
        fpsLimit: [0, 30, 45, 60, 120, 144, 165].includes(Number(s.fpsLimit)) ? Number(s.fpsLimit) : def.fpsLimit,
        shadows: s.shadows !== undefined ? normalizeShadowLevel(s.shadows) : def.shadows,
        hdr: s.hdr !== undefined ? !!s.hdr : def.hdr,
        updateNotify: s.updateNotify !== undefined ? !!s.updateNotify : def.updateNotify,
        lang: s.lang || 'ar',
        audio: { ...DEFAULT_AUDIO, ...(s.audio || {}) },
        keybinds: { ...DEFAULT_KEYBINDS, ...(s.keybinds || {}) },
        padbinds: { ...DEFAULT_PADBINDS, ...(s.padbinds || {}) },
        padSens: Number.isFinite(Number(s.padSens)) ? Number(s.padSens) : def.padSens,
        padDeadzone: Number.isFinite(Number(s.padDeadzone)) ? Number(s.padDeadzone) : def.padDeadzone,
        padStyle: ['auto', 'xbox', 'ps'].includes(s.padStyle) ? s.padStyle : 'auto',
        layoutFoot: s.layoutFoot || {},
        layoutDrive: s.layoutDrive || {},
      };
    } catch {
      return def;
    }
  }

  saveSettings() {
    try { localStorage.setItem('zs_settings', JSON.stringify(this.settings)); } catch {}
    if (this.account && typeof this.account.scheduleSync === 'function') this.account.scheduleSync();
  }

  _computeResolutionDpr(resH) {
    const targetH = [480, 720, 1080, 1440, 2160].includes(Number(resH)) ? Number(resH) : 1080;
    const winW = (typeof window !== 'undefined' && window.innerWidth) || 1280;
    const winH = (typeof window !== 'undefined' && window.innerHeight) || 720;
    const shortSide = Math.max(240, Math.min(winW, winH));
    const longSide = Math.max(shortSide, Math.max(winW, winH));
    // Safe WebGL renderbuffer / texture limit clamp so 1440p & 4K NEVER crash mobile GPUs or glitch!
    const glCap = (this.renderer && this.renderer.capabilities && this.renderer.capabilities.maxTextureSize)
      ? Math.min(this.renderer.capabilities.maxTextureSize, 4096)
      : 4096;
    const maxSafeDpr = Math.min(3.5, Math.max(1.0, (glCap * 0.96) / longSide));
    const desiredDpr = targetH / shortSide;
    const minFloor = targetH <= 480 ? 0.72 : targetH <= 720 ? 0.95 : 1.0;
    const dpr = Math.max(minFloor, Math.min(maxSafeDpr, desiredDpr));
    return { dpr, maxSafeDpr, targetH, renderW: Math.round(winW * dpr), renderH: Math.round(winH * dpr) };
  }

  _applyTextureSharpness(targetH) {
    if (!this.renderer || !this.renderer.capabilities) return;
    const hwMax = typeof this.renderer.capabilities.getMaxAnisotropy === 'function'
      ? this.renderer.capabilities.getMaxAnisotropy()
      : 4;
    const desired = Math.min(hwMax || 4, targetH >= 1440 ? 16 : targetH >= 1080 ? 8 : targetH >= 720 ? 4 : 2);
    const applyOnScene = (sc) => {
      if (!sc || typeof sc.traverse !== 'function') return;
      sc.traverse((n) => {
        if (!n.isMesh || !n.material) return;
        const mats = Array.isArray(n.material) ? n.material : [n.material];
        for (let i = 0; i < mats.length; i++) {
          const m = mats[i];
          if (!m) continue;
          const maps = [m.map, m.normalMap, m.roughnessMap, m.bumpMap];
          for (let j = 0; j < maps.length; j++) {
            const tx = maps[j];
            if (!tx) continue;
            tx.magFilter = THREE.LinearFilter;
            tx.minFilter = THREE.LinearMipmapLinearFilter;
            if (tx.anisotropy !== desired) {
              tx.anisotropy = desired;
              tx.needsUpdate = true;
            }
          }
        }
      });
    };
    applyOnScene(this.scene);
    if (this.lobby && this.lobby.scene) applyOnScene(this.lobby.scene);
  }

  _resolvedQuality() {
    const base = QUALITY[this.settings.quality] || QUALITY.medium;
    const vd = VIEW_MAP[this.settings.viewDist] || 265;
    const shKey = normalizeShadowLevel(this.settings.shadows);
    const shPreset = SHADOW_LEVELS[shKey] || SHADOW_LEVELS.medium;
    let gR = this.settings.viewDist <= 50 ? Math.min(base.grassR, 2) : base.grassR;
    let gScale = base.grassScale;
    let shadowSize = shPreset.size;
    let shadowRange = shPreset.range;
    let shadowType = shPreset.type;
    let maxZombies = base.maxZombies;
    const resInfo = this._computeResolutionDpr(this.settings.resolution);
    const dpr = resInfo.dpr;
    if (this.settings.graphicsEngine === 'ultra_smooth') {
      gR = Math.min(gR, 2);
      shadowSize = Math.min(shadowSize, 1024);
      shadowType = THREE.BasicShadowMap;
    }
    if (this.settings.ramSaver) {
      gR = Math.min(gR, 1);
      gScale = Math.min(gScale, 0.65);
      // Keep crisp 1024+ PCFSoft shadows even under RAM Saver (never crush shadows to blocky 512px squares!)
      shadowSize = Math.min(shadowSize, 1024);
      maxZombies = Math.min(maxZombies, 14);
    }
    return {
      ...base,
      dpr,
      maxSafeDpr: resInfo.maxSafeDpr,
      resolution: resInfo.targetH,
      renderW: resInfo.renderW,
      renderH: resInfo.renderH,
      shadowLevel: shKey,
      shadowSize,
      shadowRange,
      shadowType,
      shadows: shPreset.enabled,
      hdr: !!this.settings.hdr,
      maxZombies,
      grassScale: gScale,
      viewDist: vd,
      grassR: gR,
    };
  }

  _syncNativeRefreshRate() {
    if (window.AndroidBridge && typeof window.AndroidBridge.setTargetFps === 'function') {
      try { window.AndroidBridge.setTargetFps(Number(this.settings.fpsLimit) || 0); } catch {}
    }
  }

  applySettings() {
    this.saveSettings();
    this._syncNativeRefreshRate();
    this.quality = this._resolvedQuality();
    this.viewDist = this.quality.viewDist;

    this.renderer.setPixelRatio(this.quality.dpr);
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this._applyTextureSharpness(this.quality.resolution);
    const prevShEn = this.renderer.shadowMap.enabled;
    const prevShType = this.renderer.shadowMap.type;
    const nextShType = this.quality.shadowType || THREE.PCFSoftShadowMap;
    this.renderer.shadowMap.enabled = !!this.quality.shadows;
    this.renderer.shadowMap.type = nextShType;
    this.renderer.shadowMap.needsUpdate = true;
    this.renderer.toneMappingExposure = this.settings.hdr ? 1.5 : 1.0;

    // Recompile scene material shadow programs immediately if shadow toggle/filter changed mid-game!
    if ((prevShEn !== this.renderer.shadowMap.enabled || prevShType !== nextShType) && this.scene) {
      this.scene.traverse((n) => {
        if (!n.isMesh || !n.material) return;
        if (Array.isArray(n.material)) n.material.forEach((m) => { if (m) m.needsUpdate = true; });
        else n.material.needsUpdate = true;
      });
    }

    if (this.audio) this.audio.applyVolumes(this.settings.audio);
    applyLanguage(this.settings.lang || 'ar');
    if (this.lobby && typeof this.lobby.refreshLanguage === 'function') this.lobby.refreshLanguage();

    if (!this.weapons || !this.weapons.scoped) {
      this.camera.fov = this.settings.fov || 72;
      this.camera.updateProjectionMatrix();
    }
    if (this.sky) {
      this.sky.applyGraphics(this.quality.shadowLevel, this.quality.shadowSize, this.quality.shadowRange, this.viewDist, this.settings.hdr);
    }
    if (this.props && this.props.applyShadows) this.props.applyShadows(this.quality.shadows);
    if (this.lobby && this.lobby.applyGraphics) {
      this.lobby.applyGraphics(this.settings.quality, this.quality.shadowLevel, this.settings.hdr);
    }
    if (this.grass) this.grass.applyGraphics(this.quality.grassR, this.quality.grassScale);
    if (this.zombies) this.zombies.maxCount = this.quality.maxZombies;
    if (this.engine) this.engine.apply(this.settings.graphicsEngine, this.settings.ramSaver);
    if (this.ui) {
      this.ui.applyTouchVisibility();
      this.ui.applyTouchLayouts();
    }
  }

  exitGame() {
    this.save();
    if (window.AndroidBridge && typeof window.AndroidBridge.exitApp === 'function') {
      window.AndroidBridge.exitApp();
      return;
    }
    window.close();
    this.ui.toast('يمكنك إغلاق نافذة المتصفح للخروج من اللعبة');
  }

  // Seamless Join into Friend's World (triggered on clicking ✅ قبول on top-right Invite Banner!)
  async joinCoopWorld(inv) {
    if (!inv) return;
    if (this.started && this.activeWorld) this.save();
    const seed = Number(inv.worldSeed) || 123456;
    const worldName = inv.worldName || `عالم ${inv.fromName || 'صديق'}`;
    const meta = {
      id: `coop_${inv.roomCode || Date.now()}`,
      name: worldName,
      seed,
      keepInventory: true,
      day: Number(inv.worldDay) || 1,
      kills: 0,
      coopRoom: inv.roomCode || '',
      hostName: inv.fromName || '',
      updatedAt: Date.now(),
    };
    this.activeWorld = meta;
    // Load any mirrored local save for this shared co-op world if we played in it before
    const mirror = this.coop ? this.coop.loadMirroredWorld(meta.id) : null;
    await this._boot(mirror, seed, {
      loadingBanner: `🌐 جاري الانضمام إلى عالم «${inv.fromName || 'صديقك'}» (${worldName})...`,
      spawnNear: inv.hostPos || null,
      worldDay: Number(inv.worldDay) || 0,
      worldTime: inv.worldTime !== undefined ? Number(inv.worldTime) : null,
    });
    if (this.ui) this.ui.toast(`🎮 دخلت عالم «${inv.fromName || 'صديقك'}» بنجاح — العبا معاً الآن!`);
  }

  async _boot(save, forcedSeed, coopOpts = null) {
    try {
      // Cancel any previous gameplay RAF loop & clear old world scene cleanly (supports Lobby -> World AND World -> Friend's World!)
      this._loopGen++;
      const myGen = this._loopGen;
      if (this.started) {
        this.started = false;
        while (this.scene.children.length > 0) this.scene.remove(this.scene.children[0]);
        this.scene.add(this.camera);
        this.grid = new ColliderGrid(8);
        this.inv = new Inventory();
        this.lightPool = new LightPool(this.scene);
      }

      // Strictly stop Lobby 3D stage AND Lobby background music the moment gameplay starts!
      if (this.lobby) this.lobby.active = false;
      this.audio.enterGameplay();
      try { this.audio.init(); } catch {}
      this.audio.applyVolumes(this.settings.audio);

      this.quality = this._resolvedQuality();
      this.viewDist = this.quality.viewDist;
      this.renderer.setPixelRatio(this.quality.dpr);
      this.renderer.setSize(window.innerWidth, window.innerHeight);
      this.renderer.shadowMap.enabled = !!this.quality.shadows;
      this.renderer.shadowMap.type = this.quality.shadowType || THREE.PCFShadowMap;
      this.renderer.toneMappingExposure = this.settings.hdr ? 1.5 : 1.0;
      this.camera.fov = this.settings.fov || 72;
      this.camera.updateProjectionMatrix();

      document.getElementById('loading').classList.remove('hidden');
      this.ui.hideMenu();
      this.ui.setLoading(0.1, (coopOpts && coopOpts.loadingBanner) || 'جاري توليد الغابة والمنطقة الثلجية والصحراء...');
      await nextFrame();

      this.seed = (save && save.seed) || forcedSeed || Math.floor(Math.random() * 900000 + 100000);
      // Immediately pull joined Co-Op teammates from Lobby into Host's world as soon as Host starts loading!
      if (!coopOpts && this.mp && this.mp.isHost && this.mp.roomCode && this.mp.remotePlayers && this.mp.remotePlayers.size > 0) {
        this.mp.notifySquadWorldStart();
      }
      this.terrain = new Terrain(this.seed);
      this.terrain.build(this.scene);

      // Find safe dry spawn near main road A (or right next to friend if joining a co-op world!)
      this.spawnPoint = { x: 0, z: this.terrain.fA(0) + 10 };
      for (let x = 0; x < 300; x += 12) {
        const z = this.terrain.fA(x) + 10;
        if (this.terrain.getHeight(x, z) > WATER + 2) { this.spawnPoint = { x, z }; break; }
      }
      if (coopOpts && coopOpts.spawnNear && Number.isFinite(coopOpts.spawnNear.x) && Number.isFinite(coopOpts.spawnNear.z)) {
        this.spawnPoint = { x: coopOpts.spawnNear.x + 2.2, z: coopOpts.spawnNear.z + 2.2 };
      }

      this.ui.setLoading(0.28, 'جاري بناء السماء والشمس والقمر...');
      await nextFrame();
      this.sky = new Sky(this.scene, this.quality);
      if (save && save.sky) {
        this.sky.time = save.sky.time;
        this.sky.day = save.sky.day;
      }
      if (coopOpts && coopOpts.worldDay) this.sky.day = coopOpts.worldDay;
      if (coopOpts && coopOpts.worldTime !== null && Number.isFinite(coopOpts.worldTime)) this.sky.time = coopOpts.worldTime;

      this.ui.setLoading(0.46, 'جاري بناء المباني الضخمة والصناديق الخضراء والحمراء...');
      await nextFrame();
      this.events = new WorldEvents(this);
      this.props = new Props(this);
      this.props.build(this.seed, save && save.props);
      this.events.spawnTraderCamp();

      this.ui.setLoading(0.60, 'جاري حفر الكهوف المظلمة وتجهيز عفاريت الكهوف...');
      await nextFrame();
      this.caves = new Caves(this);
      this.caves.build(this.seed);

      this.ui.setLoading(0.74, 'جاري زراعة الحشيش وتجهيز المركبات الفيزيائية...');
      await nextFrame();
      this.grass = new Grass(this.scene, this.terrain, this.sky, this.quality);
      this.particles = new Particles(this);
      this.structures = new Structures(this);
      this.structures.load(save && save.structures);
      this.vehicles = new Vehicles(this);
      this.vehicles.build(this.seed, save && save.vehicles);
      this.vehicles.applyOutfit(this.profile.outfit);

      this.ui.setLoading(0.88, 'جاري تجهيز فرق الزومبي والأسلحة ونظام البناء...');
      await nextFrame();
      this.zombies = new Zombies(this);
      this.animals = new Animals(this);
      this.animals.build(this.seed);
      if (save && save.kills) this.zombies.kills = save.kills;
      this.mapData = {
        waypoint: (save && save.mapData && save.mapData.waypoint && Number.isFinite(save.mapData.waypoint.x)) ? save.mapData.waypoint : null,
        places: (save && save.mapData && Array.isArray(save.mapData.places)) ? save.mapData.places : [],
      };
      this.player = new Player(this);
      this.weapons = new Weapons(this);
      this.weapons.applyOutfit(getOutfit(this.profile.outfit));

      if (save && save.player) {
        this.inv.load(save.inv || {});
        this.player.load(save.player);
        this.weapons.equip(this.inv.hotbar()[0] || 'hands');
      } else {
        // Pure survival start: ONLY the Axe (with durability!) + bare hands
        this.inv.add('axe', 1);
        this.weapons.equip('axe');
        // Calm daytime start: 1 small patrol at safe distance (~72m)
        for (let k = 0; k < 16; k++) {
          const a = (k / 8) * Math.PI * 2 + 0.5;
          if (this.zombies.spawnSquad(this.spawnPoint.x + Math.cos(a) * 72, this.spawnPoint.z + Math.sin(a) * 72, 1, true) > 0) {
            break;
          }
        }
      }

      // Place rare sleeping zombies inside buildings & towers (Host/Solo only; Co-Op Guest receives Host's exact synced zombies!)
      if (this.mp && typeof this.mp.isCoopGuest === 'function' && this.mp.isCoopGuest()) {
        this.zombies.clearForGuestSync();
      } else {
        this.zombies.spawnBuildingSleepers();
      }

      this.ui.setLoading(0.95, 'جاري تهيئة المحرك الرسومي ومنع التقطيع وتفريغ ذاكرة اللوبي...');
      await nextFrame();
      this.started = true;
      if (this.engine) {
        this.engine.apply(this.settings.graphicsEngine, this.settings.ramSaver);
      }
      if (this.lightPool) this.lightPool.update(this);
      if (this.engine) {
        this.engine.prewarm();
        this.engine.trimMemory(true); // Disposes Lobby 3D GPU resources immediately!
      }
      if (this.mp) this.mp.onEnterWorld();

      this.inv.onChange(() => this.ui.updateHotbar());
      this.ui.updateHotbar();
      if (this.ui.syncBuildBar) this.ui.syncBuildBar();
      this.ui.applyTouchVisibility();
      this.ui.applyTouchLayouts();
      if (this.ui.renderSquadKillBar) this.ui.renderSquadKillBar();
      this.ui.setLoading(1.0, 'جاهز للبقاء!');
      await nextFrame();
      this.ui.hideLoading();
      if (!coopOpts) {
        this.ui.toast('🪓 اصنع «🧰 طاولة التصنيع» لصنع الأسلحة، و«🔨 المطرقة» لبناء منزلك!');
      }

      this.lastTime = performance.now();
      this.saveTimer = 0;
      this.ambTimer = 4;
      this._loop(performance.now(), myGen);
    } catch (err) {
      console.error('Boot error:', err);
      this.ui.setLoading(0, 'حدث خطأ أثناء التحميل: ' + (err && err.message ? err.message : String(err)));
    }
  }

  onDeath(source) {
    if (this.weapons) this.weapons.toggleScope(false);
    const keepInv = !this.activeWorld || this.activeWorld.keepInventory !== false;
    let droppedCorpse = false;
    if (!keepInv && this.inv && this.props) {
      const droppedItems = {};
      for (const [id, n] of Object.entries(this.inv.items)) {
        if (id !== 'hands' && n > 0) droppedItems[id] = n;
      }
      if (Object.keys(droppedItems).length > 0) {
        const droppedMag = { ...this.inv.mag };
        const droppedDur = { ...this.inv.dur };
        this.props.spawnCorpse(this.player.pos.x, this.player.pos.y, this.player.pos.z, this.player.yaw, droppedItems, droppedMag, droppedDur);
        this.inv.load({ items: { hands: 1 }, mag: {}, dur: {} });
        if (this.weapons) this.weapons.equip('hands');
        droppedCorpse = true;
      }
    }
    this._lastDroppedCorpse = droppedCorpse;
    this.save();
    this.ui.showDeath(source, this.sky.day, this.zombies.kills, droppedCorpse);
  }

  // Pick a random dry safe spot across the entire map (Forest / Snow / Desert!)
  _randomSafeSpot() {
    for (let tries = 0; tries < 80; tries++) {
      const rx = (Math.random() - 0.5) * 2 * (LIMIT - 80);
      const rz = (Math.random() - 0.5) * 2 * (LIMIT - 80);
      const h = this.terrain.getHeight(rx, rz);
      if (h < WATER + 1.8 || h > 45) continue;
      if (this.terrain.slope(rx, rz) > 0.52) continue;
      if (!this.terrain.isClear(rx, rz, 2)) continue;
      return { x: rx, y: h, z: rz };
    }
    return { x: this.spawnPoint.x, y: this.terrain.getHeight(this.spawnPoint.x, this.spawnPoint.z), z: this.spawnPoint.z };
  }

  respawn() {
    this.ui.hideDeath();
    this.player.hp = 100;
    this.player.food = 85;
    this.player.water = 85;
    this.player.stamina = 100;
    this.player.oxygen = 100;
    this.player.swimming = false;
    this.player.underwater = false;
    this.player.stance = 'stand';
    if (this.player.resetAfterRespawn) this.player.resetAfterRespawn();
    if (this.ui.syncStanceUI) this.ui.syncStanceUI();
    if (this.weapons) {
      this.weapons.toggleScope(false);
      this.weapons.cancelFishing(true);
      this.weapons.rig.visible = this.player.viewMode === 'fp';
    }
    const spot = this._randomSafeSpot();
    this.player.pos.set(spot.x, spot.y, spot.z);
    this.player.vel.set(0, 0, 0);
    // Push any active zombies away from the random respawn point
    for (const z of this.zombies.list) {
      if (z.alive && !z.sleeping && Math.hypot(z.pos.x - spot.x, z.pos.z - spot.z) < 32) {
        z.pos.x += 40;
      }
    }
    this.save();
    if (this._lastDroppedCorpse) {
      this._lastDroppedCorpse = false;
      this.ui.toast('💀 عدت بدون أغراض! اتبع علامة 💀 على الخريطة لاستعادة معداتك من جثتك');
    } else {
      this.ui.toast('🔄 عدت للحياة في مكان عشوائي جديد!');
    }
  }

  save(skipCloud = false) {
    if (!this.started || !this.player || !this.activeWorld) return;
    const data = {
      seed: this.seed,
      keepInventory: this.activeWorld.keepInventory !== false,
      sky: { time: this.sky.time, day: this.sky.day },
      kills: this.zombies.kills,
      player: this.player.toJSON(),
      inv: this.inv.toJSON(),
      props: this.props.toJSON(),
      structures: this.structures.toJSON(),
      vehicles: this.vehicles.toJSON(),
      mapData: this.mapData || { waypoint: null, places: [] },
    };
    try {
      localStorage.setItem(`zs_world_${this.activeWorld.id}`, JSON.stringify(data));
      const list = this.listWorlds();
      const idx = list.findIndex(w => w.id === this.activeWorld.id);
      const updated = {
        ...this.activeWorld,
        day: this.sky.day,
        kills: this.zombies.kills,
        updatedAt: Date.now(),
      };
      this.activeWorld = updated;
      if (idx >= 0) list[idx] = updated;
      else list.unshift(updated);
      this._saveWorldsIndex(list);
      if (!skipCloud && this.account && typeof this.account.scheduleSync === 'function') {
        this.account.scheduleSync();
      }
    } catch {}
  }

  _loop(now, gen = this._loopGen) {
    if (gen !== this._loopGen || !this.started) return;
    requestAnimationFrame((t) => this._loop(t, gen));
    if (!now) now = performance.now();
    const cap = Number(this.settings.fpsLimit) || 0;
    if (cap > 0) {
      const minMs = 1000 / cap;
      if (now - this.lastTime < minMs - 0.8) return;
    }
    const rawMs = now - this.lastTime;
    const dt = Math.min(rawMs / 1000, 0.05);
    this.lastTime = now;
    const ultraSmooth = !!(this.engine && this.engine.isUltraSmooth);
    this._tickNum = (this._tickNum || 0) + 1;

    if (this.input) this.input.update(dt);
    if (this.mp) this.mp.update(dt);

    const menuPaused = !!(this.ui.pauseOpen || this.ui.settingsOpen || this.ui.editorMode);
    const coopLive = !!(this.mp && typeof this.mp.hasActiveCoopTeammates === 'function' && this.mp.hasActiveCoopTeammates());
    if (menuPaused && !coopLive) {
      this.renderer.render(this.scene, this.camera);
      return;
    }

    const caveDark = this.caves ? this.caves.darknessAt(this.player.pos.x, this.player.pos.z, this.player.pos.y) : 0;
    this.sky.update(dt, this.player.pos, caveDark);
    if (this.ach) {
      this.ach.setMax('days', this.sky.day);
      const inBloodMoon = !!this.sky.bloodMoon;
      if (inBloodMoon && !this._wasBloodMoon) this.ach.inc('bloodMoons', 1);
      this._wasBloodMoon = inBloodMoon;
      const inDeepCave = caveDark > 0.55;
      if (inDeepCave && !this._wasInCave) this.ach.inc('cavesEntered', 1);
      this._wasInCave = inDeepCave;
      this.ach.tick(dt);
    }
    if (this.rankings) this.rankings.tick(dt);
    this.terrain.update(dt, this.sky, this.settings.quality, this.settings.hdr);
    this.player.update(dt);
    // Atmospheric underwater deep-blue fog when player's eyes dive below water surface
    if (this.player.underwater && this.scene.fog) {
      this.scene.fog.color.setHex(this.sky.isNight ? 0x062033 : 0x0d5c82);
      this.scene.fog.near = 2;
      this.scene.fog.far = 38;
    }
    // Extra safety guarantee: weapon hand/model hides inside vehicle cabin, visible when leaning out window!
    if (this.player.vehicle && !this.player.vehLeanOut && this.weapons) this.weapons.rig.visible = false;
    this.vehicles.update(dt);
    // Sync 1st/3rd-person vehicle camera AFTER vehicle physics & matrix update -> ZERO camera receding or 1-frame lag!
    if (this.player.vehicle) this.player.syncVehicleCamera(dt);
    if (!ultraSmooth || (this._tickNum & 1) === 0) {
      const flare = this.sky.updateOpticalEffects(
        dt, this.camera, this.renderer,
        this.settings.quality, this.settings.hdr, caveDark,
        this.grid, this.terrain, this.player.vehicle
      );
      if (this.ui && this.ui.updateOpticalOverlay) this.ui.updateOpticalOverlay(flare, this.sky.sunGlare);
    }
    if (this.audio && this.audio.setListener && this.player) {
      this.audio.setListener(this.player.pos.x, this.player.pos.y + this.player.eyeH, this.player.pos.z, this.player.yaw, this.player.pitch || 0);
    }
    this.zombies.update(dt);
    if (this.animals) this.animals.update(dt);
    if (this.caves) this.caves.update(dt);
    this.props.update(dt, this.camera.position);
    if (this.events) this.events.update(dt);
    this.structures.update(dt);
    this.particles.update(dt);
    if (!ultraSmooth || (this._tickNum & 1) === 0) {
      this.grass.update(dt, this.player.pos, this.camera.position);
    }
    this.ui.update(dt);

    // Gentle falling snowflakes in Snow Biome (outside caves)
    const snowRate = ultraSmooth ? 5 : 16;
    if (caveDark < 0.2 && this.terrain.biomeAt(this.player.pos.x, this.player.pos.z) === 'snow' && Math.random() < dt * snowRate) {
      const sx = this.player.pos.x + (Math.random() - 0.5) * 26;
      const sz = this.player.pos.z + (Math.random() - 0.5) * 26;
      this.particles.burst(sx, this.player.pos.y + 10 + Math.random() * 4, sz, 0xffffff, 1, 0.6, 1.4, 0.85, 3.2);
    }

    // Ambient nature sounds (muted inside caves)
    this.ambTimer -= dt;
    if (this.ambTimer <= 0) {
      this.ambTimer = 5 + Math.random() * 8;
      if (caveDark < 0.3) {
        if (this.sky.isNight) this.audio.cricket();
        else this.audio.bird();
      }
    }

    // Auto-save active world every 25s automatically (zero-stutter incremental serialization)
    this.saveTimer += dt;
    if (this.saveTimer >= 25) { this.saveTimer = 0; this.save(); }

    if (this.lightPool && (!ultraSmooth || (this._tickNum & 1) === 0)) this.lightPool.update(this);
    if (this.engine) this.engine.onFrame(rawMs, dt);
    this.renderer.render(this.scene, this.camera);
  }
}

window.addEventListener('DOMContentLoaded', () => { window.__GAME = new Game(); });
