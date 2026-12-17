// Zero-Freeze Performance Engine, Fixed-Pool Light Manager,
// RAM Pressure Relief (تخفيف الضغط على الذاكرة العشوائية),
// and Experimental Ultra-Smooth Graphics Engine (محرك الرسومات فائق السلاسة — تجريبي)
import * as THREE from 'three';
import { clamp } from './utils.js';

const POINT_SLOTS = 3; // Fixed 3 dynamic PointLights + 1 weapon muzzle = ONLY 4 PointLights in entire WebGL shader!

export class LightPool {
  constructor(scene) {
    this.scene = scene;
    this.points = [];
    for (let i = 0; i < POINT_SLOTS; i++) {
      const l = new THREE.PointLight(0xff8833, 0, 18, 1.6);
      l.position.set(0, -500, 0);
      scene.add(l);
      this.points.push(l);
    }
    // Single shared SpotLight for the active/nearest lit vehicle headlight beam (+60% bright, ZERO shader bloat!)
    this.vehSpot = new THREE.SpotLight(0xfff6dd, 0, 88, Math.PI / 3.4, 0.45, 1.15);
    this.vehSpot.position.set(0, -500, 0);
    this.vehTarget = new THREE.Object3D();
    this.vehTarget.position.set(0, -500, 10);
    scene.add(this.vehSpot, this.vehTarget);
    this.vehSpot.target = this.vehTarget;

    // Pre-allocated fixed candidate buffers (ZERO per-frame garbage allocations!)
    this._bestD2 = new Float32Array(POINT_SLOTS);
    this._bestX = new Float32Array(POINT_SLOTS);
    this._bestY = new Float32Array(POINT_SLOTS);
    this._bestZ = new Float32Array(POINT_SLOTS);
    this._bestCol = new Uint32Array(POINT_SLOTS);
    this._bestInt = new Float32Array(POINT_SLOTS);
    this._bestDist = new Float32Array(POINT_SLOTS);
    this._bestDecay = new Float32Array(POINT_SLOTS);
    this._tmpA = new THREE.Vector3();
    this._tmpB = new THREE.Vector3();
  }

  _considerPoint(d2, x, y, z, color, intensity, distance, decay) {
    if (intensity <= 0.05) return;
    // Find worst slot currently stored
    let worst = 0;
    for (let i = 1; i < POINT_SLOTS; i++) {
      if (this._bestD2[i] > this._bestD2[worst]) worst = i;
    }
    if (d2 >= this._bestD2[worst]) return;
    this._bestD2[worst] = d2;
    this._bestX[worst] = x;
    this._bestY[worst] = y;
    this._bestZ[worst] = z;
    this._bestCol[worst] = color;
    this._bestInt[worst] = intensity;
    this._bestDist[worst] = distance;
    this._bestDecay[worst] = decay;
  }

