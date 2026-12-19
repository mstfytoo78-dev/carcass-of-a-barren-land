import * as THREE from 'three';
import { ITEMS, RECIPES, BUILD_MATS, BUILD_PIECES } from './items.js';
import { clamp } from './utils.js';
import { formatBytes, APP_VERSION } from './updater.js';
import { OUTFITS, LOBBY_WEAPONS, AVATARS, DEFAULT_PLAYER_NAME } from './lobby.js';
import { LANGUAGES, applyLanguage, tr } from './i18n.js';
import { DEFAULT_AUDIO } from './audio.js';
import { INPUT_ACTIONS, formatKeyCode, formatPadButton } from './input.js';
import { ACHIEVEMENT_CATEGORIES } from './achievements.js';
import { ACCOUNT_PROVIDERS } from './account.js';
import { RANKING_TABS, formatDurationAr } from './rankings.js';
import { normalizeShadowLevel } from './sky.js';
import { TRADER_DEALS } from './worldEvents.js';
import { buildWeaponMesh } from './weapons.js';
import { buildLootModel } from './lootModels.js';
import { preloadAllWeaponGLBs, isWeaponGLBLoaded } from './glb.js';
import { LIMIT, WATER } from './terrain.js';

const $ = (id) => document.getElementById(id);

const SHOP_WEAPON_IDS = new Set([
  'pistol', 'shotgun', 'rifle', 'm4', 'm60', 'sniper', 'flare_gun',
  'machete', 'bow', 'axe', 'pickaxe', 'hammer', 'fishing_rod', 'spear', 'bat',
]);

const CURRENT_RELEASE_NOTES = [
  '• 🏗️ إصلاح شامل للبناء (الأسقف والطابق الثاني وفوق أي مبنى): أصبح بناء الأسقف وإكمال الطابق الثاني والثالث — والبناء ووضع الأدوات فوق أسطح جميع المباني الموجودة في العالم — يثبت للأعلى بدقة بدون أن ينزل أسفل الأرض!',
  '• 🤖 تصحيح الدفاعات الذكية (خط رؤية حقيقي 3D): الأبراج الآلية والألغام لا تطلق النار أو تتفعل من وراء الجدران أو الأبواب المغلقة أو الأسقف أو التلال — تطلق فقط عندما ترى الزومبي فعلياً!',
  '• 🧱 إصلاح مكان الصديق عند الموت أو الـ Finisher فوق المباني: عند موت صديقك أو تنفيذ الزومبي لفنش عليه داخل أو فوق أي مبنى أو طابق علوي، يبقى الصديق والزومبي فوق معك على نفس الطابق بدون سقوط للأسفل!',
  '• ✨ إزالة جميع علامات الويب بالكامل: إزالة كل التحديدات الزرقاء ونصوص المتصفح وتلميحات الفأرة وأزرار الويب، مع استمرار العمل بسلاسة على رابط الآيفون والكمبيوتر وملف APK وترجمة شاملة للغات الـ 8!',
].join('\n');

const DEFAULT_FOOT = {
  'btn-cam-view':    { x: 5.5,  y: 7.5,  s: 1.0,  o: 0.94 },
  'btn-flash':       { x: 11.5, y: 7.5,  s: 1.0,  o: 0.94 },
  'btn-open-craft':  { x: 19.5, y: 7.5,  s: 1.0,  o: 0.94 },
  'btn-open-pause':  { x: 27.5, y: 7.5,  s: 1.0,  o: 0.94 },
  'btn-chat-toggle': { x: 74.5, y: 21.5, s: 1.0,  o: 0.94 },
  'btn-mic-toggle':  { x: 80.0, y: 21.5, s: 1.0,  o: 0.94 },
  'btn-spk-toggle':  { x: 85.5, y: 21.5, s: 1.0,  o: 0.94 },
  'vitals-box':      { x: 11,   y: 23,   s: 1.0,  o: 0.94 },
  'squad-kill-bar':  { x: 11,   y: 39,   s: 1.0,  o: 0.94 },
  'hud-top-info':    { x: 77.5, y: 9.5,  s: 0.96, o: 0.94 },
  'minimap':         { x: 93,   y: 14,   s: 1.0,  o: 0.94 },
  'ammo-box':        { x: 50,   y: 80,   s: 1.0,  o: 0.94 },
  'hotbar':          { x: 50,   y: 91,   s: 1.0,  o: 0.96 },
  'joy-zone':        { x: 14,   y: 74,   s: 1.0,  o: 0.9 },
  't-sprint':        { x: 92,   y: 36,   s: 0.96, o: 0.92 },
  't-fire':          { x: 89,   y: 77,   s: 1.0,  o: 0.92 },
  't-jump':          { x: 77,   y: 82,   s: 1.0,  o: 0.9 },
  't-crouch':        { x: 68,   y: 84,   s: 0.92, o: 0.9 },
  't-prone':         { x: 59,   y: 84,   s: 0.92, o: 0.9 },
  't-reload':        { x: 88,   y: 56,   s: 1.0,  o: 0.9 },
  't-scope':         { x: 77,   y: 65,   s: 1.0,  o: 0.9 },
  't-interact':      { x: 64,   y: 70,   s: 1.0,  o: 0.95 },
  't-service':       { x: 52,   y: 70,   s: 1.0,  o: 0.95 },
};

const DEFAULT_DRIVE = {
  'td-left':         { x: 11, y: 78, s: 1.0, o: 0.92 },
  'td-right':        { x: 24, y: 78, s: 1.0, o: 0.92 },
  'td-gas':          { x: 90, y: 74, s: 1.0, o: 0.92 },
  'td-rev':          { x: 77, y: 78, s: 1.0, o: 0.92 },
  'td-brake':        { x: 65, y: 81, s: 1.0, o: 0.9 },
  'td-lights':       { x: 90, y: 53, s: 1.0, o: 0.9 },
  'td-exit':         { x: 76, y: 53, s: 1.0, o: 0.92 },
  'btn-veh-lean':    { x: 17, y: 76, s: 1.0, o: 0.95 },
  'td-fire':         { x: 89, y: 74, s: 1.0, o: 0.94 },
  'td-reload':       { x: 88, y: 54, s: 1.0, o: 0.92 },
  'td-scope':        { x: 77, y: 63, s: 1.0, o: 0.92 },
  'veh-seats-panel': { x: 88, y: 92, s: 1.0, o: 0.94 },
};

export class UI {
  constructor(G) {
    this.G = G;
    this.craftOpen = false;
    this.buildMenuOpen = false;
    this.traderOpen = false;
    this.worldMapOpen = false;
    this._wmapZoom = 1.0;
    this._wmapPanX = 0;
    this._wmapPanZ = 0;
    this._wmapIcon = '🏠';
    this._wmapTerrainCache = null;
    this._wmapCacheSeed = null;
    this._traderTab = 'weapons';
    this._buildThumbCache = new Map();
    this._itemThumbCache = new Map();
    this._itemThumbGlb = new Map();
    this._bmRT = null;
    this._bmScene = null;
    this._bmCam = null;
    this.pauseOpen = false;
    this.settingsOpen = false;
    this.editorMode = null; // null | 'foot' | 'drive'
    this.editorSelected = null;
    this.editorDraft = null;
    this.hitT = 0;
    this._cache = {};
    this._fpsFrames = 0;
    this._fpsTime = 0;
    this._achQueue = [];
    this._achBannerBusy = false;
    this._achCat = 'all';
    this._achLimit = 60;
    this._authProv = 'google';
    this._authFirstRun = false;
    this._authSwitching = false;
    this._friendsTab = 'friends';
    this.mapCv = $('minimap');
    this.mapCtx = this.mapCv ? this.mapCv.getContext('2d') : null;

    this._bindButtons();
    this._bindLobby();
    this._bindWorldMap();
    if ($('btn-trader-close')) $('btn-trader-close').onclick = () => this.closeTraderShop();
    if ($('trader-modal')) {
      $('trader-modal').addEventListener('pointerdown', (e) => { e.stopPropagation(); });
    }
    if ($('btn-humvee-turret')) {
      const fireT = (e) => { e.preventDefault(); if (this.G.player) this.G.player.fireHumveeTurret(); };
      $('btn-humvee-turret').addEventListener('pointerdown', fireT);
    }
    this._bindMultiplayer();
    this._bindAuth();
    this._bindAchievements();
    this._bindBuildBar();
    this._bindSettings();
    this._bindEditor();
    this._bindTouchControls();
    this._bindKeyboardMouse();
    this._enableDragScroll();
    this._suppressBrowserMarks();
    this.syncProfileUI();
    this.renderSquadKillBar(false);
    this.renderLobbyWardrobe();
    this._renderLanguages();
    this.syncVersionLabels();
    this.syncMultiplayerUI();
    this.applyTouchVisibility();
    this.applyTouchLayouts();
  }

  _suppressBrowserMarks() {
    if (typeof document === 'undefined' || document._zsMarksClean) return;
    document._zsMarksClean = true;
    document.addEventListener('contextmenu', (e) => {
      const tag = e.target && e.target.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA') return;
      e.preventDefault();
    });
    document.addEventListener('dragstart', (e) => { e.preventDefault(); });
    document.addEventListener('click', (e) => {
      const btn = e.target && e.target.closest ? e.target.closest('button, [role="button"]') : null;
      if (btn && typeof btn.blur === 'function') setTimeout(() => { try { btn.blur(); } catch {} }, 0);
    }, true);
  }

  // Finger drag-to-scroll fallback for every scrollable panel (inventory, crafting, trader shop,
  // full-screen settings tabs & content, achievements, auth, worlds, create-world, profile, pause, friends, chat).
  _enableDragScroll() {
    const els = document.querySelectorAll('.scroll-list, .tr-shop-grid, .settings-content, .settings-tabs, .pause-left, .profile-card, .friends-sidebar, .fpanel, .chat-messages, .auth-card, .onboard-card, .cw-body');
    els.forEach(el => {
      let pid = null, lastY = 0, moved = 0, vel = 0, lastT = 0, raf = 0;
      el.addEventListener('pointerdown', (e) => {
        if (e.pointerType === 'mouse') return;
        if (e.target && e.target.closest && e.target.closest('input[type="range"]')) return;
        cancelAnimationFrame(raf);
        pid = e.pointerId; lastY = e.clientY; moved = 0; vel = 0; lastT = performance.now();
      });
      el.addEventListener('pointermove', (e) => {
        if (e.pointerId !== pid) return;
        const dy = e.clientY - lastY;
        lastY = e.clientY;
        moved += Math.abs(dy);
        const now = performance.now();
        vel = dy / Math.max(1, now - lastT);
        lastT = now;
        if (moved > 4) el.scrollTop -= dy;
      });
      const end = (e) => {
        if (e.pointerId !== pid) return;
        pid = null;
        if (e.type === 'pointercancel') return; // native scrolling took over
        // Gentle inertial fling
        let v = vel * 16;
        const step = () => {
          if (Math.abs(v) < 0.4) return;
          el.scrollTop -= v;
          v *= 0.91;
          raf = requestAnimationFrame(step);
        };
        if (moved > 8) raf = requestAnimationFrame(step);
      };
      el.addEventListener('pointerup', end);
      el.addEventListener('pointercancel', end);
      // Swallow the click that ends a drag so it doesn't press a button by accident
      el.addEventListener('click', (e) => {
        if (moved > 10) { e.stopPropagation(); e.preventDefault(); moved = 0; }
      }, true);
    });
  }

  setLoading(pct, text) {
    $('load-fill').style.width = `${Math.round(pct * 100)}%`;
    $('load-text').textContent = text;
  }
  hideLoading() { $('loading').classList.add('hidden'); }
  showMenu() {
    $('menu').classList.remove('hidden');
    $('hud').classList.add('hidden');
    if ($('comms-dock')) $('comms-dock').classList.remove('in-world');
    this._syncCommsDockVisibility();
  }

  // Renders crisp transparent-background 3D thumbnails for Trader goods directly from the EXACT
  // player weapon models (buildWeaponMesh -> GLB/3D) & 3D loot models (buildLootModel), reusing _bmRT!
  _renderItem3DThumb(itemId) {
    if (!itemId) return '';
    const isWeapon = SHOP_WEAPON_IDS.has(itemId);
    const glbReadyNow = isWeapon ? isWeaponGLBLoaded(itemId) : true;
    if (this._itemThumbCache.has(itemId)) {
      if (!isWeapon || this._itemThumbGlb.get(itemId) || !glbReadyNow) {
        return this._itemThumbCache.get(itemId);
      }
      // Weapon GLB finished loading after an earlier fallback render -> upgrade thumbnail automatically!
      this._itemThumbCache.delete(itemId);
    }

    let obj = null;
    try {
      obj = isWeapon ? buildWeaponMesh(itemId, false) : buildLootModel(itemId);
    } catch {
      return '';
    }
    if (!obj) return '';

    const S = 192;
    const wrap = new THREE.Group();
    wrap.add(obj);
    const clonedMats = [];
    obj.traverse((n) => {
      if (!n.isMesh) return;
      n.visible = true;
      n.frustumCulled = false;
      if (n.material) {
        try {
          const m = n.material.clone();
          if (m.metalness !== undefined && m.metalness > 0.45) m.metalness = 0.45;
          if (m.roughness !== undefined && m.roughness < 0.25) m.roughness = 0.28;
          // NEVER apply white base-color emissive to vertexColors procedural meshes (shotgun, bow, bat, spear, hammer, flare_gun)!
          if (m.color && !m.map && !m.vertexColors) {
            m.emissive = m.color.clone();
            m.emissiveIntensity = Math.max(m.emissiveIntensity || 0, 0.22);
          }
          n.material = m;
          clonedMats.push(m);
        } catch {}
      }
    });

    wrap.updateMatrixWorld(true);
    const bb = new THREE.Box3().setFromObject(wrap);
    if (bb.isEmpty()) {
      for (const m of clonedMats) { try { m.dispose(); } catch {} }
      return '';
    }
    const center = new THREE.Vector3();
    const size = new THREE.Vector3();
    bb.getCenter(center);
    bb.getSize(size);
    obj.position.sub(center);
    wrap.updateMatrixWorld(true);

    // Side-profile showcase angle for firearms (barrel runs along -Z -> view from +X 3/4 broadside!)
    const maxDim = Math.max(0.22, size.x, size.y, size.z);
    let az = 0.70, el = 0.34, fillScale = 1.18;
    if (isWeapon) {
      if (['pistol', 'shotgun', 'rifle', 'm4', 'm60', 'sniper', 'flare_gun'].includes(itemId)) {
        az = size.z >= size.x ? 1.32 : 0.34;
        el = 0.14;
        fillScale = 1.08;
      } else if (['bow', 'machete', 'axe', 'pickaxe', 'hammer', 'bat', 'fishing_rod', 'spear'].includes(itemId)) {
        az = 0.96;
        el = 0.24;
        fillScale = 1.14;
      }
    }
    const halfFovRad = (34 * Math.PI / 180) * 0.5;
    const dist = Math.max(0.45, ((maxDim * 0.5) / Math.tan(halfFovRad)) * fillScale);
    const camPos = new THREE.Vector3(
      Math.sin(az) * Math.cos(el) * dist,
      Math.sin(el) * dist,
      Math.cos(az) * Math.cos(el) * dist
    );

    let dataUrl = '';
    const renderer = this.G && this.G.renderer;
    if (renderer && typeof renderer.readRenderTargetPixels === 'function' && typeof document !== 'undefined') {
      try {
        if (!this._bmRT) {
          this._bmRT = new THREE.WebGLRenderTarget(S, S, {
            minFilter: THREE.LinearFilter,
            magFilter: THREE.LinearFilter,
            format: THREE.RGBAFormat,
            type: THREE.UnsignedByteType,
            depthBuffer: true,
          });
          this._bmScene = new THREE.Scene();
          this._bmCam = new THREE.PerspectiveCamera(34, 1, 0.05, 40);
          const hemi = new THREE.HemisphereLight(0xffffff, 0x475569, 1.85);
          const keyL = new THREE.DirectionalLight(0xfff8eb, 2.35);
          keyL.position.set(5, 8, 7);
          const rimL = new THREE.DirectionalLight(0x7dd3fc, 1.15);
          rimL.position.set(-6, 3, -5);
          this._bmScene.add(hemi, keyL, rimL);
        }

        this._bmScene.add(wrap);
        this._bmCam.near = Math.max(0.02, dist * 0.05);
        this._bmCam.far = Math.max(25, dist * 8);
        this._bmCam.updateProjectionMatrix();
        this._bmCam.position.copy(camPos);
        this._bmCam.lookAt(0, 0, 0);
        this._bmCam.updateMatrixWorld(true);

        const prevRT = renderer.getRenderTarget();
        const prevCol = new THREE.Color();
        renderer.getClearColor(prevCol);
        const prevAlpha = renderer.getClearAlpha();
        const prevAuto = renderer.autoClear;
        const prevShadows = renderer.shadowMap ? renderer.shadowMap.enabled : false;

        if (renderer.shadowMap) renderer.shadowMap.enabled = false;
        renderer.autoClear = true;
        renderer.setRenderTarget(this._bmRT);
        renderer.setClearColor(0x000000, 0);
        renderer.clear(true, true, true);
        renderer.render(this._bmScene, this._bmCam);

        const pixels = new Uint8Array(S * S * 4);
        renderer.readRenderTargetPixels(this._bmRT, 0, 0, S, S, pixels);

        renderer.setRenderTarget(prevRT);
        renderer.setClearColor(prevCol, prevAlpha);
        renderer.autoClear = prevAuto;
        if (renderer.shadowMap) renderer.shadowMap.enabled = prevShadows;

        this._bmScene.remove(wrap);

        const cv = document.createElement('canvas');
        cv.width = S;
        cv.height = S;
        const ctx = cv.getContext('2d');
        const img = ctx.createImageData(S, S);
        const dst = img.data;
        for (let y = 0; y < S; y++) {
          const srcOff = (S - 1 - y) * S * 4;
          const dstOff = y * S * 4;
          dst.set(pixels.subarray(srcOff, srcOff + S * 4), dstOff);
        }
        ctx.putImageData(img, 0, 0);
        dataUrl = cv.toDataURL('image/png');
      } catch {
        this._bmScene && this._bmScene.remove(wrap);
        dataUrl = '';
      }
    }

    // Pure-JS multi-mesh 3D software triangle projection fallback (works even without WebGL readback!)
    if (!dataUrl && typeof document !== 'undefined') {
      try {
        const cv = document.createElement('canvas');
        cv.width = S;
        cv.height = S;
        const ctx = cv.getContext('2d');
        if (ctx) {
          const cam = new THREE.PerspectiveCamera(34, 1, Math.max(0.02, dist * 0.05), Math.max(25, dist * 8));
          cam.position.copy(camPos);
          cam.lookAt(0, 0, 0);
          cam.updateMatrixWorld(true);
          cam.updateProjectionMatrix();
          const vp = new THREE.Matrix4().multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse);
          const tris = [];
          const v0 = new THREE.Vector3(), v1 = new THREE.Vector3(), v2 = new THREE.Vector3();
          const e1 = new THREE.Vector3(), e2 = new THREE.Vector3(), nrm = new THREE.Vector3();
          const p0 = new THREE.Vector3(), p1 = new THREE.Vector3(), p2 = new THREE.Vector3();
          const lightDir = new THREE.Vector3(0.45, 0.78, 0.42).normalize();
          const mvp = new THREE.Matrix4();

          wrap.updateMatrixWorld(true);
          wrap.traverse((mesh) => {
            if (!mesh.isMesh || !mesh.geometry || !mesh.geometry.attributes || !mesh.geometry.attributes.position) return;
            const geo = mesh.geometry;
            const pos = geo.attributes.position;
            const idx = geo.index;
            const triCount = idx ? Math.floor(idx.count / 3) : Math.floor(pos.count / 3);
            const mat = Array.isArray(mesh.material) ? mesh.material[0] : mesh.material;
            const baseR = (mat && mat.color) ? mat.color.r : 0.65;
            const baseG = (mat && mat.color) ? mat.color.g : 0.68;
            const baseB = (mat && mat.color) ? mat.color.b : 0.72;
            const step = triCount > 1200 ? Math.ceil(triCount / 900) : 1;
            mvp.multiplyMatrices(vp, mesh.matrixWorld);

            for (let i = 0; i < triCount; i += step) {
              const i0 = idx ? idx.getX(i * 3) : i * 3;
              const i1 = idx ? idx.getX(i * 3 + 1) : i * 3 + 1;
              const i2 = idx ? idx.getX(i * 3 + 2) : i * 3 + 2;
              v0.fromBufferAttribute(pos, i0).applyMatrix4(mesh.matrixWorld);
              v1.fromBufferAttribute(pos, i1).applyMatrix4(mesh.matrixWorld);
              v2.fromBufferAttribute(pos, i2).applyMatrix4(mesh.matrixWorld);
              e1.subVectors(v1, v0);
              e2.subVectors(v2, v0);
              nrm.crossVectors(e1, e2).normalize();

              p0.copy(v0).applyMatrix4(vp);
              p1.copy(v1).applyMatrix4(vp);
              p2.copy(v2).applyMatrix4(vp);
              const sx0 = (p0.x * 0.5 + 0.5) * S, sy0 = (0.5 - p0.y * 0.5) * S;
              const sx1 = (p1.x * 0.5 + 0.5) * S, sy1 = (0.5 - p1.y * 0.5) * S;
              const sx2 = (p2.x * 0.5 + 0.5) * S, sy2 = (0.5 - p2.y * 0.5) * S;
              const ndl = Math.abs(nrm.dot(lightDir));
              const lit = 0.45 + ndl * 0.68;
              const r = Math.min(255, Math.round(baseR * 255 * lit));
              const g = Math.min(255, Math.round(baseG * 255 * lit));
              const b = Math.min(255, Math.round(baseB * 255 * lit));
              tris.push({ z: (p0.z + p1.z + p2.z) / 3, sx0, sy0, sx1, sy1, sx2, sy2, fill: `rgb(${r},${g},${b})` });
            }
          });
          tris.sort((a, b) => b.z - a.z);
          for (let i = 0; i < tris.length; i++) {
            const tr = tris[i];
            ctx.beginPath();
            ctx.moveTo(tr.sx0, tr.sy0);
            ctx.lineTo(tr.sx1, tr.sy1);
            ctx.lineTo(tr.sx2, tr.sy2);
            ctx.closePath();
            ctx.fillStyle = tr.fill;
            ctx.fill();
          }
          dataUrl = cv.toDataURL('image/png');
        }
      } catch {
        dataUrl = '';
      }
    }

