import * as THREE from 'three';
import { ColliderGrid, nextFrame } from './utils.js';
import { Terrain, WATER } from './terrain.js';
import { Sky } from './sky.js';
import { Grass } from './grass.js';
import { Props } from './props.js';
import { Structures } from './structures.js';
import { Vehicles } from './vehicles.js';
import { Zombies } from './zombies.js';
import { Particles } from './particles.js';
import { Weapons } from './weapons.js';
import { Player } from './player.js';
import { Inventory } from './items.js';
import { Audio } from './audio.js';
import { UI } from './ui.js';

const QUALITY = {
  low:    { dpr: 1.0, shadows: false, shadowSize: 512,  shadowRange: 45, viewDist: 200, grassR: 2, grassN: 260, maxZombies: 22 },
  medium: { dpr: 1.4, shadows: true,  shadowSize: 1024, shadowRange: 60, viewDist: 280, grassR: 3, grassN: 480, maxZombies: 32 },
  high:   { dpr: 1.8, shadows: true,  shadowSize: 2048, shadowRange: 75, viewDist: 360, grassR: 3, grassN: 700, maxZombies: 42 },
  ultra:  { dpr: 2.0, shadows: true,  shadowSize: 2048, shadowRange: 90, viewDist: 440, grassR: 4, grassN: 950, maxZombies: 52 },
};

const isTouchDevice = () => ('ontouchstart' in window) || navigator.maxTouchPoints > 0 || window.innerWidth < 960;

class Game {
  constructor() {
    this.started = false;
    this.saveKey = 'zs_save_v1';
    this.settings = this._loadSettings();
    this.quality = QUALITY[this.settings.quality] || QUALITY.high;

    // Renderer
    this.renderer = new THREE.WebGLRenderer({ antialias: this.settings.quality !== 'low', powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, this.quality.dpr));
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;
    this.renderer.shadowMap.enabled = this.quality.shadows;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    document.body.prepend(this.renderer.domElement);

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(72, window.innerWidth / window.innerHeight, 0.08, 1200);
    this.scene.add(this.camera);

    this.grid = new ColliderGrid(8);
    this.inv = new Inventory();
    this.audio = new Audio();
    this.ui = new UI(this);

    window.addEventListener('resize', () => {
      this.camera.aspect = window.innerWidth / window.innerHeight;
      this.camera.updateProjectionMatrix();
      this.renderer.setSize(window.innerWidth, window.innerHeight);
    });

    this._previewScene();
    this.ui.hideLoading();
    this.ui.showMenu(!!localStorage.getItem(this.saveKey));
  }

  _loadSettings() {
    try {
      const s = JSON.parse(localStorage.getItem('zs_settings') || '{}');
      return {
        quality: s.quality || (isTouchDevice() ? 'high' : 'high'),
        touch: s.touch !== undefined ? s.touch : isTouchDevice(),
        sens: s.sens || 0.0024,
      };
    } catch {
      return { quality: 'high', touch: isTouchDevice(), sens: 0.0024 };
    }
  }

  _previewScene() {
    this.scene.background = new THREE.Color(0x111a22);
    this.renderer.render(this.scene, this.camera);
  }

  async startNew() {
    localStorage.removeItem(this.saveKey);
    await this._boot(null);
  }

  async startContinue() {
    let save = null;
    try { save = JSON.parse(localStorage.getItem(this.saveKey)); } catch {}
    await this._boot(save);
  }

  async _boot(save) {
    try {
      try { this.audio.init(); } catch {}
      this.quality = QUALITY[this.settings.quality] || QUALITY.high;
      this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, this.quality.dpr));
      this.renderer.shadowMap.enabled = this.quality.shadows;

      document.getElementById('loading').classList.remove('hidden');
      this.ui.hideMenu();
      this.ui.setLoading(0.1, 'جاري توليد التضاريس والطرق...');
      await nextFrame();

      this.seed = (save && save.seed) || Math.floor(Math.random() * 900000 + 100000);
      this.terrain = new Terrain(this.seed);
      this.terrain.build(this.scene);

      // Find safe dry spawn near main road A
      this.spawnPoint = { x: 0, z: this.terrain.fA(0) + 10 };
      for (let x = 0; x < 300; x += 12) {
        const z = this.terrain.fA(x) + 10;
        if (this.terrain.getHeight(x, z) > WATER + 2) { this.spawnPoint = { x, z }; break; }
      }

      this.ui.setLoading(0.3, 'جاري بناء السماء والشمس والقمر...');
      await nextFrame();
      this.sky = new Sky(this.scene, this.quality);
      if (save && save.sky) {
        this.sky.time = save.sky.time;
        this.sky.day = save.sky.day;
      }

      this.ui.setLoading(0.5, 'جاري بناء الغابات والمباني المتحطمة...');
      await nextFrame();
      this.props = new Props(this);
      this.props.build(this.seed, save && save.props);