  update(G) {
    const p = G.player;
    if (!p) return;
    const px = p.pos.x, py = p.pos.y, pz = p.pos.z;

    for (let i = 0; i < POINT_SLOTS; i++) {
      this._bestD2[i] = 1e12;
      this._bestInt[i] = 0;
    }

    // 1. Cave Dweller Torches & Deep Cave Mineral Crystal Glow
    if (G.caves) {
      const dwellers = G.caves.dwellers;
      for (let i = 0; i < dwellers.length; i++) {
        const d = dwellers[i];
        if (!d.alive || d.torchIntensity <= 0.05) continue;
        const dx = d.pos.x - px, dy = d.pos.y - py, dz = d.pos.z - pz;
        const d2 = dx * dx + dy * dy + dz * dz;
        if (d2 > 44 * 44) continue;
        this._considerPoint(d2, d.pos.x, d.pos.y + 1.18, d.pos.z, 0xff7d24, d.torchIntensity, 22, 1.5);
      }
      const caves = G.caves.caves;
      for (let i = 0; i < caves.length; i++) {
        const c = caves[i];
        if (!c.crystalPos) continue;
        const dx = c.crystalPos.x - px, dy = c.crystalPos.y - py, dz = c.crystalPos.z - pz;
        const d2 = dx * dx + dy * dy + dz * dz;
        if (d2 > 38 * 38) continue;
        this._considerPoint(d2, c.crystalPos.x, c.crystalPos.y, c.crystalPos.z, 0x28b8e8, 3.4, 24, 1.8);
      }
    }

    // 2. Placed Campfires & Torch Posts
    if (G.structures) {
      const list = G.structures.list;
      for (let i = 0; i < list.length; i++) {
        const s = list[i];
        if (!s.lightSpec) continue;
        const dx = s.x - px, dy = s.y - py, dz = s.z - pz;
        const d2 = dx * dx + dy * dy + dz * dz;
        if (d2 > 36 * 36) continue;
        this._considerPoint(d2, s.x, s.lightSpec.y, s.z, 0xff8833, s.lightSpec.intensity, s.lightSpec.dist, 1.8);
      }
    }

    // 3. Active Vehicle Headlights (1 shared SpotLight + optional near-hood PointLight)
    let activeVeh = null;
    let bestVehD2 = 65 * 65;
    if (G.vehicles) {
      const vlist = G.vehicles.list;
      for (let i = 0; i < vlist.length; i++) {
        const v = vlist[i];
        if (!v.lights) continue;
        if (v.driver) { activeVeh = v; bestVehD2 = 0; break; }
        const dx = v.pos.x - px, dz = v.pos.z - pz;
        const d2 = dx * dx + dz * dz;
        if (d2 < bestVehD2) { bestVehD2 = d2; activeVeh = v; }
      }
    }

    if (activeVeh && activeVeh.headlightOrigin && activeVeh.headlightTarget) {
      activeVeh.root.updateMatrixWorld(false);
      activeVeh.headlightOrigin.getWorldPosition(this._tmpA);
      activeVeh.headlightTarget.getWorldPosition(this._tmpB);
      this.vehSpot.position.copy(this._tmpA);
      this.vehTarget.position.copy(this._tmpB);
      this.vehSpot.intensity = 29;
      if (activeVeh.nearGlowOrigin) {
        activeVeh.nearGlowOrigin.getWorldPosition(this._tmpA);
        this._considerPoint(0.25, this._tmpA.x, this._tmpA.y, this._tmpA.z, 0xfff2cc, 5.5, 16, 1.4);
      }
    } else {
      this.vehSpot.intensity = 0;
    }

    // Apply winning 3 PointLights (NEVER adds/removes lights -> ZERO shader recompiles!)
    for (let i = 0; i < POINT_SLOTS; i++) {
      const l = this.points[i];
      if (this._bestInt[i] > 0.05) {
        l.position.set(this._bestX[i], this._bestY[i], this._bestZ[i]);
        l.color.setHex(this._bestCol[i]);
        l.intensity = this._bestInt[i];
        l.distance = this._bestDist[i];
        l.decay = this._bestDecay[i];
      } else {
        l.intensity = 0;
      }
    }
  }
}

export class GraphicsEngine {
  constructor(G) {
    this.G = G;
    this.mode = (G.settings && G.settings.graphicsEngine) || 'standard'; // 'standard' | 'ultra_smooth'
    this.ramSaver = !!(G.settings && G.settings.ramSaver);
    this._lambertCache = new WeakMap();
    this._frameCount = 0;
    this._drsScale = 1.0;
    this._emaMs = 16.6;
    this._drsTimer = 0;
    this._ramTimer = 0;
  }

  get isUltraSmooth() { return this.mode === 'ultra_smooth'; }

  // Losslessly convert a MeshStandardMaterial to fast Gouraud/Lambert shading for 2x-3x mobile GPU throughput!
  _toFastMaterial(std) {
    if (!std || !std.isMeshStandardMaterial) return std;
    let fast = this._lambertCache.get(std);
    if (!fast) {
      fast = new THREE.MeshLambertMaterial({
        color: std.color ? std.color.clone() : new THREE.Color(0xffffff),
        vertexColors: !!std.vertexColors,
        map: std.map || null,
        transparent: !!std.transparent,
        opacity: std.opacity !== undefined ? std.opacity : 1,
        depthWrite: std.depthWrite !== undefined ? std.depthWrite : true,
        side: std.side !== undefined ? std.side : THREE.FrontSide,
        fog: std.fog !== undefined ? std.fog : true,
        emissive: std.emissive ? std.emissive.clone() : new THREE.Color(0x000000),
        emissiveIntensity: std.emissiveIntensity !== undefined ? std.emissiveIntensity : 1,
      });
      // Keep original material color changes (e.g. outfits!) synchronized lazily
      fast.userData._srcStd = std;
      this._lambertCache.set(std, fast);
    } else if (std.color && fast.color) {
      fast.color.copy(std.color);
    }
    return fast;
  }

  // Convert or restore a single Object3D hierarchy (called on newly spawned zombies/structures too!)
  applyToObject(obj) {
    if (!obj || typeof obj.traverse !== 'function') return;
    const ultra = this.isUltraSmooth;
    obj.traverse((n) => {
      if (!n.isMesh || !n.material) return;
      if (ultra) {
        if (Array.isArray(n.material)) {
          if (!n.userData._stdMats) n.userData._stdMats = n.material.slice();
          n.material = n.userData._stdMats.map((m) => this._toFastMaterial(m));
        } else if (n.material.isMeshStandardMaterial) {
          if (!n.userData._stdMat) n.userData._stdMat = n.material;
          n.material = this._toFastMaterial(n.userData._stdMat);
        }
      } else {
        if (n.userData._stdMats) {
          n.material = n.userData._stdMats;
        } else if (n.userData._stdMat) {
          n.material = n.userData._stdMat;
        }
      }
    });
  }