    for (const m of clonedMats) { try { m.dispose(); } catch {} }
    if (dataUrl) {
      this._itemThumbCache.set(itemId, dataUrl);
      this._itemThumbGlb.set(itemId, glbReadyNow);
    }
    return dataUrl;
  }

  openTraderShop() {
    const modal = $('trader-modal');
    if (!modal) return;
    if (this.buildMenuOpen) this.closeBuildMenu();
    if (this.craftOpen) this.toggleCraft(false);
    if (this.G.weapons) this.G.weapons.triggerDown = false;
    if (typeof document !== 'undefined' && document.pointerLockElement && document.exitPointerLock) {
      try { document.exitPointerLock(); } catch {}
    }
    this.traderOpen = true;
    modal.classList.remove('hidden');
    if (!this._traderTab) this._traderTab = 'weapons';
    this.renderTraderShop();

    // Ensure all weapon GLBs are loaded & decoded so shop weapon cards display the exact real 3D GLBs!
    if (!this._traderGlbPreloading) {
      this._traderGlbPreloading = true;
      preloadAllWeaponGLBs().then(() => {
        setTimeout(() => {
          this._traderGlbPreloading = false;
          // Invalidate any weapon thumbnails rendered before GLB/textures finished decoding
          for (const wid of SHOP_WEAPON_IDS) {
            if (!this._itemThumbGlb.get(wid)) this._itemThumbCache.delete(wid);
          }
          if (this.traderOpen) this.renderTraderShop();
        }, 280);
      }).catch(() => { this._traderGlbPreloading = false; });
    }
  }

  closeTraderShop() {
    this.traderOpen = false;
    const modal = $('trader-modal');
    if (modal) modal.classList.add('hidden');
  }

  renderTraderShop() {
    const inv = this.G.inv ? this.G.inv.items : {};
    const ev = this.G.events;
    const disc = ev ? (ev.traderDiscount || 0) : 0;
    const dayNum = ev ? (ev.traderDay || 1) : 1;
    const tab = this._traderTab || 'weapons';
    const wEl = $('trader-wallet');
    if (wEl) {
      const badge = disc > 0
        ? `<span class="tr-disc-pill">🔥 تخفيض اليوم -${disc}%</span>`
        : `<span class="tr-day-pill">📅 اليوم ${dayNum} • يتجدد المخزون غداً</span>`;
      wEl.innerHTML = `${badge}<span class="tr-wallet-pill">🪙 ذهب: <b>${inv.gold || 0}</b></span><span class="tr-wallet-pill">🔩 خردة: <b>${inv.scrap || 0}</b></span><span class="tr-wallet-pill">⛓️ حديد: <b>${inv.iron || 0}</b></span>`;
    }
    const tabsEl = $('trader-tabs');
    const TABS = [
      ['weapons', '🔫 الأسلحة'],
      ['ammo', '🧨 الذخيرة'],
      ['supplies', '🧰 مؤن وأدوات'],
      ['defense', '🛡️ الدفاع'],
      ['sell', '🪙 البيع'],
    ];
    if (tabsEl) {
      tabsEl.innerHTML = TABS.map(([id, label]) => {
        const n = TRADER_DEALS.filter(d => d.cat === id && (!ev || ev.getDealStock(d.id) > 0)).length;
        const on = id === tab;
        return `<button type="button" class="tr-tab-btn ${on ? 'active' : ''}" data-tab="${id}">${label} <span style="opacity:.78">(${n})</span></button>`;
      }).join('');
      tabsEl.querySelectorAll('.tr-tab-btn').forEach(btn => {
        btn.onclick = () => { this._traderTab = btn.dataset.tab; this.renderTraderShop(); };
      });
    }
    const list = $('trader-deals-list');
    if (!list) return;
    // Hide items whose stock reached 0 (they reappear when restocked the next day!)
    const available = TRADER_DEALS.filter(d => d.cat === tab && (!ev || ev.getDealStock(d.id) > 0));
    if (available.length === 0) {
      list.innerHTML = `<div class="tr-empty">📦 نفدت بضائع هذا القسم اليوم<br><span style="font-size:12px;font-weight:500;opacity:.8;">يتجدد المخزون بالكامل مع إشراقة اليوم التالي.</span></div>`;
      return;
    }
    list.innerHTML = available.map(d => {
      const rem = ev ? ev.getDealStock(d.id) : d.maxStock;
      const effCost = ev ? ev.getDealCost(d) : d.cost;
      const can = Object.entries(effCost).every(([k, n]) => (inv[k] || 0) >= n);
      const previewId = d.previewItem || Object.keys(d.give)[0];
      const thumbUrl = this._renderItem3DThumb(previewId);
      const leadItem = ITEMS[previewId];
      const mainQty = d.isSell ? (Object.values(d.cost)[0] || 1) : (d.give[previewId] || Object.values(d.give)[0] || 1);
      const fill = Math.max(8, Math.round((rem / d.maxStock) * 100));

      const giveChips = Object.entries(d.give).map(([k, n]) => {
        const it = ITEMS[k];
        return `<span class="tr-give-chip">${it ? it.name : k} <b>×${n}</b></span>`;
      }).join('');

      const costHtml = Object.entries(effCost).map(([k, n]) => {
        const have = inv[k] || 0;
        const orig = d.cost[k];
        const it = ITEMS[k];
        const nm = it ? `${it.icon} ${it.name}` : k;
        const col = have >= n ? '#86efac' : '#fca5a5';
        const was = (!d.isSell && orig > n) ? ` <s style="opacity:.6">×${orig}</s>` : '';
        return `<span style="color:${col};">${nm}${was} <b>×${n}</b> <span style="opacity:.72;font-weight:600;">(لديك ${have})</span></span>`;
      }).join('');

      const visual = thumbUrl
        ? `<img class="tr-3d-img" src="${thumbUrl}" alt="${d.label}" draggable="false" />`
        : `<span style="font-size:42px;line-height:1;">${leadItem ? leadItem.icon : '📦'}</span>`;

      return `<div class="tr-card ${can ? 'can-buy' : ''}">
        <div class="tr-3d-stage">
          ${visual}
          <span class="tr-stock-tag">متبقي: ${rem}</span>
          <span class="tr-qty-tag">${d.isSell ? 'بيع' : `×${mainQty}`}</span>
        </div>
        <div class="tr-name">${d.label}</div>
        <div class="tr-give-row">${giveChips}</div>
        <div class="tr-cost-row">${costHtml}</div>
        <div class="tr-stock-bar" title="المتبقي ${rem}"><div class="tr-stock-fill" style="width:${fill}%;"></div></div>
        <button type="button" class="tr-buy-btn ${can ? 'ready' : ''} trader-buy-btn" data-deal="${d.id}" ${can ? '' : 'disabled'}>${d.isSell ? '🪙 بيع الآن' : '🛒 شراء الآن'}</button>
      </div>`;
    }).join('');
    list.querySelectorAll('.trader-buy-btn').forEach(btn => {
      btn.onclick = () => { if (this.G.events) this.G.events.executeTrade(btn.dataset.deal); };
    });
  }

  hideMenu() {
    $('menu').classList.add('hidden');
    $('worlds-modal').classList.add('hidden');
    $('create-world-modal').classList.add('hidden');
    $('update-modal').classList.add('hidden');
    if ($('profile-modal')) $('profile-modal').classList.add('hidden');
    if ($('friends-modal')) $('friends-modal').classList.add('hidden');
    this.closeWardrobeModal();
    if ($('achievements-modal')) $('achievements-modal').classList.add('hidden');
    if ($('rankings-modal')) $('rankings-modal').classList.add('hidden');
    if ($('auth-modal')) $('auth-modal').classList.add('hidden');
    if ($('onboard-lang-modal')) $('onboard-lang-modal').classList.add('hidden');
    $('hud').classList.remove('hidden');
    if ($('comms-dock')) {
      $('comms-dock').classList.add('in-world');
    }
    this._syncCommsDockVisibility();
  }

  // ----- PUBG/COD Mobile 3D Lobby Profile, Wardrobe, Rankings, Friends & Rotation -----
  _bindLobby() {
    const pad = $('lobby-rotate-pad');
    if (pad) {
      let pid = null, lx = 0;
      pad.addEventListener('pointerdown', (e) => {
        if (this.G.started) return;
        pid = e.pointerId;
        lx = e.clientX;
        try { pad.setPointerCapture(pid); } catch {}
      });
      pad.addEventListener('pointermove', (e) => {
        if (e.pointerId !== pid || !this.G.lobby) return;
        const dx = e.clientX - lx;
        lx = e.clientX;
        this.G.lobby.rotateBy(dx * 0.012);
      });
      const end = (e) => { if (e.pointerId === pid) pid = null; };
      pad.addEventListener('pointerup', end);
      pad.addEventListener('pointercancel', end);
    }

    if ($('lobby-profile')) $('lobby-profile').onclick = () => this.openProfileModal();
    if ($('btn-profile-close')) $('btn-profile-close').onclick = () => $('profile-modal').classList.add('hidden');
    if ($('btn-profile-auth')) $('btn-profile-auth').onclick = () => {
      $('profile-modal').classList.add('hidden');
      this.openAuthModal(false);
    };
    if ($('btn-wardrobe')) $('btn-wardrobe').onclick = () => this.openWardrobeModal('outfits');
    if ($('btn-wardrobe-close')) $('btn-wardrobe-close').onclick = () => this.closeWardrobeModal();
    if ($('vault-tabs')) {
      $('vault-tabs').querySelectorAll('button[data-vtab]').forEach(b => {
        b.onclick = () => this.switchVaultTab(b.dataset.vtab);
      });
    }
    if ($('btn-achievements')) $('btn-achievements').onclick = () => this.openAchievementsModal();
    if ($('btn-rankings')) $('btn-rankings').onclick = () => this.openRankingsModal('daily');
    if ($('btn-rank-close')) $('btn-rank-close').onclick = () => $('rankings-modal').classList.add('hidden');
    if ($('btn-rank-refresh')) {
      $('btn-rank-refresh').onclick = () => {
        if (this.G.rankings) {
          this.toast('🔄 جاري تحديث قائمة اللاعبين من السيرفر...');
          this.G.rankings.syncWithServer(true);
        }
      };
    }
    if ($('rank-tabs')) {
      $('rank-tabs').querySelectorAll('button[data-rcat]').forEach(b => {
        b.onclick = () => this.renderRankings(b.dataset.rcat);
      });
    }
    if ($('btn-friends')) $('btn-friends').onclick = () => this.openFriendsModal();
    if ($('btn-friends-close')) $('btn-friends-close').onclick = () => $('friends-modal').classList.add('hidden');

    if ($('inp-profile-photo')) {
      $('inp-profile-photo').onchange = (e) => {
        const file = e.target.files && e.target.files[0];
        if (!file) return;
        const reader = new FileReader();
        reader.onload = () => {
          const img = new Image();
          img.onload = () => {
            const cv = document.createElement('canvas');
            cv.width = 128; cv.height = 128;
            const ctx = cv.getContext('2d');
            const side = Math.min(img.width, img.height);
            const sx = (img.width - side) / 2, sy = (img.height - side) / 2;
            ctx.drawImage(img, sx, sy, side, side, 0, 0, 128, 128);
            this._draftPhoto = cv.toDataURL('image/jpeg', 0.8);
            if ($('btn-profile-clear-photo')) $('btn-profile-clear-photo').classList.remove('hidden');
            this.toast('📷 تم تحميل الصورة — اضغط حفظ لتطبيقها');
          };
          img.src = reader.result;
        };
        reader.readAsDataURL(file);
      };
    }

    if ($('btn-profile-clear-photo')) {
      $('btn-profile-clear-photo').onclick = () => {
        this._draftPhoto = '';
        $('btn-profile-clear-photo').classList.add('hidden');
      };
    }

    if ($('btn-profile-save')) {
      $('btn-profile-save').onclick = () => {
        const nm = ($('inp-profile-name').value || '').trim();
        const errBox = $('profile-name-err');
        const sugsBox = $('profile-name-sugs');
        if (errBox) errBox.classList.add('hidden');
        if (sugsBox) { sugsBox.classList.add('hidden'); sugsBox.innerHTML = ''; }

        const candidate = nm || DEFAULT_PLAYER_NAME;
        if (this.G.mp && typeof this.G.mp.validateName === 'function') {
          const check = this.G.mp.validateName(candidate, false);
          if (!check.ok) {
            if (errBox) {
              errBox.textContent = check.message;
              errBox.classList.remove('hidden');
            }
            if (sugsBox && Array.isArray(check.suggestions) && check.suggestions.length) {
              for (const s of check.suggestions) {
                const chip = document.createElement('button');
                chip.type = 'button';
                chip.className = 'name-sug-chip';
                chip.textContent = s;
                chip.onclick = () => {
                  $('inp-profile-name').value = s;
                  if (errBox) errBox.classList.add('hidden');
                  sugsBox.classList.add('hidden');
                };
                sugsBox.appendChild(chip);
              }
              sugsBox.classList.remove('hidden');
            }
            this.toast(check.message);
            return;
          }
        }

        this.G.profile.name = candidate;
        if (this._draftAvatar) this.G.profile.avatar = this._draftAvatar;
        if (this._draftPhoto !== undefined) this.G.profile.photo = this._draftPhoto;
        this.G.saveProfile();
        this.syncProfileUI();
        $('profile-modal').classList.add('hidden');
        this.toast('💾 تم حفظ الملف الشخصي بنجاح');
      };
    }
  }

  _rankTitleForLevel(lv) {
    if (lv >= 100) return '👑 إمبراطور القحل الأسطوري';
    if (lv >= 60)  return '🔥 أسطورة البقاء';
    if (lv >= 35)  return '⚔️ قائد النخبة';
    if (lv >= 18)  return '🎯 صائد الزومبي المحترف';
    if (lv >= 8)   return '🛡️ مقاتل البرية';
    if (lv >= 3)   return '🧭 ناجٍ متمرّس';
    return '🪖 ناجٍ مبتدئ';
  }

  syncProfileUI() {
    const p = this.G.profile;
    if (!p) return;
    if ($('lobby-player-name')) $('lobby-player-name').textContent = p.name || DEFAULT_PLAYER_NAME;
    if ($('lobby-player-id')) $('lobby-player-id').textContent = `ID: ${p.id || 'JQ-100001'}`;
    if ($('friends-my-id')) $('friends-my-id').textContent = p.id || 'JQ-100001';
    if ($('friends-my-name')) $('friends-my-name').textContent = p.name || DEFAULT_PLAYER_NAME;
    if ($('my-join-link') && this.G.mp) $('my-join-link').value = this.G.mp.getShareLink();

    // Sync Account Level & XP Bar in Lobby Profile Card
    const info = this.G.ach ? this.G.ach.getLevelInfo() : { level: 1, curXp: 0, nextXp: 100, pct: 0, totalXp: 0, rankTitle: 'ناجٍ مبتدئ' };
    if ($('lobby-lvl-badge')) $('lobby-lvl-badge').textContent = `Lv.${info.level}`;
    if ($('lobby-xp-fill')) $('lobby-xp-fill').style.width = `${Math.round(info.pct || 0)}%`;
    if ($('lobby-xp-txt')) $('lobby-xp-txt').textContent = `${info.curXp} / ${info.nextXp} XP`;

    // Sync Linked Account Badge (Guest vs Google / Discord / GitHub)
    const acct = this.G.account;
    const badge = $('lobby-acct-badge');
    if (badge) {
      if (acct && acct.isLinked()) {
        const prov = acct.getProviderInfo();
        badge.textContent = prov ? prov.name : 'مربوط';
        badge.classList.add('linked');
      } else {
        badge.textContent = 'زائر';
        badge.classList.remove('linked');
      }
    }
    const setLbl = $('settings-acct-label');
    if (setLbl && acct) {
      if (acct.isLinked()) {
        const prov = acct.getProviderInfo();
        setLbl.textContent = `✅ مربوط (${prov ? prov.name : acct.current.provider}: ${acct.current.identifier})`;
      } else {
        setLbl.textContent = '🔐 ربط الحساب واستعادة التقدم';
      }
    }

    const imgEl = $('lobby-avatar-img');
    const emEl = $('lobby-avatar-emoji');
    if (imgEl && emEl) {
      if (p.photo) {
        imgEl.src = p.photo;
        imgEl.classList.remove('hidden');
        emEl.classList.add('hidden');
      } else {
        imgEl.classList.add('hidden');
        emEl.textContent = p.avatar || '🪖';
        emEl.classList.remove('hidden');
      }
    }
  }

  // ----- First-Run One-Time Onboarding (Step 1: Language Picker -> Step 2: Account Sign-In/Link) -----
  startFirstRunOnboarding() {
    const modal = $('onboard-lang-modal');
    const grid = $('onboard-lang-grid');
    if (!modal || !grid) return;
    grid.innerHTML = '';
    const curLang = (this.G.settings && this.G.settings.lang) || 'ar';
    for (const lang of LANGUAGES) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'lang-btn' + (lang.code === curLang ? ' active' : '');
      b.innerHTML = `<span class="lflag">${lang.flag}</span><span>${lang.name}</span>`;
      b.onclick = () => {
        this.G.settings.lang = lang.code;
        this.G.saveSettings();
        applyLanguage(lang.code);
        this._renderLanguages();
        this.syncVersionLabels();
        this.syncProfileUI();
        modal.classList.add('hidden');
        // Immediately open Step 2: Account Sign-In / Linking modal!
        this.openAuthModal(true);
      };
      grid.appendChild(b);
    }
    modal.classList.remove('hidden');
  }

  // ----- Account Linking & Cross-Reinstall Restore (1-Tap Native Google Picker + Discord/GitHub Auto-Return Browser) -----
  _bindAuth() {
    const setManualProv = (prov) => {
      if (!ACCOUNT_PROVIDERS[prov]) return;
      this._authProv = prov;
      const info = ACCOUNT_PROVIDERS[prov];
      document.querySelectorAll('.auth-prov[data-mprov]').forEach(b => b.classList.toggle('active', b.dataset.mprov === prov));
      if ($('auth-hint')) $('auth-hint').textContent = info.hint;
      if ($('inp-auth-id')) $('inp-auth-id').placeholder = info.placeholder;
      if ($('auth-gh-wrap')) $('auth-gh-wrap').classList.toggle('hidden', prov !== 'github');
    };
    document.querySelectorAll('.auth-prov[data-mprov]').forEach(b => {
      b.onclick = () => {
        setManualProv(b.dataset.mprov);
        if ($('auth-msg')) $('auth-msg').classList.add('hidden');
      };
    });
    setManualProv('google');

    // 1-Tap Branded Native Provider Buttons (Google System Account Picker / Discord & GitHub Auto-Return Browser)
    const launchProvider = (prov) => {
      if (!this.G.account || !ACCOUNT_PROVIDERS[prov]) return;
      setManualProv(prov);
      const msgEl = $('auth-msg');
      const r = this.G.account.startNativeAuth(prov);
      if (r && r.launched) {
        if (msgEl) {
          msgEl.textContent = prov === 'google'
            ? '⏳ جاري فتح قائمة حسابات Google أمامك — اختر حسابك وسيسجل الدخول تلقائياً...'
            : `⏳ جاري فتح متصفح ${ACCOUNT_PROVIDERS[prov].name} — ستعود تلقائياً إلى اللعبة فور تسجيل الدخول...`;
          msgEl.className = 'auth-msg ok';
          msgEl.classList.remove('hidden');
        }
        return;
      }
      // iPhone / PC / Web browser sign-in: reveal clean provider form for instant permanent Cloud Account + Worlds restore!
      if ($('auth-manual-box')) $('auth-manual-box').classList.remove('hidden');
      if (msgEl) {
        msgEl.textContent = `🌐 أدخل حساب ${ACCOUNT_PROVIDERS[prov].name} أدناه لتسجيل الدخول واستعادة حسابك وعوالمك المحفوظة فوراً.`;
        msgEl.className = 'auth-msg ok';
        msgEl.classList.remove('hidden');
      }
      if ($('inp-auth-id')) $('inp-auth-id').focus();
    };
    document.querySelectorAll('.auth-onetap[data-prov]').forEach(b => {
      b.onclick = () => launchProvider(b.dataset.prov);
    });

    if ($('btn-auth-manual-toggle')) {
      $('btn-auth-manual-toggle').onclick = () => {
        if ($('auth-manual-box')) $('auth-manual-box').classList.toggle('hidden');
      };
    }

    const closeAuth = () => {
      if (this.G.account) this.G.account.markOnboardDone();
      if ($('auth-modal')) $('auth-modal').classList.add('hidden');
    };
    if ($('btn-auth-close')) $('btn-auth-close').onclick = closeAuth;
    if ($('btn-auth-skip')) $('btn-auth-skip').onclick = () => {
      if (this._authFirstRun) this.toast('يمكنك ربط حسابك لاحقاً في أي وقت من الملف الشخصي أو الإعدادات');
      closeAuth();
    };

    if ($('btn-auth-switch')) {
      $('btn-auth-switch').onclick = () => {
        this._authSwitching = true;
        if ($('auth-form-wrap')) $('auth-form-wrap').classList.remove('hidden');
        if ($('auth-manual-box')) $('auth-manual-box').classList.add('hidden');
      };
    }

    if ($('btn-auth-sync')) {
      $('btn-auth-sync').onclick = async () => {
        if (!this.G.account) return;
        const ok = await this.G.account.syncNow(true);
        this.toast(ok ? '☁️ تم حفظ ومزامنة حسابك وعوالمك وإعداداتك سحابياً بنجاح!' : 'يرجى ربط حساب أولاً');
      };
    }

    if ($('btn-auth-signout')) {
      $('btn-auth-signout').onclick = async () => {
        if (!this.G.account) return;
        await this.G.account.signOutToGuest();
        this._authSwitching = false;
        this.openAuthModal(false);
        this.toast('🚪 تم تسجيل الخروج — حسابك وعوالمك محفوظة سحابياً ويمكنك استعادتها بأي وقت');
      };
    }

    if ($('btn-auth-submit')) {
      $('btn-auth-submit').onclick = async () => {
        if (!this.G.account) return;
        const idVal = ($('inp-auth-id') && $('inp-auth-id').value) || '';
        const nameVal = ($('inp-auth-name') && $('inp-auth-name').value) || '';
        const tokVal = ($('inp-auth-token') && $('inp-auth-token').value) || '';
        const btn = $('btn-auth-submit');
        btn.disabled = true;
        btn.textContent = '⏳ جاري التحقق واستعادة الحساب والعوالم...';
        const res = await this.G.account.linkAccount(this._authProv, idVal, {
          displayName: nameVal,
          ghToken: tokVal,
        });
        btn.disabled = false;
        btn.textContent = '🔗 تسجيل الدخول وحفظ التقدم';
        this.onNativeAuthComplete(res);
      };
    }

    if ($('btn-auth-export')) {
      $('btn-auth-export').onclick = () => {
        if (!this.G.account) return;
        const json = this.G.account.exportBackupJSON();
        try {
          const blob = new Blob([json], { type: 'application/json' });
          const url = URL.createObjectURL(blob);
          const a = document.createElement('a');
          a.href = url;
          a.download = `jeefat-account-backup.json`;
          document.body.appendChild(a);
          a.click();
          a.remove();
          setTimeout(() => URL.revokeObjectURL(url), 1500);
          this.toast('💾 تم تصدير ملف النسخة الاحتياطية الكاملة (حساب + عوالم)!');
        } catch {
          this.toast('تعذّر تصدير الملف على هذا الجهاز');
        }
      };
    }

    if ($('inp-auth-import')) {
      $('inp-auth-import').onchange = (e) => {
        const file = e.target.files && e.target.files[0];
        if (!file || !this.G.account) return;
        const reader = new FileReader();
        reader.onload = () => {
          const res = this.G.account.importBackupJSON(reader.result);
          if (res.ok) {
            if (this.G.audio) this.G.audio.levelUp();
            this.syncProfileUI();
            if (this.renderWorlds) this.renderWorlds();
            if ($('auth-modal')) $('auth-modal').classList.add('hidden');
            this.toast(`🎉 تم استعادة النسخة الاحتياطية بنجاح! (المستوى ${res.level}${res.worldsRestored ? ` • ${res.worldsRestored} عالم` : ''})`);
          } else {
            this.toast(`❌ ${res.error || 'ملف غير صالح'}`);
          }
        };
        reader.readAsText(file);
        e.target.value = '';
      };
    }
  }

  // Called automatically when Android Google Account Picker or Web/iPhone/PC Sign-In completes!
  onNativeAuthComplete(res) {
    const msgEl = $('auth-msg');
    if (!res || !res.ok) {
      const errText = (res && res.error) || 'تم إلغاء تسجيل الدخول';
      if (msgEl) {
        msgEl.textContent = errText;
        msgEl.className = 'auth-msg';
        msgEl.classList.remove('hidden');
      }
      if (!$('auth-modal') || $('auth-modal').classList.contains('hidden')) {
        this.toast(`⚠️ ${errText}`);
      }
      return;
    }
    if (msgEl) msgEl.classList.add('hidden');
    this.syncProfileUI();
    if (this.renderWorlds) this.renderWorlds();
    if ($('auth-modal')) $('auth-modal').classList.add('hidden');
    const provName = (ACCOUNT_PROVIDERS[res.provider] && ACCOUNT_PROVIDERS[res.provider].name) || res.provider || '';
    if (res.restored) {
      if (this.G.audio) this.G.audio.levelUp();
      const wTxt = res.worldsRestored > 0 ? ` و ${res.worldsRestored} عالم محفوظ` : '';
      this.toast(`🎉 مرحباً بعودتك! تم استعادة المستوى ${res.level} (${res.unlockedCount} إنجاز${wTxt}) تلقائياً`);
    } else {
      if (this.G.audio) this.G.audio.achievement();
      this.toast(`✅ تم تسجيل الدخول بحساب ${provName} وحفظ حسابك وعوالمك سحابياً!`);
    }
  }

  openAuthModal(isFirstRun = false) {
    this._authFirstRun = !!isFirstRun;
    this._authSwitching = false;
    const modal = $('auth-modal');
    if (!modal) return;
    const acct = this.G.account;
    const linked = !!(acct && acct.isLinked());

    if ($('auth-step-pill')) $('auth-step-pill').classList.toggle('hidden', !isFirstRun);
    const _lang = (this.G.settings && this.G.settings.lang) || 'ar';
    if ($('btn-auth-skip')) $('btn-auth-skip').textContent = isFirstRun ? tr('continue_guest', _lang) : tr('close', _lang);
    if ($('auth-msg')) $('auth-msg').classList.add('hidden');
    if ($('auth-manual-box')) $('auth-manual-box').classList.add('hidden');
    if ($('inp-auth-id')) $('inp-auth-id').value = '';
    if ($('inp-auth-name')) $('inp-auth-name').value = (this.G.profile && this.G.profile.name && this.G.profile.name !== DEFAULT_PLAYER_NAME) ? this.G.profile.name : '';
    if ($('inp-auth-token')) $('inp-auth-token').value = '';

    if (linked) {
      const prov = acct.getProviderInfo();
      const lvl = this.G.ach ? this.G.ach.getLevelInfo() : { level: 1, totalXp: 0 };
      const done = this.G.ach ? this.G.ach.unlocked.size : 0;
      if ($('auth-linked-info')) {
        $('auth-linked-info').innerHTML =
          `✅ <b>حسابك مربوط بنجاح عبر ${prov ? prov.name : acct.current.provider}</b><br>` +
          `📧 المعرّف: <b>${acct.current.identifier}</b><br>` +
          `⭐ المستوى: <b>Lv.${lvl.level}</b> • الخبرة: <b>${lvl.totalXp.toLocaleString('en-US')} XP</b> • الإنجازات: <b>${done}</b>`;
      }
      if ($('auth-linked-box')) $('auth-linked-box').classList.remove('hidden');
      if ($('auth-form-wrap')) $('auth-form-wrap').classList.add('hidden');
    } else {
      if ($('auth-linked-box')) $('auth-linked-box').classList.add('hidden');
      if ($('auth-form-wrap')) $('auth-form-wrap').classList.remove('hidden');
    }

    modal.classList.remove('hidden');
  }

  // ----- Full-Screen 1,000 Achievements Modal + Live Unlock / Level Up Banners -----
  _bindAchievements() {
    if ($('btn-ach-close')) $('btn-ach-close').onclick = () => $('achievements-modal').classList.add('hidden');
    if ($('btn-ach-more')) {
      $('btn-ach-more').onclick = () => {
        this._achLimit += 80;
        this.renderAchievements(this._achCat, false);
      };
    }
  }

  openAchievementsModal() {
    this._achCat = 'all';
    this._achLimit = 60;
    this.renderAchievements('all', true);
    if ($('achievements-modal')) $('achievements-modal').classList.remove('hidden');
  }

  // ----- Full-Screen Live Real-Players Rankings Modal (🏅 التصنيف — Real Players ONLY!) -----
  openRankingsModal(cat = 'daily') {
    this._rankCat = cat || 'daily';
    this.renderRankings(this._rankCat);
    if ($('rankings-modal')) $('rankings-modal').classList.remove('hidden');
    if (this.G.rankings) this.G.rankings.syncWithServer(true);
  }

  onRankingsUpdated() {
    const modal = $('rankings-modal');
    if (modal && !modal.classList.contains('hidden')) {
      this.renderRankings(this._rankCat || 'daily');
    }
  }

  renderRankings(cat = 'daily') {
    if (!this.G.rankings) return;
    this._rankCat = cat;
    const board = this.G.rankings.getBoard(cat);
    const tabMeta = RANKING_TABS.find(t => t.id === board.category) || RANKING_TABS[0];

    if ($('rank-tabs')) {
      $('rank-tabs').querySelectorAll('button[data-rcat]').forEach(b => {
        b.classList.toggle('active', b.dataset.rcat === board.category);
      });
    }

    // Live Server Status Pill (#rank-server-status)
    const srvEl = $('rank-server-status');
    if (srvEl) {
      srvEl.classList.remove('online', 'offline');
      if (board.serverState === 'online') {
        srvEl.classList.add('online');
        srvEl.textContent = `🟢 متصل بالسيرفر • ${board.totalPlayers} لاعب حقيقي (${board.onlineCount} متصل)`;
      } else if (board.serverState === 'syncing') {
        srvEl.textContent = '⏳ جاري المزامنة مع السيرفر...';
      } else if (board.serverState === 'offline') {
        srvEl.classList.add('offline');
        srvEl.textContent = `⚠️ وضع محلي (${board.totalPlayers} لاعب) — تحقّق من الإنترنت`;
      } else {
        srvEl.textContent = `🌐 ${board.totalPlayers} لاعب حقيقي`;
      }
    }

    const esc = (s) => String(s || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    const primaryMetric = (e) => {
      if (board.category === 'kills') return `☠️ ${e.kills.toLocaleString('en-US')} زومبي`;
      if (board.category === 'online') return `⏱️ ${formatDurationAr(e.onlineSec)}`;
      return `🔥 ${formatDurationAr(e.dailySec)}`;
    };

    // Header for tall left players list (#rank-list-title & #rank-list-count)
    if ($('rank-list-title')) $('rank-list-title').textContent = `📋 قائمة اللاعبين — ${tabMeta.icon} ${tabMeta.label}`;
    if ($('rank-list-count')) $('rank-list-count').textContent = `${board.totalPlayers} لاعب حقيقي • ${board.onlineCount} متصل`;

    // Crystal-Clear Full-Height List of ALL Real Players (#1 .. #N) on LEFT side (zero blocking podium box!)
    const listEl = $('rank-list');
    if (listEl) {
      listEl.innerHTML = '';
      const frag = document.createDocumentFragment();
      const lang = (this.G.settings && this.G.settings.lang) || 'ar';
      if (!board.myRanked) {
        const gate = document.createElement('div');
        gate.className = 'rank-auth-gate';
        gate.innerHTML = `<span>${esc(tr('rank_login_required', lang))}</span><button type="button" class="btn-sm save-sm" id="btn-rank-login-now">${esc(tr('rank_login_btn', lang))}</button>`;
        frag.appendChild(gate);
        setTimeout(() => {
          const b = $('btn-rank-login-now');
          if (b) b.onclick = () => {
            if ($('rankings-modal')) $('rankings-modal').classList.add('hidden');
            this.openAuthModal(false);
          };
        }, 0);
      }
      if (!board.list.length) {
        const empty = document.createElement('div');
        empty.className = 'rank-real-note';
        empty.textContent = tr('rank_empty', lang);
        frag.appendChild(empty);
      }
      const medals = ['🥇', '🥈', '🥉'];
      for (let i = 0; i < board.list.length; i++) {
        const e = board.list[i];
        const row = document.createElement('div');
        const topCls = e.rank === 1 ? ' r1' : e.rank === 2 ? ' r2' : e.rank === 3 ? ' r3' : '';
        row.className = `rank-row${topCls}${e.isMe ? ' me' : ''}`;
        const rankLabel = e.rank <= 3 ? `${medals[e.rank - 1]} #${e.rank}` : `#${e.rank}`;
        const statusHtml = e.online
          ? '<span class="rr-dot-on">🟢 متصل الآن</span>'
          : `<span class="rr-dot-off">⚪ آخر ظهور: ${esc(e.lastSeenText || 'غير متصل')}</span>`;
        row.innerHTML = `
          <div class="rr-left">
            <div class="rr-num">${rankLabel}</div>
            <div class="rr-av">${esc(e.avatar || '🪖')}</div>
            <div class="rr-info">
              <div class="rr-name">
                <span>${esc(e.name)}</span>
                <span class="rr-lv">Lv.${e.level}</span>
                ${e.isMe ? '<span class="rr-me-tag">أنت</span>' : ''}
              </div>
              <div class="rr-meta">
                ${statusHtml}
                <span>🔥 سلسلة ${e.streak} يوم</span>
              </div>
              <div class="rr-pills">
                <span class="rr-pill${board.category === 'daily' ? ' hi' : ''}">🔥 اليوم: ${formatDurationAr(e.dailySec)}</span>
                <span class="rr-pill${board.category === 'kills' ? ' hi' : ''}">☠️ الزومبي: ${e.kills.toLocaleString('en-US')}</span>
                <span class="rr-pill${board.category === 'online' ? ' hi' : ''}">⏱️ الاتصال: ${formatDurationAr(e.onlineSec)}</span>
              </div>
            </div>
          </div>
          <div class="rr-right">
            <div class="rr-score">${primaryMetric(e)}</div>
            <div class="rr-subscore">${tabMeta.metricLabel}</div>
          </div>`;
        frag.appendChild(row);
      }

      const note = document.createElement('div');
      note.className = 'rank-real-note';
      note.textContent = board.totalPlayers <= 1
        ? '🌐 يعرض التصنيف اللاعبين الحقيقيين فقط الذين ثبّتوا «Zombie Dayjur» — أنت حالياً في الصدارة! أي لاعب حقيقي آخر يفتح اللعبة سيظهر هنا تلقائياً.'
        : `🌐 يعرض التصنيف ${board.totalPlayers} لاعب حقيقي فقط ثبّتوا «Zombie Dayjur» — تتحدث القائمة تلقائياً عبر السيرفر المباشر.`;
      frag.appendChild(note);
      listEl.appendChild(frag);
    }

    // Compact "Your Current Rank" Summary Card on RIGHT Sidebar
    const myBar = $('rank-my-bar');
    if (myBar && board.myEntry) {
      const me = board.myEntry;
      myBar.innerHTML = `
        <div>🏅 ترتيبك: <b>#${board.myRank}</b> من ${board.totalPlayers}</div>
        <div style="font-size:11.5px;color:#cbd5e1;">${esc(me.avatar || '🪖')} ${esc(me.name)}</div>
        <div class="rank-my-stats">
          <span>🔥 اليوم: ${formatDurationAr(me.dailySec)}</span>
          <span>☠️ الزومبي: ${me.kills.toLocaleString('en-US')}</span>
          <span>⏱️ اتصالك: ${formatDurationAr(me.onlineSec)}</span>
        </div>`;
    }
  }

  renderAchievements(cat = 'all', resetLimit = true) {
    const ach = this.G.ach;
    if (!ach) return;
    this._achCat = cat;
    if (resetLimit) this._achLimit = 60;

    const info = ach.getLevelInfo();
    const totalCount = ach.getTotalCount();
    const doneCount = ach.unlocked.size;

    if ($('ach-level-num')) $('ach-level-num').textContent = String(info.level);
    if ($('ach-rank-title')) $('ach-rank-title').textContent = info.rankTitle || this._rankTitleForLevel(info.level);
    if ($('ach-done-count')) $('ach-done-count').textContent = `${doneCount} / ${totalCount} إنجاز`;
    if ($('ach-xp-fill')) $('ach-xp-fill').style.width = `${Math.round(info.pct || 0)}%`;
    if ($('ach-xp-label')) $('ach-xp-label').textContent = `${(info.curXp || 0).toLocaleString('en-US')} / ${(info.nextXp || 100).toLocaleString('en-US')} XP للمستوى التالي`;
    if ($('ach-total-xp')) $('ach-total-xp').textContent = `إجمالي الخبرة: ${(info.totalXp || 0).toLocaleString('en-US')} XP`;

    // Category filter chips (uses ACHIEVEMENT_CATEGORIES directly: all, done + 10 survival categories)
    const catsBox = $('ach-cats');
    if (catsBox) {
      catsBox.innerHTML = '';
      for (const c of ACHIEVEMENT_CATEGORIES) {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'ach-cat-btn' + (c.id === cat ? ' active' : '');
        const suffix = c.id === 'all' ? ` (${totalCount})` : (c.id === 'done' ? ` (${doneCount})` : '');
        b.textContent = `${c.icon} ${c.name}${suffix}`;
        b.onclick = () => this.renderAchievements(c.id, true);
        catsBox.appendChild(b);
      }
    }

    // Filtered list with ultra-fast paginated rendering (60 cards per batch -> <15ms!)
    const allList = ach.getAll();
    const filtered = allList.filter(a => {
      if (cat === 'all') return true;
      if (cat === 'done') return ach.unlocked.has(a.id);
      return a.cat === cat;
    });

    const listEl = $('ach-list');
    if (listEl) {
      listEl.innerHTML = '';
      if (!filtered.length) {
        listEl.innerHTML = '<div class="empty">لا توجد إنجازات مكتملة بعد في هذا القسم — ابدأ اللعب لفتح أول إنجاز وكسب XP!</div>';
      } else {
        const frag = document.createDocumentFragment();
        const slice = filtered.slice(0, this._achLimit);
        for (const a of slice) {
          const done = ach.unlocked.has(a.id);
          const prog = ach.getProgress(a);
          const pct = Math.round(prog.pct * 100);
          const card = document.createElement('div');
          card.className = 'ach-card' + (done ? ' done' : '');
          card.innerHTML = `
            <div class="ach-c-ico">${done ? '✅' : a.icon}</div>
            <div class="ach-c-body">
              <div class="ach-c-top">
                <span class="ach-c-title">${a.title}</span>
                <span class="ach-xp-pill">+${a.xp} XP</span>
              </div>
              <div class="ach-c-desc">${a.desc}</div>
              <div class="ach-prog-row">
                <div class="ach-prog-track"><div class="ach-prog-fill" style="width:${pct}%"></div></div>
                <span class="ach-prog-txt">${prog.cur.toLocaleString('en-US')} / ${prog.target.toLocaleString('en-US')}</span>
              </div>
            </div>`;
          frag.appendChild(card);
        }
        listEl.appendChild(frag);
      }
    }

    const moreBtn = $('btn-ach-more');
    if (moreBtn) {
      const rem = filtered.length - this._achLimit;
      if (rem > 0) {
        moreBtn.classList.remove('hidden');
        moreBtn.textContent = `⬇️ عرض المزيد (متبقي ${rem} إنجاز)`;
      } else {
        moreBtn.classList.add('hidden');
      }
    }
  }

  showAchievementUnlock(unlockedList, levelUpInfo = null) {
    if (Array.isArray(unlockedList)) {
      for (const a of unlockedList.slice(0, 4)) {
        this._achQueue.push({ kind: 'ach', icon: a.icon || '🏆', kicker: '🏆 تم إتمام إنجاز!', title: a.title, xp: `+${a.xp} XP` });
      }
      if (unlockedList.length > 4) {
        const restXp = unlockedList.slice(4).reduce((s, x) => s + (x.xp || 0), 0);
        this._achQueue.push({ kind: 'ach', icon: '🌟', kicker: '🏆 إنجازات متعددة!', title: `+${unlockedList.length - 4} إنجازات إضافية`, xp: `+${restXp} XP` });
      }
    }
    if (levelUpInfo && levelUpInfo.to > levelUpInfo.from) {
      this._achQueue.push({
        kind: 'lvl',
        icon: '⬆️',
        kicker: '🎉 ارتفع مستوى حسابك!',
        title: `المستوى ${levelUpInfo.to} — ${this._rankTitleForLevel(levelUpInfo.to)}`,
        xp: `LV.${levelUpInfo.to}`,
      });
    }
    this.syncProfileUI();
    if ($('achievements-modal') && !$('achievements-modal').classList.contains('hidden')) {
      this.renderAchievements(this._achCat, false);
    }
    this._pumpAchBanner();
  }

  _pumpAchBanner() {
    if (this._achBannerBusy || !this._achQueue.length) return;
    const banner = $('ach-banner');
    if (!banner) { this._achQueue.length = 0; return; }
    this._achBannerBusy = true;
    const item = this._achQueue.shift();
    if ($('ach-b-ico')) $('ach-b-ico').textContent = item.icon;
    if ($('ach-b-kicker')) $('ach-b-kicker').textContent = item.kicker;
    if ($('ach-b-title')) $('ach-b-title').textContent = item.title;
    if ($('ach-b-xp')) $('ach-b-xp').textContent = item.xp;
    banner.classList.toggle('level-up', item.kind === 'lvl');
    banner.classList.remove('hidden');
    if (this.G.audio) {
      if (item.kind === 'lvl') this.G.audio.levelUp();
      else this.G.audio.achievement();
    }
    setTimeout(() => {
      banner.classList.add('hidden');
      this._achBannerBusy = false;
      if (this._achQueue.length) setTimeout(() => this._pumpAchBanner(), 140);
    }, 2600);
  }

  // Real-Time Circular Camera Lens Flare (Sun & Moon, Medium+) + Sun-Glare Eye Adaptation Veil (High+)
  updateOpticalOverlay(flare, sunGlare = 0) {
    const flEl = $('lens-flare');
    if (flEl) {
      if (!flare || !flare.active || (flare.strength || 0) < 0.02) {
        if (!flEl.classList.contains('hidden')) flEl.classList.add('hidden');
      } else {
        if (flEl.classList.contains('hidden')) flEl.classList.remove('hidden');
        flEl.classList.toggle('moon', flare.kind === 'moon');
        flEl.classList.toggle('blood', flare.kind === 'blood');
        const str = clamp(flare.strength, 0, 1);
        const sx = flare.sx;
        const sy = flare.sy;
        flEl.style.opacity = str.toFixed(3);
        const core = $('lf-core');
        if (core) {
          core.style.left = `${(sx * 100).toFixed(2)}%`;
          core.style.top = `${(sy * 100).toFixed(2)}%`;
          core.style.transform = `translate(-50%, -50%) scale(${(0.82 + str * 0.36).toFixed(3)})`;
        }
        const axisT = [0.65, 0.25, -0.20, -0.58, -0.95];
        for (let i = 0; i < axisT.length; i++) {
          const ring = $(`lf-r${i + 1}`);
          if (!ring) continue;
          const t = axisT[i];
          const rx = (0.5 + (sx - 0.5) * t) * 100;
          const ry = (0.5 + (sy - 0.5) * t) * 100;
          ring.style.left = `${rx.toFixed(2)}%`;
          ring.style.top = `${ry.toFixed(2)}%`;
          ring.style.opacity = (str * (0.85 - i * 0.08)).toFixed(3);
        }
      }
    }
    const veil = $('sun-adapt-veil');
    if (veil) {
      const g = clamp((sunGlare || 0) * 0.85, 0, 0.85);
      veil.style.opacity = g < 0.005 ? '0' : g.toFixed(3);
    }
  }

  openProfileModal() {
    const p = this.G.profile;
    const lang = (this.G.settings && this.G.settings.lang) || 'ar';
    this._draftAvatar = p.avatar || '🪖';
    this._draftPhoto = p.photo || '';
    $('inp-profile-name').value = p.name || DEFAULT_PLAYER_NAME;
    if ($('profile-name-err')) $('profile-name-err').classList.add('hidden');
    if ($('profile-name-sugs')) $('profile-name-sugs').classList.add('hidden');
    if ($('btn-profile-clear-photo')) $('btn-profile-clear-photo').classList.toggle('hidden', !p.photo);

    // Populate Pro Shooter Tactical Operator Banner & Combat Stats
    const lvlInfo = (this.G.ach && this.G.ach.getLevelInfo) ? this.G.ach.getLevelInfo() : { level: 1, totalXp: 0, curXp: 0, nextXp: 100 };
    const lv = lvlInfo.level || 1;
    const tier = lv >= 50 ? '👑 أسطورة' : lv >= 30 ? '⚔️ قائد' : lv >= 15 ? '🎯 قناص محترف' : lv >= 6 ? '🔥 مقاتل' : '🛡️ مجنّد';
    if ($('op-display-name')) $('op-display-name').textContent = p.name || DEFAULT_PLAYER_NAME;
    if ($('op-tier-pill')) $('op-tier-pill').textContent = tier;
    if ($('op-lvl-badge')) $('op-lvl-badge').textContent = `Lv.${lv}`;
    if ($('op-player-id')) $('op-player-id').textContent = p.id || 'JQ-100001';
    if ($('op-avatar-img') && $('op-avatar-em')) {
      if (p.photo) {
        $('op-avatar-img').src = p.photo;
        $('op-avatar-img').classList.remove('hidden');
        $('op-avatar-em').classList.add('hidden');
      } else {
        $('op-avatar-img').classList.add('hidden');
        $('op-avatar-em').textContent = p.avatar || '🪖';
        $('op-avatar-em').classList.remove('hidden');
      }
    }
    const pct = lvlInfo.nextXp > 0 ? Math.min(100, Math.round(((lvlInfo.curXp || 0) / lvlInfo.nextXp) * 100)) : 100;
    if ($('op-xp-fill')) $('op-xp-fill').style.width = `${pct}%`;
    if ($('op-xp-text')) $('op-xp-text').textContent = `${(lvlInfo.curXp || 0).toLocaleString('en-US')} / ${(lvlInfo.nextXp || 100).toLocaleString('en-US')} XP`;

    const provBadge = $('op-prov-badge');
    if (provBadge) {
      const acct = this.G.account;
      if (acct && acct.isLinked()) {
        const prov = acct.getProviderInfo();
        provBadge.className = 'op-prov-badge linked';
        provBadge.textContent = `✓ ${prov ? prov.name : acct.current.provider}`;
      } else {
        provBadge.className = 'op-prov-badge guest';
        provBadge.textContent = tr('prof_guest_badge', lang);
      }
    }
    const rk = this.G.rankings;
    const kills = rk ? rk.getPlayerEntry().kills : ((this.G.ach && this.G.ach.stats && this.G.ach.stats.kills) || 0);
    const achDone = this.G.ach ? this.G.ach.unlocked.size : 0;
    const playSec = rk ? (rk.data.totalOnlineSec || 0) : 0;
    const board = rk ? rk.getBoard('kills') : null;
    if ($('op-stat-kills')) $('op-stat-kills').textContent = Number(kills || 0).toLocaleString('en-US');
    if ($('op-stat-ach')) $('op-stat-ach').textContent = `${achDone} / 1000`;
    if ($('op-stat-time')) $('op-stat-time').textContent = formatDurationAr(playSec);
    if ($('op-stat-rank')) $('op-stat-rank').textContent = (board && board.myRanked && board.myRank > 0) ? `#${board.myRank}` : tr('prof_unranked', lang);
    if ($('btn-op-copy-id')) {
      $('btn-op-copy-id').onclick = () => {
        if (this.G.mp && this.G.mp.copyMyId) this.G.mp.copyMyId();
        else this.toast(`📋 ${p.id || 'JQ-100001'}`);
      };
    }

    const grid = $('avatar-grid');
    grid.innerHTML = '';
    for (const av of AVATARS) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'av-opt' + (av === this._draftAvatar ? ' active' : '');
      b.textContent = av;
      b.onclick = () => {
        this._draftAvatar = av;
        this._draftPhoto = '';
        if ($('btn-profile-clear-photo')) $('btn-profile-clear-photo').classList.add('hidden');
        if ($('op-avatar-img')) $('op-avatar-img').classList.add('hidden');
        if ($('op-avatar-em')) { $('op-avatar-em').textContent = av; $('op-avatar-em').classList.remove('hidden'); }
        grid.querySelectorAll('.av-opt').forEach(x => x.classList.toggle('active', x === b));
      };
      grid.appendChild(b);
    }
    $('profile-modal').classList.remove('hidden');
  }

  // ----- v1.6.0 Full Online + Offline LAN Friends, Invites, Chat & Voice UI -----
  _bindMultiplayer() {
    const G = this.G;

    // Top-Right Live Game Invite Bar (Accept -> Loading Screen -> Friend's World | Decline -> Hide!)
    if ($('btn-inv-accept')) {
      $('btn-inv-accept').onclick = () => { if (G.mp) G.mp.acceptInvite(); };
    }
    if ($('btn-inv-decline')) {
      $('btn-inv-decline').onclick = () => { if (G.mp) G.mp.declineInvite(); };
    }

    // Persistent Customizable Comms Dock (Lobby & Inside World!)
    if ($('btn-chat-toggle')) {
      $('btn-chat-toggle').onclick = () => {
        if (this.editorMode) return;
        const panel = $('chat-panel');
        if (!panel) return;
        const willOpen = panel.classList.contains('hidden');
        panel.classList.toggle('hidden', !willOpen);
        if (G.mp) G.mp.setChatOpen(willOpen);
      };
    }
    if ($('btn-chat-close')) {
      $('btn-chat-close').onclick = () => {
        if ($('chat-panel')) $('chat-panel').classList.add('hidden');
        if (G.mp) G.mp.setChatOpen(false);
      };
    }
    if ($('btn-chat-send')) {
      const doSend = () => {
        const inp = $('inp-chat');
        if (!inp || !G.mp) return;
        if (G.mp.sendChat(inp.value)) inp.value = '';
      };
      $('btn-chat-send').onclick = doSend;
      if ($('inp-chat')) {
        $('inp-chat').addEventListener('keydown', (e) => {
          if (e.key === 'Enter') { e.preventDefault(); doSend(); }
        });
      }
    }
    document.querySelectorAll('.chat-q').forEach(btn => {
      btn.onclick = () => { if (G.mp) G.mp.sendChat(btn.dataset.q || btn.textContent); };
    });

    if ($('btn-mic-toggle')) {
      $('btn-mic-toggle').onclick = () => {
        if (this.editorMode) return;
        if (G.mp) G.mp.toggleMic();
      };
    }
    if ($('btn-spk-toggle')) {
      $('btn-spk-toggle').onclick = () => {
        if (this.editorMode) return;
        if (G.mp) G.mp.toggleSpeaker();
      };
    }

    // Friends Hub Tabs & Actions
    document.querySelectorAll('.ftab').forEach(btn => {
      btn.onclick = () => this._selectFriendsTab(btn.dataset.ftab || 'friends');
    });
    if ($('btn-copy-my-id')) $('btn-copy-my-id').onclick = () => { if (G.mp) G.mp.copyMyId(); };
    if ($('btn-share-invite')) $('btn-share-invite').onclick = () => { if (G.mp) G.mp.shareInvite(); };
    if ($('btn-room-share')) $('btn-room-share').onclick = () => { if (G.mp) G.mp.shareInvite(); };
    if ($('btn-leave-room')) $('btn-leave-room').onclick = () => { if (G.mp) G.mp.leaveRoom(); };
    if ($('btn-copy-join-link')) $('btn-copy-join-link').onclick = () => { if (G.mp) G.mp.copyJoinLink(); };
    if ($('btn-share-join-link')) $('btn-share-join-link').onclick = () => { if (G.mp) G.mp.shareInvite(); };
    if ($('btn-friends-link-acct')) {
      $('btn-friends-link-acct').onclick = () => {
        $('friends-modal').classList.add('hidden');
        this.openAuthModal(false);
      };
    }

    const showAddMsg = (msg, ok) => {
      const box = $('add-friend-msg');
      if (!box) return;
      box.textContent = msg;
      box.classList.remove('hidden', 'ok', 'err');
      box.classList.add(ok ? 'ok' : 'err');
    };

    // Add Friend #1: By Join Link
    if ($('btn-add-by-link')) {
      $('btn-add-by-link').onclick = async () => {
        if (!G.mp) return;
        const inp = $('inp-join-link');
        const res = await G.mp.addFriendFromLink(inp ? inp.value : '');
        showAddMsg(res.message || '', !!res.ok);
        this.toast(res.message || '');
        if (res.ok && inp) {
          inp.value = '';
          this.syncMultiplayerUI();
        }
      };
    }

    // Add Friend #2: By Player ID or Username
    if ($('btn-add-by-id')) {
      $('btn-add-by-id').onclick = async () => {
        if (!G.mp) return;
        const inp = $('inp-add-friend-id');
        const res = await G.mp.addFriendByIdOrName(inp ? inp.value : '');
        showAddMsg(res.message || '', !!res.ok);
        this.toast(res.message || '');
        if (res.ok && inp) {
          inp.value = '';
          this.syncMultiplayerUI();
        }
      };
    }

    // Offline / Local Wi-Fi Manual IP Connect
    if ($('btn-lan-connect')) {
      $('btn-lan-connect').onclick = () => {
        if (!G.mp) return;
        const inp = $('inp-lan-ip');
        const res = G.mp.connectLanByIp(inp ? inp.value : '');
        this.toast(res.message || '');
        if (res.ok && inp) inp.value = '';
      };
    }
  }

  _selectFriendsTab(tab = 'friends') {
    this._friendsTab = tab;
    document.querySelectorAll('.ftab').forEach(b => b.classList.toggle('active', b.dataset.ftab === tab));
    ['friends', 'add', 'lan'].forEach(k => {
      const el = $(`fpanel-${k}`);
      if (el) el.classList.toggle('hidden', k !== tab);
    });
    this.syncMultiplayerUI();
  }

  openFriendsModal(tab = 'friends') {
    this.syncProfileUI();
    if (this.G.rankings) this.G.rankings.syncWithServer(false);
    if (this.G.mp && typeof this.G.mp.pollInboxNow === 'function') this.G.mp.pollInboxNow();
    $('friends-modal').classList.remove('hidden');
    this._selectFriendsTab(tab || this._friendsTab || 'friends');
  }

  showInviteBanner(inv) {
    const bar = $('invite-banner');
    if (!bar || !inv) return;
    if ($('inv-avatar')) $('inv-avatar').textContent = inv.fromAvatar || '🪖';
    if ($('inv-sender-name')) $('inv-sender-name').textContent = inv.fromName || 'صديق';
    if ($('inv-net-tag')) {
      $('inv-net-tag').textContent = inv.transport === 'lan' ? '📶 واي فاي محلي' : '🌐 أونلاين';
    }
    if ($('inv-prompt-txt')) {
      $('inv-prompt-txt').textContent = inv.inWorld
        ? 'هل تريد الانضمام إلى التجربة معه في عالمه؟'
        : 'هل تريد الانضمام إلى التجربة معه في فرقته؟';
    }
    if ($('inv-world-meta')) {
      $('inv-world-meta').textContent = inv.inWorld
        ? `🌍 ${inv.worldName || 'عالم صديقك'} • غرفة ${inv.roomCode || ''}`
        : `🏠 اللوبي الجماعي • غرفة ${inv.roomCode || ''}`;
    }
    bar.classList.remove('hidden');
  }

  hideInviteBanner() {
    if ($('invite-banner')) $('invite-banner').classList.add('hidden');
  }

  _syncCommsDockVisibility() {
    const dock = $('comms-dock');
    if (!dock) return;
    const edFoot = this.editorMode === 'foot';
    const mp = this.G && this.G.mp;
    const hasCoopRoom = !!(mp && (mp.roomCode || (mp.remotePlayers && mp.remotePlayers.size > 0)));
    const shouldShow = (hasCoopRoom && this.editorMode !== 'drive') || edFoot;
    dock.classList.toggle('hidden', !shouldShow);
    ['btn-chat-toggle', 'btn-mic-toggle', 'btn-spk-toggle'].forEach((id) => {
      if ($(id)) $(id).classList.toggle('hidden', !shouldShow);
    });
    if (!shouldShow && $('chat-panel')) {
      $('chat-panel').classList.add('hidden');
    }
  }

  syncMultiplayerUI() {
    this._syncCommsDockVisibility();
    const mp = this.G.mp;
    if (!mp) return;
    const st = mp.getStatusSummary();
    const lang = (this.G.settings && this.G.settings.lang) || 'ar';

    // Sync Lobby Play Button for Co-Op Guest (waits for Host to enter world automatically!)
    const playBtn = $('btn-play');
    if (playBtn) {
      const isLobbyGuest = !this.G.started && !!mp.roomCode && !mp.isHost;
      playBtn.classList.toggle('waiting-host', isLobbyGuest);
      playBtn.textContent = isLobbyGuest
        ? (tr('waiting_host_play', lang) || '⏳ بانتظار المضيف...')
        : (tr('play_now', lang) || '▶ العب الآن');
    }

    // Sync Comms Dock Mic, Speaker & Unread Badge
    const micBtn = $('btn-mic-toggle');
    if (micBtn) {
      micBtn.classList.toggle('mic-live', !!st.micActive);
      micBtn.textContent = st.micActive ? '🎙️' : '🎤';
    }
    const spkBtn = $('btn-spk-toggle');
    if (spkBtn) {
      spkBtn.classList.toggle('spk-off', !st.speakerEnabled);
      spkBtn.textContent = st.speakerEnabled ? '🔊' : '🔇';
    }

    if ($('friends-online-pill')) {
      $('friends-online-pill').textContent = st.requestsCount > 0
        ? `🔔 ${st.requestsCount}`
        : (st.roomCode ? '🟢 في غرفة' : '🧪 تجريبي');
    }

    // Zero-stutter gating: ONLY rebuild heavy Friends/LAN modal DOM lists when #friends-modal is actually visible!
    const friendsModal = $('friends-modal');
    const friendsVisible = !!(friendsModal && !friendsModal.classList.contains('hidden'));
    if (friendsVisible) {
      const friendsNet = $('friends-net-pill');
      if (friendsNet) {
        friendsNet.textContent = st.roomCode
          ? (st.mode === 'lan' ? `📶 واي فاي محلي • ${st.pingMs || 4}ms` : `🌐 غرفة ${st.roomCode} • ${st.squadCount}/6`)
          : (st.online ? '🟢 متصل بالإنترنت' : '🔴 لا يوجد اتصال بالإنترنت');
      }
      if ($('ftab-req-badge')) {
        $('ftab-req-badge').textContent = String(st.requestsCount);
        $('ftab-req-badge').classList.toggle('hidden', st.requestsCount <= 0);
      }
      if ($('ftab-lan-badge')) {
        $('ftab-lan-badge').textContent = String(st.lanPeersCount);
        $('ftab-lan-badge').classList.toggle('hidden', st.lanPeersCount <= 0);
      }
      if ($('my-join-link')) $('my-join-link').value = mp.getShareLink();
      if ($('lan-my-ip')) $('lan-my-ip').textContent = st.localIp || 'واي فاي محلي نشط';

      // Guest Online Eligibility Warning Banner inside Add Friend tab
      const guestWarn = $('friends-guest-warn');
      if (guestWarn) {
        const elig = mp.checkOnlineEligibility();
        guestWarn.classList.toggle('hidden', elig.ok);
      }

      // Active Squad Room Box
      const roomBox = $('friends-room-box');
      if (roomBox) {
        if (st.roomCode) {
          roomBox.classList.remove('hidden');
          if ($('friends-room-title')) $('friends-room-title').textContent = `🏠 غرفة ${st.roomCode} (${st.squadCount} / 6 لاعبين)`;
          if ($('friends-room-meta')) {
            $('friends-room-meta').textContent = st.mode === 'lan'
              ? `📶 اتصال محلي مباشر • بنق ${st.pingMs || 4}ms`
              : `🌐 اتصال أونلاين • ${st.pingMs ? 'بنق ' + st.pingMs + 'ms' : 'جاهز للعب'}`;
          }
        } else {
          roomBox.classList.add('hidden');
        }
      }

      this.renderFriendsList();
      this.renderLanPeers();
    }

    this.renderChatMessages();
    if (this.pauseOpen) this.renderPauseFriends();
  }

  renderFriendsList() {
    const mp = this.G.mp;
    if (!mp) return;

    // Incoming Friend Requests
    const reqWrap = $('friends-req-wrap');
    const reqList = $('friends-req-list');
    if (reqWrap && reqList) {
      reqWrap.classList.toggle('hidden', mp.friendRequests.length === 0);
      reqList.innerHTML = '';
      for (const r of mp.friendRequests) {
        const row = document.createElement('div');
        row.className = 'friend-row';
        row.innerHTML = `<div class="fr-left"><span class="fr-av">${r.avatar || '🪖'}</span><div class="fr-meta"><span class="fr-name">${r.name}</span><span class="fr-sub">ID: ${r.id} • Lv.${r.level || 1}</span></div></div>`;
        const acts = document.createElement('div');
        acts.className = 'fr-acts';
        const acc = document.createElement('button');
        acc.className = 'btn-sm save-sm';
        acc.textContent = '✅ قبول';
        acc.onclick = () => mp.acceptFriendRequest(r.id);
        const dec = document.createElement('button');
        dec.className = 'btn-sm del-sm';
        dec.textContent = '✕';
        dec.onclick = () => mp.declineFriendRequest(r.id);
        acts.append(acc, dec);
        row.appendChild(acts);
        reqList.appendChild(row);
      }
    }

    const list = $('friends-list');
    if (!list) return;
    if ($('friends-count-lbl')) $('friends-count-lbl').textContent = `${mp.friends.length} صديق`;
    list.innerHTML = '';
    if (mp.pendingInvite && mp.pendingInvite.roomCode) {
      const inv = mp.pendingInvite;
      const invRow = document.createElement('div');
      invRow.className = 'friend-row';
      invRow.style.border = '1px solid rgba(74, 222, 128, 0.7)';
      invRow.style.background = 'rgba(22, 101, 52, 0.28)';
      invRow.innerHTML = `<div class="fr-left"><span class="fr-av">${inv.fromAvatar || '📩'}</span><div class="fr-meta"><span class="fr-name">📩 دعوة من ${inv.fromName || 'صديق'}</span><span class="fr-sub">${inv.inWorld ? ('🌍 ' + (inv.worldName || 'عالم صديقك')) : '🏠 اللوبي الجماعي'} • غرفة ${inv.roomCode}</span></div></div>`;
      const acts = document.createElement('div');
      acts.className = 'fr-acts';
      const accBtn = document.createElement('button');
      accBtn.className = 'btn-sm save-sm';
      accBtn.textContent = '✅ قبول';
      accBtn.onclick = () => { $('friends-modal').classList.add('hidden'); mp.acceptInvite(inv); };
      const decBtn = document.createElement('button');
      decBtn.className = 'btn-sm del-sm';
      decBtn.textContent = '✕';
      decBtn.onclick = () => { mp.declineInvite(); this.renderFriendsList(); };
      acts.append(accBtn, decBtn);
      invRow.appendChild(acts);
      list.appendChild(invRow);
    }
    if (mp.friends.length === 0) {
      list.innerHTML = '<div class="rank-real-note">👥 لا يوجد أصدقاء مضافون بعد — افتح تبويب «➕ إضافة صديق» لإضافة صديق بالرابط أو المعرّف (ID)، أو «📶 واي فاي محلي» للعب مع من حولك فوراً!</div>';
      return;
    }

    for (const f of mp.friends) {
      const lanMatch = [...mp.lanPeers.values()].find(lp => lp.id === f.id);
      const rkPeer = this.G.rankings && this.G.rankings.peers ? this.G.rankings.peers.get(f.id) : null;
      const inSquad = mp.remotePlayers.has(f.id);
      const statusTxt = inSquad
        ? '🎮 معك في نفس الغرفة الآن!'
        : lanMatch
          ? `📶 على نفس الواي فاي${lanMatch.inWorld ? ` • 🌍 ${lanMatch.worldName}` : ''}`
          : (rkPeer ? `🟢 متصل أونلاين • Lv.${rkPeer.level || 1}` : `ID: ${f.id}`);

      const row = document.createElement('div');
      row.className = 'friend-row';
      row.innerHTML = `<div class="fr-left"><span class="fr-av">${f.avatar || '🪖'}</span><div class="fr-meta"><span class="fr-name">${f.name}</span><span class="fr-sub">${statusTxt}</span></div></div>`;
      const acts = document.createElement('div');
      acts.className = 'fr-acts';

      const invBtn = document.createElement('button');
      invBtn.className = 'btn-sm save-sm';
      invBtn.textContent = this.G.started ? '📩 دعوة لعالمي' : '📩 دعوة للعب';
      invBtn.onclick = async () => {
        const res = await mp.sendGameInvite(f, !!lanMatch);
        this.toast(res.message || '');
      };

      const rmBtn = document.createElement('button');
      rmBtn.className = 'btn-sm del-sm';
      rmBtn.textContent = '🗑️';
      rmBtn.onclick = () => mp.removeFriend(f.id);

      acts.append(invBtn, rmBtn);
      row.appendChild(acts);
      list.appendChild(row);
    }
  }

  renderLanPeers() {
    const mp = this.G.mp;
    const list = $('lan-peers-list');
    if (!mp || !list) return;
    const peers = [...mp.lanPeers.values()];
    if ($('lan-count-lbl')) {
      $('lan-count-lbl').textContent = peers.length > 0 ? `${peers.length} لاعب على نفس الشبكة` : 'جاري البحث التلقائي...';
    }
    list.innerHTML = '';
    if (peers.length === 0) {
      list.innerHTML = '<div class="rank-real-note">📡 افتح اللعبة على جهاز صديقك المتصل بنفس الراوتر أو نقطة الاتصال (حتى بدون إنترنت) وسيظهر هنا تلقائياً خلال ثانية واحدة!</div>';
      return;
    }

    for (const lp of peers) {
      const row = document.createElement('div');
      row.className = 'friend-row';
      const sub = `${lp.inWorld ? `🌍 في عالمه (${lp.worldName || 'عالم'})` : '🏠 في اللوبي'} • 📶 ${lp.ip} • ID: ${lp.id}`;
      row.innerHTML = `<div class="fr-left"><span class="fr-av">${lp.avatar || '🪖'}</span><div class="fr-meta"><span class="fr-name">${lp.name}</span><span class="fr-sub">${sub}</span></div></div>`;
      const acts = document.createElement('div');
      acts.className = 'fr-acts';

      const invBtn = document.createElement('button');
      invBtn.className = 'btn-sm save-sm';
      invBtn.textContent = this.G.started ? '📩 دعوة لعالمي' : '📩 دعوة';
      invBtn.onclick = async () => {
        const res = await mp.sendGameInvite({ id: lp.id, name: lp.name, lanIp: lp.ip }, true);
        this.toast(res.message || '');
      };
      acts.appendChild(invBtn);

      if (lp.roomCode && lp.inWorld) {
        const joinBtn = document.createElement('button');
        joinBtn.className = 'btn-sm accent-sm';
        joinBtn.textContent = '🚪 انضمام لعالمه';
        joinBtn.onclick = () => {
          $('friends-modal').classList.add('hidden');
          mp.acceptInvite({
            fromId: lp.id, fromName: lp.name, fromAvatar: lp.avatar, fromOutfit: lp.outfit,
            roomCode: lp.roomCode, inWorld: true, worldName: lp.worldName, worldSeed: lp.worldSeed,
            lanIp: lp.ip, transport: 'lan',
          });
        };
        acts.appendChild(joinBtn);
      }

      row.appendChild(acts);
      list.appendChild(row);
    }
  }

  renderPauseFriends() {
    const mp = this.G.mp;
    const pill = $('pause-mode-pill');
    const coopLive = !!(mp && typeof mp.hasActiveCoopTeammates === 'function' && mp.hasActiveCoopTeammates());
    if (pill) {
      pill.classList.toggle('coop-live', coopLive);
      pill.textContent = coopLive
        ? '🌐 صديقك معك — العالم مستمر بدون توقف!'
        : '⏸️ تم الإيقاف والحفظ التلقائي ✅';
    }

    const list = $('pause-friends-list');
    if (!list) return;
    list.innerHTML = '';
    if (!mp) return;

    const seen = new Set();
    const entries = [];

    // 1. Teammates currently inside our world right now
    for (const rp of mp.remotePlayers.values()) {
      seen.add(rp.id);
      entries.push({
        id: rp.id, name: rp.name, avatar: rp.avatar || '🪖',
        sub: '🎮 معك في العالم الآن', inSquad: true, isLan: rp.transport === 'lan', lanIp: rp.lanIp || '',
      });
    }
    // 2. Nearby local Wi-Fi / Hotspot LAN players (instant 1-tap invite!)
    for (const lp of mp.lanPeers.values()) {
      if (seen.has(lp.id)) continue;
      seen.add(lp.id);
      entries.push({
        id: lp.id, name: lp.name, avatar: lp.avatar || '🪖',
        sub: `📶 متصل على نفس الواي فاي (${lp.ip})`, inSquad: false, isLan: true, lanIp: lp.ip,
      });
    }
    // 3. Saved Friends (highlight currently online ones first!)
    const rkPeers = (this.G.rankings && this.G.rankings.peers) ? this.G.rankings.peers : null;
    const sortedFriends = [...mp.friends].sort((a, b) => {
      const aOn = rkPeers && rkPeers.has(a.id) ? 1 : 0;
      const bOn = rkPeers && rkPeers.has(b.id) ? 1 : 0;
      return bOn - aOn;
    });
    for (const f of sortedFriends) {
      if (seen.has(f.id)) continue;
      seen.add(f.id);
      const rk = rkPeers ? rkPeers.get(f.id) : null;
      entries.push({
        id: f.id, name: f.name, avatar: f.avatar || '🪖',
        sub: rk ? `🟢 متصل أونلاين • Lv.${rk.level || 1}` : `🌐 صديق محفوظ • ${f.id}`,
        inSquad: false, isLan: false, lanIp: f.lanIp || '',
      });
    }

    if (entries.length === 0) {
      list.innerHTML = '<div class="rank-real-note">👥 لا يوجد أصدقاء متصلون الآن — اضغط «➕ الأصدقاء» لإضافة صديق أو الاتصال عبر الواي فاي المحلي ودعوته لعالمك!</div>';
      return;
    }

    for (const e of entries) {
      const row = document.createElement('div');
      row.className = 'friend-row';
      row.innerHTML = `<div class="fr-left"><span class="fr-av">${e.avatar}</span><div class="fr-meta"><span class="fr-name">${e.name}</span><span class="fr-sub">${e.sub}</span></div></div>`;
      const acts = document.createElement('div');
      acts.className = 'fr-acts';
      if (e.inSquad) {
        const tag = document.createElement('span');
        tag.className = 'online-live-tag';
        tag.textContent = '✅ في عالمك';
        acts.appendChild(tag);
      } else {
        const btn = document.createElement('button');
        btn.className = 'btn-sm save-sm';
        btn.textContent = '📩 دعوة لعالمي';
        btn.onclick = async () => {
          const res = await mp.sendGameInvite({ id: e.id, name: e.name, lanIp: e.lanIp }, e.isLan);
          this.toast(res.message || '');
        };
        acts.appendChild(btn);
      }
      row.appendChild(acts);
      list.appendChild(row);
    }
  }

  renderChatMessages() {
    const mp = this.G.mp;
    if (!mp) return;
    const badge = $('chat-unread');
    if (badge) {
      badge.textContent = String(mp.unreadChat);
      badge.classList.toggle('hidden', mp.unreadChat <= 0);
    }
    const panel = $('chat-panel');
    if (panel && panel.classList.contains('hidden')) return;
    const box = $('chat-messages');
    if (!box) return;
    box.innerHTML = '';
    if (mp.chatMessages.length === 0) {
      box.innerHTML = '<div class="chat-line sys">💬 الدردشة جاهزة — أرسل رسالة لأصدقائك هنا!</div>';
      return;
    }
    for (const m of mp.chatMessages) {
      const div = document.createElement('div');
      div.className = 'chat-line' + (m.system ? ' sys' : '');
      if (m.system) {
        div.textContent = m.text;
      } else {
        const strong = document.createElement('strong');
        strong.textContent = `${m.avatar || '🪖'} ${m.name}:`;
        div.appendChild(strong);
        div.appendChild(document.createTextNode(' ' + m.text));
      }
      box.appendChild(div);
    }
    box.scrollTop = box.scrollHeight;
  }

  selectOutfit(outfitId) {
    this.G.profile.outfit = outfitId;
    this.G.saveProfile();
    if (this.G.ach) this.G.ach.inc('outfitsChanged', 1);
    this.renderLobbyWardrobe();
    const o = OUTFITS.find(x => x.id === outfitId);
    if (o) this.toast(`🧥 ${tr('equipped_outfit') || 'تم ارتداء'}: ${o.icon} ${o.name}`);
  }

  selectLobbyWeapon(weaponId) {
    if (!LOBBY_WEAPONS.includes(weaponId)) return;
    this.G.profile.lobbyWeapon = weaponId;
    this.G.saveProfile();
    if (this.G.lobby && this.G.lobby.applyWeapon) this.G.lobby.applyWeapon(weaponId);
    this.renderLobbyWeapons();
    const def = ITEMS[weaponId];
    const lbl = weaponId === 'hands' ? (tr('unarmed_hands') || '✋ بدون سلاح') : (def ? `${def.icon || '🔫'} ${def.name}` : weaponId);
    this.toast(`🔫 ${tr('equipped_weapon') || 'تم تجهيز السلاح'}: ${lbl}`);
  }

  renderLobbyWardrobe() {
    const cur = (this.G.profile && this.G.profile.outfit) || 'ranger';
    const grid = $('wardrobe-grid');
    if (grid) {
      grid.innerHTML = '';
      for (const o of OUTFITS) {
        const card = document.createElement('button');
        card.className = 'w-card' + (o.id === cur ? ' active' : '');
        const hex = '#' + o.jacket.toString(16).padStart(6, '0');
        card.innerHTML = `<span class="w-swatch" style="background:${hex}">${o.icon}</span><span><strong>${o.name}</strong></span>`;
        card.onclick = () => this.selectOutfit(o.id);
        grid.appendChild(card);
      }
    }
  }

  renderLobbyWeapons() {
    const cur = (this.G.profile && this.G.profile.lobbyWeapon) || 'm4';
    const grid = $('vault-weapons-grid');
    if (!grid) return;
    grid.innerHTML = '';
    for (const wid of LOBBY_WEAPONS) {
      const def = ITEMS[wid];
      const card = document.createElement('button');
      card.type = 'button';
      card.className = 'vault-w-card' + (wid === cur ? ' active' : '');
      const name = wid === 'hands' ? (tr('unarmed_hands') || 'بدون سلاح') : (def ? def.name : wid);
      const thumb = wid === 'hands' ? '' : (this._renderItem3DThumb ? this._renderItem3DThumb(wid) : '');
      if (thumb) {
        card.innerHTML = `<img class="vault-w-thumb" src="${thumb}" alt="" /><strong>${name}</strong>`;
      } else {
        card.innerHTML = `<div style="font-size:32px;line-height:54px;">${wid === 'hands' ? '✋' : (def && def.icon) || '🔫'}</div><strong>${name}</strong>`;
      }
      card.onclick = () => this.selectLobbyWeapon(wid);
      grid.appendChild(card);
    }
  }

  switchVaultTab(tab = 'outfits') {
    const t = ['outfits', 'weapons', 'emotes'].includes(tab) ? tab : 'outfits';
    this._vaultTab = t;
    if ($('vault-tabs')) {
      $('vault-tabs').querySelectorAll('button[data-vtab]').forEach(b => b.classList.toggle('active', b.dataset.vtab === t));
    }
    if ($('wardrobe-grid')) $('wardrobe-grid').classList.toggle('hidden', t !== 'outfits');
    if ($('vault-weapons-grid')) $('vault-weapons-grid').classList.toggle('hidden', t !== 'weapons');
    if ($('vault-emotes-panel')) $('vault-emotes-panel').classList.toggle('hidden', t !== 'emotes');
    if (t === 'outfits') this.renderLobbyWardrobe();
    else if (t === 'weapons') this.renderLobbyWeapons();
  }

  openWardrobeModal(tab = 'outfits') {
    this.switchVaultTab(tab);
    $('wardrobe-modal').classList.remove('hidden');
    if (document.body) document.body.classList.add('vault-open');
    if (this.G.lobby && this.G.lobby.setCameraMode) this.G.lobby.setCameraMode('vault');
    const dock = document.querySelector('.lobby-dock');
    if (dock) dock.classList.add('hidden');
    const startBtn = $('btn-play');
    if (startBtn) startBtn.classList.add('hidden');
  }

  closeWardrobeModal() {
    if ($('wardrobe-modal')) $('wardrobe-modal').classList.add('hidden');
    if (document.body) document.body.classList.remove('vault-open');
    if (this.G.lobby && this.G.lobby.setCameraMode) this.G.lobby.setCameraMode('lobby');
    const dock = document.querySelector('.lobby-dock');
    if (dock) dock.classList.remove('hidden');
    const startBtn = $('btn-play');
    if (startBtn) startBtn.classList.remove('hidden');
  }

  // ----- v1.7.9.5 Construction Hammer Action HUD & 10%-Transparent Full-Screen 3D Model Picker -----
  _bindBuildBar() {
    const bindTap = (id, fn) => {
      const el = $(id);
      if (!el) return;
      el.addEventListener('pointerdown', (e) => {
        e.stopPropagation();
        e.preventDefault();
        fn(e);
      });
    };
    bindTap('btn-build-menu', () => this.toggleBuildMenu());
    bindTap('btn-build-menu-close', () => this.closeBuildMenu());
    bindTap('btn-build-rot', () => {
      if (this.G.structures) this.G.structures.rotateBuild();
    });
    bindTap('btn-build-mode', () => {
      if (this.G.structures && this.G.structures.toggleFreeMove) this.G.structures.toggleFreeMove();
    });
    bindTap('btn-build-move', () => {
      if (this.G.structures && this.G.structures.startMoveStructure) this.G.structures.startMoveStructure();
    });
    bindTap('btn-build-remove', () => {
      if (this.G.structures && this.G.structures.dismantleStructure) this.G.structures.dismantleStructure();
    });
    bindTap('btn-build-confirm', () => {
      if (this.G.structures && this.G.structures.confirmMoveStructure) this.G.structures.confirmMoveStructure();
    });
    bindTap('btn-build-cancel', () => {
      if (this.G.structures && this.G.structures.cancelMoveStructure) this.G.structures.cancelMoveStructure(false);
    });
    bindTap('btn-build-guide', () => {
      if (this.G.weapons) this.G.weapons.triggerDown = false;
      this.closeBuildMenu();
      if ($('build-guide-modal')) $('build-guide-modal').classList.remove('hidden');
    });
    if ($('btn-guide-close')) {
      $('btn-guide-close').onclick = () => $('build-guide-modal').classList.add('hidden');
    }
    const ov = $('build-menu-overlay');
    if (ov) {
      ov.addEventListener('pointerdown', (e) => {
        e.stopPropagation();
        if (e.target === ov || e.target === $('bm-grid')) this.closeBuildMenu();
      });
    }
  }

  // Renders crisp, transparent-background 3D model thumbnails directly from Three.js buildPieceGeo
  // Reuses G.renderer via a single tiny WebGLRenderTarget (ZERO extra WebGL contexts!) with software 3D fallback.
  _renderBuildPieceThumb(pieceId, matId) {
    const key = `${pieceId}_${matId}`;
    if (this._buildThumbCache.has(key)) return this._buildThumbCache.get(key);
    const st = this.G && this.G.structures;
    const geo = st && st.buildGeos && st.buildGeos[key];
    if (!geo) return '';

    const S = 192;
    if (!geo.boundingBox) geo.computeBoundingBox();
    const bb = geo.boundingBox;
    const center = new THREE.Vector3();
    const size = new THREE.Vector3();
    bb.getCenter(center);
    bb.getSize(size);
    const radius = Math.max(0.65, size.length() * 0.5);

    // Iconic per-piece 3/4 camera angle so every piece shape is immediately unmistakable!
    let az = 0.58, el = 0.34, distMult = 2.45;
    if (pieceId === 'foundation' || pieceId === 'roof') { az = 0.72; el = 0.58; distMult = 2.30; }
    else if (pieceId === 'stairs') { az = 0.96; el = 0.42; distMult = 2.38; }
    else if (pieceId === 'corner') { az = 0.80; el = 0.38; distMult = 2.40; }
    else if (pieceId === 'door') { az = 0.46; el = 0.22; distMult = 2.20; }
    else if (pieceId === 'wall_door' || pieceId === 'wall_win' || pieceId === 'wall_full') { az = 0.46; el = 0.24; distMult = 2.35; }

    const dist = radius * distMult;
    const camPos = new THREE.Vector3(
      Math.sin(az) * Math.cos(el) * dist,
      Math.sin(el) * dist,
      Math.cos(az) * Math.cos(el) * dist
    );

    let dataUrl = '';
    const renderer = this.G && this.G.renderer;
    if (renderer && typeof renderer.readRenderTargetPixels === 'function' && typeof document !== 'undefined') {
      try {
        if (!this._bmRT) {
          this._bmRT = new THREE.WebGLRenderTarget(S, S, {
            minFilter: THREE.LinearFilter,
            magFilter: THREE.LinearFilter,
            format: THREE.RGBAFormat,
            type: THREE.UnsignedByteType,
            depthBuffer: true,
          });
          this._bmScene = new THREE.Scene();
          this._bmCam = new THREE.PerspectiveCamera(34, 1, 0.1, 40);
          const hemi = new THREE.HemisphereLight(0xf8fbff, 0x3b4858, 1.55);
          const keyL = new THREE.DirectionalLight(0xfff6e5, 2.15);
          keyL.position.set(5, 8, 7);
          const rimL = new THREE.DirectionalLight(0x7dd3fc, 0.95);
          rimL.position.set(-6, 3, -5);
          this._bmScene.add(hemi, keyL, rimL);
        }

        const isIron = matId === 'iron';
        const previewMat = new THREE.MeshPhongMaterial({
          vertexColors: true,
          shininess: isIron ? 75 : 14,
          specular: new THREE.Color(isIron ? 0xaad0ef : 0x262626),
        });
        const mesh = new THREE.Mesh(geo, previewMat);
        mesh.position.set(-center.x, -center.y, -center.z);
        this._bmScene.add(mesh);

        this._bmCam.position.copy(camPos);
        this._bmCam.lookAt(0, 0, 0);
        this._bmCam.updateMatrixWorld(true);

        const prevRT = renderer.getRenderTarget();
        const prevCol = new THREE.Color();
        renderer.getClearColor(prevCol);
        const prevAlpha = renderer.getClearAlpha();
        const prevAuto = renderer.autoClear;
        const prevShadows = renderer.shadowMap ? renderer.shadowMap.enabled : false;

        if (renderer.shadowMap) renderer.shadowMap.enabled = false;
        renderer.autoClear = true;
        renderer.setRenderTarget(this._bmRT);
        renderer.setClearColor(0x000000, 0);
        renderer.clear(true, true, true);
        renderer.render(this._bmScene, this._bmCam);

        const pixels = new Uint8Array(S * S * 4);
        renderer.readRenderTargetPixels(this._bmRT, 0, 0, S, S, pixels);

        // Restore renderer state 100% identically
        renderer.setRenderTarget(prevRT);
        renderer.setClearColor(prevCol, prevAlpha);
        renderer.autoClear = prevAuto;
        if (renderer.shadowMap) renderer.shadowMap.enabled = prevShadows;

        this._bmScene.remove(mesh);
        previewMat.dispose();

        const cv = document.createElement('canvas');
        cv.width = S;
        cv.height = S;
        const ctx = cv.getContext('2d');
        const img = ctx.createImageData(S, S);
        const dst = img.data;
        for (let y = 0; y < S; y++) {
          const srcOff = (S - 1 - y) * S * 4;
          const dstOff = y * S * 4;
          dst.set(pixels.subarray(srcOff, srcOff + S * 4), dstOff);
        }
        ctx.putImageData(img, 0, 0);
        dataUrl = cv.toDataURL('image/png');
      } catch {
        dataUrl = '';
      }
    }

    // Pure-JS 3D software triangle projection fallback (works even without WebGL readback!)
    if (!dataUrl && typeof document !== 'undefined') {
      try {
        const cv = document.createElement('canvas');
        cv.width = S;
        cv.height = S;
        const ctx = cv.getContext('2d');
        if (ctx) {
          const cam = new THREE.PerspectiveCamera(34, 1, 0.1, 40);
          cam.position.copy(camPos);
          cam.lookAt(0, 0, 0);
          cam.updateMatrixWorld(true);
          cam.updateProjectionMatrix();
          const mvp = new THREE.Matrix4().multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse);
          const pos = geo.attributes.position;
          const col = geo.attributes.color;
          const idx = geo.index;
          const triCount = idx ? Math.floor(idx.count / 3) : Math.floor(pos.count / 3);
          const tris = [];
          const v0 = new THREE.Vector3(), v1 = new THREE.Vector3(), v2 = new THREE.Vector3();
          const e1 = new THREE.Vector3(), e2 = new THREE.Vector3(), nrm = new THREE.Vector3();
          const lightDir = new THREE.Vector3(0.48, 0.78, 0.42).normalize();
          const p0 = new THREE.Vector3(), p1 = new THREE.Vector3(), p2 = new THREE.Vector3();

          for (let i = 0; i < triCount; i++) {
            const i0 = idx ? idx.getX(i * 3) : i * 3;
            const i1 = idx ? idx.getX(i * 3 + 1) : i * 3 + 1;
            const i2 = idx ? idx.getX(i * 3 + 2) : i * 3 + 2;
            v0.fromBufferAttribute(pos, i0).sub(center);
            v1.fromBufferAttribute(pos, i1).sub(center);
            v2.fromBufferAttribute(pos, i2).sub(center);
            e1.subVectors(v1, v0);
            e2.subVectors(v2, v0);
            nrm.crossVectors(e1, e2).normalize();

            p0.copy(v0).applyMatrix4(mvp);
            p1.copy(v1).applyMatrix4(mvp);
            p2.copy(v2).applyMatrix4(mvp);

            const sx0 = (p0.x * 0.5 + 0.5) * S, sy0 = (0.5 - p0.y * 0.5) * S;
            const sx1 = (p1.x * 0.5 + 0.5) * S, sy1 = (0.5 - p1.y * 0.5) * S;
            const sx2 = (p2.x * 0.5 + 0.5) * S, sy2 = (0.5 - p2.y * 0.5) * S;
            const cross2D = (sx1 - sx0) * (sy2 - sy0) - (sy1 - sy0) * (sx2 - sx0);
            if (cross2D >= 0) continue; // backface cull

            const ndl = Math.max(0, nrm.dot(lightDir));
            const lit = 0.42 + ndl * 0.72;
            const r = col ? Math.min(255, Math.round(col.getX(i0) * 255 * lit)) : 165;
            const g = col ? Math.min(255, Math.round(col.getY(i0) * 255 * lit)) : 145;
            const b = col ? Math.min(255, Math.round(col.getZ(i0) * 255 * lit)) : 120;
            tris.push({ z: (p0.z + p1.z + p2.z) / 3, sx0, sy0, sx1, sy1, sx2, sy2, fill: `rgb(${r},${g},${b})` });
          }
          tris.sort((a, b) => b.z - a.z);
          for (let i = 0; i < tris.length; i++) {
            const tr = tris[i];
            ctx.beginPath();
            ctx.moveTo(tr.sx0, tr.sy0);
            ctx.lineTo(tr.sx1, tr.sy1);
            ctx.lineTo(tr.sx2, tr.sy2);
            ctx.closePath();
            ctx.fillStyle = tr.fill;
            ctx.fill();
          }
          dataUrl = cv.toDataURL('image/png');
        }
      } catch {
        dataUrl = '';
      }
    }

    if (dataUrl) this._buildThumbCache.set(key, dataUrl);
    return dataUrl;
  }

  toggleBuildMenu() {
    if (this.buildMenuOpen) this.closeBuildMenu();
    else this.openBuildMenu();
  }

  openBuildMenu() {
    const ov = $('build-menu-overlay');
    if (!ov || !this.G.structures) return;
    if (this.G.weapons) this.G.weapons.triggerDown = false;
    this.buildMenuOpen = true;
    this.renderBuildMenu();
    ov.classList.remove('hidden');
  }

  closeBuildMenu() {
    this.buildMenuOpen = false;
    const ov = $('build-menu-overlay');
    if (ov) ov.classList.add('hidden');
  }

  renderBuildMenu() {
    const st = this.G && this.G.structures;
    const inv = this.G && this.G.inv;
    if (!st || !inv) return;

    const matsBox = $('bm-mats');
    if (matsBox) {
      matsBox.innerHTML = '';
      for (const m of BUILD_MATS) {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'bm-mat-btn' + (st.buildMat === m.id ? ' active' : '');
        b.textContent = `${m.icon} ${inv.count(m.res)}`;
        b.title = m.name;
        b.addEventListener('pointerdown', (e) => {
          e.stopPropagation();
          e.preventDefault();
          st.selectBuild(null, m.id);
          this.renderBuildMenu();
        });
        matsBox.appendChild(b);
      }
    }

    const grid = $('bm-grid');
    if (grid) {
      const mDef = BUILD_MATS.find(m => m.id === st.buildMat) || BUILD_MATS[0];
      const have = inv.count(mDef.res);
      grid.innerHTML = '';
      for (const p of BUILD_PIECES) {
        const tile = document.createElement('button');
        tile.type = 'button';
        tile.className = 'bm-tile' + (st.buildPiece === p.id ? ' active' : '') + (have < p.cost ? ' no-res' : '');
        tile.setAttribute('aria-label', p.name);
        tile.title = `${p.name} (${p.cost} ${mDef.name})`;

        const thumbUrl = this._renderBuildPieceThumb(p.id, st.buildMat);
        if (thumbUrl) {
          const img = document.createElement('img');
          img.className = 'bm-3d-img';
          img.src = thumbUrl;
          img.alt = '';
          tile.appendChild(img);
        } else {
          const ico = document.createElement('span');
          ico.style.fontSize = '42px';
          ico.textContent = p.icon;
          tile.appendChild(ico);
        }

        const badge = document.createElement('span');
        badge.className = 'bm-cost-badge';
        badge.textContent = `${mDef.icon} ${p.cost}`;
        tile.appendChild(badge);

        if (st.buildPiece === p.id) {
          const dot = document.createElement('span');
          dot.className = 'bm-active-dot';
          tile.appendChild(dot);
        }

        tile.addEventListener('pointerdown', (e) => {
          e.stopPropagation();
          e.preventDefault();
          st.selectBuild(p.id, null);
          this.closeBuildMenu();
        });
        grid.appendChild(tile);
      }
    }
  }

  syncBuildBar() {
    const bar = $('build-bar');
    if (!bar) return;
    const holdingHammer = !!(this.G.started && this.G.weapons && this.G.weapons.current === 'hammer' && this.G.player && !this.G.player.vehicle);
    bar.classList.toggle('hidden', !holdingHammer);
    if (!holdingHammer) {
      if (this.buildMenuOpen) this.closeBuildMenu();
      return;
    }
    const st = this.G.structures;
    const inv = this.G.inv;
    if (!st || !inv) return;

    const pDef = BUILD_PIECES.find(p => p.id === st.buildPiece) || BUILD_PIECES[0];
    const mDef = BUILD_MATS.find(m => m.id === st.buildMat) || BUILD_MATS[0];
    const thumb = $('bb-cur-thumb');
    const ico = $('bb-cur-ico');
    const costEl = $('bb-cur-cost');
    const thumbUrl = this._renderBuildPieceThumb(st.buildPiece, st.buildMat);
    if (thumb && ico) {
      if (thumbUrl) {
        thumb.src = thumbUrl;
        thumb.classList.remove('hidden');
        ico.classList.add('hidden');
      } else {
        thumb.classList.add('hidden');
        ico.classList.remove('hidden');
        ico.textContent = pDef.icon;
      }
    }
    if (costEl) {
      costEl.textContent = `${mDef.icon}${inv.count(mDef.res)}`;
    }

    const modeBtn = $('btn-build-mode');
    if (modeBtn) {
      modeBtn.classList.toggle('active', !!st.freeMove);
      modeBtn.textContent = st.freeMove ? '🧭 حر' : '🧲 شبكي';
    }

    const moving = st.movingStruct;
    const aimed = moving ? null : st.aimedStruct;
    const moveRow = $('bb-moving-row');
    const tgtRow = $('bb-target-row');
    const tgtLbl = $('bb-target-lbl');
    if (moveRow) moveRow.classList.toggle('hidden', !moving);
    if (tgtRow) tgtRow.classList.toggle('hidden', !aimed);
    if (aimed && tgtLbl && st.getStructureLabel) {
      tgtLbl.textContent = st.getStructureLabel(aimed);
    }

    if (this.buildMenuOpen) this.renderBuildMenu();
  }

  // ----- In-Game GitHub Auto-Updater UI -----
  syncVersionLabels() {
    const v = (this.G.updater && this.G.updater.currentVersion) || APP_VERSION;
    if ($('menu-badge')) $('menu-badge').textContent = `Zombie Dayjur 3D • v${v}`;
    if ($('about-ver')) $('about-ver').textContent = v;
    if (!this.G.updater || !this.G.updater.available) {
      if ($('corner-update-txt')) $('corner-update-txt').textContent = `ℹ️ معلومات التحديث • v${v}`;
      if ($('btn-corner-update')) $('btn-corner-update').classList.remove('has-update');
    }
  }

  setUpdateAvailable(info) {
    const btn = $('btn-corner-update');
    const cur = (this.G.updater && this.G.updater.currentVersion) || APP_VERSION;
    if (!info) {
      btn.classList.remove('has-update');
      $('corner-update-txt').textContent = `ℹ️ معلومات التحديث • v${cur}`;
      return;
    }
    btn.classList.add('has-update');
    $('corner-update-txt').textContent = `⬇️ تحديث v${info.version} متاح!`;
  }

  openUpdateModal() {
    const u = this.G.updater && this.G.updater.available;
    const cur = (this.G.updater && this.G.updater.currentVersion) || APP_VERSION;
    $('upd-cur-ver').textContent = `v${cur}`;
    const dlBtn = $('btn-upd-download');
    const brBtn = $('btn-upd-browser');
    if (!u) {
      // Show current update info & release highlights + immediately check GitHub in background!
      $('upd-modal-head').textContent = `ℹ️ معلومات التحديث v${cur}`;
      $('upd-new-ver').textContent = (this.G.updater && this.G.updater.checking) ? 'جاري الفحص...' : 'أحدث إصدار ✅';
      $('upd-size').textContent = '';
      $('upd-title').textContent = `Zombie Dayjur v${cur} — أبرز الإضافات الحالية:`;
      $('upd-notes').textContent = tr('release_notes_v168', (this.G && this.G.settings && this.G.settings.lang) || 'ar') || CURRENT_RELEASE_NOTES;
      dlBtn.disabled = false;
      dlBtn.textContent = '🔄 التحقق من وجود تحديث جديد';
      if (brBtn) brBtn.classList.add('hidden');
      $('upd-prog-wrap').classList.add('hidden');
      $('update-modal').classList.remove('hidden');
      if (this.G.updater && !this.G.updater.checking) {
        this.G.updater.check(true);
      }
      return;
    }
    $('upd-modal-head').textContent = '🚀 يتوفر تحديث جديد!';
    $('upd-new-ver').textContent = `v${u.version}`;
    const dt = u.publishedAt ? new Date(u.publishedAt).toLocaleDateString('ar') : '';
    const sz = formatBytes(u.apkSize);
    $('upd-size').textContent = [sz, dt].filter(Boolean).join(' • ');
    $('upd-title').textContent = u.title || `الإصدار الجديد v${u.version}`;
    $('upd-notes').textContent = u.notes || 'تحديث جديد للعبة Zombie Dayjur.';

    dlBtn.disabled = !!this.G.updater.downloading;
    dlBtn.textContent = u.apkUrl ? '⬇️ تنزيل وتثبيت التحديث' : '🌐 فتح صفحة التحديث';
    if (brBtn) brBtn.classList.toggle('hidden', !u.apkUrl);
    if (!this.G.updater.downloading) {
      $('upd-prog-wrap').classList.add('hidden');
      $('upd-prog-fill').style.width = '0%';
      $('upd-pct').textContent = '0%';
    }
    $('update-modal').classList.remove('hidden');
  }

  closeUpdateModal() {
    if (this.G.updater && this.G.updater.downloading) {
      this.G.updater.cancelDownload();
    }
    $('update-modal').classList.add('hidden');
  }

  setUpdateProgress(pct, downloaded, total, state, msg) {
    const wrap = $('upd-prog-wrap');
    const fill = $('upd-prog-fill');
    const pctEl = $('upd-pct');
    const stEl = $('upd-status');
    const dlBtn = $('btn-upd-download');
    const brBtn = $('btn-upd-browser');

    wrap.classList.remove('hidden');
    const p = clamp(Math.round(pct || 0), 0, 100);
    fill.style.width = `${p}%`;
    pctEl.textContent = `${p}%`;

    let line = msg || '';
    if (state === 'downloading' && downloaded > 0) {
      const doneStr = formatBytes(downloaded);
      const totStr = total > 0 ? ` / ${formatBytes(total)}` : '';
      line = `جاري التنزيل... (${doneStr}${totStr})`;
    }
    stEl.textContent = line;

    if (state === 'downloading') {
      dlBtn.disabled = true;
      dlBtn.textContent = '⏳ جاري التنزيل...';
    } else if (state === 'installing') {
      dlBtn.disabled = false;
      dlBtn.textContent = '✅ إعادة فتح المثبّت';
    } else if (state === 'permission') {
      dlBtn.disabled = false;
      dlBtn.textContent = '🔓 إكمال التثبيت بعد الإذن';
    } else if (state === 'error' || state === 'cancelled') {
      dlBtn.disabled = false;
      dlBtn.textContent = '🔄 إعادة المحاولة';
      if (brBtn) brBtn.classList.remove('hidden');
      if (state === 'error' && msg) this.toast(msg);
    }
  }

  showDeath(source, days, kills, droppedCorpse = false) {
    $('death').classList.remove('hidden');
    $('death-reason').textContent = source ? `سبب الوفاة: ${source}` : 'لقيت حتفك في عالم الزومبي';
    $('death-stats').textContent = `الأيام: ${days}  •  القتلى: ${kills}` + (droppedCorpse ? '  •  سقطت معداتك في جثتك 💀' : '');
    if (document.pointerLockElement) document.exitPointerLock();
  }
  hideDeath() { $('death').classList.add('hidden'); }

  syncViewBtn() {
    const btn = $('btn-cam-view');
    const tp = !!(this.G.player && this.G.player.viewMode === 'tp');
    btn.textContent = tp ? '🎥' : '👁️';
    btn.classList.toggle('active-view', tp);
  }

  syncStanceUI() {
    const st = (this.G.player && this.G.player.stance) || 'stand';
    $('t-crouch').classList.toggle('active-stance', st === 'crouch');
    $('t-prone').classList.toggle('active-stance', st === 'prone');
  }

  syncSprintUI() {
    const btn = $('t-sprint');
    const p = this.G.player;
    if (!btn || !p) return;
    const locked = !!(p.sprintExhausted || (!p.sprintToggle && p.stamina < 30));
    btn.classList.toggle('active-sprint', !!p.sprintToggle && !locked);
    btn.classList.toggle('sprint-locked', locked);
  }

  syncAutoWalkUI() {
    const lockEl = $('joy-lock');
    if (!lockEl) return;
    const locked = !!(this.G.player && this.G.player.autoWalk);
    lockEl.classList.toggle('locked', locked);
    lockEl.classList.remove('armed');
    lockEl.textContent = locked ? '🔒' : '🔓';
    if (locked) lockEl.classList.remove('hidden');
    else if (!this._joyDragging) lockEl.classList.add('hidden');
  }

  setScopeUI(active) {
    $('scope-overlay').classList.toggle('hidden', !active);
    const blockedByVeh = !!(this.G.player && this.G.player.vehicle && !this.G.player.vehLeanOut);
    $('crosshair').classList.toggle('hidden', active || blockedByVeh);
  }

  setDriveUI(driving, seat = 'driver') {
    const p = this.G.player;
    const role = driving ? (seat || (p && p.vehSeat) || 'driver') : 'driver';
    const isTurret = driving && role === 'turret';
    const isPassenger = driving && role === 'passenger';
    const leaning = isPassenger && !!(p && p.vehLeanOut);
    $('veh-hud').classList.toggle('hidden', !driving);
    $('crosshair').classList.toggle('hidden', driving && !leaning && !isTurret);
    $('scope-overlay').classList.add('hidden');
    $('touch-foot').classList.toggle('hidden', driving);
    $('touch-drive').classList.toggle('hidden', !driving);
    $('hotbar').classList.toggle('hidden', driving && !isPassenger);
    if (driving && this.buildMenuOpen) this.closeBuildMenu();
    this.syncBuildBar();

    // Show steering/gas pedals ONLY for Driver; show Passenger Lean-Out ONLY for Passenger; show Fire+Reload for Turret!
    const driverIds = ['td-left', 'td-right', 'td-gas', 'td-rev', 'td-brake', 'td-lights'];
    for (const id of driverIds) {
      const el = $(id);
      if (el) el.classList.toggle('hidden', isPassenger || isTurret);
    }
    if ($('btn-veh-lean')) $('btn-veh-lean').classList.toggle('hidden', !isPassenger);
    if (isTurret) {
      if ($('td-fire')) $('td-fire').classList.remove('hidden');
      if ($('td-reload')) $('td-reload').classList.remove('hidden');
      if ($('td-scope')) $('td-scope').classList.add('hidden');
    } else {
      this.syncPassengerLeanUI(leaning);
    }
    this.syncVehicleSeatsUI();
    this.updateAmmo();
  }

  syncVehicleSeatsUI(previewForEditor = false) {
    const panel = $('veh-seats-panel');
    if (!panel) return;
    const p = this.G.player;
    const v = p && p.vehicle;
    if (!previewForEditor && !v) {
      panel.classList.add('hidden');
      panel.innerHTML = '';
      return;
    }
    const seats = (v && v.seats && v.seats.length)
      ? v.seats
      : [
          { idx: 0, role: 'driver', icon: '🛞' },
          { idx: 1, role: 'passenger', icon: '👤' },
          { idx: 2, role: 'passenger', icon: '👤' },
          { idx: 3, role: 'passenger', icon: '👤' },
          { idx: 4, role: 'turret', icon: '🔫' },
        ];
    const activeIdx = v ? (Number(p.vehSeatIdx) || 0) : 0;
    const occKey = seats.map((s, i) => {
      const occ = !previewForEditor && v && p && p._isVehicleSeatOccupiedByRemote ? p._isVehicleSeatOccupiedByRemote(v, i) : false;
      return `${s.role}:${i === activeIdx ? 1 : 0}:${occ ? 1 : 0}`;
    }).join('|');
    if (panel.dataset.sig === occKey && !panel.classList.contains('hidden')) return;
    panel.dataset.sig = occKey;
    panel.innerHTML = '';
    panel.classList.remove('hidden');
    seats.forEach((s, i) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      const occ = !previewForEditor && v && p && p._isVehicleSeatOccupiedByRemote ? p._isVehicleSeatOccupiedByRemote(v, i) : false;
      btn.className = 'veh-seat-sq'
        + (i === activeIdx ? ' active' : '')
        + (s.role === 'turret' ? ' turret' : '')
        + (occ ? ' occupied' : '');
      btn.innerHTML = `<span class="seat-num">${i + 1}</span><span>${s.icon || (s.role === 'turret' ? '🔫' : i === 0 ? '🛞' : '👤')}</span>`;
      btn.addEventListener('pointerdown', (e) => {
        if (this.editorMode) return;
        e.preventDefault();
        e.stopPropagation();
        if (p && p.switchVehicleSeat) p.switchVehicleSeat(i);
      });
      panel.appendChild(btn);
    });
  }

  syncPassengerLeanUI(leaning) {
    const p = this.G.player;
    const isTurret = !!(p && p.vehicle && p.vehSeat === 'turret');
    if (isTurret) return;
    const isPassenger = !!(p && p.vehicle && p.vehSeat === 'passenger');
    const active = isPassenger && !!leaning;
    const btn = $('btn-veh-lean');
    if (btn) {
      btn.classList.toggle('active-lean', active);
      btn.textContent = active ? (tr('veh_duck_in') || '🚗 دخول للسيارة') : (tr('veh_lean_out') || '🔫 هجوم من النافذة');
    }
    if ($('td-fire')) $('td-fire').classList.toggle('hidden', !active);
    if ($('td-reload')) $('td-reload').classList.toggle('hidden', !active);
    const canZoom = active && !!(this.G.weapons && (this.G.weapons.def.scope || this.G.weapons.def.zoomFov));
    if ($('td-scope')) $('td-scope').classList.toggle('hidden', !canZoom);
    const scopedOverlay = $('scope-overlay') && !$('scope-overlay').classList.contains('hidden');
    if (isPassenger) {
      $('crosshair').classList.toggle('hidden', !active || scopedOverlay);
    }
  }

  applyTouchVisibility() {
    $('touch-layer').classList.toggle('hidden', !this.G.settings.touch);
  }

  _layoutFor(group) {
    const def = group === 'drive' ? DEFAULT_DRIVE : DEFAULT_FOOT;
    const saved = group === 'drive' ? (this.G.settings.layoutDrive || {}) : (this.G.settings.layoutFoot || {});
    const out = {};
    for (const [id, d] of Object.entries(def)) {
      out[id] = { ...d, ...(saved[id] || {}) };
    }
    return out;
  }

  _applyGroupLayout(group, map) {
    for (const [id, cfg] of Object.entries(map)) {
      const el = $(id);
      if (!el) continue;
      el.style.left = `${cfg.x}%`;
      el.style.top = `${cfg.y}%`;
      el.style.setProperty('--ctl-s', String(cfg.s));
      el.style.setProperty('--ctl-o', String(cfg.o));
    }
  }

  applyTouchLayouts() {
    this._applyGroupLayout('foot', this._layoutFor('foot'));
    this._applyGroupLayout('drive', this._layoutFor('drive'));
  }

  fmtTime(sec) {
    const s = Math.max(0, Math.ceil(sec || 0));
    const m = Math.floor(s / 60);
    return `${m}:${String(s % 60).padStart(2, '0')}`;
  }

  toast(msg) {
    const el = document.createElement('div');
    el.className = 'toast';
    el.textContent = msg;
    $('toasts').appendChild(el);
    setTimeout(() => el.classList.add('out'), 2400);
    setTimeout(() => el.remove(), 2900);
  }

  gainToast(id, n) {
    const def = ITEMS[id];
    if (!def) return;
    this.toast(`+${n} ${def.icon} ${def.name}`);
  }

  renderSquadKillBar(flashLocal = false) {
    const box = $('squad-kill-bar');
    if (!box) return;
    const members = this.G.coop
      ? this.G.coop.getSquadKillFeed()
      : [{
        id: (this.G.profile && this.G.profile.id) || 'local',
        name: (this.G.profile && this.G.profile.name) || DEFAULT_PLAYER_NAME,
        avatar: (this.G.profile && this.G.profile.avatar) || '🪖',
        kills: (this.G.zombies && this.G.zombies.kills) || 0,
        isLocal: true,
      }];

    box.innerHTML = '';
    for (const m of members) {
      const row = document.createElement('div');
      row.className = 'skb-row' + (m.isLocal ? ' is-local' : '') + (flashLocal && m.isLocal ? ' kill-flash' : '');
      const av = document.createElement('span');
      av.className = 'skb-av';
      av.textContent = m.avatar || '🪖';
      const nm = document.createElement('span');
      nm.className = 'skb-name';
      nm.textContent = m.name || DEFAULT_PLAYER_NAME;
      const ks = document.createElement('span');
      ks.className = 'skb-kills';
      ks.textContent = `☠️ ${m.kills || 0}`;
      row.appendChild(av);
      row.appendChild(nm);
      row.appendChild(ks);
      if (flashLocal && m.isLocal) {
        const pop = document.createElement('span');
        pop.className = 'skb-pop';
        pop.textContent = '+1 💀';
        row.appendChild(pop);
      }
      box.appendChild(row);
    }
    if (flashLocal) {
      clearTimeout(this._killBarTimer);
      this._killBarTimer = setTimeout(() => {
        const rows = box.querySelectorAll ? box.querySelectorAll('.skb-row.kill-flash') : [];
        rows.forEach(r => r.classList.remove('kill-flash'));
      }, 950);
    }
  }

  onKill(zName, head) {
    this.toast(head ? `💀 إصابة رأس! ${zName}` : `☠️ قضيت على ${zName}`);
    if (this.G.zombies) {
      this._cache.kills = this.G.zombies.kills;
      if ($('kill-count')) $('kill-count').textContent = `☠️ ${this.G.zombies.kills}`;
    }
    this.renderSquadKillBar(true);
  }

  hitMarker(head) {
    const hm = $('hitmarker');
    hm.classList.remove('hidden', 'head');
    if (head) hm.classList.add('head');
    this.hitT = 0.16;
  }

  updateHotbar() {
    if (!this.G.weapons) return;
    const bar = $('hotbar');
    const list = this.G.inv.hotbar();
    const cur = this.G.weapons.current;
    bar.innerHTML = '';
    list.forEach((id, i) => {
      const def = ITEMS[id];
      const slot = document.createElement('button');
      slot.className = 'slot' + (id === cur ? ' active' : '');
      const cnt = def.type === 'place' ? this.G.inv.count(id) : '';
      let durBar = '';
      if (def.maxDur) {
        const left = this.G.inv.durability(id);
        const pct = Math.max(0, Math.min(100, Math.round((left / def.maxDur) * 100)));
        const col = pct > 50 ? '#4cd964' : pct > 22 ? '#f7b538' : '#ff3b30';
        durBar = `<div class="slot-dur"><div class="slot-dur-fill" style="width:${pct}%;background:${col}"></div></div>`;
      }
      slot.innerHTML = `<span class="slot-k">${i + 1}</span><span class="slot-i">${def.icon}</span><span class="slot-n">${def.name}</span>${cnt ? `<span class="slot-c">${cnt}</span>` : ''}${durBar}`;
      slot.addEventListener('pointerdown', (e) => {
        e.stopPropagation();
        this.G.weapons.equip(id);
      });
      bar.appendChild(slot);
    });
    this.updateAmmo();
  }

  updateAmmo() {
    if (!this.G.weapons) return;
    const box = $('ammo-box');
    const heatBox = $('heat-box');
    const w = this.G.weapons;
    const d = w.def;
    const p = this.G.player;
    const v = p && p.vehicle;
    const driving = !!v;
    const isTurret = !!(v && v.hasTurret && p.vehSeat === 'turret');
    const isLeaning = !!(v && p.vehSeat === 'passenger' && p.vehLeanOut);
    let txt = '';
    if (isTurret) {
      const res = this.G.inv ? this.G.inv.count('ammo_rifle') : 0;
      const loaded = v.turretMag || 0;
      txt = (v.turretReloadT || 0) > 0
        ? (tr('reloading_short') || '🔄 جاري التلقيم...')
        : `🔫 ${loaded} / ${res}`;
    } else if (!driving || isLeaning) {
      if (d.type === 'gun') {
        const loaded = this.G.inv.mag[w.current] || 0;
        const res = this.G.inv.count(d.ammo);
        txt = w.reloadT > 0 ? (tr('reloading_short') || 'جاري التلقيم...') : `${d.icon} ${loaded} / ${res}`;
      } else if (d.type === 'bow') {
        txt = `${d.icon} ${this.G.inv.count(d.ammo)} سهم`;
      } else if (d.maxDur) {
        const left = this.G.inv.durability(w.current);
        txt = `${d.icon} ${left} / ${d.maxDur}`;
      }
    }
    if (txt !== this._cache.ammo) {
      this._cache.ammo = txt;
      if (txt) {
        box.textContent = txt;
        box.classList.remove('hidden');
      } else {
        box.classList.add('hidden');
      }
    }
    // Live firearm heat gauge (all firearms except sniper)
    const heat = (!driving && d.type === 'gun' && d.heatPerShot > 0) ? Math.round(w.getHeat(w.current)) : 0;
    const over = !driving && w.isOverheated(w.current);
    const showHeat = over || heat > 0;
    if (showHeat !== this._cache.showHeat) {
      this._cache.showHeat = showHeat;
      heatBox.classList.toggle('hidden', !showHeat);
    }
    if (showHeat) {
      const hKey = `${heat}:${over ? 1 : 0}`;
      if (hKey !== this._cache.hKey) {
        this._cache.hKey = hKey;
        $('heat-fill').style.width = `${heat}%`;
        $('heat-pct').textContent = `${heat}%`;
        $('heat-label').textContent = over ? '🔥 محترق — انتظر ليبرد!' : heat >= 70 ? '⚠️ يسخن! توقف للتبريد' : '🔥 حرارة السلاح';
        heatBox.classList.toggle('overheated', over);
        heatBox.classList.toggle('hot', !over && heat >= 70);
      }
    }
  }

  toggleCraft(force) {
    if (!this.G.started || !this.G.player || this.G.player.hp <= 0) return;
    const next = force !== undefined ? force : !this.craftOpen;
    this.craftOpen = next;
    $('craft-modal').classList.toggle('hidden', !next);
    if (next) {
      if (this.G.weapons) this.G.weapons.triggerDown = false;
      if (document.pointerLockElement) document.exitPointerLock();
      this.renderCraft();
    }
  }

  togglePause(force) {
    if (force === undefined) {
      if (this.editorMode) { this.closeEditor(false); return; }
      if (this.settingsOpen) { this.closeSettings(); return; }
    }
    if (!this.G.started) return;
    const next = force !== undefined ? force : !this.pauseOpen;
    this.pauseOpen = next;
    $('pause-modal').classList.toggle('hidden', !next);
    if (next) {
      if (this.G.weapons) this.G.weapons.triggerDown = false;
      if (document.pointerLockElement) document.exitPointerLock();
      // Auto-save world automatically when pausing (no manual save button needed!)
      if (typeof this.G.save === 'function') this.G.save();
      this.renderPauseFriends();
    }
  }

  openSettings(tab = 'basic') {
    this.settingsOpen = true;
    this._syncSettingsUI();
    this._selectSettingsTab(tab);
    $('settings-modal').classList.remove('hidden');
    if (this.G.weapons) this.G.weapons.triggerDown = false;
    if (document.pointerLockElement) document.exitPointerLock();
  }

  closeSettings() {
    this.settingsOpen = false;
    if (this.G.input) this.G.input.cancelListen();
    $('settings-modal').classList.add('hidden');
  }

  _selectSettingsTab(tab) {
    if (this.G.input) this.G.input.cancelListen();
    document.querySelectorAll('.stab').forEach(b => b.classList.toggle('active', b.dataset.tab === tab));
    ['basic', 'controls', 'graphics', 'audio', 'lang', 'about'].forEach(t => {
      const el = $(`tab-${t}`);
      if (el) el.classList.toggle('hidden', t !== tab);
    });
    if (tab === 'controls') this.renderControlsSettings();
  }

  renderControlsSettings() {
    const inp = this.G.input;
    const stEl = $('pad-status');
    const listEl = $('binds-list');
    if (!inp || !listEl) return;

    const style = inp.padStyle;
    if (stEl) {
      if (inp.padConnected) {
        const brand = inp.detectedBrand === 'ps' ? 'PlayStation' : 'Xbox';
        const nm = inp.padName.length > 36 ? inp.padName.slice(0, 36) + '…' : inp.padName;
        stEl.className = 'pad-status connected';
        stEl.textContent = `✅ يد التحكم متصلة (${brand}): ${nm}`;
      } else {
        stEl.className = 'pad-status';
        stEl.textContent = '🎮 لا توجد يد تحكم متصلة حالياً — وصّل يد Xbox أو PlayStation عبر البلوتوث أو USB واضغط أي زر!';
      }
    }

    const kb = inp.keybinds;
    const pb = inp.padbinds;
    const listen = inp._listen;
    listEl.innerHTML = '';

    for (const act of INPUT_ACTIONS) {
      const row = document.createElement('div');
      row.className = 'bind-row';

      const nameEl = document.createElement('span');
      nameEl.className = 'bind-act';
      nameEl.textContent = act.label;
      row.appendChild(nameEl);

      // Keyboard bind button
      if (act.key) {
        const bKey = document.createElement('button');
        bKey.type = 'button';
        const isLis = !!(listen && listen.kind === 'key' && listen.actionId === act.id);
        bKey.className = 'bind-btn' + (isLis ? ' listening' : '');
        bKey.textContent = isLis ? '⏳ اضغط مفتاحاً...' : formatKeyCode(kb[act.id]);
        bKey.onclick = () => {
          inp.startListen('key', act.id, () => {
            this.renderControlsSettings();
            this.toast(`⌨️ تم تحديث مفتاح: ${act.label}`);
          });
          this.renderControlsSettings();
        };
        row.appendChild(bKey);
      } else {
        const na = document.createElement('span');
        na.className = 'bind-na';
        na.textContent = 'ماوس';
        row.appendChild(na);
      }

      // Gamepad (Xbox / PlayStation) bind button
      if (act.pad) {
        const bPad = document.createElement('button');
        bPad.type = 'button';
        const isLis = !!(listen && listen.kind === 'pad' && listen.actionId === act.id);
        bPad.className = `bind-btn pad-${style}` + (isLis ? ' listening' : '');
        bPad.textContent = isLis ? '⏳ اضغط زر اليد...' : formatPadButton(pb[act.id], style);
        bPad.onclick = () => {
          inp.startListen('pad', act.id, () => {
            this.renderControlsSettings();
            this.toast(`🎮 تم تحديث زر اليد: ${act.label}`);
          });
          this.renderControlsSettings();
        };
        row.appendChild(bPad);
      } else {
        const na = document.createElement('span');
        na.className = 'bind-na';
        na.textContent = 'العصا';
        row.appendChild(na);
      }

      listEl.appendChild(row);
    }
  }

  _renderLanguages() {
    const grid = $('lang-grid');
    if (!grid) return;
    const cur = (this.G.settings && this.G.settings.lang) || 'ar';
    grid.innerHTML = '';
    for (const l of LANGUAGES) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'lang-btn' + (l.code === cur ? ' active' : '');
      btn.dataset.lang = l.code;
      btn.innerHTML = `<span class="lflag">${l.flag}</span><span>${l.name}</span>`;
      btn.onclick = () => {
        this.G.settings.lang = l.code;
        this.G.saveSettings();
        applyLanguage(l.code);
        this._renderLanguages();
        this.syncVersionLabels();
        this.toast(`${l.flag} ${l.name}`);
      };
      grid.appendChild(btn);
    }
  }

  _syncSettingsUI() {
    const s = this.G.settings;
    const sensPct = Math.round(((s.sens || 0.0024) / 0.0024) * 100);
    $('rng-sens').value = String(clamp(sensPct, 20, 250));
    $('val-sens').textContent = `${clamp(sensPct, 20, 250)}%`;

    const fov = Math.round(s.fov || 72);
    $('rng-fov').value = String(fov);
    $('val-fov').textContent = `${fov}°`;

    const vc = Number((s.vehCam || 7.8).toFixed(1));
    $('rng-vehcam').value = String(vc);
    $('val-vehcam').textContent = `${vc}م`;

    $('seg-touch').querySelectorAll('button').forEach(b => b.classList.toggle('active', (b.dataset.touch === '1') === !!s.touch));
    $('seg-notify').querySelectorAll('button').forEach(b => b.classList.toggle('active', (b.dataset.notify === '1') === (s.updateNotify !== false)));
    if ($('seg-engine')) {
      const eng = s.graphicsEngine === 'ultra_smooth' ? 'ultra_smooth' : 'standard';
      $('seg-engine').querySelectorAll('button').forEach(b => b.classList.toggle('active', b.dataset.engine === eng));
    }
    if ($('seg-ram')) {
      $('seg-ram').querySelectorAll('button').forEach(b => b.classList.toggle('active', (b.dataset.ram === '1') === !!s.ramSaver));
    }
    if ($('val-ram-info') && this.G.engine) {
      $('val-ram-info').textContent = this.G.engine.getMemoryStats() || (s.ramSaver ? 'مفعّل ✅' : '');
    }
    $('seg-fps').querySelectorAll('button').forEach(b => b.classList.toggle('active', Number(b.dataset.fps) === Number(s.fpsLimit || 0)));
    $('seg-view').querySelectorAll('button').forEach(b => b.classList.toggle('active', Number(b.dataset.view) === Number(s.viewDist)));
    if ($('seg-res')) {
      const curRes = Number(s.resolution) || 1080;
      $('seg-res').querySelectorAll('button').forEach(b => b.classList.toggle('active', Number(b.dataset.res) === curRes));
      if ($('val-res-info')) {
        const q = this.G.quality;
        const lbl = curRes === 2160 ? '4K' : `${curRes}p`;
        $('val-res-info').textContent = (q && q.renderW && q.renderH) ? `${lbl} (${q.renderW}×${q.renderH})` : lbl;
      }
    }
    $('seg-qual').querySelectorAll('button').forEach(b => b.classList.toggle('active', b.dataset.qual === s.quality));
    const shKey = normalizeShadowLevel(s.shadows);
    $('seg-shad').querySelectorAll('button').forEach(b => b.classList.toggle('active', b.dataset.shad === shKey));
    if ($('seg-hdr')) {
      $('seg-hdr').querySelectorAll('button').forEach(b => b.classList.toggle('active', (b.dataset.hdr === '1') === !!s.hdr));
    }

    // Sync Keyboard & Controller settings
    if ($('seg-padstyle')) {
      const ps = s.padStyle || 'auto';
      $('seg-padstyle').querySelectorAll('button').forEach(b => b.classList.toggle('active', b.dataset.pstyle === ps));
    }
    if ($('rng-padsens')) {
      const psPct = Math.round(clamp(Number(s.padSens) || 1.0, 0.3, 2.5) * 100);
      $('rng-padsens').value = String(psPct);
      if ($('val-padsens')) $('val-padsens').textContent = `${psPct}%`;
    }
    if ($('rng-paddz')) {
      const dzPct = Math.round(clamp(Number(s.padDeadzone) || 0.15, 0.05, 0.35) * 100);
      $('rng-paddz').value = String(dzPct);
      if ($('val-paddz')) $('val-paddz').textContent = `${dzPct}%`;
    }
    this.renderControlsSettings();

    // Sync Sound & Audio Mixer sliders
    const aud = { ...DEFAULT_AUDIO, ...(s.audio || {}) };
    for (const k of Object.keys(DEFAULT_AUDIO)) {
      const pct = Math.round(clamp(Number(aud[k] ?? 1), 0, 1) * 100);
      const rng = $(`rng-aud-${k}`);
      const val = $(`val-aud-${k}`);
      if (rng) rng.value = String(pct);
      if (val) val.textContent = `${pct}%`;
    }
    const spOn = s.spatial !== false;
    document.querySelectorAll('#seg-spatial button').forEach(b => b.classList.toggle('active', (b.dataset.spatial === '1') === spOn));
    if (this.G.audio && this.G.audio.setSpatial) this.G.audio.setSpatial(spOn);
    this._renderLanguages();
  }

  openEditor(group) {
    this.editorMode = group;
    this.editorDraft = this._layoutFor(group);
    this.editorSelected = null;

    $('settings-modal').classList.add('hidden');
    if (!this.G.started) $('menu').classList.add('hidden');
    else $('pause-modal').classList.add('hidden');

    $('hud').classList.remove('hidden');
    $('touch-layer').classList.remove('hidden');
    $('touch-foot').classList.toggle('hidden', group !== 'foot');
    $('touch-drive').classList.toggle('hidden', group !== 'drive');
    if (group === 'foot') {
      ['t-scope', 't-interact', 't-service', 'ammo-box', 'hotbar', 'minimap', 'hud-top-info', 'squad-kill-bar', 'btn-cam-view', 'btn-flash', 'btn-open-craft', 'btn-open-pause', 'btn-chat-toggle', 'btn-mic-toggle', 'btn-spk-toggle'].forEach(id => {
        if ($(id)) $(id).classList.remove('hidden');
      });
      if ($('ammo-box') && !$('ammo-box').textContent.trim()) $('ammo-box').textContent = '🎯 10 / 30';
    } else if (group === 'drive') {
      this.syncVehicleSeatsUI(true);
      ['td-left', 'td-right', 'td-gas', 'td-rev', 'td-brake', 'td-lights', 'td-exit', 'btn-veh-lean', 'td-fire', 'td-reload', 'td-scope', 'veh-seats-panel'].forEach(id => {
        if ($(id)) $(id).classList.remove('hidden');
      });
    }

    document.body.classList.add('editing-hud');
    $('hud-editor').classList.remove('hidden');
    this._syncCommsDockVisibility();
    const bar = $('ed-bar');
    if (bar) {
      bar.classList.remove('ed-bar-moved', 'ed-dragging');
      bar.style.left = '';
      bar.style.top = '';
    }
    $('ed-title').textContent = group === 'drive'
      ? '🚗 تخصيص أزرار المركبة والراكب — اسحب أي زر'
      : '🎮 تخصيص أزرار اللاعب والشات والمايك — اسحب أي زر';

    this._applyGroupLayout(group, this.editorDraft);
    const firstId = Object.keys(this.editorDraft)[0];
    this._selectEditorControl(firstId);
  }

  _selectEditorControl(id) {
    this.editorSelected = id;
    document.querySelectorAll('.ctl-item').forEach(el => el.classList.toggle('ed-selected', el.id === id));
    const cfg = this.editorDraft && this.editorDraft[id];
    const el = $(id);
    if (cfg && el) {
      $('ed-title').textContent = `الزر المحدد: ${el.dataset.label || id}`;
      $('ed-size').value = String(Math.round(cfg.s * 100));
      $('ed-alpha').value = String(Math.round(cfg.o * 100));
    }
  }

  closeEditor(save) {
    const group = this.editorMode;
    if (!group) return;
    if (save && this.editorDraft) {
      if (group === 'drive') this.G.settings.layoutDrive = this.editorDraft;
      else this.G.settings.layoutFoot = this.editorDraft;
      this.G.applySettings();
      this.toast('💾 تم حفظ تخصيص الأزرار');
    } else {
      this.applyTouchLayouts();
    }

    this.editorMode = null;
    this.editorSelected = null;
    this.editorDraft = null;
    document.body.classList.remove('editing-hud');
    document.querySelectorAll('.ctl-item').forEach(el => el.classList.remove('ed-selected'));
    $('hud-editor').classList.add('hidden');
    this._syncCommsDockVisibility();

    if (!this.G.started) {
      $('hud').classList.add('hidden');
      $('menu').classList.remove('hidden');
    } else {
      const driving = !!(this.G.player && this.G.player.vehicle);
      const seat = (this.G.player && this.G.player.vehSeat) || 'driver';
      this.setDriveUI(driving, seat);
      $('t-interact').classList.add('hidden');
      $('t-service').classList.add('hidden');
      this.updateHotbar();
      this.applyTouchVisibility();
      if (this.pauseOpen) $('pause-modal').classList.remove('hidden');
    }
    this.openSettings('basic');
  }

  // ----- Minecraft-style Worlds Screen -----
  openWorlds() {
    this.renderWorlds();
    $('worlds-modal').classList.remove('hidden');
  }

  renderWorlds() {
    const box = $('worlds-list');
    const worlds = this.G.listWorlds();
    box.innerHTML = '';
    if (!worlds.length) {
      box.innerHTML = '<div class="empty">لا توجد عوالم بعد — اضغط "➕ إضافة عالم جديد" وسيتم حفظه تلقائياً مثل ماين كرافت!</div>';
      return;
    }
    for (const w of worlds) {
      const row = document.createElement('div');
      row.className = 'world-item';
      const dt = w.updatedAt ? new Date(w.updatedAt).toLocaleDateString('ar') : '';
      const invTag = w.keepInventory === false ? '💀 جثة عند الموت' : '🎒 حفظ المعدات';
      row.innerHTML = `
        <div class="world-meta">
          <div class="world-name">🌍 ${w.name}</div>
          <div class="world-sub">☀️ اليوم ${w.day || 1}  •  ☠️ ${w.kills || 0} قتيل  •  ${invTag}${dt ? ` • ${dt}` : ''}</div>
        </div>
        <div class="world-acts">
          <button class="btn-sm save-sm play-w" data-id="${w.id}">▶ دخول</button>
          <button class="btn-sm del-sm del-w" data-id="${w.id}" title="حذف">🗑️</button>
        </div>`;
      box.appendChild(row);
    }
    box.querySelectorAll('.play-w').forEach(b => b.onclick = () => this.G.loadWorld(b.dataset.id));
    box.querySelectorAll('.del-w').forEach(b => b.onclick = () => {
      this.G.deleteWorld(b.dataset.id);
      this.renderWorlds();
      this.toast('🗑️ تم حذف العالم');
    });
  }

  renderCraft() {
    const inv = this.G.inv;
    const invBox = $('inv-list');
    invBox.innerHTML = '';
    const entries = Object.entries(inv.items).filter(([id]) => id !== 'hands');
    if (!entries.length) {
      invBox.innerHTML = '<div class="empty">حقيبتك فارغة — اقطع الأشجار واجمع الموارد والصناديق!</div>';
    }
    for (const [id, n] of entries) {
      const def = ITEMS[id];
      if (!def) continue;
      const row = document.createElement('div');
      row.className = 'inv-row';
      let action = '';
      if (def.type === 'food' || def.type === 'med') action = `<button class="btn-sm use-btn" data-id="${id}">استخدام</button>`;
      else if (['melee', 'gun', 'bow', 'place', 'hammer', 'fishing'].includes(def.type)) action = `<button class="btn-sm eq-btn" data-id="${id}">تجهيز</button>`;
      const dropBtns = n > 1
        ? `<button class="btn-sm drop1-btn" data-id="${id}" title="${tr('drop_one_tip', this.G.settings.lang)}">${tr('drop_one', this.G.settings.lang)}</button><button class="btn-sm del-sm dropall-btn" data-id="${id}" data-n="${n}" title="${tr('drop_all_tip', this.G.settings.lang)}">${tr('drop_all', this.G.settings.lang)}</button>`
        : `<button class="btn-sm del-sm dropall-btn" data-id="${id}" data-n="1" title="${tr('drop_item_tip', this.G.settings.lang)}">${tr('drop_item', this.G.settings.lang)}</button>`;
      row.innerHTML = `<span class="ir-name">${def.icon} ${def.name} <b>×${n}</b></span><span class="ir-acts" style="display:flex;gap:5px;align-items:center;flex-wrap:wrap;">${action}${dropBtns}</span>`;
      invBox.appendChild(row);
    }
    invBox.querySelectorAll('.use-btn').forEach(b => b.onclick = () => {
      this.G.player.consume(b.dataset.id);
      this.renderCraft();
    });
    invBox.querySelectorAll('.eq-btn').forEach(b => b.onclick = () => {
      this.G.weapons.equip(b.dataset.id);
      this.toggleCraft(false);
    });
    invBox.querySelectorAll('.drop1-btn').forEach(b => b.onclick = () => {
      if (this.G.player && this.G.player.dropItem) this.G.player.dropItem(b.dataset.id, 1);
      this.renderCraft();
    });
    invBox.querySelectorAll('.dropall-btn').forEach(b => b.onclick = () => {
      if (this.G.player && this.G.player.dropItem) this.G.player.dropItem(b.dataset.id, Number(b.dataset.n) || 1);
      this.renderCraft();
    });

    // Workbench proximity check: ONLY 3 tools (🪓 فأس، 🔨 مطرقة، 🧰 صندوق المعدات) are craftable in hand;
    // ALL weapons, meds, ammo, fishing rod, food & defenses are crafted inside the placed Workbench!
    const hasBench = !!(this.G.structures && this.G.player && this.G.structures.hasWorkbenchNear(this.G.player.pos.x, this.G.player.pos.z));
    const banner = $('bench-status');
    if (banner) {
      banner.className = 'bench-banner ' + (hasBench ? 'ok' : 'locked');
      banner.textContent = hasBench
        ? '🟢 داخل صندوق المعدات (🧰) — جميع الأسلحة والذخيرة والعلاج والأدوات مفتوحة!'
        : '✋ صناعة اليد: الفأس 🪓 والمطرقة 🔨 وصندوق المعدات 🧰 فقط — ضع صندوق المعدات واقترب منه لصنع الأسلحة والعلاج وباقي الأدوات!';
    }

    const recBox = $('craft-list');
    recBox.innerHTML = '';
    const visibleRecipes = hasBench ? RECIPES : RECIPES.filter(r => !r.reqBench);
    for (const r of visibleRecipes) {
      const def = ITEMS[r.id];
      const lockedByBench = !!(r.reqBench && !hasBench);
      const ok = inv.canCraft(r, hasBench);
      const card = document.createElement('div');
      card.className = 'rec-card' + (ok ? ' ready' : '') + (lockedByBench ? ' locked-bench' : '');
      const needs = Object.entries(r.need).map(([nid, nn]) => {
        const nd = ITEMS[nid];
        const have = inv.count(nid);
        return `<span class="${have >= nn ? 'ok' : 'no'}">${nd.icon}${have}/${nn}</span>`;
      }).join(' ');
      const lockBadge = lockedByBench ? '<span class="rc-lock">🔒 يتطلب صندوق المعدات 🧰</span>' : '';
      card.innerHTML = `
        <div class="rc-top"><span>${def.icon} <b>${def.name}</b>${r.out > 1 ? ` ×${r.out}` : ''}</span><span class="rc-cat">${r.cat}</span></div>
        <div class="rc-need">${needs} ${lockBadge}</div>
        <button class="btn-sm craft-btn" ${ok ? '' : 'disabled'}>${lockedByBench ? '🔒 يلزم صندوق المعدات' : 'صناعة'}</button>`;
      card.querySelector('.craft-btn').onclick = () => {
        if (inv.craft(r, hasBench)) {
          this.G.audio.craft();
          if (this.G.ach) this.G.ach.inc('crafted', 1);
          if (r.id === 'workbench') this.toast('🧰 صنعت صندوق المعدات! جهّزه وضعه على الأرض لصنع الأسلحة والعلاج والأدوات');
          else if (r.id === 'hammer') this.toast('🔨 صنعت مطرقة البناء! جهّزها لبناء منزلك بحرية');
          else this.toast(`صنعت ${def.icon} ${def.name}`);
          this.updateHotbar();
          this.syncBuildBar();
          this.renderCraft();
        }
      };
      recBox.appendChild(card);
    }
    if (!hasBench) {
      const hint = document.createElement('div');
      hint.className = 'rank-real-note';
      hint.textContent = '🧰 باقي الأسلحة والعلاج والذخيرة والسنارة والأدوات تُصنع عند وضع «صندوق المعدات» والاقتراب منه!';
      recBox.appendChild(hint);
    }
  }

  _bindButtons() {
    // Lobby primary buttons: Play (Worlds / Co-Op Host Auto-Join) -> Settings -> Exit
    $('btn-play').onclick = () => {
      const mp = this.G && this.G.mp;
      if (mp && mp.roomCode && !mp.isHost) {
        if (mp._hostWorldInfo && mp._hostWorldInfo.worldSeed && !mp._joiningWorld && typeof this.G.joinCoopWorld === 'function') {
          mp._joiningWorld = true;
          Promise.resolve(this.G.joinCoopWorld(mp._hostWorldInfo)).finally(() => { mp._joiningWorld = false; });
          return;
        }
        if (typeof mp.requestHostWorld === 'function') mp.requestHostWorld();
        const lang = (this.G.settings && this.G.settings.lang) || 'ar';
        this.toast(tr('waiting_host_toast', lang) || '⏳ أنت مع مضيفك — ستدخل عالمه تلقائياً بمجرد أن يبدأ اللعب!');
        return;
      }
      this.openWorlds();
    };
    $('btn-menu-settings').onclick = () => this.openSettings('basic');
    $('btn-exit').onclick = () => this.G.exitGame();

    // In-game GitHub Auto-Updater / Update Info buttons
    $('btn-corner-update').onclick = () => this.openUpdateModal();
    $('btn-upd-close').onclick = () => this.closeUpdateModal();
    $('btn-upd-later').onclick = () => this.closeUpdateModal();
    $('btn-upd-download').onclick = () => {
      if (!this.G.updater) return;
      if (this.G.updater.available) this.G.updater.startDownload();
      else this.G.updater.check(false);
    };
    if ($('btn-upd-browser')) {
      $('btn-upd-browser').onclick = () => {
        if (this.G.updater) this.G.updater.openBrowserDownload();
      };
    }
    $('btn-check-update').onclick = () => { if (this.G.updater) this.G.updater.check(false); };

    // Worlds modal & Create New World full-screen modal (with Live Preview + Keep Inventory on Death!)
    this._createKeepInv = true;
    const syncCreateWorldPreview = () => {
      const nameVal = (($('inp-world-name') && $('inp-world-name').value) || '').trim() || `عالم البقاء ${this.G.listWorlds().length + 1}`;
      const seedVal = (($('inp-world-seed') && $('inp-world-seed').value) || '').trim();
      if ($('cw-preview-name')) $('cw-preview-name').textContent = nameVal;
      if ($('cw-preview-seed')) $('cw-preview-seed').textContent = seedVal || 'عشوائي تلقائياً';
      if ($('cw-preview-keep')) $('cw-preview-keep').textContent = this._createKeepInv ? '✅ مفعّل (حفظ المعدات)' : '💀 سقوط الجثة عند الموت';
    };
    if ($('inp-world-name')) $('inp-world-name').oninput = syncCreateWorldPreview;
    if ($('inp-world-seed')) $('inp-world-seed').oninput = syncCreateWorldPreview;
    $('seg-keep-inv').querySelectorAll('button').forEach(b => {
      b.onclick = () => {
        this._createKeepInv = b.dataset.keep === '1';
        $('seg-keep-inv').querySelectorAll('button').forEach(x => x.classList.toggle('active', x === b));
        syncCreateWorldPreview();
      };
    });
    $('btn-worlds-close').onclick = () => $('worlds-modal').classList.add('hidden');
    $('btn-new-world-open').onclick = () => {
      $('inp-world-name').value = `عالم البقاء ${this.G.listWorlds().length + 1}`;
      $('inp-world-seed').value = '';
      this._createKeepInv = true;
      $('seg-keep-inv').querySelectorAll('button').forEach(b => b.classList.toggle('active', b.dataset.keep === '1'));
      syncCreateWorldPreview();
      $('create-world-modal').classList.remove('hidden');
    };
    $('btn-create-world-cancel').onclick = () => $('create-world-modal').classList.add('hidden');
    $('btn-create-world-go').onclick = () => {
      const name = $('inp-world-name').value;
      const seed = $('inp-world-seed').value;
      $('create-world-modal').classList.add('hidden');
      this.G.createWorld(name, seed, this._createKeepInv);
    };

    // Modals & Pause (Automatic World Save — no manual Save button!)
    $('btn-respawn').onclick = () => this.G.respawn();
    $('btn-craft-close').onclick = () => this.toggleCraft(false);
    $('btn-resume').onclick = () => this.togglePause(false);
    if ($('btn-pause-friends')) {
      $('btn-pause-friends').onclick = () => {
        this.openFriendsModal('friends');
      };
    }
    $('btn-pause-settings').onclick = () => this.openSettings('basic');
    $('btn-to-worlds').onclick = () => { this.G.save(); location.reload(); };
    $('btn-pause-exit').onclick = () => this.G.exitGame();

    // In-game top buttons
    $('btn-open-craft').onclick = () => { if (this.G.started) this.toggleCraft(); };
    $('btn-open-pause').onclick = () => { if (this.G.started) this.togglePause(); };
    $('btn-flash').onclick = () => { if (this.G.weapons) this.G.weapons.toggleFlashlight(); };
    $('btn-cam-view').onclick = () => { if (this.G.player) this.G.player.toggleViewMode(); };
  }

  _bindSettings() {
    const G = this.G;
    $('btn-settings-close').onclick = () => this.closeSettings();
    document.querySelectorAll('.stab').forEach(btn => {
      btn.onclick = () => this._selectSettingsTab(btn.dataset.tab);
    });

    // Basic settings
    $('btn-edit-foot').onclick = () => this.openEditor('foot');
    $('btn-edit-drive').onclick = () => this.openEditor('drive');
    if ($('btn-settings-auth')) $('btn-settings-auth').onclick = () => this.openAuthModal(false);

    $('rng-sens').oninput = (e) => {
      const pct = Number(e.target.value);
      $('val-sens').textContent = `${pct}%`;
      G.settings.sens = 0.0024 * (pct / 100);
      G.saveSettings();
    };
    $('rng-fov').oninput = (e) => {
      const v = Number(e.target.value);
      $('val-fov').textContent = `${v}°`;
      G.settings.fov = v;
      G.applySettings();
    };
    $('rng-vehcam').oninput = (e) => {
      const v = Number(e.target.value);
      $('val-vehcam').textContent = `${v.toFixed(1)}م`;
      G.settings.vehCam = v;
      G.saveSettings();
    };
    $('seg-touch').querySelectorAll('button').forEach(b => {
      b.onclick = () => {
        G.settings.touch = b.dataset.touch === '1';
        G.applySettings();
        this._syncSettingsUI();
      };
    });
    $('seg-notify').querySelectorAll('button').forEach(b => {
      b.onclick = () => {
        G.settings.updateNotify = b.dataset.notify === '1';
        G.saveSettings();
        this._syncSettingsUI();
        if (G.settings.updateNotify && G.updater) G.updater.requestNotificationPermission();
        this.toast(G.settings.updateNotify ? '🔔 تم تفعيل إشعارات التحديثات الجديدة' : '🔕 تم إيقاف إشعارات التحديثات');
      };
    });

    // Graphics settings (Engine + RAM Relief + FPS / View / Quality / Shadows)
    if ($('seg-engine')) {
      $('seg-engine').querySelectorAll('button').forEach(b => {
        b.onclick = () => {
          G.settings.graphicsEngine = b.dataset.engine === 'ultra_smooth' ? 'ultra_smooth' : 'standard';
          G.applySettings();
          this._syncSettingsUI();
          this.toast(
            G.settings.graphicsEngine === 'ultra_smooth'
              ? '⚡ تم تفعيل محرك الرسومات فائق السلاسة (تجريبي BETA)!'
              : '🖼️ تم العودة إلى محرك الرسومات القياسي'
          );
        };
      });
    }
    if ($('seg-ram')) {
      $('seg-ram').querySelectorAll('button').forEach(b => {
        b.onclick = () => {
          G.settings.ramSaver = b.dataset.ram === '1';
          G.applySettings();
          if (G.settings.ramSaver && G.engine) G.engine.trimMemory(true);
          this._syncSettingsUI();
          this.toast(G.settings.ramSaver ? '🧠 تم تفعيل تخفيف الضغط على الذاكرة العشوائية (RAM)' : 'تم إيقاف وضع تخفيف الذاكرة');
        };
      });
    }
    if ($('btn-trim-ram')) {
      $('btn-trim-ram').onclick = () => {
        if (G.engine) G.engine.trimMemory(false);
        this._syncSettingsUI();
      };
    }
    $('seg-fps').querySelectorAll('button').forEach(b => {
      b.onclick = () => {
        G.settings.fpsLimit = Number(b.dataset.fps) || 0;
        G.applySettings();
        this._syncSettingsUI();
        this.toast(`معدل الإطارات: ${G.settings.fpsLimit ? G.settings.fpsLimit + ' FPS' : 'MAX'}`);
      };
    });
    $('seg-view').querySelectorAll('button').forEach(b => {
      b.onclick = () => {
        G.settings.viewDist = Number(b.dataset.view);
        G.applySettings();
        this._syncSettingsUI();
        this.toast(`${tr('view_dist') || 'مسافة الرؤية'}: ${G.settings.viewDist}`);
      };
    });
    if ($('seg-res')) {
      $('seg-res').querySelectorAll('button').forEach(b => {
        b.onclick = () => {
          G.settings.resolution = Number(b.dataset.res) || 1080;
          G.applySettings();
          this._syncSettingsUI();
          const lbl = G.settings.resolution === 2160 ? '4K' : `${G.settings.resolution}p`;
          this.toast(`🖥️ ${tr('img_res') || 'دقة الصورة'}: ${lbl}`);
        };
      });
    }
    $('seg-qual').querySelectorAll('button').forEach(b => {
      b.onclick = () => {
        G.settings.quality = b.dataset.qual;
        G.applySettings();
        this._syncSettingsUI();
        this.toast(`جودة الصورة: ${b.textContent}`);
      };
    });
    $('seg-shad').querySelectorAll('button').forEach(b => {
      b.onclick = () => {
        G.settings.shadows = normalizeShadowLevel(b.dataset.shad);
        G.applySettings();
        this._syncSettingsUI();
        this.toast(G.settings.shadows === 'off' ? '🌑 تم إيقاف الظلال' : `🌑 مستوى الظلال: ${b.textContent}`);
      };
    });
    if ($('seg-hdr')) {
      $('seg-hdr').querySelectorAll('button').forEach(b => {
        b.onclick = () => {
          G.settings.hdr = b.dataset.hdr === '1';
          G.applySettings();
          this._syncSettingsUI();
          this.toast(G.settings.hdr ? '✨ تم تفعيل نطاق الألوان العالي (HDR)!' : 'تم إيقاف HDR');
        };
      });
    }

    // 3D Spatial Surround Audio Toggle
    const segSp = $('seg-spatial');
    if (segSp) {
      segSp.querySelectorAll('button').forEach(b => {
        b.onclick = () => {
          G.settings.spatial = b.dataset.spatial === '1';
          if (G.audio && G.audio.setSpatial) G.audio.setSpatial(G.settings.spatial);
          G.saveSettings();
          this._syncSettingsUI();
          this.toast(G.settings.spatial ? '🎧 تم تفعيل الصوت المحيطي 3D!' : 'تم إيقاف الصوت المحيطي 3D');
        };
      });
    }
    // Sound & Audio Mixer sliders (Master, Lobby Music, Weapons, Steps, Craft/Eat, Creatures, Vehicles, Friends Voice)
    for (const k of Object.keys(DEFAULT_AUDIO)) {
      const rng = $(`rng-aud-${k}`);
      if (!rng) continue;
      rng.oninput = (e) => {
        const pct = clamp(Number(e.target.value), 0, 100);
        const val = $(`val-aud-${k}`);
        if (val) val.textContent = `${pct}%`;
        if (!G.settings.audio) G.settings.audio = { ...DEFAULT_AUDIO };
        G.settings.audio[k] = pct / 100;
        G.audio.applyVolumes(G.settings.audio);
        G.saveSettings();
      };
    }

    // Keyboard & Xbox / PlayStation Controller settings
    if ($('seg-padstyle')) {
      $('seg-padstyle').querySelectorAll('button').forEach(b => {
        b.onclick = () => {
          G.settings.padStyle = b.dataset.pstyle || 'auto';
          G.saveSettings();
          this._syncSettingsUI();
          this.toast(`🎮 رموز التحكم: ${b.textContent}`);
        };
      });
    }
    if ($('rng-padsens')) {
      $('rng-padsens').oninput = (e) => {
        const pct = clamp(Number(e.target.value), 30, 250);
        if ($('val-padsens')) $('val-padsens').textContent = `${pct}%`;
        G.settings.padSens = pct / 100;
        G.saveSettings();
      };
    }
    if ($('rng-paddz')) {
      $('rng-paddz').oninput = (e) => {
        const pct = clamp(Number(e.target.value), 5, 35);
        if ($('val-paddz')) $('val-paddz').textContent = `${pct}%`;
        G.settings.padDeadzone = pct / 100;
        G.saveSettings();
      };
    }
    if ($('btn-reset-binds')) {
      $('btn-reset-binds').onclick = () => {
        if (G.input) G.input.resetDefaults();
        this._syncSettingsUI();
        this.toast('↺ تم استعادة أزرار الكيبورد والكنترولر الافتراضية');
      };
    }
  }

  _bindEditor() {
    $('ed-save').onclick = () => this.closeEditor(true);
    $('ed-cancel').onclick = () => this.closeEditor(false);
    $('ed-reset').onclick = () => {
      if (!this.editorMode) return;
      const def = this.editorMode === 'drive' ? DEFAULT_DRIVE : DEFAULT_FOOT;
      this.editorDraft = {};
      for (const [k, v] of Object.entries(def)) this.editorDraft[k] = { ...v };
      this._applyGroupLayout(this.editorMode, this.editorDraft);
      if (this.editorSelected) this._selectEditorControl(this.editorSelected);
    };
    $('ed-size').oninput = (e) => {
      if (!this.editorSelected || !this.editorDraft) return;
      const cfg = this.editorDraft[this.editorSelected];
      cfg.s = Number(e.target.value) / 100;
      const el = $(this.editorSelected);
      if (el) el.style.setProperty('--ctl-s', String(cfg.s));
    };
    $('ed-alpha').oninput = (e) => {
      if (!this.editorSelected || !this.editorDraft) return;
      const cfg = this.editorDraft[this.editorSelected];
      cfg.o = Number(e.target.value) / 100;
      const el = $(this.editorSelected);
      if (el) el.style.setProperty('--ctl-o', String(cfg.o));
    };

    // Make the Editor Top Toolbar (#ed-bar) freely draggable anywhere on screen so players can move it away from controls behind it!
    const edBar = $('ed-bar');
    const dragTriggers = [$('ed-drag-handle'), $('ed-title')].filter(Boolean);
    if (edBar && dragTriggers.length) {
      let barPid = null, bStartX = 0, bStartY = 0, bOrigL = 0, bOrigT = 0;
      const onBarDown = (e) => {
        if (!this.editorMode) return;
        e.preventDefault();
        e.stopPropagation();
        barPid = e.pointerId;
        const rect = edBar.getBoundingClientRect();
        edBar.classList.add('ed-bar-moved', 'ed-dragging');
        edBar.style.left = `${Math.round(rect.left)}px`;
        edBar.style.top = `${Math.round(rect.top)}px`;
        bStartX = e.clientX;
        bStartY = e.clientY;
        bOrigL = rect.left;
        bOrigT = rect.top;
        try { e.currentTarget.setPointerCapture(barPid); } catch {}
      };
      const onBarMove = (e) => {
        if (e.pointerId !== barPid) return;
        e.preventDefault();
        const maxL = Math.max(8, window.innerWidth - edBar.offsetWidth - 8);
        const maxT = Math.max(8, window.innerHeight - edBar.offsetHeight - 8);
        const nl = clamp(bOrigL + (e.clientX - bStartX), 8, maxL);
        const nt = clamp(bOrigT + (e.clientY - bStartY), 8, maxT);
        edBar.style.left = `${Math.round(nl)}px`;
        edBar.style.top = `${Math.round(nt)}px`;
      };
      const onBarEnd = (e) => {
        if (e.pointerId !== barPid) return;
        barPid = null;
        edBar.classList.remove('ed-dragging');
      };
      for (const trg of dragTriggers) {
        trg.addEventListener('pointerdown', onBarDown);
        trg.addEventListener('pointermove', onBarMove);
        trg.addEventListener('pointerup', onBarEnd);
        trg.addEventListener('pointercancel', onBarEnd);
      }
    }

    // Drag-to-move on every customizable control while editorMode is active
    document.querySelectorAll('.ctl-item').forEach(el => {
      let dragId = null, startX = 0, startY = 0, origX = 0, origY = 0;
      el.addEventListener('pointerdown', (e) => {
        if (!this.editorMode || el.dataset.group !== this.editorMode) return;
        e.preventDefault();
        e.stopImmediatePropagation();
        dragId = e.pointerId;
        try { el.setPointerCapture(dragId); } catch {}
        this._selectEditorControl(el.id);
        const cfg = this.editorDraft[el.id];
        startX = e.clientX; startY = e.clientY;
        origX = cfg.x; origY = cfg.y;
      }, true);
      el.addEventListener('pointermove', (e) => {
        if (e.pointerId !== dragId || !this.editorDraft) return;
        e.preventDefault();
        e.stopImmediatePropagation();
        const cfg = this.editorDraft[el.id];
        const nx = clamp(origX + ((e.clientX - startX) / window.innerWidth) * 100, 3, 97);
        const ny = clamp(origY + ((e.clientY - startY) / window.innerHeight) * 100, 4, 96);
        cfg.x = Math.round(nx * 10) / 10;
        cfg.y = Math.round(ny * 10) / 10;
        el.style.left = `${cfg.x}%`;
        el.style.top = `${cfg.y}%`;
      }, true);
      const end = (e) => {
        if (e.pointerId !== dragId) return;
        e.stopImmediatePropagation();
        dragId = null;
      };
      el.addEventListener('pointerup', end, true);
      el.addEventListener('pointercancel', end, true);
    });
  }

  _bindKeyboardMouse() {
    const G = this.G;
    window.addEventListener('keydown', (e) => {
      // Live Keyboard Remapping inside Settings -> Controls tab (works in Lobby & In-Game!)
      if (G.input && G.input.handleKeyCapture(e.code)) {
        e.preventDefault();
        e.stopPropagation();
        return;
      }
      if (!G.started || !G.player) return;
      if (e.code === 'Escape' && this.traderOpen) {
        e.preventDefault();
        this.closeTraderShop();
        return;
      }
      if (e.code === 'Escape' && this.buildMenuOpen) {
        e.preventDefault();
        this.closeBuildMenu();
        return;
      }
      G.player.keys[e.code] = true;

      const act = G.input ? G.input.actionForKey(e.code, !!G.player.vehicle) : null;
      if (act) {
        if (act === 'craft') e.preventDefault();
        if (!this.traderOpen) G.input._triggerAction(act);
        return;
      }

      if (this.craftOpen || this.pauseOpen || this.settingsOpen || this.editorMode || this.traderOpen || this.worldMapOpen) return;
      if (e.code === 'KeyM' && G.started && !this.editorMode) {
        this.openWorldMap();
        return;
      }
      if (e.code === 'KeyB' && G.weapons && G.weapons.current === 'hammer' && !G.player.vehicle) {
        this.toggleBuildMenu();
        return;
      }
      if (this.buildMenuOpen) return;
      if (e.code === 'KeyQ' && G.player.vehicle && G.player.vehSeat === 'passenger') {
        G.player.toggleVehicleLean();
      } else if (e.code === 'KeyG' && G.player.interactTarget && G.player.interactTarget.kind === 'vehicle') {
        if (!G.vehicles.refuel(G.player.interactTarget)) G.vehicles.repair(G.player.interactTarget);
      } else if (e.code.startsWith('Digit')) {
        const idx = parseInt(e.code.slice(5), 10) - 1;
        if (G.player.vehicle && G.player.vehSeat !== 'passenger' && G.player.vehicle.seats && idx >= 0 && idx < G.player.vehicle.seats.length) {
          G.player.switchVehicleSeat(idx);
        } else if (G.player.vehicle && !G.player.vehLeanOut && G.player.vehicle.seats && idx >= 0 && idx < G.player.vehicle.seats.length) {
          G.player.switchVehicleSeat(idx);
        } else {
          const bar = G.inv.hotbar();
          if (bar[idx]) G.weapons.equip(bar[idx]);
        }
      }
    });
    window.addEventListener('keyup', (e) => { if (G.player) G.player.keys[e.code] = false; });

    const canvas = G.renderer.domElement;
    canvas.addEventListener('contextmenu', (e) => e.preventDefault());
    canvas.addEventListener('mousedown', (e) => {
      if (!G.started || !G.weapons || this.craftOpen || this.buildMenuOpen || this.traderOpen || this.worldMapOpen || this.pauseOpen || this.settingsOpen || this.editorMode || G.settings.touch) return;
      G.audio.init();
      if (document.pointerLockElement !== canvas) { canvas.requestPointerLock?.(); return; }
      if (e.button === 0) {
        if (G.player && G.player.vehicle && G.player.vehSeat === 'turret') {
          G.player.turretTriggerDown = true;
          G.player.fireHumveeTurret();
        } else {
          G.weapons.triggerDown = true;
          G.weapons.fireOnce();
        }
      } else if (e.button === 2) {
        G.weapons.toggleScope();
      }
    });
    window.addEventListener('mouseup', () => {
      if (G.weapons) G.weapons.triggerDown = false;
      if (G.player) G.player.turretTriggerDown = false;
    });
    window.addEventListener('mousemove', (e) => {
      if (G.player && document.pointerLockElement === canvas && !this.craftOpen && !this.buildMenuOpen && !this.traderOpen && !this.worldMapOpen && !this.pauseOpen && !this.settingsOpen) {
        G.player.look(e.movementX, e.movementY);
      }
    });
    window.addEventListener('wheel', (e) => {
      if (!G.started || !G.player || this.craftOpen || this.buildMenuOpen || this.traderOpen || this.pauseOpen || this.settingsOpen || (G.player.vehicle && G.player.vehSeat !== 'passenger')) return;
      const bar = G.inv.hotbar();
      if (bar.length < 2) return;
      const cur = Math.max(0, bar.indexOf(G.weapons.current));
      const next = (cur + (e.deltaY > 0 ? 1 : -1) + bar.length) % bar.length;
      G.weapons.equip(bar[next]);
    }, { passive: true });
  }

  _bindTouchControls() {
    const G = this.G;
    const zone = $('joy-zone');
    const knob = $('joy-knob');
    const lockEl = $('joy-lock');
    let joyId = null, cx = 0, cy = 0, lockArmed = false;
    this._joyDragging = false;
    const maxR = 46;

    const hitLockZone = (x, y) => {
      if (lockEl) {
        const lr = lockEl.getBoundingClientRect();
        if (lr.width > 0 && x >= lr.left - 18 && x <= lr.right + 18 && y >= lr.top - 18 && y <= lr.bottom + 18) {
          return true;
        }
      }
      return (cy - y > 68 && Math.abs(x - cx) < 56);
    };

    const setJoy = (x, y) => {
      if (!G.player) return;
      const dx = x - cx, dy = y - cy;
      const d = Math.hypot(dx, dy);
      const cl = Math.min(d, maxR);
      const nx = d > 1 ? (dx / d) * (cl / maxR) : 0;
      const ny = d > 1 ? (dy / d) * (cl / maxR) : 0;
      knob.style.transform = `translate(${nx * maxR}px, ${ny * maxR}px)`;
      G.player.joy.x = nx;
      G.player.joy.y = -ny;

      // PUBG-style Slide-to-Lock Auto-Walk: pushing forward reveals lock above joystick; sliding same thumb onto lock arms & locks auto-walk!
      if (lockEl) {
        const fwd = -ny;
        if (fwd > 0.36 || cy - y > 24) {
          lockEl.classList.remove('hidden');
          lockArmed = hitLockZone(x, y);
          lockEl.classList.toggle('armed', lockArmed);
          lockEl.textContent = lockArmed ? '🔒' : '🔓';
        } else {
          lockArmed = false;
          lockEl.classList.remove('armed');
          if (!G.player.autoWalk) lockEl.classList.add('hidden');
        }
      }
    };

    zone.addEventListener('pointerdown', (e) => {
      if (this.editorMode || !G.started || !G.player) return;
      e.preventDefault(); e.stopPropagation();
      G.audio.init();
      // Tapping the glowing green lock icon directly cancels auto-walk immediately!
      if (lockEl && (e.target === lockEl || lockEl.contains(e.target)) && G.player.autoWalk) {
        G.player.setAutoWalk(false);
        return;
      }
      if (G.player.autoWalk) G.player.setAutoWalk(false);
      joyId = e.pointerId;
      this._joyDragging = true;
      lockArmed = false;
      try { zone.setPointerCapture(joyId); } catch {}
      const r = zone.getBoundingClientRect();
      cx = r.left + r.width / 2; cy = r.top + r.height / 2;
      setJoy(e.clientX, e.clientY);
    });
    zone.addEventListener('pointermove', (e) => {
      if (e.pointerId !== joyId) return;
      e.preventDefault();
      setJoy(e.clientX, e.clientY);
    });
    const endJoy = (e) => {
      if (e.pointerId !== joyId) return;
      joyId = null;
      this._joyDragging = false;
      knob.style.transform = 'translate(0px, 0px)';
      if (G.player) {
        G.player.joy.x = 0;
        G.player.joy.y = 0;
        if (lockArmed) {
          G.player.setAutoWalk(true);
        } else if (lockEl && !G.player.autoWalk) {
          lockEl.classList.remove('armed');
          lockEl.textContent = '🔓';
          lockEl.classList.add('hidden');
        }
      }
      lockArmed = false;
    };
    zone.addEventListener('pointerup', endJoy);
    zone.addEventListener('pointercancel', endJoy);

    // Right look pad
    const lookPad = $('look-pad');
    let lookId = null, lx = 0, ly = 0;
    lookPad.addEventListener('pointerdown', (e) => {
      if (this.editorMode || this.traderOpen || !G.started || !G.player || lookId !== null) return;
      G.audio.init();
      lookId = e.pointerId;
      try { lookPad.setPointerCapture(lookId); } catch {}
      lx = e.clientX; ly = e.clientY;
    });
    lookPad.addEventListener('pointermove', (e) => {
      if (e.pointerId !== lookId || !G.player) return;
      const dx = e.clientX - lx, dy = e.clientY - ly;
      lx = e.clientX; ly = e.clientY;
      G.player.look(dx * 1.85, dy * 1.85);
    });
    const endLook = (e) => { if (e.pointerId === lookId) lookId = null; };
    lookPad.addEventListener('pointerup', endLook);
    lookPad.addEventListener('pointercancel', endLook);

    const hold = (el, onDown, onUp) => {
      let pid = null;
      el.addEventListener('pointerdown', (e) => {
        if (this.editorMode || !G.started || !G.player) return;
        e.preventDefault(); e.stopPropagation();
        G.audio.init();
        pid = e.pointerId;
        try { el.setPointerCapture(pid); } catch {}
        el.classList.add('pressed');
        onDown();
      });
      const end = (e) => {
        if (pid !== null && e.pointerId !== pid) return;
        pid = null;
        e.stopPropagation();
        el.classList.remove('pressed');
        if (onUp && G.player) onUp();
      };
      el.addEventListener('pointerup', end);
      el.addEventListener('pointercancel', end);
    };

    if ($('t-sprint')) hold($('t-sprint'), () => G.player.toggleSprint());
    hold($('t-fire'), () => { G.weapons.triggerDown = true; G.weapons.fireOnce(); }, () => { G.weapons.triggerDown = false; });
    hold($('t-jump'), () => G.player.jump());
    hold($('t-crouch'), () => G.player.toggleCrouch());
    hold($('t-prone'), () => G.player.toggleProne());
    hold($('t-reload'), () => G.weapons.startReload());
    hold($('t-scope'), () => G.weapons.toggleScope());
    hold($('t-interact'), () => G.player.interact());
    hold($('t-service'), () => {
      const t = G.player.interactTarget;
      if (t && t.kind === 'vehicle') {
        if (!G.vehicles.refuel(t)) G.vehicles.repair(t);
      }
    });

    hold($('td-gas'), () => { G.player.touchDrive.throttle = 1; }, () => { G.player.touchDrive.throttle = 0; });
    hold($('td-rev'), () => { G.player.touchDrive.throttle = -1; }, () => { G.player.touchDrive.throttle = 0; });
    hold($('td-left'), () => { G.player.touchDrive.steer = 1; }, () => { G.player.touchDrive.steer = 0; });
    hold($('td-right'), () => { G.player.touchDrive.steer = -1; }, () => { G.player.touchDrive.steer = 0; });
    hold($('td-brake'), () => { G.player.touchDrive.brake = true; }, () => { G.player.touchDrive.brake = false; });
    hold($('td-lights'), () => { if (G.player.vehicle) G.vehicles.toggleLights(G.player.vehicle); });
    hold($('td-exit'), () => G.player.exitVehicle());
    if ($('btn-veh-lean')) hold($('btn-veh-lean'), () => G.player.toggleVehicleLean());
    if ($('td-fire')) hold($('td-fire'), () => {
      if (G.player && G.player.vehicle && G.player.vehSeat === 'turret') {
        G.player.turretTriggerDown = true;
        G.player.fireHumveeTurret();
      } else {
        G.weapons.triggerDown = true;
        G.weapons.fireOnce();
      }
    }, () => {
      G.weapons.triggerDown = false;
      if (G.player) G.player.turretTriggerDown = false;
    });
    if ($('td-reload')) hold($('td-reload'), () => {
      if (G.player && G.player.vehicle && G.player.vehSeat === 'turret') G.player.reloadHumveeTurret();
      else G.weapons.startReload();
    });
    if ($('td-scope')) hold($('td-scope'), () => G.weapons.toggleScope());
  }

  _drawMinimap() {
    const ctx = this.mapCtx;
    if (!ctx) return;
    const G = this.G;
    const W = this.mapCv.width, H = this.mapCv.height, R = W / 2;
    const scale = 0.42;
    const px = G.player.pos.x, pz = G.player.pos.z;
    const yaw = G.player.vehicle ? G.player.vehicle.yaw + Math.PI : G.player.yaw;

    ctx.clearRect(0, 0, W, H);
    ctx.save();
    ctx.beginPath(); ctx.arc(R, R, R - 2, 0, Math.PI * 2); ctx.clip();

    // Biome-tinted radar background
    const biome = G.terrain.biomeAt(px, pz);
    ctx.fillStyle = G.sky.bloodMoon ? 'rgba(38,8,10,0.86)'
      : biome === 'snow' ? 'rgba(18,30,42,0.84)'
      : biome === 'desert' ? 'rgba(34,27,16,0.84)'
      : 'rgba(12,22,18,0.84)';
    ctx.fillRect(0, 0, W, H);

    // Radar distance rings & faint crosshairs
    ctx.strokeStyle = 'rgba(255,255,255,0.09)';
    ctx.lineWidth = 1;
    for (const r of [R * 0.35, R * 0.7]) { ctx.beginPath(); ctx.arc(R, R, r, 0, Math.PI * 2); ctx.stroke(); }

    // Heading-up minimap: project world offsets onto player's right (cos y, -sin y)
    // and forward (-sin y, -cos y) so forward is always UP and turning rotates accurately.
    const c = Math.cos(yaw), s = Math.sin(yaw);
    const toMap = (x, z) => {
      const dx = (x - px) * scale, dz = (z - pz) * scale;
      return [R + dx * c - dz * s, R + dx * s + dz * c];
    };

    // Continuous smooth roads (connect consecutive nearby road samples instead of scattered dots)
    const rps = G.terrain.roadPoints;
    ctx.strokeStyle = 'rgba(195,190,175,0.68)';
    ctx.lineWidth = 3.2;
    ctx.lineCap = 'round';
    ctx.beginPath();
    let prevIn = false, prevX = 0, prevZ = 0;
    for (let i = 0; i < rps.length; i++) {
      const rp = rps[i];
      if (Math.abs(rp.x - px) > 155 || Math.abs(rp.z - pz) > 155) { prevIn = false; continue; }
      const [mx, my] = toMap(rp.x, rp.z);
      if (prevIn && Math.hypot(rp.x - prevX, rp.z - prevZ) < 16) ctx.lineTo(mx, my);
      else ctx.moveTo(mx, my);
      prevIn = true; prevX = rp.x; prevZ = rp.z;
    }
    ctx.stroke();

    // Buildings & landmarks
    for (const st of G.terrain.sites) {
      if (st.type === 'trader') continue;
      if (st.type === 'station') {
        if (Math.abs(st.x - px) > 260 || Math.abs(st.z - pz) > 260) continue;
        let [mx, my] = toMap(st.x, st.z);
        const vx = mx - R, vy = my - R, vd = Math.hypot(vx, vy);
        if (vd > R - 10) { mx = R + (vx / vd) * (R - 10); my = R + (vy / vd) * (R - 10); }
        ctx.fillStyle = '#f59e0b';
        ctx.beginPath(); ctx.arc(mx, my, 5.2, 0, Math.PI * 2); ctx.fill();
        ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 1.2; ctx.stroke();
        ctx.fillStyle = '#111111';
        ctx.font = 'bold 7.5px sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('F', mx, my + 0.5);
        continue;
      }
      if (Math.abs(st.x - px) > 150 || Math.abs(st.z - pz) > 150) continue;
      const [mx, my] = toMap(st.x, st.z);
      const sz = st.type === 'mega' ? 9 : st.type === 'camp' ? 8 : 5;
      ctx.fillStyle = st.type === 'mega' ? '#ff5533' : st.type === 'camp' ? '#70cc44' : '#c2bab0';
      ctx.fillRect(mx - sz / 2, my - sz / 2, sz, sz);
      if (st.type === 'mega') {
        ctx.fillStyle = '#ffd54f';
        ctx.fillRect(mx - 2, my - 2, 4, 4);
      }
    }

    // Vehicles (bright cyan markers)
    for (const v of G.vehicles.list) {
      if (Math.abs(v.pos.x - px) > 150 || Math.abs(v.pos.z - pz) > 150) continue;
      const [mx, my] = toMap(v.pos.x, v.pos.z);
      ctx.fillStyle = '#38e8ff';
      ctx.fillRect(mx - 3, my - 3, 6, 6);
    }

    // Deep Underground Caves (purple diamond markers at carved cave mouth with glowing crystal center)
    if (G.caves && G.caves.caves) {
      for (const cv of G.caves.caves) {
        const cx = cv.mouthX !== undefined ? cv.mouthX : cv.x;
        const cz = cv.mouthZ !== undefined ? cv.mouthZ : cv.z;
        if (Math.abs(cx - px) > 165 || Math.abs(cz - pz) > 165) continue;
        const [mx, my] = toMap(cx, cz);
        ctx.fillStyle = '#a855f7';
        ctx.beginPath();
        ctx.moveTo(mx, my - 5); ctx.lineTo(mx + 5, my); ctx.lineTo(mx, my + 5); ctx.lineTo(mx - 5, my); ctx.closePath();
        ctx.fill();
        ctx.fillStyle = '#38e8ff';
        ctx.fillRect(mx - 1.5, my - 1.5, 3, 3);
      }
    }

    // Campfires & Workbenches
    for (const st of G.structures.list) {
      if (st.type === 'campfire') {
        ctx.fillStyle = '#ff9922';
        const [mx, my] = toMap(st.x, st.z);
        ctx.beginPath(); ctx.arc(mx, my, 3.5, 0, Math.PI * 2); ctx.fill();
      } else if (st.type === 'workbench') {
        ctx.fillStyle = '#facc15';
        const [mx, my] = toMap(st.x, st.z);
        ctx.fillRect(mx - 3, my - 3, 6, 6);
      }
    }

    // Active zombies
    for (const z of G.zombies.list) {
      if (!z.alive || z.sleeping) continue;
      if (Math.abs(z.pos.x - px) > 115 || Math.abs(z.pos.z - pz) > 115) continue;
      const [mx, my] = toMap(z.pos.x, z.pos.z);
      ctx.fillStyle = z.type === 'brute' ? '#ffaa00' : z.type === 'spitter' ? '#44ff44' : '#ff3333';
      ctx.beginPath(); ctx.arc(mx, my, z.type === 'brute' ? 3.5 : 2.3, 0, Math.PI * 2); ctx.fill();
    }

    // Active Cave Dwellers (emerald green dots)
    if (G.caves && G.caves.dwellers) {
      ctx.fillStyle = '#22c55e';
      for (const dw of G.caves.dwellers) {
        if (!dw.alive) continue;
        if (Math.abs(dw.pos.x - px) > 115 || Math.abs(dw.pos.z - pz) > 115) continue;
        const [mx, my] = toMap(dw.pos.x, dw.pos.z);
        ctx.beginPath(); ctx.arc(mx, my, 2.8, 0, Math.PI * 2); ctx.fill();
      }
    }

    // v1.7.0 Safe Zone Trader (green), Airdrop (gold/red) & Juggernaut Boss (crimson) on Minimap
    if (G.events) {
      const drawClamped = (wx, wz, fill, stroke, rad) => {
        let [mx, my] = toMap(wx, wz);
        const vx = mx - R, vy = my - R, vd = Math.hypot(vx, vy);
        if (vd > R - 9) { mx = R + (vx / vd) * (R - 9); my = R + (vy / vd) * (R - 9); }
        ctx.fillStyle = fill;
        ctx.beginPath(); ctx.arc(mx, my, rad, 0, Math.PI * 2); ctx.fill();
        if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = 1.5; ctx.stroke(); }
      };
      if (G.events.trader) drawClamped(G.events.trader.x, G.events.trader.z, '#22c55e', '#ffffff', 4.4);
      if (G.events.airdrop && G.events.airdrop.phase !== 'opened') drawClamped(G.events.airdrop.x, G.events.airdrop.z, '#facc15', '#ef4444', 5.0);
    }

    // Co-Op Teammates (bright sky-blue dot clamped to radar rim so friends always locate each other!)
    if (G.mp && G.mp.remotePlayers && G.mp.remotePlayers.size > 0) {
      for (const rp of G.mp.remotePlayers.values()) {
        if (!rp || !rp.pos) continue;
        let [mx, my] = toMap(rp.pos.x, rp.pos.z);
        const vx = mx - R, vy = my - R;
        const vd = Math.hypot(vx, vy);
        if (vd > R - 9) {
          mx = R + (vx / vd) * (R - 9);
          my = R + (vy / vd) * (R - 9);
        }
        ctx.fillStyle = '#38bdf8';
        ctx.beginPath(); ctx.arc(mx, my, 4.6, 0, Math.PI * 2); ctx.fill();
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 1.4;
        ctx.stroke();
      }
    }

    // Player Corpses (clamped to radar edge when far so you can ALWAYS navigate back to your dropped gear!)
    if (G.props && G.props.corpses && G.props.corpses.length) {
      for (const cp of G.props.corpses) {
        let [mx, my] = toMap(cp.x, cp.z);
        const vx = mx - R, vy = my - R;
        const vd = Math.hypot(vx, vy);
        if (vd > R - 9) {
          mx = R + (vx / vd) * (R - 9);
          my = R + (vy / vd) * (R - 9);
        }
        ctx.fillStyle = '#ffd54f';
        ctx.beginPath(); ctx.arc(mx, my, 5.5, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = '#111111';
        ctx.font = 'bold 8px sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('✕', mx, my + 0.5);
      }
    }

    // Custom Saved Places & Live Waypoint Route Line on HUD Minimap!
    const md = G.mapData;
    if (md && Array.isArray(md.places)) {
      for (const pl of md.places) {
        if (Math.abs(pl.x - px) > 175 || Math.abs(pl.z - pz) > 175) continue;
        const [mx, my] = toMap(pl.x, pl.z);
        ctx.fillStyle = '#34d399';
        ctx.beginPath(); ctx.arc(mx, my, 4.2, 0, Math.PI * 2); ctx.fill();
        ctx.strokeStyle = '#06281c'; ctx.lineWidth = 1.2; ctx.stroke();
      }
    }
    if (md && md.waypoint && Number.isFinite(md.waypoint.x)) {
      let [wx, wy] = toMap(md.waypoint.x, md.waypoint.z);
      const vx = wx - R, vy = wy - R;
      const vd = Math.hypot(vx, vy);
      const clamped = vd > R - 9;
      if (clamped) {
        wx = R + (vx / vd) * (R - 9);
        wy = R + (vy / vd) * (R - 9);
      }
      ctx.save();
      ctx.strokeStyle = '#fde047';
      ctx.lineWidth = 2.2;
      ctx.setLineDash([4, 3]);
      ctx.beginPath();
      ctx.moveTo(R, R);
      ctx.lineTo(wx, wy);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = '#facc15';
      ctx.beginPath(); ctx.arc(wx, wy, 5.2, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = '#111827'; ctx.lineWidth = 1.4; ctx.stroke();
      ctx.restore();
    }

    // Rotating North ("N") compass marker on radar rim (-Z is North -> snow biome)
    const nx = R + s * (R - 9);
    const ny = R - c * (R - 9);
    ctx.fillStyle = 'rgba(220,45,45,0.92)';
    ctx.beginPath(); ctx.arc(nx, ny, 6.5, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 8.5px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('N', nx, ny + 0.5);

    // Player heading arrow (always pointing UP = current view direction)
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.moveTo(R, R - 6.5); ctx.lineTo(R - 4.5, R + 5); ctx.lineTo(R, R + 2.5); ctx.lineTo(R + 4.5, R + 5); ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  // ============================================================================
  // v1.7.9.9: Full-Screen Interactive World Map + Waypoint Route + Saved Places
  // ============================================================================
  _bindWorldMap() {
    const G = this.G;
    if (this.mapCv) {
      let downX = 0, downY = 0;
      this.mapCv.addEventListener('pointerdown', (e) => {
        if (this.editorMode) return;
        downX = e.clientX; downY = e.clientY;
      });
      this.mapCv.addEventListener('pointerup', (e) => {
        if (this.editorMode || !G.started || this.pauseOpen || this.settingsOpen) return;
        if (Math.hypot(e.clientX - downX, e.clientY - downY) > 12) return;
        e.stopPropagation();
        this.openWorldMap();
      });
    }
    if ($('btn-waypoint-clear-hud')) {
      $('btn-waypoint-clear-hud').onclick = (e) => {
        e.stopPropagation();
        this._clearWaypoint();
      };
    }
    if ($('btn-wmap-close')) $('btn-wmap-close').onclick = () => this.closeWorldMap();
    if ($('btn-wmap-clear')) $('btn-wmap-clear').onclick = () => this._clearWaypoint();
    if ($('btn-wmap-zoom-in')) {
      $('btn-wmap-zoom-in').onclick = () => {
        this._wmapZoom = clamp(this._wmapZoom * 1.35, 1.0, 3.8);
        this._drawWorldMap();
      };
    }
    if ($('btn-wmap-zoom-out')) {
      $('btn-wmap-zoom-out').onclick = () => {
        this._wmapZoom = clamp(this._wmapZoom / 1.35, 1.0, 3.8);
        if (this._wmapZoom <= 1.01) { this._wmapPanX = 0; this._wmapPanZ = 0; }
        this._drawWorldMap();
      };
    }
    if ($('btn-wmap-center')) {
      $('btn-wmap-center').onclick = () => {
        if (G.player) {
          this._wmapPanX = G.player.pos.x;
          this._wmapPanZ = G.player.pos.z;
          this._wmapZoom = Math.max(this._wmapZoom, 1.8);
          this._drawWorldMap();
        }
      };
    }
    if ($('wmap-icon-picker')) {
      $('wmap-icon-picker').querySelectorAll('.wmap-ico-btn').forEach(btn => {
        btn.onclick = () => {
          this._wmapIcon = btn.dataset.ico || '🏠';
          $('wmap-icon-picker').querySelectorAll('.wmap-ico-btn').forEach(b => b.classList.toggle('active', b === btn));
        };
      });
    }
    if ($('btn-wmap-save-pin')) {
      $('btn-wmap-save-pin').onclick = () => {
        const md = this._ensureMapData();
        const target = md.waypoint || (G.player ? { x: G.player.pos.x, z: G.player.pos.z } : null);
        if (!target) return;
        const inp = $('inp-wmap-name');
        const name = (inp && inp.value.trim()) || (tr('wmap_default_home') || 'بيت');
        this._addCustomPlace(target.x, target.z, name, this._wmapIcon);
        if (inp) inp.value = '';
      };
    }
    if ($('btn-wmap-save-here')) {
      $('btn-wmap-save-here').onclick = () => {
        if (!G.player) return;
        const inp = $('inp-wmap-name');
        const name = (inp && inp.value.trim()) || (tr('wmap_default_home') || 'بيت');
        this._addCustomPlace(G.player.pos.x, G.player.pos.z, name, this._wmapIcon);
        if (inp) inp.value = '';
      };
    }

    const cv = $('world-map-canvas');
    if (cv) {
      let drag = false, moved = false, startX = 0, startY = 0, basePanX = 0, basePanZ = 0;
      const clientToWorld = (cx, cy) => {
        const rect = cv.getBoundingClientRect();
        const nx = ((cx - rect.left) / Math.max(1, rect.width)) * 2 - 1;
        const ny = ((cy - rect.top) / Math.max(1, rect.height)) * 2 - 1;
        const span = LIMIT / Math.max(1, this._wmapZoom);
        return {
          x: clamp(this._wmapPanX + nx * span, -LIMIT, LIMIT),
          z: clamp(this._wmapPanZ + ny * span, -LIMIT, LIMIT),
        };
      };
      cv.addEventListener('pointerdown', (e) => {
        e.stopPropagation();
        drag = true; moved = false;
        startX = e.clientX; startY = e.clientY;
        basePanX = this._wmapPanX; basePanZ = this._wmapPanZ;
        try { cv.setPointerCapture(e.pointerId); } catch {}
      });
      cv.addEventListener('pointermove', (e) => {
        if (!drag) return;
        const dx = e.clientX - startX, dy = e.clientY - startY;
        if (Math.hypot(dx, dy) > 9) moved = true;
        if (moved && this._wmapZoom > 1.02) {
          const rect = cv.getBoundingClientRect();
          const span = (LIMIT * 2) / Math.max(1, this._wmapZoom);
          const maxPan = LIMIT * (1 - 1 / this._wmapZoom);
          this._wmapPanX = clamp(basePanX - (dx / Math.max(1, rect.width)) * span, -maxPan, maxPan);
          this._wmapPanZ = clamp(basePanZ - (dy / Math.max(1, rect.height)) * span, -maxPan, maxPan);
          this._drawWorldMap();
        }
      });
      cv.addEventListener('pointerup', (e) => {
        if (!drag) return;
        drag = false;
        if (!moved) {
          const wpos = clientToWorld(e.clientX, e.clientY);
          this._setWaypoint(wpos.x, wpos.z, tr('wmap_target') || 'الوجهة', '📍');
        }
      });
      cv.addEventListener('pointercancel', () => { drag = false; });
    }
  }

  _ensureMapData() {
    if (!this.G.mapData) this.G.mapData = { waypoint: null, places: [] };
    if (!Array.isArray(this.G.mapData.places)) this.G.mapData.places = [];
    return this.G.mapData;
  }

  openWorldMap() {
    if (!this.G.started || !this.G.player) return;
    if (this.buildMenuOpen) this.closeBuildMenu();
    if (this.craftOpen) this.closeCraft();
    if (this.traderOpen) this.closeTraderShop();
    this.worldMapOpen = true;
    if (document.pointerLockElement) { try { document.exitPointerLock(); } catch {} }
    if (this.G.weapons) this.G.weapons.triggerDown = false;
    if (this.G.player) this.G.player.turretTriggerDown = false;
    $('world-map-modal').classList.remove('hidden');
    this._buildWorldMapTerrainCache();
    this._renderWorldMapPlaces();
    this._drawWorldMap();
  }

  closeWorldMap() {
    this.worldMapOpen = false;
    if ($('world-map-modal')) $('world-map-modal').classList.add('hidden');
  }

  _setWaypoint(x, z, label = '', icon = '📍') {
    const md = this._ensureMapData();
    md.waypoint = {
      x: Math.round(x * 10) / 10,
      z: Math.round(z * 10) / 10,
      label: label || (tr('wmap_target') || 'الوجهة'),
      icon: icon || '📍',
    };
    if (this.G.audio && this.G.audio.pickup) this.G.audio.pickup();
    if (this.G.save) this.G.save();
    this._updateWaypointHud(true);
    if (this.worldMapOpen) this._drawWorldMap();
  }

  _clearWaypoint(silent = false) {
    const md = this._ensureMapData();
    md.waypoint = null;
    if (this.G.save) this.G.save();
    this._updateWaypointHud(true);
    if (this.worldMapOpen) this._drawWorldMap();
    if (!silent) this.toast(tr('wmap_cleared') || '🗑️ تم مسح المسار');
  }

  _addCustomPlace(x, z, name, icon = '🏠') {
    const md = this._ensureMapData();
    const pl = {
      id: `pl_${Date.now()}_${Math.floor(Math.random() * 999)}`,
      name: String(name || 'بيت').slice(0, 24),
      icon: icon || '🏠',
      x: Math.round(x * 10) / 10,
      z: Math.round(z * 10) / 10,
    };
    md.places.unshift(pl);
    if (md.places.length > 30) md.places.length = 30;
    md.waypoint = { x: pl.x, z: pl.z, label: pl.name, icon: pl.icon };
    if (this.G.audio && this.G.audio.pickup) this.G.audio.pickup();
    if (this.G.save) this.G.save();
    this._renderWorldMapPlaces();
    this._updateWaypointHud(true);
    if (this.worldMapOpen) this._drawWorldMap();
    this.toast(`${pl.icon} ${tr('wmap_saved_toast') || 'تم حفظ المكان'}: ${pl.name}`);
    return pl;
  }

  _deleteCustomPlace(id) {
    const md = this._ensureMapData();
    md.places = md.places.filter(p => p.id !== id);
    if (this.G.save) this.G.save();
    this._renderWorldMapPlaces();
    if (this.worldMapOpen) this._drawWorldMap();
  }

  _renderWorldMapPlaces() {
    const list = $('wmap-places-list');
    if (!list) return;
    const md = this._ensureMapData();
    const p = this.G.player;
    const mUnit = tr('meter_short') || 'م';
    list.innerHTML = '';
    if (!md.places.length) {
      const empty = document.createElement('div');
      empty.style.cssText = 'font-size:11.5px;color:#94a3b8;text-align:center;padding:12px 6px;';
      empty.textContent = tr('wmap_no_places') || 'لا توجد أماكن محفوظة بعد — اكتب اسماً مثل «بيت» واحفظ موقعك!';
      list.appendChild(empty);
      return;
    }
    for (const pl of md.places) {
      const dist = p ? Math.round(Math.hypot(pl.x - p.pos.x, pl.z - p.pos.z)) : 0;
      const row = document.createElement('div');
      row.className = 'wmap-place-row';
      row.innerHTML = `
        <span style="font-size:17px;">${pl.icon || '🏠'}</span>
        <div class="wmap-place-main">
          <span class="wmap-place-name"></span>
          <span class="wmap-place-dist">${dist}${mUnit}</span>
        </div>
        <button type="button" class="btn-sm del-sm" style="padding:3px 7px;font-size:11px;">🗑️</button>
      `;
      row.querySelector('.wmap-place-name').textContent = pl.name;
      row.onclick = () => this._setWaypoint(pl.x, pl.z, pl.name, pl.icon);
      row.querySelector('button').onclick = (e) => {
        e.stopPropagation();
        this._deleteCustomPlace(pl.id);
      };
      list.appendChild(row);
    }
  }

  _buildWorldMapTerrainCache() {
    const G = this.G;
    if (!G.terrain) return;
    if (this._wmapTerrainCache && this._wmapCacheSeed === G.seed) return;
    const S = 240;
    const cv = document.createElement('canvas');
    cv.width = S; cv.height = S;
    const ctx = cv.getContext('2d');
    const img = ctx.createImageData(S, S);
    const data = img.data;
    const T = G.terrain;
    for (let py = 0; py < S; py++) {
      const wz = ((py / (S - 1)) * 2 - 1) * LIMIT;
      for (let px = 0; px < S; px++) {
        const wx = ((px / (S - 1)) * 2 - 1) * LIMIT;
        const h = T.getHeight(wx, wz);
        const bi = T.biomeAt(wx, wz);
        let r, g, b;
        if (h < WATER) {
          const depth = clamp((WATER - h) / 6, 0, 1);
          r = Math.round(24 - depth * 14);
          g = Math.round(96 - depth * 44);
          b = Math.round(148 - depth * 45);
        } else {
          const elev = clamp((h - WATER) / 28, 0, 1);
          if (bi === 'snow') {
            r = Math.round(188 + elev * 58); g = Math.round(202 + elev * 48); b = Math.round(218 + elev * 34);
          } else if (bi === 'desert') {
            r = Math.round(186 + elev * 42); g = Math.round(154 + elev * 32); b = Math.round(102 + elev * 20);
          } else {
            r = Math.round(48 + elev * 46); g = Math.round(94 + elev * 52); b = Math.round(52 + elev * 32);
          }
        }
        const off = (py * S + px) * 4;
        data[off] = r; data[off + 1] = g; data[off + 2] = b; data[off + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);
    // Bake roads directly onto static cache for razor-fast 60 FPS map redraws!
    if (T.roadPoints && T.roadPoints.length) {
      ctx.strokeStyle = 'rgba(218, 208, 188, 0.82)';
      ctx.lineWidth = 2.0;
      ctx.lineCap = 'round';
      ctx.beginPath();
      let prev = null;
      for (const rp of T.roadPoints) {
        const rx = ((rp.x / LIMIT) * 0.5 + 0.5) * S;
        const ry = ((rp.z / LIMIT) * 0.5 + 0.5) * S;
        if (prev && Math.hypot(rp.x - prev.x, rp.z - prev.z) < 20) ctx.lineTo(rx, ry);
        else ctx.moveTo(rx, ry);
        prev = rp;
      }
      ctx.stroke();
    }
    this._wmapTerrainCache = cv;
    this._wmapCacheSeed = G.seed;
  }

  _drawWorldMap() {
    const cv = $('world-map-canvas');
    if (!cv || !this.G.player) return;
    const ctx = cv.getContext('2d');
    const G = this.G;
    const W = cv.width, H = cv.height;
    const span = LIMIT / Math.max(1, this._wmapZoom);
    const toScreen = (wx, wz) => [
      ((wx - this._wmapPanX) / (span * 2) + 0.5) * W,
      ((wz - this._wmapPanZ) / (span * 2) + 0.5) * H,
    ];

    ctx.clearRect(0, 0, W, H);
    ctx.fillStyle = '#08121a';
    ctx.fillRect(0, 0, W, H);

    // 1. Draw baked biome terrain + roads
    if (this._wmapTerrainCache) {
      const [x0, y0] = toScreen(-LIMIT, -LIMIT);
      const [x1, y1] = toScreen(LIMIT, LIMIT);
      ctx.drawImage(this._wmapTerrainCache, x0, y0, x1 - x0, y1 - y0);
    }

    // Subtle coordinate grid + N/S/E/W compass
    ctx.strokeStyle = 'rgba(255,255,255,0.08)';
    ctx.lineWidth = 1;
    for (let g = -LIMIT; g <= LIMIT; g += 100) {
      const [gx] = toScreen(g, 0);
      const [, gy] = toScreen(0, g);
      ctx.beginPath(); ctx.moveTo(gx, 0); ctx.lineTo(gx, H); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(0, gy); ctx.lineTo(W, gy); ctx.stroke();
    }

    // 2. Sites (Mega, Military Camp, Gas Station, Trader)
    if (G.terrain && G.terrain.sites) {
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      for (const st of G.terrain.sites) {
        const [sx, sy] = toScreen(st.x, st.z);
        if (st.type === 'trader') {
          ctx.fillStyle = '#f59e0b';
          ctx.beginPath(); ctx.arc(sx, sy, 9, 0, Math.PI * 2); ctx.fill();
          ctx.strokeStyle = '#fff'; ctx.lineWidth = 1.6; ctx.stroke();
          ctx.font = '11px sans-serif'; ctx.fillText('💰', sx, sy + 0.5);
        } else if (st.type === 'station') {
          ctx.fillStyle = '#f59e0b';
          ctx.beginPath(); ctx.arc(sx, sy, 7, 0, Math.PI * 2); ctx.fill();
          ctx.fillStyle = '#111'; ctx.font = 'bold 9px sans-serif'; ctx.fillText('F', sx, sy + 0.5);
        } else if (st.type === 'camp' || st.type === 'mega') {
          ctx.fillStyle = st.type === 'mega' ? '#ef4444' : '#22c55e';
          ctx.fillRect(sx - 6, sy - 6, 12, 12);
          ctx.strokeStyle = '#fff'; ctx.lineWidth = 1.2; ctx.strokeRect(sx - 6, sy - 6, 12, 12);
        } else {
          ctx.fillStyle = 'rgba(226,232,240,0.85)';
          ctx.fillRect(sx - 3.5, sy - 3.5, 7, 7);
        }
      }
    }

    // 3. Caves
    if (G.caves && G.caves.caves) {
      for (const c of G.caves.caves) {
        const [cx, cy] = toScreen(c.mouthX ?? c.x, c.mouthZ ?? c.z);
        ctx.fillStyle = '#a855f7';
        ctx.beginPath();
        ctx.moveTo(cx, cy - 7); ctx.lineTo(cx + 7, cy); ctx.lineTo(cx, cy + 7); ctx.lineTo(cx - 7, cy); ctx.closePath();
        ctx.fill();
        ctx.strokeStyle = '#38e8ff'; ctx.lineWidth = 1.4; ctx.stroke();
      }
    }

    // 4. Vehicles
    if (G.vehicles && G.vehicles.list) {
      for (const v of G.vehicles.list) {
        const [vx, vy] = toScreen(v.pos.x, v.pos.z);
        ctx.fillStyle = '#38e8ff';
        ctx.fillRect(vx - 4, vy - 4, 8, 8);
        ctx.strokeStyle = '#082f49'; ctx.lineWidth = 1.2; ctx.strokeRect(vx - 4, vy - 4, 8, 8);
      }
    }

    // 5. Co-Op Teammates
    if (G.mp && G.mp.remotePlayers) {
      for (const rp of G.mp.remotePlayers.values()) {
        if (!rp || !rp.pos) continue;
        const [rx, ry] = toScreen(rp.pos.x, rp.pos.z);
        ctx.fillStyle = '#38bdf8';
        ctx.beginPath(); ctx.arc(rx, ry, 7, 0, Math.PI * 2); ctx.fill();
        ctx.strokeStyle = '#fff'; ctx.lineWidth = 2; ctx.stroke();
      }
    }

    // 6. Custom Saved Places (e.g. 🏠 بيت)
    const md = this._ensureMapData();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (const pl of md.places) {
      const [pxS, pyS] = toScreen(pl.x, pl.z);
      ctx.fillStyle = 'rgba(16, 185, 129, 0.92)';
      ctx.beginPath(); ctx.arc(pxS, pyS, 10, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 1.6; ctx.stroke();
      ctx.font = '11px sans-serif';
      ctx.fillText(pl.icon || '🏠', pxS, pyS + 0.5);
      ctx.font = 'bold 11px sans-serif';
      const tw = ctx.measureText(pl.name).width + 10;
      ctx.fillStyle = 'rgba(8, 15, 24, 0.84)';
      ctx.fillRect(pxS - tw / 2, pyS + 12, tw, 16);
      ctx.fillStyle = '#fef08a';
      ctx.fillText(pl.name, pxS, pyS + 20);
    }

    // 7. Player Position + Live Route Line + Distance Pill to Active Waypoint!
    const [plx, ply] = toScreen(G.player.pos.x, G.player.pos.z);
    const mUnit = tr('meter_short') || 'م';
    if (md.waypoint && Number.isFinite(md.waypoint.x)) {
      const [wx, wy] = toScreen(md.waypoint.x, md.waypoint.z);
      const dist = Math.round(Math.hypot(md.waypoint.x - G.player.pos.x, md.waypoint.z - G.player.pos.z));
      ctx.save();
      ctx.strokeStyle = '#fde047';
      ctx.lineWidth = 3.2;
      ctx.setLineDash([8, 6]);
      ctx.beginPath();
      ctx.moveTo(plx, ply);
      ctx.lineTo(wx, wy);
      ctx.stroke();
      ctx.setLineDash([]);
      // Glowing Waypoint Pin
      ctx.fillStyle = '#facc15';
      ctx.beginPath(); ctx.arc(wx, wy, 10, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = '#111827'; ctx.lineWidth = 2; ctx.stroke();
      ctx.font = '12px sans-serif';
      ctx.fillText(md.waypoint.icon || '📍', wx, wy + 0.5);
      // Midpoint distance pill along route line
      const midX = (plx + wx) * 0.5, midY = (ply + wy) * 0.5;
      const dTxt = `${dist}${mUnit}`;
      ctx.font = 'bold 12px sans-serif';
      const bw = ctx.measureText(dTxt).width + 14;
      ctx.fillStyle = 'rgba(15, 23, 42, 0.90)';
      ctx.fillRect(midX - bw / 2, midY - 10, bw, 20);
      ctx.strokeStyle = '#facc15'; ctx.lineWidth = 1.2;
      ctx.strokeRect(midX - bw / 2, midY - 10, bw, 20);
      ctx.fillStyle = '#fef08a';
      ctx.fillText(dTxt, midX, midY + 0.5);
      ctx.restore();

      const pill = $('wmap-dist-pill');
      if (pill) {
        pill.textContent = `${md.waypoint.icon || '📍'} ${md.waypoint.label || ''} • ${dist}${mUnit}`;
        pill.classList.remove('hidden');
      }
    } else if ($('wmap-dist-pill')) {
      $('wmap-dist-pill').classList.add('hidden');
    }

    // 8. Player Directional Arrow
    const yaw = G.player.vehicle ? G.player.vehicle.yaw + Math.PI : G.player.yaw;
    ctx.save();
    ctx.translate(plx, ply);
    ctx.rotate(-yaw);
    ctx.fillStyle = '#ffffff';
    ctx.strokeStyle = '#ef4444';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(0, -11); ctx.lineTo(-8, 9); ctx.lineTo(0, 4); ctx.lineTo(8, 9); ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  _updateWaypointHud(force = false) {
    const hud = $('waypoint-hud');
    const txt = $('waypoint-hud-txt');
    if (!hud || !txt || !this.G.player) return;
    const wp = this.G.mapData && this.G.mapData.waypoint;
    if (!wp || !Number.isFinite(wp.x)) {
      if (this._cache.wpTxt !== '') {
        this._cache.wpTxt = '';
        hud.classList.add('hidden');
      }
      return;
    }
    const dist = Math.round(Math.hypot(wp.x - this.G.player.pos.x, wp.z - this.G.player.pos.z));
    if (dist <= 6 && !this.worldMapOpen) {
      this._clearWaypoint(true);
      this.toast(`🎯 ${tr('wmap_arrived') || 'وصلت إلى الوجهة'}: ${wp.label || ''}`);
      return;
    }
    const mUnit = tr('meter_short') || 'م';
    const nextTxt = `${wp.icon || '📍'} ${wp.label ? wp.label + ' • ' : ''}${dist}${mUnit}`;
    if (force || this._cache.wpTxt !== nextTxt) {
      this._cache.wpTxt = nextTxt;
      txt.textContent = nextTxt;
      hud.classList.remove('hidden');
    }
  }

  update(dt) {
    const G = this.G;
    const p = G.player;
    const C = this._cache;
    this._updateWaypointHud(false);
    if (this.worldMapOpen) this._drawWorldMap();

    this._fpsFrames++;
    this._fpsTime += dt;
    if (this._fpsTime >= 0.5) {
      const fps = Math.round(this._fpsFrames / this._fpsTime);
      const ultra = !!(G.engine && G.engine.isUltraSmooth);
      const badge = $('fps-badge');
      badge.textContent = ultra ? `⚡ ${fps} FPS` : `${fps} FPS`;
      badge.classList.toggle('ultra-fps', ultra);
      this._fpsFrames = 0;
      this._fpsTime = 0;
    }

    const hp = Math.round(p.hp), fd = Math.round(p.food), wt = Math.round(p.water), st = Math.round(p.stamina);
    const o2 = Math.round(p.oxygen !== undefined ? p.oxygen : 100);
    const showO2 = !!(p.swimming || p.underwater || o2 < 99);
    const uw = !!p.underwater;
    if (C.hp !== hp) { C.hp = hp; $('bar-hp').style.width = `${hp}%`; }
    if (C.fd !== fd) { C.fd = fd; $('bar-food').style.width = `${fd}%`; }
    if (C.wt !== wt) { C.wt = wt; $('bar-water').style.width = `${wt}%`; }
    if (C.st !== st) { C.st = st; $('bar-stam').style.width = `${st}%`; }
    const sprintLock = !!(p.sprintExhausted || (!p.sprintToggle && p.stamina < 30));
    if (C.sprintLock !== sprintLock) { C.sprintLock = sprintLock; this.syncSprintUI(); }
    if (C.o2 !== o2 && $('bar-o2')) { C.o2 = o2; $('bar-o2').style.width = `${o2}%`; }
    if (C.showO2 !== showO2 && $('o2-wrap')) { C.showO2 = showO2; $('o2-wrap').classList.toggle('hidden', !showO2); }
    if (C.uw !== uw && $('underwater-veil')) { C.uw = uw; $('underwater-veil').classList.toggle('active', uw); }

    const icon = G.sky.bloodMoon ? '🩸' : G.sky.isNight ? '🌙' : '☀️';
    const clk = `${icon} اليوم ${G.sky.day} • ${G.sky.clockString()}`;
    if (C.clk !== clk) { C.clk = clk; $('day-clock').textContent = clk; }
    if (C.kills !== G.zombies.kills) { C.kills = G.zombies.kills; $('kill-count').textContent = `☠️ ${C.kills}`; this.renderSquadKillBar(false); }
    if (C.blood !== G.sky.bloodMoon) { C.blood = G.sky.bloodMoon; $('blood-alert').classList.toggle('hidden', !C.blood); }

    const b = p.underwater ? 'underwater' : G.sky.inCave ? 'cave' : G.terrain.biomeAt(p.pos.x, p.pos.z);
    if (C.biome !== b) {
      C.biome = b;
      $('biome-badge').textContent = b === 'underwater' ? '🌊 تحت الماء' : b === 'cave' ? '🕳️ كهف مظلم' : b === 'snow' ? '❄️ ثلج' : b === 'desert' ? '🏜️ صحراء' : '🌲 الغابة';
    }

    const canScope = !!(G.weapons && !p.vehicle && (G.weapons.def.scope || G.weapons.def.zoomFov));
    if (C.canScope !== canScope && !this.editorMode) {
      C.canScope = canScope;
      $('t-scope').classList.toggle('hidden', !canScope);
    }
    const canLeanScope = !!(G.weapons && p.vehicle && p.vehSeat === 'passenger' && p.vehLeanOut && (G.weapons.def.scope || G.weapons.def.zoomFov));
    if (C.canLeanScope !== canLeanScope && !this.editorMode && $('td-scope')) {
      C.canLeanScope = canLeanScope;
      $('td-scope').classList.toggle('hidden', !canLeanScope);
    }

    const vig = Math.round(Math.max(p.hurtFlash, p.hp < 25 ? 0.35 : 0) * 50) / 50;
    if (C.vig !== vig) { C.vig = vig; $('vignette').style.opacity = String(vig); }

    if (this.hitT > 0) {
      this.hitT -= dt;
      if (this.hitT <= 0) $('hitmarker').classList.add('hidden');
    }

    if (p.vehicle) {
      const v = p.vehicle;
      const spd = Math.round(Math.abs(v.speed) * 3.6);
      const fl = Math.round(v.fuel);
      const vhp = Math.round((v.hp / v.maxHp) * 100);
      const roleTag = p.vehSeat === 'turret'
        ? ` (${tr('seat_turret_short') || 'مدفع 🔫'})`
        : p.vehSeat === 'passenger'
          ? ` (${tr('seat_pass_short') || 'راكب'} ${(p.vehSeatIdx || 1) + 1})`
          : '';
      const vLabel = `${v.name}${roleTag}`;
      if (C.vname !== vLabel) { C.vname = vLabel; $('veh-name').textContent = vLabel; }
      if (C.vspd !== spd) { C.vspd = spd; $('veh-speed').textContent = `${spd} كم/س`; }
      if (C.vfl !== fl) { C.vfl = fl; $('veh-fuel').style.width = `${fl}%`; }
      if (C.vhp !== vhp) { C.vhp = vhp; $('veh-hp').style.width = `${vhp}%`; }
      if (!this.editorMode) this.syncVehicleSeatsUI(false);
    }

    const t = p.interactTarget;
    const prompt = $('prompt');
    const tInt = $('t-interact');
    const tSrv = $('t-service');
    let pText = '', canSrv = false;
    if (t && !p.vehicle) {
      if (t.kind === 'crate') {
        if (t.looted) {
          pText = `⏳ صندوق فارغ — يتجدد بعد ${this.fmtTime(t.respawnT)}`;
        } else {
          pText = t.table === 'red' ? '🟥 فتح الصندوق الأحمر (لوت نادر وقوي!)'
            : t.table === 'green' ? '🟩 فتح الصندوق الأخضر (معدات متوسطة)'
            : '📦 فتح الصندوق';
        }
      } else if (t.kind === 'bush') pText = '🫐 قطف التوت والألياف';
      else if (t.kind === 'ore') pText = `⛏️ تعدين ${t.label || 'خام مغمور'}`;
      else if (t.kind === 'fish') pText = '🐟 اصطياد السمكة';
      else if (t.kind === 'drop') {
        const ddef = ITEMS[t.itemId];
        pText = `${tr('pickup_drop', this.G.settings.lang)} ${ddef ? ddef.icon + ' ' + ddef.name : t.itemId} ×${t.count}`;
      }
      else if (t.kind === 'revive') {
        const lang = (this.G.settings && this.G.settings.lang) || 'ar';
        const med = p.getReviveMedicine ? p.getReviveMedicine() : null;
        const pName = (t.peer && t.peer.name) || '';
        if (med) {
          const lbl = tr('revive_prompt_med', lang) || '➕ معالجة صديقك';
          pText = `${lbl} ${pName} (${med.icon} ${med.name})`;
        } else {
          const lbl = tr('revive_prompt_nomed', lang) || '⚠️ تحتاج ضمادة 🩹 أو حقيبة إسعاف 💊 لمعالجة';
          pText = `${lbl} ${pName}`;
        }
      }
      else if (t.kind === 'airdrop') pText = '📦 فتح صندوق الإنزال الجوي الأسطوري';
      else if (t.kind === 'trader') pText = (G.events && G.events.isTraderClosed && G.events.isTraderClosed()) ? '🌙 التاجر مغلق ليلاً (يفتح صباحاً)' : '🏪 التحدث مع التاجر (نقطة الأمان)';
      else if (t.kind === 'bag') pText = t.label || '🎒 جمع الغنائم';
      else if (t.kind === 'corpse') pText = '💀 استعادة أغراضك من جثتك';
      else if (t.kind === 'door') {
        if (t.indestructible) {
          pText = `🔒 ${t.open ? 'إغلاق' : 'فتح'} باب حديدي • لا يُكسر${t.knocks > 0 ? ` (🔨 طرقات الزومبي: ${t.knocks})` : ''}`;
        } else {
          const hpPct = Math.max(1, Math.min(100, Math.ceil((t.hp / (t.maxHp || 160)) * 100)));
          pText = `🚪 ${t.open ? 'إغلاق' : 'فتح'} باب خشبي (صحة ${hpPct}%)`;
        }
      } else if (t.kind === 'fuel_pump') {
        if (t.state === 'fueling') pText = '⛽ فصل وإعادة خرطوم الوقود';
        else if (G.props && G.props.heldFuelPump === t) pText = '⛽ إعادة خرطوم الوقود للمضخة';
        else pText = '⛽ أخذ خرطوم تعبئة الوقود';
      } else if (t.kind === 'fuel_cap' && t.vehicle) {
        pText = `⛽ وضع الخرطوم في فتحة وقود ${t.vehicle.name} (وقود ${Math.round(t.vehicle.fuel)}%)`;
      }
      else if (t.kind === 'structure' && t.type === 'workbench') pText = '🧰 استخدام طاولة التصنيع';
      else if (t.kind === 'animal') pText = '🧶 جز صوف الخروف';
      else if (t.kind === 'structure' && t.type === 'bed') pText = '🛏️ النوم وتخطي الليل';
      else if (t.kind === 'vehicle') {
        if (G.props && G.props.heldFuelPump) {
          pText = `⛽ وضع الخرطوم في فتحة وقود ${t.name} (وقود ${Math.round(t.fuel)}%)`;
        } else {
          pText = t.remoteDriverId
            ? `🚗 ركوب بجانب صديقك في ${t.name} (المقعد الجانبي)`
            : `🚗 قيادة ${t.name} (وقود ${Math.round(t.fuel)}%)`;
          canSrv = G.inv.has('fuel') || G.inv.has('repair_kit');
        }
      }
      if (!G.settings.touch) pText += ' [E]';
    }
    if (C.pText !== pText) {
      C.pText = pText;
      if (pText) { prompt.textContent = pText; prompt.classList.remove('hidden'); tInt.classList.remove('hidden'); }
      else { prompt.classList.add('hidden'); tInt.classList.add('hidden'); }
    }
    if (C.canSrv !== canSrv) {
      C.canSrv = canSrv;
      tSrv.classList.toggle('hidden', !canSrv);
    }

    this.updateAmmo();
    const mapStep = (G.engine && (G.engine.isUltraSmooth || G.engine.ramSaver)) ? 0.12 : 0.075;
    this._mapTick = (this._mapTick || 0) + dt;
    // v1.7.0 Boss HP Bar, Downed Bleed-Out Bar, Synced Medical Revive Bar & Humvee Roof Turret button
    if ($('boss-bar')) {
      const b = G.events && G.events.boss;
      const showBoss = !!(b && b.alive && Math.hypot(b.x - p.pos.x, b.z - p.pos.z) < 55);
      $('boss-bar').classList.toggle('hidden', !showBoss);
      if (showBoss) {
        if ($('boss-hp-txt')) $('boss-hp-txt').textContent = `${Math.ceil(b.hp)} / ${b.maxHp}`;
        if ($('boss-fill')) $('boss-fill').style.width = `${Math.max(0, Math.min(100, (b.hp / b.maxHp) * 100))}%`;
      }
    }
    if ($('downed-bar')) {
      const showDown = !!p.downed;
      $('downed-bar').classList.toggle('hidden', !showDown);
      if (showDown) {
        const lang = (this.G.settings && this.G.settings.lang) || 'ar';
        const dPct = Math.max(0, Math.min(100, Math.round(p.downHp !== undefined ? p.downHp : 100)));
        const dSec = Math.max(0, Math.ceil(p.downTimer || 0));
        if ($('downed-title')) $('downed-title').textContent = tr('downed_title', lang) || '🩸 أنت في وضع المصاب!';
        if ($('downed-sec')) $('downed-sec').textContent = `${dSec}s • ${dPct}%`;
        if ($('downed-fill')) $('downed-fill').style.width = `${dPct}%`;
        if ($('downed-hint')) $('downed-hint').textContent = tr('downed_crawl_hint', lang) || 'يمكنك الزحف ببطء حتى يعالجك صديقك بالدواء ➕';
      }
    }
    if ($('revive-bar')) {
      const revSelf = !!(p.downed && p.beingRevivedT > 0);
      const revPeer = !!p.reviveState;
      const showRev = revSelf || revPeer;
      $('revive-bar').classList.toggle('hidden', !showRev);
      if (showRev) {
        const lang = (this.G.settings && this.G.settings.lang) || 'ar';
        let pct = 0, label = '';
        if (revPeer) {
          pct = Math.max(0, Math.min(100, Math.round((p.reviveState.elapsed / p.reviveState.duration) * 100)));
          label = `${tr('revive_treating', lang) || '➕ جاري معالجة'} ${p.reviveState.peerName || ''} (${p.reviveState.medIcon || '🩹'}) ${pct}%`;
        } else {
          pct = Math.max(0, Math.min(100, Math.round((p.beingRevivedProg || 0) * 100)));
          label = `${tr('revive_being_treated', lang) || '💚 يقوم صديقك بمعالجتك...'} ${p.beingRevivedBy || ''} (${pct}%)`;
        }
        if ($('revive-label')) $('revive-label').textContent = label;
        if ($('revive-fill')) $('revive-fill').style.width = `${pct}%`;
      }
    }
    if ($('btn-humvee-turret')) {
      $('btn-humvee-turret').classList.toggle('hidden', !(p.vehicle && p.vehicle.hasTurret));
    }
    // v1.7.9.5 Live contextual Move (تحريك) & Remove (إزالة) HUD sync when holding Building Hammer
    const holdingHammer = !!(G.weapons && G.weapons.current === 'hammer' && !p.vehicle && G.structures);
    const movingS = holdingHammer ? G.structures.movingStruct : null;
    const aimedS = (holdingHammer && !movingS) ? G.structures.aimedStruct : null;
    if (C._movingS !== movingS || C._aimedS !== aimedS) {
      C._movingS = movingS;
      C._aimedS = aimedS;
      const moveRow = $('bb-moving-row');
      const tgtRow = $('bb-target-row');
      const tgtLbl = $('bb-target-lbl');
      if (moveRow) moveRow.classList.toggle('hidden', !movingS);
      if (tgtRow) tgtRow.classList.toggle('hidden', !aimedS);
      if (aimedS && tgtLbl && G.structures.getStructureLabel) {
        tgtLbl.textContent = G.structures.getStructureLabel(aimedS);
      }
    }
    if (this._mapTick >= mapStep) { this._mapTick = 0; this._drawMinimap(); }
  }
}