      this.ui.setLoading(0.7, 'جاري زراعة الحشيش وتجهيز المركبات...');
      await nextFrame();
      this.grass = new Grass(this.scene, this.terrain, this.sky, this.quality);
      this.particles = new Particles(this);
      this.structures = new Structures(this);
      this.structures.load(save && save.structures);
      this.vehicles = new Vehicles(this);
      this.vehicles.build(this.seed, save && save.vehicles);

      this.ui.setLoading(0.88, 'جاري تجهيز فرق الزومبي والأسلحة...');
      await nextFrame();
      this.zombies = new Zombies(this);
      if (save && save.kills) this.zombies.kills = save.kills;
      this.player = new Player(this);
      this.weapons = new Weapons(this);

      if (save) {
        this.inv.load(save.inv || {});
        this.player.load(save.player);
        this.weapons.equip(this.inv.hotbar()[0] || 'hands');
      } else {
        // Starter survival gear so the player can chop trees, fight zombies, and craft right away
        this.inv.add('axe', 1);
        this.inv.add('pistol', 1);
        this.inv.mag.pistol = 12;
        this.inv.add('ammo_9mm', 24);
        this.inv.add('bandage', 2);
        this.inv.add('water_bottle', 1);
        this.inv.add('canned', 1);
        this.weapons.equip('axe');
        // Spawn 3 initial zombie squads at safe distances on dry land (45-85m)
        let spawnedSquads = 0;
        for (let k = 0; k < 24 && spawnedSquads < 3; k++) {
          const a = (k / 12) * Math.PI * 2 + 0.4;
          const dist = 48 + (k % 3) * 14;
          if (this.zombies.spawnSquad(this.spawnPoint.x + Math.cos(a) * dist, this.spawnPoint.z + Math.sin(a) * dist, spawnedSquads % 3) > 0) {
            spawnedSquads++;
          }
        }
      }

      this.inv.onChange(() => this.ui.updateHotbar());
      this.ui.updateHotbar();
      this.ui.setLoading(1.0, 'جاهز للبقاء!');
      await nextFrame();
      this.ui.hideLoading();
      this.ui.toast('🪓 اقطع الأشجار، استكشف المباني المتحطمة، قد المركبات، واصمد أمام فرق الزومبي!');

      this.started = true;
      this.lastTime = performance.now();
      this.saveTimer = 0;
      this.ambTimer = 4;
      this._loop();
    } catch (err) {
      console.error('Boot error:', err);
      this.ui.setLoading(0, 'حدث خطأ أثناء التحميل: ' + (err && err.message ? err.message : String(err)));
    }
  }

  onDeath(source) {
    this.ui.showDeath(source, this.sky.day, this.zombies.kills);
  }

  respawn() {
    this.ui.hideDeath();
    this.player.hp = 100;
    this.player.food = 80;
    this.player.water = 80;
    this.player.stamina = 100;
    this.player.pos.set(this.spawnPoint.x, this.terrain.getHeight(this.spawnPoint.x, this.spawnPoint.z), this.spawnPoint.z);
    // Clear zombies directly around spawn
    for (const z of this.zombies.list) {
      if (z.alive && Math.hypot(z.pos.x - this.spawnPoint.x, z.pos.z - this.spawnPoint.z) < 28) {
        z.pos.x += 35;
      }
    }
    this.ui.toast('عدت للبقاء على قيد الحياة!');
  }

  save() {
    if (!this.started || !this.player) return;
    const data = {
      seed: this.seed,
      sky: { time: this.sky.time, day: this.sky.day },
      kills: this.zombies.kills,
      player: this.player.toJSON(),
      inv: this.inv.toJSON(),
      props: this.props.toJSON(),
      structures: this.structures.toJSON(),
      vehicles: this.vehicles.toJSON(),
    };
    try { localStorage.setItem(this.saveKey, JSON.stringify(data)); } catch {}
  }

  _loop() {
    requestAnimationFrame(() => this._loop());
    const now = performance.now();
    const dt = Math.min((now - this.lastTime) / 1000, 0.05);
    this.lastTime = now;

    if (this.ui.pauseOpen) {
      this.renderer.render(this.scene, this.camera);
      return;
    }

    this.sky.update(dt, this.player.pos);
    this.terrain.update(dt);
    this.player.update(dt);
    this.vehicles.update(dt);
    this.zombies.update(dt);
    this.props.update(dt, this.camera.position);
    this.structures.update(dt);
    this.particles.update(dt);
    this.grass.update(dt, this.player.pos, this.camera.position);
    this.ui.update(dt);

    // Ambient nature sounds
    this.ambTimer -= dt;
    if (this.ambTimer <= 0) {
      this.ambTimer = 5 + Math.random() * 8;
      if (this.sky.isNight) this.audio.cricket();
      else this.audio.bird();
    }

    // Autosave every 30s
    this.saveTimer += dt;
    if (this.saveTimer >= 30) { this.saveTimer = 0; this.save(); }

    this.renderer.render(this.scene, this.camera);
  }
}

window.addEventListener('DOMContentLoaded', () => { window.__GAME = new Game(); });