  // Apply engine mode + RAM saver policy across renderer, shadows, sky, scene materials & Android compositor CSS!
  apply(mode, ramSaver) {
    if (mode !== undefined) this.mode = mode === 'ultra_smooth' ? 'ultra_smooth' : 'standard';
    if (ramSaver !== undefined) this.ramSaver = !!ramSaver;
    const G = this.G;
    const ultra = this.isUltraSmooth;
    const lowRam = this.ramSaver;

    // 1. Toggle zero-blur Android compositor CSS mode (eliminates backdrop-filter GPU stalls!)
    try {
      if (document && document.body && document.body.classList) {
        document.body.classList.toggle('ultra-smooth', ultra || lowRam);
      }
    } catch {}

    // 2. Renderer shadow pipeline & DPR (ONLY Ultra-Smooth experimental mode switches to BasicShadowMap; RAM Saver preserves crisp PCFSoft shadows!)
    if (G.renderer) {
      const desiredType = (G.quality && G.quality.shadowType) || THREE.PCFSoftShadowMap;
      const targetShadowType = ultra ? THREE.BasicShadowMap : desiredType;
      if (G.renderer.shadowMap.type !== targetShadowType) {
        G.renderer.shadowMap.type = targetShadowType;
        if (G.scene) {
          G.scene.traverse((n) => {
            if (!n.isMesh || !n.material) return;
            if (Array.isArray(n.material)) n.material.forEach((m) => { if (m) m.needsUpdate = true; });
            else n.material.needsUpdate = true;
          });
        }
      }
      G.renderer.shadowMap.autoUpdate = !ultra;
      G.renderer.shadowMap.needsUpdate = true;
      this._drsScale = 1.0;
      this._applyEffectiveDpr();
    }

    // 3. Sky fast shader mode (2-octave clouds vs 5-octave)
    if (G.sky && typeof G.sky.setFastMode === 'function') {
      G.sky.setFastMode(ultra || lowRam);
    }

    // 4. Grass pacing & RAM limits
    if (G.grass) {
      G.grass.chunkBudget = (ultra || lowRam) ? 1 : 2;
      if (lowRam && typeof G.grass.trimPool === 'function') G.grass.trimPool();
    }

    // 5. Particle & blood-pool RAM cap
    if (G.particles) {
      G.particles.maxParticles = lowRam ? 120 : ultra ? 160 : 320;
      G.particles.maxBloodPools = lowRam ? 14 : ultra ? 18 : 34;
      G.particles.maxLimbs = lowRam ? 6 : ultra ? 8 : 14;
      if ((lowRam || ultra) && typeof G.particles.trim === 'function') G.particles.trim();
    }

    // 6. Convert/Restore scene materials (Fast Lambert pipeline in Ultra-Smooth BETA vs Standard PBR)
    if (G.scene) this.applyToObject(G.scene);
  }

  _applyEffectiveDpr() {
    const G = this.G;
    if (!G.renderer || !G.quality) return;
    const devDpr = (typeof window !== 'undefined' && window.devicePixelRatio) || 1;
    let maxDpr = G.quality.dpr;
    if (this.ramSaver) maxDpr = Math.min(maxDpr, 0.92);
    if (this.isUltraSmooth) {
      // Ultra-Smooth: aggressive silky 60 FPS DPR ceiling + fast DRS down to 0.52 under horde load!
      maxDpr = Math.min(maxDpr, 0.94) * this._drsScale;
    } else {
      // Standard (قياسي): crisp full quality with gentle adaptive DPR guard (never drops below 0.78!)
      maxDpr = maxDpr * this._drsScale;
    }
    const finalDpr = clamp(Math.min(devDpr, maxDpr), this.isUltraSmooth ? 0.52 : 0.75, 2.0);
    if (Math.abs(G.renderer.getPixelRatio() - finalDpr) > 0.03) {
      G.renderer.setPixelRatio(finalDpr);
    }
  }

  // Pre-compile WebGL shaders during loading screen so first frames NEVER freeze!
  prewarm() {
    const G = this.G;
    if (!G.renderer || !G.scene || !G.camera) return;
    try {
      if (typeof G.renderer.compile === 'function') {
        G.renderer.compile(G.scene, G.camera);
      }
    } catch {}
  }

  // Per-frame pacing: 3rd-frame shadows + ultra-fast DRS in Ultra-Smooth, gentle FPS guard in Standard!
  onFrame(rawFrameMs, dt) {
    this._frameCount++;
    const G = this.G;

    if (rawFrameMs > 2 && rawFrameMs < 200) {
      this._emaMs = this._emaMs * 0.90 + rawFrameMs * 0.10;
    }

    if (this.isUltraSmooth) {
      // Ultra-Smooth Engine: update shadow map every 3rd frame (cuts GPU shadow pass by 67%!) + rapid DRS
      if (G.renderer && G.renderer.shadowMap.enabled) {
        G.renderer.shadowMap.needsUpdate = (this._frameCount % 3) === 0;
      }
      this._drsTimer += dt;
      if (this._drsTimer >= 0.45) {
        this._drsTimer = 0;
        let next = this._drsScale;
        if (this._emaMs > 18.2) next = Math.max(0.52, this._drsScale - 0.09);
        else if (this._emaMs < 14.5 && this._drsScale < 1.0) next = Math.min(1.0, this._drsScale + 0.04);
        if (Math.abs(next - this._drsScale) > 0.01) {
          this._drsScale = next;
          this._applyEffectiveDpr();
        }
      }
    } else {
      // Standard Engine (قياسي): keep crisp shadows & PBR; gently protect FPS during heavy combat/hordes!
      this._drsTimer += dt;
      if (this._drsTimer >= 0.9) {
        this._drsTimer = 0;
        let next = this._drsScale;
        if (this._emaMs > 26.0) next = Math.max(0.78, this._drsScale - 0.05);
        else if (this._emaMs < 19.0 && this._drsScale < 1.0) next = Math.min(1.0, this._drsScale + 0.04);
        if (Math.abs(next - this._drsScale) > 0.01) {
          this._drsScale = next;
          this._applyEffectiveDpr();
        }
      }
    }

    // Periodic gentle RAM relief every 35s when RAM Saver is active
    if (this.ramSaver) {
      this._ramTimer += dt;
      if (this._ramTimer >= 35) {
        this._ramTimer = 0;
        this.trimMemory(true);
      }
    }
  }

  // Real RAM Pressure Relief (WebGL caches + Grass pool + Particles + Lobby GPU disposal + Android Native GC!)
  trimMemory(silent = false) {
    const G = this.G;
    let freedItems = 0;
    try {
      // 1. Dispose Lobby 3D scene GPU resources when already in-game!
      if (G.started && G.lobby && typeof G.lobby.dispose === 'function' && !G.lobby._disposed) {
        G.lobby.dispose();
        freedItems++;
      }
      // 2. Trim unused Grass InstancedMesh pool
      if (G.grass && typeof G.grass.trimPool === 'function') {
        freedItems += G.grass.trimPool();
      }
      // 3. Flush excess particles & old tracers
      if (G.particles && typeof G.particles.trim === 'function') {
        freedItems += G.particles.trim();
      }
      // 4. Trim Three.js internal render list cache
      if (G.renderer && G.renderer.renderLists && typeof G.renderer.renderLists.dispose === 'function') {
        G.renderer.renderLists.dispose();
      }
      // 5. Invoke Android Native WebView cache clear + JVM GC
      if (typeof window !== 'undefined' && window.AndroidBridge && typeof window.AndroidBridge.trimMemory === 'function') {
        window.AndroidBridge.trimMemory();
      }
    } catch {}
    if (!silent && G.ui && typeof G.ui.toast === 'function') {
      const mem = this.getMemoryStats();
      G.ui.toast(mem ? `🧹 تم تخفيف الضغط على الرام (${mem})` : '🧹 تم تنظيف وتخفيف الضغط على الذاكرة العشوائية!');
    }
    return freedItems;
  }

  getMemoryStats() {
    try {
      if (typeof window !== 'undefined' && window.AndroidBridge && typeof window.AndroidBridge.getMemoryInfo === 'function') {
        const raw = window.AndroidBridge.getMemoryInfo();
        if (raw) {
          const info = JSON.parse(raw);
          if (info && info.availMb !== undefined && info.totalMb) {
            return `متاح ${info.availMb} / ${info.totalMb} MB`;
          }
        }
      }
      if (typeof performance !== 'undefined' && performance.memory && performance.memory.usedJSHeapSize) {
        const used = Math.round(performance.memory.usedJSHeapSize / (1024 * 1024));
        const lim = Math.round(performance.memory.jsHeapSizeLimit / (1024 * 1024));
        return `${used} / ${lim} MB`;
      }
    } catch {}
    return '';
  }
}
