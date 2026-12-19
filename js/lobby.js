// PUBG Mobile / COD Mobile Style Interactive 3D Lobby Stage, Vault/Locker, Wall Weapon Rack, Back-Window Zombies & 2027 Festive Camp
import * as THREE from 'three';
import { buildWeaponMesh } from './weapons.js';
import { buildTacticalHand, solveArmIK } from './utils.js';
import { SQUAD_SLOTS_6 } from './coop.js';
import { isWeaponGLBLoaded } from './glb.js';
import { tr } from './i18n.js';

export function daysUntil2027(now = new Date()) {
  const target = new Date(2027, 0, 1, 0, 0, 0, 0);
  const diffMs = target.getTime() - now.getTime();
  return diffMs <= 0 ? 0 : Math.ceil(diffMs / 86400000);
}

export const OUTFITS = [
  { id: 'ranger',  name: 'جندي الغابة',  icon: '🌲', jacket: 0x3b4f3a, vest: 0x262c28, pants: 0x2c343d, boots: 0x1d1b19, pack: 0x6b4e30, hair: 0x26201a, skin: 0xd2a37e },
  { id: 'desert',  name: 'مرتزق الصحراء', icon: '🏜️', jacket: 0x9c8258, vest: 0x5c4b34, pants: 0x69593e, boots: 0x3a2d1e, pack: 0x7c6340, hair: 0x241c14, skin: 0xc9966e },
  { id: 'arctic',  name: 'شبح الثلج',    icon: '❄️', jacket: 0xd6e2ec, vest: 0x7d8f9e, pants: 0x9aa9b5, boots: 0x2c343d, pack: 0x5a6872, hair: 0x3b342e, skin: 0xdab496 },
  { id: 'shadow',  name: 'قناص الليل',   icon: '🕶️', jacket: 0x1d2026, vest: 0x111317, pants: 0x191c22, boots: 0x0f1012, pack: 0x2b2f36, hair: 0x151517, skin: 0xd0a27d },
  { id: 'crimson', name: 'قائد المقاومة', icon: '🔥', jacket: 0x7c2320, vest: 0x2c2220, pants: 0x26282e, boots: 0x181514, pack: 0x4f3422, hair: 0x221a14, skin: 0xd2a37e },
  { id: 'cobalt',  name: 'كشّاف التكتيك', icon: '🛡️', jacket: 0x2a4d6e, vest: 0x1b2d40, pants: 0x232d38, boots: 0x171a1e, pack: 0x3d4d5c, hair: 0x2e231a, skin: 0xd7ab88 },
];

export const LOBBY_WEAPONS = [
  'm4', 'rifle', 'sniper', 'shotgun', 'm60', 'pistol', 'flare_gun',
  'machete', 'axe', 'bat', 'hammer', 'spear', 'bow', 'hands',
];

export const AVATARS = ['🪖', '💀', '🐺', '🦅', '🔥', '🎯', '⚔️', '🛡️', '🧟', '👑'];

const PROFILE_KEY = 'zs_profile_v1';

export const DEFAULT_PLAYER_NAME = 'أسم لاعب';

export function loadProfile() {
  const def = {
    name: DEFAULT_PLAYER_NAME,
    avatar: '🪖',
    photo: '', // optional data URL uploaded from device
    outfit: 'ranger',
    lobbyWeapon: 'm4',
    id: 'JQ-' + String(Math.floor(100000 + Math.random() * 899999)),
  };
  try {
    const p = JSON.parse(localStorage.getItem(PROFILE_KEY) || '{}');
    const merged = { ...def, ...p };
    if (!LOBBY_WEAPONS.includes(merged.lobbyWeapon)) merged.lobbyWeapon = 'm4';
    let dirty = !p.id;
    // Migrate legacy default name to 'أسم لاعب'
    if (!merged.name || !merged.name.trim() || merged.name.trim() === 'مصطفى') {
      merged.name = DEFAULT_PLAYER_NAME;
      dirty = true;
    }
    if (dirty) localStorage.setItem(PROFILE_KEY, JSON.stringify(merged));
    return merged;
  } catch {
    return def;
  }
}

export function saveProfile(p) {
  try { localStorage.setItem(PROFILE_KEY, JSON.stringify(p)); } catch {}
}

export function getOutfit(id) {
  return OUTFITS.find(o => o.id === id) || OUTFITS[0];
}

export class LobbyStage {
  constructor(G) {
    this.G = G;
    this.active = false;
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x0b121b);
    this.scene.fog = new THREE.FogExp2(0x0b121b, 0.022);

    // Wide panoramic 6-player squad framing + smooth lerp into Hero Close-Up when opening 🧰 Vault!
    this.camera = new THREE.PerspectiveCamera(48, (window.innerWidth || 840) / (window.innerHeight || 390), 0.1, 90);
    this._camMode = 'lobby';
    this._camPosCur = new THREE.Vector3(0, 1.86, 6.25);
    this._camLookCur = new THREE.Vector3(0, 1.54, -0.80);
    this._camPosTarget = this._camPosCur.clone();
    this._camLookTarget = this._camLookCur.clone();
    this.camera.position.copy(this._camPosCur);
    this.camera.lookAt(this._camLookCur);

    // Moody PUBG/COD Mobile style 3-point lighting + crisp front fill + warm campfire & festive tree glow
    this.hemiLight = new THREE.HemisphereLight(0x95c0f0, 0x261d16, 0.88);
    this.scene.add(this.hemiLight);
    const key = new THREE.DirectionalLight(0xfff1dc, 1.55);
    key.position.set(3.5, 6.6, 5.2);
    key.shadow.bias = -0.0005;
    key.shadow.normalBias = 0.025;
    Object.assign(key.shadow.camera, { left: -6.8, right: 6.8, top: 6.8, bottom: -6.8, near: 0.5, far: 25 });
    this.keyLight = key;
    this.scene.add(key);
    const fill = new THREE.DirectionalLight(0xd8e8ff, 0.68);
    fill.position.set(0.3, 2.1, 5.8);
    this.fillLight = fill;
    this.scene.add(fill);
    const rim = new THREE.DirectionalLight(0x4895ef, 1.32);
    rim.position.set(-4.6, 4.0, -4.0);
    this.rimLight = rim;
    this.scene.add(rim);
    this.fireLight = new THREE.PointLight(0xff7b29, 4.2, 14, 1.5);
    this.fireLight.position.set(3.75, 0.85, 0.55);
    this.scene.add(this.fireLight);

    // Expanded Survival Camp Ground
    this.groundMat = new THREE.MeshStandardMaterial({ color: 0x1e2521, roughness: 0.96, metalness: 0.05 });
    const ground = new THREE.Mesh(
      new THREE.CylinderGeometry(16.0, 17.0, 0.5, 36),
      this.groundMat
    );
    ground.position.y = -0.25;
    ground.receiveShadow = true;
    this.groundMesh = ground;
    this.scene.add(ground);

    // WIDENED 6-Player Squad Circular Platform (radius 3.45m — all 6 squadmates fit effortlessly with wide spacing!)
    this.pedestalRadius = 3.45;
    this.pedMat = new THREE.MeshStandardMaterial({ color: 0x35393e, roughness: 0.82, metalness: 0.24 });
    const ped = new THREE.Mesh(
      new THREE.CylinderGeometry(3.45, 3.78, 0.20, 44),
      this.pedMat
    );
    ped.position.set(0, 0.10, -0.20);
    ped.receiveShadow = true;
    ped.castShadow = true;
    this.pedMesh = ped;
    this.scene.add(ped);
    const pedRing = new THREE.Mesh(
      new THREE.TorusGeometry(3.48, 0.042, 8, 56),
      new THREE.MeshBasicMaterial({ color: 0xf0761f })
    );
    pedRing.rotation.x = Math.PI / 2;
    pedRing.position.set(0, 0.205, -0.20);
    this.pedRing = pedRing;
    this.scene.add(pedRing);
    const innerRing = new THREE.Mesh(
      new THREE.TorusGeometry(2.15, 0.018, 6, 44),
      new THREE.MeshBasicMaterial({ color: 0x38bdf8 })
    );
    innerRing.rotation.x = Math.PI / 2;
    innerRing.position.set(0, 0.203, -0.20);
    this.innerRing = innerRing;
    this.scene.add(innerRing);

    // Ultra-quality glossy reflective rim glow disc & cinematic volumetric studio light beams!
    this.ultraReflectDisc = new THREE.Mesh(
      new THREE.CircleGeometry(3.38, 56),
      new THREE.MeshStandardMaterial({ color: 0x4b5c70, roughness: 0.10, metalness: 0.88, transparent: true, opacity: 0.42 })
    );
    this.ultraReflectDisc.rotation.x = -Math.PI / 2;
    this.ultraReflectDisc.position.set(0, 0.202, -0.20);
    this.ultraReflectDisc.receiveShadow = true;
    this.ultraReflectDisc.visible = false;
    this.scene.add(this.ultraReflectDisc);

    this.godRays = new THREE.Group();
    const rayMat = new THREE.MeshBasicMaterial({
      color: 0x8ec5ff, transparent: true, opacity: 0.065, depthWrite: false,
      blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
    });
    for (let ri = 0; ri < 3; ri++) {
      const cone = new THREE.Mesh(new THREE.ConeGeometry(1.6 + ri * 0.30, 8.2, 16, 1, true), rayMat);
      cone.position.set((ri - 1) * 2.3, 4.0, -2.4);
      cone.rotation.z = (ri - 1) * -0.18;
      cone.rotation.x = 0.12;
      this.godRays.add(cone);
    }
    this.godRays.visible = false;
    this.scene.add(this.godRays);

    // 6-player formation floor pads on the widened platform
    this.squadPadMeshes = [];
    const padHostMat = new THREE.MeshBasicMaterial({ color: 0xffb24c, transparent: true, opacity: 0.58 });
    const padSlotMat = new THREE.MeshBasicMaterial({ color: 0x60a5fa, transparent: true, opacity: 0.26 });
    for (const sl of SQUAD_SLOTS_6) {
      const pad = new THREE.Mesh(
        new THREE.RingGeometry(0.30, 0.38, 22),
        sl.slot === 0 ? padHostMat : padSlotMat
      );
      pad.rotation.x = -Math.PI / 2;
      pad.position.set(sl.x, 0.206, sl.z);
      this.scene.add(pad);
      this.squadPadMeshes.push(pad);
    }

    // Background tactical crates (flanking left of expanded platform) & flickering campfire (flanking right)
    const crateMat = new THREE.MeshStandardMaterial({ color: 0x3d5438, roughness: 0.85 });
    const c1 = new THREE.Mesh(new THREE.BoxGeometry(0.90, 0.68, 0.68), crateMat);
    c1.position.set(-4.05, 0.34, -0.75); c1.rotation.y = 0.42; c1.castShadow = true; c1.receiveShadow = true;
    const c2 = new THREE.Mesh(new THREE.BoxGeometry(0.70, 0.58, 0.58), new THREE.MeshStandardMaterial({ color: 0x6b4b30, roughness: 0.9 }));
    c2.position.set(-3.75, 0.29, -1.75); c2.rotation.y = -0.3; c2.castShadow = true; c2.receiveShadow = true;
    const c3 = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.44, 0.50), new THREE.MeshStandardMaterial({ color: 0x9c2824, roughness: 0.78 }));
    c3.position.set(-4.05, 0.90, -0.75); c3.rotation.y = 0.18; c3.castShadow = true; c3.receiveShadow = true;
    this.scene.add(c1, c2, c3);

    // Flickering Campfire flanking right of expanded circle
    const fireGroup = new THREE.Group();
    fireGroup.position.set(3.75, 0, 0.55);
    const stoneMat = new THREE.MeshStandardMaterial({ color: 0x5c5a55, roughness: 0.95 });
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      const st = new THREE.Mesh(new THREE.DodecahedronGeometry(0.11, 0), stoneMat);
      st.position.set(Math.cos(a) * 0.34, 0.08, Math.sin(a) * 0.34);
      fireGroup.add(st);
    }
    this.flame = new THREE.Mesh(
      new THREE.ConeGeometry(0.18, 0.46, 6),
      new THREE.MeshBasicMaterial({ color: 0xff8c24 })
    );
    this.flame.position.y = 0.26;
    fireGroup.add(this.flame);
    this.scene.add(fireGroup);

    // Upgraded Christmas Tree + Widened Rear Wall (2027 Sign + Tactical Wall Weapon Rack + Back Lookout Window w/ Animated Zombies!)
    this.treeBulbs = [];
    this.treeStar = null;
    this._countdownDays = -1;
    this._countdownLang = '';
    this._countdownTick = 0;
    this._rackMeshes = [];
    this._rackGlbSig = '';
    this._windowZombies = [];
    this._buildChristmasTree();
    this._build2027Wall();
    this._buildWallWeaponRack();
    this._buildZombieWindow();

    // Floating embers
    this.embers = [];
    const emGeo = new THREE.BoxGeometry(0.035, 0.035, 0.035);
    const emMat = new THREE.MeshBasicMaterial({ color: 0xffb347 });
    for (let i = 0; i < 18; i++) {
      const m = new THREE.Mesh(emGeo, emMat);
      m.position.set(
        3.75 + (Math.random() - 0.5) * 1.4,
        Math.random() * 2.5,
        0.55 + (Math.random() - 0.5) * 1.4
      );
      m.userData = { vy: 0.25 + Math.random() * 0.45, ph: Math.random() * 6.28 };
      this.scene.add(m);
      this.embers.push(m);
    }

    // Atmospheric festive snow/light sparkles
    this.sparkles = [];
    const spGeo = new THREE.BoxGeometry(0.030, 0.030, 0.030);
    const spMat = new THREE.MeshBasicMaterial({ color: 0xdbf4ff, transparent: true, opacity: 0.78 });
    for (let i = 0; i < 32; i++) {
      const sp = new THREE.Mesh(spGeo, spMat);
      sp.position.set((Math.random() - 0.5) * 11.5, Math.random() * 4.8, -4.8 + Math.random() * 7.0);
      sp.userData = { vy: 0.14 + Math.random() * 0.24, ph: Math.random() * 6.28 };
      sp.visible = false;
      this.scene.add(sp);
      this.sparkles.push(sp);
    }

    // Hero 3D Spec-Ops Operator on Pedestal + 10-second Warzone Idle Weapon Inspection
    this.charYaw = 0.16;
    this.targetYaw = 0.16;
    this.t = 0;
    this.idleT = 0;
    this.inspectT = 0;
    this.inspectDur = 3.2;
    this.inspectStyle = 0;
    this.currentWeaponId = (G.profile && G.profile.lobbyWeapon) || 'm4';
    this._heroWeaponGlb = false;
    this._heroWeaponMode = 'two_hand';
    this._ikTargetR = new THREE.Vector3();
    this._ikTargetL = new THREE.Vector3();
    this._ikMagPos = new THREE.Vector3();
    this._ikPalmR = new THREE.Vector3();
    this._ikPalmL = new THREE.Vector3();
    this._poleR = new THREE.Vector3(-0.85, -0.45, -0.32);
    this._poleL = new THREE.Vector3( 0.85, -0.45, -0.26);
    this._buildCharacter();
    if (this.charRoot) {
      this.charRoot.traverse((n) => { if (n.isMesh) { n.castShadow = true; n.receiveShadow = true; } });
    }
    if (this.christmasTree) {
      this.christmasTree.traverse((n) => { if (n.isMesh) { n.castShadow = true; n.receiveShadow = true; } });
    }
    this.applyOutfit(G.profile ? G.profile.outfit : 'ranger');
    this.applyWeapon(this.currentWeaponId);
    this.lobbyQuality = 'medium';
    this.lobbyHdr = false;
    this.applyGraphics(
      (G.settings && G.settings.quality) || 'medium',
      (G.settings && G.settings.shadows) !== undefined ? G.settings.shadows : 'medium',
      !!(G.settings && G.settings.hdr)
    );
  }

  setCameraMode(mode = 'lobby') {
    this._camMode = mode === 'vault' ? 'vault' : 'lobby';
    if (this._camMode === 'vault') {
      // Frame the ENTIRE 3D Hero head-to-toe cleanly inside the open LEFT half of the screen
      // while the full-height 🧰 Vault panel sits flush on the physical RIGHT (~48-52% width)!
      const asp = (this.camera && this.camera.aspect) ? this.camera.aspect : 2.0;
      const shiftX = Math.max(0.88, Math.min(1.52, asp * 0.64));
      this._camPosTarget.set(shiftX, 1.32, 4.48);
      this._camLookTarget.set(shiftX, 1.12, 0.85);
      this.targetYaw = 0.24;
    } else {
      this._camPosTarget.set(0, 1.86, 6.25);
      this._camLookTarget.set(0, 1.54, -0.80);
    }
  }

  refreshLanguage() {
    this._refresh2027Countdown(true);
  }

  // Dynamically upgrade Lobby 3D visuals whenever Graphics Quality, Shadows, or HDR changes!
  applyGraphics(qualityKey = 'medium', shadowLevel = 'medium', hdr = false) {
    if (this._disposed) return;
    const q = qualityKey || 'medium';
    const qRank = q === 'ultra' ? 3 : q === 'high' ? 2 : q === 'medium' ? 1 : 0;
    this.lobbyQuality = q;
    this.lobbyHdr = !!hdr;
    const shOn = shadowLevel !== false && shadowLevel !== 'off' && shadowLevel !== 0;
    const shSize = shadowLevel === 'ultra' ? 2048 : shadowLevel === 'high' ? 1536 : shadowLevel === 'medium' ? 1024 : 512;
    const hdrBoost = hdr ? 1.18 : 1.0;

    if (this.hemiLight) this.hemiLight.intensity = (qRank === 0 ? 1.05 : qRank === 1 ? 0.88 : qRank === 2 ? 0.78 : 0.72) * hdrBoost;
    if (this.keyLight) {
      this.keyLight.intensity = (qRank === 0 ? 1.15 : qRank === 1 ? 1.55 : qRank === 2 ? 1.95 : 2.35) * hdrBoost;
      this.keyLight.castShadow = shOn && qRank >= 1;
      if (this.keyLight.castShadow && this.keyLight.shadow.mapSize.width !== shSize) {
        this.keyLight.shadow.mapSize.set(shSize, shSize);
        if (this.keyLight.shadow.map) { this.keyLight.shadow.map.dispose(); this.keyLight.shadow.map = null; }
      }
    }
    if (this.fillLight) this.fillLight.intensity = (qRank >= 2 ? 0.82 : 0.55) * hdrBoost;
    if (this.rimLight) {
      this.rimLight.intensity = (qRank === 0 ? 0.65 : qRank === 1 ? 1.25 : qRank === 2 ? 1.85 : 2.55) * hdrBoost;
      this.rimLight.color.setHex(qRank >= 3 ? 0x56b4ff : 0x4895ef);
    }
    if (this.pedMat) {
      this.pedMat.roughness = qRank === 3 ? 0.16 : qRank === 2 ? 0.42 : qRank === 1 ? 0.72 : 0.92;
      this.pedMat.metalness = qRank === 3 ? 0.74 : qRank === 2 ? 0.48 : qRank === 1 ? 0.24 : 0.08;
      this.pedMat.needsUpdate = true;
    }
    if (this.ultraReflectDisc) this.ultraReflectDisc.visible = qRank >= 3;
    if (this.godRays) {
      this.godRays.visible = qRank >= 2;
      const op = qRank >= 3 ? (hdr ? 0.11 : 0.085) : 0.05;
      this.godRays.children.forEach(c => { if (c.material) c.material.opacity = op; });
    }
    if (this.embers) {
      const emLimit = qRank === 0 ? 6 : qRank === 1 ? 12 : 18;
      for (let i = 0; i < this.embers.length; i++) this.embers[i].visible = i < emLimit;
    }
    if (this.sparkles) {
      const spLimit = qRank === 0 ? 0 : qRank === 1 ? 12 : qRank === 2 ? 22 : 32;
      for (let i = 0; i < this.sparkles.length; i++) this.sparkles[i].visible = i < spLimit;
    }
    if (this.scene && this.scene.background && this.scene.fog) {
      const bgHex = hdr ? 0x070e18 : (qRank >= 3 ? 0x091320 : 0x0b121b);
      this.scene.background.setHex(bgHex);
      this.scene.fog.color.setHex(bgHex);
      this.scene.fog.density = qRank >= 3 ? 0.017 : qRank === 2 ? 0.020 : 0.024;
    }
    if (this.G && this.G.renderer && this.G.renderer.toneMappingExposure !== undefined) {
      this.G.renderer.toneMappingExposure = hdr ? 1.24 : (qRank >= 3 ? 1.14 : 1.08);
    }
  }

  _buildChristmasTree() {
    const grp = new THREE.Group();
    // Framed cleanly on the right-rear behind the 6-player stage so it complements the Window & 2027 Banner!
    grp.position.set(3.25, 0, -3.75);

    const trunk = new THREE.Mesh(
      new THREE.CylinderGeometry(0.18, 0.25, 0.62, 10),
      new THREE.MeshStandardMaterial({ color: 0x4e321e, roughness: 0.92 })
    );
    trunk.position.y = 0.31;
    const skirt = new THREE.Mesh(
      new THREE.CylinderGeometry(1.05, 1.20, 0.07, 20),
      new THREE.MeshStandardMaterial({ color: 0x991b22, roughness: 0.80 })
    );
    skirt.position.y = 0.035;
    const skirtTrim = new THREE.Mesh(
      new THREE.TorusGeometry(1.12, 0.04, 6, 24),
      new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.92 })
    );
    skirtTrim.rotation.x = Math.PI / 2;
    skirtTrim.position.y = 0.07;
    grp.add(trunk, skirt, skirtTrim);

    // 5 lush snow-frosted evergreen tiers + glowing golden tinsel garland rings!
    const pineMat = new THREE.MeshStandardMaterial({ color: 0x136334, roughness: 0.80 });
    const pineDarkMat = new THREE.MeshStandardMaterial({ color: 0x0d4c27, roughness: 0.84 });
    const frostMat = new THREE.MeshStandardMaterial({ color: 0xdff2ff, roughness: 0.92 });
    const garlandMat = new THREE.MeshStandardMaterial({ color: 0xfbbf24, roughness: 0.35, metalness: 0.72, emissive: 0x664400, emissiveIntensity: 0.35 });
    const tiers = [
      { y: 0.98, r: 1.42, h: 1.12, mat: pineDarkMat },
      { y: 1.62, r: 1.18, h: 0.98, mat: pineMat },
      { y: 2.18, r: 0.92, h: 0.86, mat: pineDarkMat },
      { y: 2.68, r: 0.66, h: 0.72, mat: pineMat },
      { y: 3.10, r: 0.38, h: 0.56, mat: pineDarkMat },
    ];
    for (const ti of tiers) {
      const cone = new THREE.Mesh(new THREE.ConeGeometry(ti.r, ti.h, 14), ti.mat);
      cone.position.y = ti.y;
      const snowRim = new THREE.Mesh(new THREE.TorusGeometry(ti.r * 0.94, 0.035, 6, 18), frostMat);
      snowRim.rotation.x = Math.PI / 2;
      snowRim.position.y = ti.y - ti.h * 0.45;
      const garland = new THREE.Mesh(new THREE.TorusGeometry(ti.r * 0.72, 0.022, 6, 18), garlandMat);
      garland.rotation.x = Math.PI / 2 + 0.12;
      garland.position.y = ti.y - ti.h * 0.14;
      grp.add(cone, snowRim, garland);
    }

    // 56 Twinkling Multi-Color Glowing Christmas Lights & Ornaments spiraled across all 5 tiers!
    const palette = [0xff2e4c, 0xffd700, 0x00e5ff, 0x39ff14, 0xff44ee, 0xff9500, 0xffffff];
    const bulbGeo = new THREE.SphereGeometry(0.056, 8, 8);
    const bulbMats = palette.map(c => new THREE.MeshBasicMaterial({ color: c }));
    const totalBulbs = 56;
    for (let i = 0; i < totalBulbs; i++) {
      const frac = i / (totalBulbs - 1);
      const y = 0.52 + frac * 2.75;
      const rad = (1.34 * (1 - frac * 0.78)) + 0.05;
      const ang = frac * Math.PI * 14.5;
      const b = new THREE.Mesh(bulbGeo, bulbMats[i % bulbMats.length]);
      b.position.set(Math.cos(ang) * rad, y, Math.sin(ang) * rad);
      b.userData = { phase: i * 0.58, speed: 2.6 + (i % 5) * 0.65 };
      grp.add(b);
      this.treeBulbs.push(b);
    }

    // Radiant 3D Golden Star Topper with luminous halo ring
    const starGroup = new THREE.Group();
    starGroup.position.y = 3.52;
    const s1 = new THREE.Mesh(new THREE.OctahedronGeometry(0.24, 0), new THREE.MeshBasicMaterial({ color: 0xffe45e }));
    const s2 = new THREE.Mesh(new THREE.OctahedronGeometry(0.18, 0), new THREE.MeshBasicMaterial({ color: 0xffffff }));
    s2.rotation.set(Math.PI / 4, Math.PI / 4, 0);
    const halo = new THREE.Mesh(new THREE.TorusGeometry(0.28, 0.022, 6, 20), new THREE.MeshBasicMaterial({ color: 0xfde047, transparent: true, opacity: 0.7 }));
    starGroup.add(s1, s2, halo);
    grp.add(starGroup);
    this.treeStar = starGroup;

    // 6 Wrapped festive gift boxes nestled around the tree base
    const gifts = [
      { x: -0.78, z:  0.56, w: 0.36, h: 0.30, d: 0.36, c: 0xd62828, r: 0xffd166 },
      { x:  0.76, z:  0.50, w: 0.40, h: 0.28, d: 0.34, c: 0x1d4ed8, r: 0xf8fafc },
      { x: -1.04, z: -0.08, w: 0.32, h: 0.34, d: 0.32, c: 0x15803d, r: 0xfef08a },
      { x:  1.02, z: -0.10, w: 0.34, h: 0.26, d: 0.36, c: 0x9333ea, r: 0x38bdf8 },
      { x:  0.02, z:  0.84, w: 0.30, h: 0.22, d: 0.28, c: 0xea580c, r: 0xffffff },
      { x: -0.34, z:  0.78, w: 0.26, h: 0.28, d: 0.26, c: 0x0284c7, r: 0xfde047 },
    ];
    for (const g of gifts) {
      const boxMesh = new THREE.Mesh(new THREE.BoxGeometry(g.w, g.h, g.d), new THREE.MeshStandardMaterial({ color: g.c, roughness: 0.62 }));
      boxMesh.position.set(g.x, g.h / 2, g.z);
      boxMesh.rotation.y = g.x * 0.7;
      const rib1 = new THREE.Mesh(new THREE.BoxGeometry(g.w + 0.02, g.h + 0.02, 0.055), new THREE.MeshBasicMaterial({ color: g.r }));
      const rib2 = new THREE.Mesh(new THREE.BoxGeometry(0.055, g.h + 0.02, g.d + 0.02), new THREE.MeshBasicMaterial({ color: g.r }));
      boxMesh.add(rib1, rib2);
      grp.add(boxMesh);
    }

    this.treeLight = new THREE.PointLight(0xffd27d, 3.6, 10.5, 1.45);
    this.treeLight.position.set(3.0, 2.3, -2.75);
    this.scene.add(this.treeLight);

    this.scene.add(grp);
    this.christmasTree = grp;
  }

  _build2027Wall() {
    const wallGrp = new THREE.Group();
    wallGrp.position.set(0, 0, -5.65);

    // Wide fortified rear tactical concrete wall with central recessed Window Cutout (x = -1.7..+1.7, y = 1.05..2.95)
    const wallMat = new THREE.MeshStandardMaterial({ color: 0x19212b, roughness: 0.88, metalness: 0.14 });
    const trimMat = new THREE.MeshStandardMaterial({ color: 0x2c3846, roughness: 0.68, metalness: 0.38 });

    // Left wall wing (x = -8.8..-1.7), Right wall wing (x = 1.7..8.8), Bottom sill (y = 0..1.05), Top header (y = 2.95..6.4)
    const leftWall = new THREE.Mesh(new THREE.BoxGeometry(7.1, 6.4, 0.38), wallMat);
    leftWall.position.set(-5.25, 3.2, 0);
    const rightWall = new THREE.Mesh(new THREE.BoxGeometry(7.1, 6.4, 0.38), wallMat);
    rightWall.position.set(5.25, 3.2, 0);
    const lowWall = new THREE.Mesh(new THREE.BoxGeometry(3.44, 1.05, 0.38), wallMat);
    lowWall.position.set(0, 0.525, 0);
    const topWall = new THREE.Mesh(new THREE.BoxGeometry(3.44, 3.45, 0.38), wallMat);
    topWall.position.set(0, 4.675, 0);
    const topLedge = new THREE.Mesh(new THREE.BoxGeometry(17.8, 0.22, 0.52), trimMat);
    topLedge.position.y = 6.38;
    wallGrp.add(leftWall, rightWall, lowWall, topWall, topLedge);

    // Structural concrete pilasters framing window, weapon rack & tree zones
    for (const px of [-5.8, -1.82, 1.82, 5.8]) {
      const pil = new THREE.Mesh(new THREE.BoxGeometry(0.34, 6.4, 0.50), trimMat);
      pil.position.set(px, 3.2, 0.06);
      wallGrp.add(pil);
    }

    // Upgraded Illuminated 2027 + Translated Live Countdown Billboard mounted high ABOVE the window & squad!
    const frame = new THREE.Mesh(
      new THREE.BoxGeometry(5.52, 1.72, 0.16),
      new THREE.MeshStandardMaterial({ color: 0x1e2b3a, roughness: 0.38, metalness: 0.72 })
    );
    frame.position.set(0, 4.58, 0.22);
    wallGrp.add(frame);

    this._countdownCanvas = document.createElement('canvas');
    this._countdownCanvas.width = 1152;
    this._countdownCanvas.height = 360;
    this._countdownTex = new THREE.CanvasTexture(this._countdownCanvas);
    const signMat = new THREE.MeshBasicMaterial({ map: this._countdownTex });
    const signMesh = new THREE.Mesh(new THREE.PlaneGeometry(5.30, 1.54), signMat);
    signMesh.position.set(0, 4.58, 0.31);
    wallGrp.add(signMesh);

    this.countdownWall = wallGrp;
    this.countdownSign = signMesh;
    this._refresh2027Countdown(true);
    this.scene.add(wallGrp);
  }

  _refresh2027Countdown(force = false) {
    const days = daysUntil2027();
    const lang = (this.G && this.G.settings && this.G.settings.lang) || 'ar';
    if (!force && days === this._countdownDays && lang === this._countdownLang) return;
    this._countdownDays = days;
    this._countdownLang = lang;
    const cv = this._countdownCanvas;
    if (!cv) return;
    const ctx = cv.getContext('2d');
    if (!ctx) return;

    const W = cv.width, H = cv.height;
    const grad = ctx.createLinearGradient(0, 0, W, H);
    grad.addColorStop(0, '#07111f');
    grad.addColorStop(0.5, '#11243b');
    grad.addColorStop(1, '#081322');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, W, H);

    // Rich neon gold outer border + cyan inner tech accent + glowing corner brackets
    ctx.strokeStyle = '#fbbf24';
    ctx.lineWidth = 8;
    ctx.strokeRect(10, 10, W - 20, H - 20);
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.55)';
    ctx.lineWidth = 3;
    ctx.strokeRect(24, 24, W - 48, H - 48);

    // Festive snowflake & star sparkles flanking both sides
    const stars = [[88, 86, '#ffd700'], [148, 178, '#38bdf8'], [104, 262, '#ff4d6d'], [1064, 86, '#ffd700'], [1004, 178, '#38bdf8'], [1048, 262, '#4ade80']];
    for (const [sx, sy, col] of stars) {
      ctx.fillStyle = col;
      ctx.beginPath(); ctx.arc(sx, sy, 8, 0, Math.PI * 2); ctx.fill();
    }

    // Crisp glowing "🎄 2027 ✨"
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.shadowColor = 'rgba(251, 191, 36, 0.65)';
    ctx.shadowBlur = 18;
    ctx.fillStyle = '#fef08a';
    ctx.font = '900 148px system-ui, -apple-system, sans-serif';
    ctx.fillText('2027', W / 2, 126);
    ctx.shadowBlur = 0;

    // 100% Translated Countdown Line across ALL 8 supported languages!
    let subText = '';
    if (days > 0) {
      const tpl = tr('lobby_2027_days', lang) || '⏳ باقي {n} يوماً على عام 2027';
      subText = tpl.replace('{n}', String(days));
    } else {
      subText = tr('lobby_2027_welcome', lang) || '🎉 أهلاً بعام 2027 السعيد! 🎉';
    }
    ctx.fillStyle = '#7dd3fc';
    ctx.font = '800 50px system-ui, -apple-system, sans-serif';
    ctx.fillText(subText, W / 2, 246);

    // Sleek festive year-progress bar along bottom
    const prog = Math.max(0.05, Math.min(1, 1 - days / 365));
    const bx = 180, by = 304, bw = W - 360, bh = 16;
    ctx.fillStyle = 'rgba(255,255,255,0.12)';
    ctx.fillRect(bx, by, bw, bh);
    const barGrad = ctx.createLinearGradient(bx, 0, bx + bw, 0);
    barGrad.addColorStop(0, '#f97316');
    barGrad.addColorStop(0.5, '#facc15');
    barGrad.addColorStop(1, '#38bdf8');
    ctx.fillStyle = barGrad;
    ctx.fillRect(bx, by, bw * prog, bh);

    if (this._countdownTex) this._countdownTex.needsUpdate = true;
  }

  // Organized Tactical 3D Weapon Rack mounted cleanly on the left rear wall!
  _buildWallWeaponRack() {
    if (this.weaponRackGrp) this.scene.remove(this.weaponRackGrp);
    const rack = new THREE.Group();
    rack.position.set(-3.82, 2.02, -5.40);

    const boardMat = new THREE.MeshStandardMaterial({ color: 0x141920, roughness: 0.72, metalness: 0.45 });
    const frameMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.45, metalness: 0.72 });
    const pegMat = new THREE.MeshStandardMaterial({ color: 0x94a3b8, roughness: 0.35, metalness: 0.85 });

    const board = new THREE.Mesh(new THREE.BoxGeometry(3.25, 2.35, 0.08), boardMat);
    rack.add(board);
    // Steel border bars + top warm-white tactical LED bar
    const topBar = new THREE.Mesh(new THREE.BoxGeometry(3.35, 0.10, 0.18), frameMat);
    topBar.position.set(0, 1.20, 0.05);
    const botBar = topBar.clone(); botBar.position.y = -1.20;
    const ledStrip = new THREE.Mesh(new THREE.BoxGeometry(3.10, 0.035, 0.05), new THREE.MeshBasicMaterial({ color: 0xfef3c7 }));
    ledStrip.position.set(0, 1.13, 0.11);
    rack.add(topBar, botBar, ledStrip);

    // 3 tidy horizontal gun display rows + side melee rack using real 3D/GLB weapon models!
    const rackItems = [
      { id: 'sniper',  x: -0.20, y:  0.74, rot: [0, Math.PI / 2, 0], sc: 1.05 },
      { id: 'm4',      x: -0.28, y:  0.22, rot: [0, Math.PI / 2, 0], sc: 1.05 },
      { id: 'shotgun', x: -0.25, y: -0.30, rot: [0, Math.PI / 2, 0], sc: 1.05 },
      { id: 'rifle',   x: -0.28, y: -0.80, rot: [0, Math.PI / 2, 0], sc: 1.02 },
      { id: 'pistol',  x:  1.12, y:  0.64, rot: [0, Math.PI / 2, 0], sc: 1.18 },
      { id: 'machete', x:  1.12, y: -0.02, rot: [0, 0, -0.35],       sc: 1.08 },
      { id: 'axe',     x:  1.12, y: -0.70, rot: [0, 0, -0.35],       sc: 0.96 },
    ];
    this._rackMeshes = [];
    for (const item of rackItems) {
      // Twin mounting pegs on pegboard
      for (const dx of [-0.28, 0.28]) {
        const peg = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.14, 6), pegMat);
        peg.rotation.x = Math.PI / 2;
        peg.position.set(item.x + dx * (item.id === 'pistol' || item.id === 'machete' || item.id === 'axe' ? 0.35 : 1.0), item.y - 0.06, 0.09);
        rack.add(peg);
      }
      try {
        const wm = buildWeaponMesh(item.id, false);
        wm.position.set(item.x, item.y, 0.14);
        wm.rotation.set(item.rot[0], item.rot[1], item.rot[2]);
        wm.scale.setScalar(item.sc);
        rack.add(wm);
        this._rackMeshes.push(wm);
      } catch {}
    }

    this._rackGlbSig = ['m4', 'sniper', 'shotgun', 'rifle', 'pistol', 'machete'].map(k => isWeaponGLBLoaded(k) ? '1' : '0').join('');
    this.weaponRackGrp = rack;
    this.scene.add(rack);
  }

  // Recessed Center-Rear Lookout Window with Security Bars & Animated Running / Waving 3D Zombies Outside!
  _buildZombieWindow() {
    const winGrp = new THREE.Group();
    winGrp.position.set(0, 2.00, -5.65);

    const frameMat = new THREE.MeshStandardMaterial({ color: 0x26313d, roughness: 0.55, metalness: 0.55 });
    const barMat = new THREE.MeshStandardMaterial({ color: 0x1a2028, roughness: 0.42, metalness: 0.78 });

    // Thick recessed window sill & header frame
    const topF = new THREE.Mesh(new THREE.BoxGeometry(3.62, 0.16, 0.56), frameMat); topF.position.y = 0.98;
    const botF = new THREE.Mesh(new THREE.BoxGeometry(3.62, 0.18, 0.60), frameMat); botF.position.y = -0.98;
    const leftF = new THREE.Mesh(new THREE.BoxGeometry(0.16, 2.06, 0.56), frameMat); leftF.position.x = -1.74;
    const rightF = leftF.clone(); rightF.position.x = 1.74;
    winGrp.add(topF, botF, leftF, rightF);

    // Steel security bars across window
    for (let bx = -1.25; bx <= 1.26; bx += 0.50) {
      const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.024, 1.92, 8), barMat);
      bar.position.set(bx, 0, 0.04);
      winGrp.add(bar);
    }
    const midBar = new THREE.Mesh(new THREE.BoxGeometry(3.40, 0.05, 0.06), barMat);
    midBar.position.set(0, 0.06, 0.05);
    winGrp.add(midBar);

    // Subtle dusty moonlight glass pane
    const glass = new THREE.Mesh(
      new THREE.PlaneGeometry(3.38, 1.86),
      new THREE.MeshBasicMaterial({ color: 0x7dd3fc, transparent: true, opacity: 0.11, depthWrite: false })
    );
    glass.position.set(0, 0, 0.10);
    winGrp.add(glass);

    // Moonlit exterior night backdrop box behind the window so zombies silhouette clearly!
    const nightBack = new THREE.Mesh(
      new THREE.PlaneGeometry(7.2, 4.4),
      new THREE.MeshBasicMaterial({ color: 0x0b1a2a })
    );
    nightBack.position.set(0, 0.1, -1.75);
    const moonDisc = new THREE.Mesh(
      new THREE.CircleGeometry(0.42, 18),
      new THREE.MeshBasicMaterial({ color: 0xcbe8ff })
    );
    moonDisc.position.set(0.95, 0.55, -1.68);
    // Exterior ground sill so passing zombies walk on real floor outside
    const extFloor = new THREE.Mesh(
      new THREE.BoxGeometry(7.2, 0.25, 2.2),
      new THREE.MeshStandardMaterial({ color: 0x16222c, roughness: 0.95 })
    );
    extFloor.position.set(0, -1.42, -0.95);
    winGrp.add(nightBack, moonDisc, extFloor);

    // Build 2 articulated 3D Lobby Window Zombies (1 Waving/Banging Stalker + 1 Fast Background Sprinter!)
    const mkWindowZombie = (skinHex, shirtHex, scale = 1.0) => {
      const zRoot = new THREE.Group();
      zRoot.scale.setScalar(scale);
      const skinM = new THREE.MeshStandardMaterial({ color: skinHex, roughness: 0.85 });
      const shirtM = new THREE.MeshStandardMaterial({ color: shirtHex, roughness: 0.90 });
      const pantsM = new THREE.MeshStandardMaterial({ color: 0x1e252e, roughness: 0.92 });
      const eyeM = new THREE.MeshBasicMaterial({ color: 0xef4444 });

      const torso = new THREE.Group();
      torso.position.y = 0.88;
      const chest = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.56, 0.24), shirtM);
      chest.position.y = 0.28;
      torso.add(chest);

      const head = new THREE.Group();
      head.position.y = 0.60;
      const skull = new THREE.Mesh(new THREE.BoxGeometry(0.27, 0.28, 0.27), skinM);
      skull.position.y = 0.14;
      const eL = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.032, 0.03), eyeM); eL.position.set(-0.06, 0.16, 0.135);
      const eR = eL.clone(); eR.position.x = 0.06;
      head.add(skull, eL, eR);
      torso.add(head);

      const mkZArm = (sx) => {
        const sh = new THREE.Group();
        sh.position.set(sx * 0.27, 0.50, 0);
        const aMesh = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.52, 0.12), skinM);
        aMesh.position.y = -0.24;
        sh.add(aMesh);
        torso.add(sh);
        return sh;
      };
      const armL = mkZArm(-1);
      const armR = mkZArm(1);

      const mkZLeg = (sx) => {
        const hip = new THREE.Group();
        hip.position.set(sx * 0.12, 0.88, 0);
        const lMesh = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.86, 0.16), pantsM);
        lMesh.position.y = -0.43;
        hip.add(lMesh);
        zRoot.add(hip);
        return hip;
      };
      const legL = mkZLeg(-1);
      const legR = mkZLeg(1);
      zRoot.add(torso);
      return { root: zRoot, torso, head, armL, armR, legL, legR };
    };

    const zWaver = mkWindowZombie(0x5b7a52, 0x3b2f2a, 1.02);
    zWaver.root.position.set(-2.9, -1.28, -0.58);
    winGrp.add(zWaver.root);

    const zRunner = mkWindowZombie(0x4c6848, 0x26323d, 0.96);
    zRunner.root.position.set(3.2, -1.28, -1.18);
    winGrp.add(zRunner.root);

    this._windowZombies = [
      { rig: zWaver, role: 'waver', cycle: 0, period: 11.0 },
      { rig: zRunner, role: 'runner', cycle: 3.5, period: 8.5 },
    ];
    this.zombieWindowGrp = winGrp;
    this.scene.add(winGrp);
  }

  _updateWindowZombies(dt) {
    if (!this._windowZombies || !this._windowZombies.length) return;
    for (const wz of this._windowZombies) {
      wz.cycle = (wz.cycle + dt) % wz.period;
      const r = wz.rig;
      if (wz.role === 'waver') {
        // 0..2.6s: runs in from left -> 2.6..6.4s: stops at center window, faces camera & waves/bangs glass! -> 6.4..9.0s: runs off right -> 9.0..11s: hidden reset
        const t = wz.cycle;
        if (t < 2.6) {
          const u = t / 2.6;
          r.root.visible = true;
          r.root.position.set(-2.95 + u * 2.95, -1.28 + Math.abs(Math.sin(t * 9.5)) * 0.06, -0.56);
          r.root.rotation.y = Math.PI / 2;
          const sw = Math.sin(t * 9.5);
          r.legL.rotation.x = sw * 0.72; r.legR.rotation.x = -sw * 0.72;
          r.armL.rotation.set(-1.1 + sw * 0.35, 0, 0); r.armR.rotation.set(-1.1 - sw * 0.35, 0, 0);
          r.torso.rotation.set(0.16, 0, 0); r.head.rotation.set(0, 0, 0);
        } else if (t < 6.4) {
          // Faces straight through the bars at the player & waves enthusiastically / bangs glass!
          const wt = t - 2.6;
          r.root.visible = true;
          r.root.position.set(0, -1.28 + Math.sin(wt * 4.5) * 0.03, -0.44);
          r.root.rotation.y = Math.sin(wt * 2.2) * 0.14;
          r.legL.rotation.x = 0.08; r.legR.rotation.x = -0.08;
          r.torso.rotation.set(0.10, Math.sin(wt * 3.0) * 0.08, 0);
          r.head.rotation.set(-0.08 + Math.sin(wt * 5.0) * 0.08, Math.sin(wt * 2.4) * 0.22, Math.sin(wt * 3.8) * 0.16);
          // Right arm raised high waving left-right, left arm tapping/clawing the glass!
          r.armR.rotation.set(-2.45, 0, 0.35 + Math.sin(wt * 9.5) * 0.42);
          r.armL.rotation.set(-1.45 + Math.sin(wt * 7.5) * 0.32, 0, -0.15);
        } else if (t < 9.0) {
          const u = (t - 6.4) / 2.6;
          r.root.visible = true;
          r.root.position.set(u * 3.05, -1.28 + Math.abs(Math.sin(t * 10.5)) * 0.07, -0.58);
          r.root.rotation.y = Math.PI / 2;
          const sw = Math.sin(t * 10.5);
          r.legL.rotation.x = sw * 0.80; r.legR.rotation.x = -sw * 0.80;
          r.armL.rotation.set(-1.2 + sw * 0.4, 0, 0); r.armR.rotation.set(-1.2 - sw * 0.4, 0, 0);
          r.torso.rotation.set(0.22, 0, 0); r.head.rotation.set(0, 0, 0);
        } else {
          r.root.visible = false;
        }
      } else {
        // Fast silhouette sprinter dashing right -> left across moonlit window background!
        const t = wz.cycle;
        if (t < 3.1) {
          const u = t / 3.1;
          r.root.visible = true;
          r.root.position.set(3.25 - u * 6.50, -1.28 + Math.abs(Math.sin(t * 13.5)) * 0.08, -1.16);
          r.root.rotation.y = -Math.PI / 2;
          const sw = Math.sin(t * 13.5);
          r.legL.rotation.x = sw * 0.88; r.legR.rotation.x = -sw * 0.88;
          r.armL.rotation.set(-1.35 + sw * 0.5, 0, 0); r.armR.rotation.set(-1.35 - sw * 0.5, 0, 0);
          r.torso.rotation.set(0.28, 0, 0);
        } else {
          r.root.visible = false;
        }
      }
    }
  }

  _buildCharacter() {
    this.mats = {
      skin:   new THREE.MeshStandardMaterial({ color: 0xd2a37e, roughness: 0.72 }),
      jacket: new THREE.MeshStandardMaterial({ color: 0x3b4f3a, roughness: 0.82 }),
      vest:   new THREE.MeshStandardMaterial({ color: 0x262c28, roughness: 0.76, metalness: 0.08 }),
      pants:  new THREE.MeshStandardMaterial({ color: 0x2c343d, roughness: 0.86 }),
      boots:  new THREE.MeshStandardMaterial({ color: 0x1d1b19, roughness: 0.88 }),
      pack:   new THREE.MeshStandardMaterial({ color: 0x6b4e30, roughness: 0.84 }),
      hair:   new THREE.MeshStandardMaterial({ color: 0x26201a, roughness: 0.88 }),
      eye:    new THREE.MeshBasicMaterial({ color: 0x16191d }),
    };
    const gearDark = new THREE.MeshStandardMaterial({ color: 0x1a1e24, roughness: 0.65, metalness: 0.28 });
    const metalMat = new THREE.MeshStandardMaterial({ color: 0x6c7782, roughness: 0.36, metalness: 0.72 });
    const visorGlass = new THREE.MeshStandardMaterial({ color: 0x142b3c, roughness: 0.14, metalness: 0.85 });

    const root = new THREE.Group();
    root.position.set(SQUAD_SLOTS_6[0].x, 0.20, SQUAD_SLOTS_6[0].z);

    const body = new THREE.Group();
    root.add(body);

    // Articulated Heroic Bladed Combat Stance Legs (facing +Z toward camera!)
    const mkLeg = (side, hipRX, hipRZ, shinRX, footY) => {
      const hip = new THREE.Group();
      hip.position.set(side * 0.135, 0.86, side > 0 ? 0.04 : -0.04);
      hip.rotation.set(hipRX, side * 0.14, hipRZ);
      const thigh = new THREE.Mesh(new THREE.BoxGeometry(0.172, 0.44, 0.182), this.mats.pants);
      thigh.position.y = -0.22;
      const cargo = new THREE.Mesh(new THREE.BoxGeometry(0.048, 0.17, 0.135), side < 0 ? gearDark : this.mats.vest);
      cargo.position.set(side * 0.095, -0.19, 0);
      const legStrap = new THREE.Mesh(new THREE.BoxGeometry(0.186, 0.042, 0.194), gearDark);
      legStrap.position.y = -0.19;
      hip.add(thigh, cargo, legStrap);

      const shin = new THREE.Group();
      shin.position.y = -0.43;
      shin.rotation.x = shinRX;
      const kneePad = new THREE.Mesh(new THREE.BoxGeometry(0.148, 0.105, 0.065), gearDark);
      kneePad.position.set(0, -0.02, 0.08);
      const calf = new THREE.Mesh(new THREE.BoxGeometry(0.154, 0.37, 0.164), this.mats.pants);
      calf.position.y = -0.185;
      const bootShaft = new THREE.Mesh(new THREE.BoxGeometry(0.168, 0.135, 0.185), this.mats.boots);
      bootShaft.position.set(0, -0.32, 0.01);
      const boot = new THREE.Mesh(new THREE.BoxGeometry(0.176, 0.115, 0.265), this.mats.boots);
      boot.position.set(0, footY, 0.05);
      shin.add(kneePad, calf, bootShaft, boot);
      hip.add(shin);
      body.add(hip);
    };
    // Left leg (+X in +Z facing view) planted slightly forward; right leg (-X) braced back!
    mkLeg( 1, -0.16,  0.06, 0.18, -0.40);
    mkLeg(-1,  0.14, -0.05, 0.10, -0.40);

    // Tactical Utility Belt & Buckle at waist
    const belt = new THREE.Mesh(new THREE.BoxGeometry(0.47, 0.09, 0.28), gearDark);
    belt.position.y = 0.86;
    const buckle = new THREE.Mesh(new THREE.BoxGeometry(0.095, 0.072, 0.045), metalMat);
    buckle.position.set(0, 0.86, 0.15);
    const hipPouch = new THREE.Mesh(new THREE.BoxGeometry(0.085, 0.13, 0.125), this.mats.pack);
    hipPouch.position.set(0.255, 0.85, -0.02);
    body.add(belt, buckle, hipPouch);

    // Torso, Spec-Ops Plate Carrier, 3D Ammo Pouches, Shoulder Radio & Assault Pack
    const torso = new THREE.Group();
    torso.position.y = 0.86;
    torso.rotation.y = -0.18; // heroic bladed tactical stance
    const chest = new THREE.Mesh(new THREE.BoxGeometry(0.47, 0.58, 0.25), this.mats.jacket);
    chest.position.y = 0.29;
    const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.13, 0.105, 8), gearDark);
    collar.position.y = 0.59;
    const vest = new THREE.Mesh(new THREE.BoxGeometry(0.50, 0.42, 0.29), this.mats.vest);
    vest.position.y = 0.31;
    const plateFront = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.31, 0.048), this.mats.vest);
    plateFront.position.set(0, 0.33, 0.155);
    const strapL = new THREE.Mesh(new THREE.BoxGeometry(0.088, 0.19, 0.28), gearDark);
    strapL.position.set(0.15, 0.50, 0);
    const strapR = strapL.clone(); strapR.position.x = -0.15;
    torso.add(chest, collar, vest, plateFront, strapL, strapR);

    for (const mx of [-0.11, 0, 0.11]) {
      const pouch = new THREE.Mesh(new THREE.BoxGeometry(0.088, 0.145, 0.068), gearDark);
      pouch.position.set(mx, 0.23, 0.18);
      torso.add(pouch);
    }

    const radio = new THREE.Mesh(new THREE.BoxGeometry(0.078, 0.135, 0.058), gearDark);
    radio.position.set(0.185, 0.46, 0.16);
    const antenna = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.008, 0.30, 5), metalMat);
    antenna.position.set(0.195, 0.66, 0.16);
    const pack = new THREE.Mesh(new THREE.BoxGeometry(0.35, 0.45, 0.18), this.mats.pack);
    pack.position.set(0, 0.31, -0.21);
    const packRoll = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 0.36, 8), gearDark);
    packRoll.rotation.z = Math.PI / 2;
    packRoll.position.set(0, 0.55, -0.21);
    const packPouch = new THREE.Mesh(new THREE.BoxGeometry(0.25, 0.19, 0.06), this.mats.vest);
    packPouch.position.set(0, 0.23, -0.31);
    torso.add(radio, antenna, pack, packRoll, packPouch);
    body.add(torso);

    // Spec-Ops Head facing +Z: FAST Combat Helmet + NVG Mount + Reflective Tactical Visor + Face Mask + Headset
    const head = new THREE.Group();
    head.position.y = 0.62;
    const skull = new THREE.Mesh(new THREE.BoxGeometry(0.265, 0.275, 0.265), this.mats.skin);
    skull.position.y = 0.135;
    const gaiter = new THREE.Mesh(new THREE.BoxGeometry(0.278, 0.12, 0.278), gearDark);
    gaiter.position.set(0, 0.065, 0.005);
    const helmetDome = new THREE.Mesh(new THREE.BoxGeometry(0.305, 0.16, 0.315), this.mats.vest);
    helmetDome.position.set(0, 0.245, -0.005);
    const helmetCrown = new THREE.Mesh(new THREE.BoxGeometry(0.265, 0.052, 0.275), this.mats.vest);
    helmetCrown.position.set(0, 0.325, -0.005);
    const helmetRim = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.036, 0.33), gearDark);
    helmetRim.position.set(0, 0.182, -0.005);
    const nvgMount = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.068, 0.06), metalMat);
    nvgMount.position.set(0, 0.25, 0.175);
    const visorFrame = new THREE.Mesh(new THREE.BoxGeometry(0.265, 0.075, 0.052), gearDark);
    visorFrame.position.set(0, 0.16, 0.132);
    const visorLens = new THREE.Mesh(new THREE.BoxGeometry(0.228, 0.054, 0.028), visorGlass);
    visorLens.position.set(0, 0.16, 0.152);
    const earCupL = new THREE.Mesh(new THREE.BoxGeometry(0.048, 0.10, 0.09), gearDark);
    earCupL.position.set(0.162, 0.145, -0.01);
    const earCupR = earCupL.clone(); earCupR.position.x = -0.162;
    const backHair = new THREE.Mesh(new THREE.BoxGeometry(0.27, 0.085, 0.055), this.mats.hair);
    backHair.position.set(0, 0.135, -0.122);
    const eyeL = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.028, 0.02), this.mats.eye);
    eyeL.position.set(-0.06, 0.155, 0.135);
    const eyeR = eyeL.clone(); eyeR.position.x = 0.06;
    head.add(skull, gaiter, helmetDome, helmetCrown, helmetRim, nvgMount, visorFrame, visorLens, earCupL, earCupR, backHair, eyeL, eyeR);
    torso.add(head);

    // Articulated IK Arms with Armored Pauldrons, Elbow Pads & Sculpted Fingered Tactical Hands!
    const mkArm = (side) => {
      const shoulder = new THREE.Group();
      shoulder.position.set(side * 0.31, 0.51, 0);
      const pauldron = new THREE.Mesh(new THREE.BoxGeometry(0.172, 0.135, 0.185), this.mats.vest);
      pauldron.position.set(side * 0.01, -0.04, 0);
      const upper = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.28, 0.14), this.mats.jacket);
      upper.position.y = -0.14;
      shoulder.add(pauldron, upper);

      const forearm = new THREE.Group();
      forearm.position.y = -0.26;
      const elbow = new THREE.Mesh(new THREE.BoxGeometry(0.136, 0.075, 0.142), gearDark);
      elbow.position.set(0, -0.02, -0.01);
      const lower = new THREE.Mesh(new THREE.BoxGeometry(0.122, 0.24, 0.122), this.mats.jacket);
      lower.position.y = -0.12;
      const hand = buildTacticalHand(this.mats.skin, gearDark, metalMat, side > 0 ? 1 : -1);
      forearm.add(elbow, lower, hand);
      shoulder.add(forearm);
      torso.add(shoulder);
      return { shoulder, forearm, hand };
    };
    const leftArm = mkArm(1);   // Support hand (+X) wrapping fingertips around M4 handguard
    const rightArm = mkArm(-1); // Firing hand (-X) wrapping fingertips around M4 pistol grip

    // Dynamic Hero Weapon Mount (supports ALL real 3D/GLB in-game weapons selectable inside 🧰 Vault!)
    const riflePivot = new THREE.Group();
    riflePivot.position.set(-0.04, 0.26, 0.30);
    torso.add(riflePivot);

    this.scene.add(root);
    this.charRoot = root;
    this.charTorso = torso;
    this.charHead = head;
    this.armL = leftArm.shoulder;
    this.forearmL = leftArm.forearm;
    this.handL = leftArm.hand;
    this.armR = rightArm.shoulder;
    this.forearmR = rightArm.forearm;
    this.handR = rightArm.hand;
    this.riflePivot = riflePivot;
    this.heroWeaponMesh = null;
    this.gripSocketR = new THREE.Object3D();
    this.palmRefR = new THREE.Object3D();
    this.gripSocketL = new THREE.Object3D();
    this.palmRefL = new THREE.Object3D();
    this.magSocket = new THREE.Object3D();
    this.applyWeapon(this.currentWeaponId || 'm4');
  }

  // Equip any real 3D/GLB in-game weapon on the Lobby Hero with realistic weapon-specific holds & 2-bone Arm IK!
  applyWeapon(weaponId = 'm4') {
    if (this._disposed || !this.riflePivot) return;
    const wid = LOBBY_WEAPONS.includes(weaponId) ? weaponId : 'm4';
    this.currentWeaponId = wid;
    this._heroWeaponGlb = isWeaponGLBLoaded(wid);

    while (this.riflePivot.children.length > 0) {
      this.riflePivot.remove(this.riflePivot.children[0]);
    }
    this.heroWeaponMesh = null;

    if (wid === 'hands') {
      this._heroWeaponMode = 'hands';
      this._applyPose(0);
      return;
    }

    const isSniper = wid === 'sniper';
    const isTwoHand = ['m4', 'rifle', 'shotgun', 'm60'].includes(wid);
    const isPistol = wid === 'pistol' || wid === 'flare_gun';
    const isBow = wid === 'bow';
    this._heroWeaponMode = isSniper ? 'sniper' : isTwoHand ? 'two_hand' : isPistol ? 'pistol' : isBow ? 'bow' : 'melee';

    const mesh = buildWeaponMesh(wid, false);
    if (isSniper) {
      // SIGNATURE 1-HANDED SNIPER RIGHT-SHOULDER CARRY (0.00mm helmet/head/chest collision!):
      // Rests cleanly on top of right shoulder with barrel sweeping UP & LEFT (+X, -Z) clear behind helmet!
      mesh.rotation.order = 'YXZ';
      mesh.rotation.set(0.20, -1.24, -0.04);
      mesh.scale.setScalar(0.94);
      this.gripSocketR.position.set(0.0, -0.06, 0.26);
      this.palmRefR.position.set(0.14, 0.08, 0.06);
      this.gripSocketL.position.set(0.0, 0.0, -0.20);
      this.palmRefL.position.set(0.18, 0.18, -0.20);
      this.magSocket.position.set(0.0, -0.12, -0.04);
    } else if (isTwoHand) {
      // QUADRANT-III FORWARD RIFLE HOLD (M4, AKM, PKM, Shotgun):
      // Muzzle (-Z) points cleanly FORWARD-LEFT (+X, +Z) while buttstock (+Z) tucks neatly into right shoulder/chest!
      mesh.rotation.order = 'YXZ';
      if (wid === 'm60') {
        mesh.rotation.set(-0.06, -1.92, 0.08);
        mesh.scale.setScalar(0.92);
        this.gripSocketR.position.set(0.0, -0.055, 0.08);
        this.palmRefR.position.set(-0.14, -0.055, -0.14);
        this.gripSocketL.position.set(0.0, 0.015, -0.24);
        this.palmRefL.position.set(0.18, 0.22, -0.24);
      } else {
        mesh.rotation.set(-0.08, -1.94, 0.10);
        mesh.scale.setScalar(1.02);
        if (wid === 'rifle') {
          this.gripSocketR.position.set(0.0, -0.075, 0.06);
          this.gripSocketL.position.set(0.0, 0.005, -0.26);
        } else if (wid === 'shotgun') {
          this.gripSocketR.position.set(0.0, -0.055, 0.08);
          this.gripSocketL.position.set(0.0, 0.010, -0.25);
        } else {
          this.gripSocketR.position.set(0.0, -0.065, 0.05);
          this.gripSocketL.position.set(0.0, 0.015, -0.26);
        }
        this.palmRefR.position.set(-0.14, -0.065, -0.16);
        this.palmRefL.position.set(0.18, 0.22, -0.26);
      }
      this.magSocket.position.set(0.0, -0.15, -0.095);
    } else if (isPistol) {
      // 1-HANDED TACTICAL RAISED PISTOL HOLD (chest / head-line level, barrel angled cleanly up & forward!)
      mesh.rotation.order = 'YXZ';
      mesh.rotation.set(0.68, Math.PI - 0.16, -0.08);
      mesh.scale.setScalar(1.18);
      this.gripSocketR.position.set(0.0, -0.065, 0.045);
      this.palmRefR.position.set(-0.16, -0.065, 0.18);
      this.gripSocketL.position.set(0.0, -0.065, 0.045);
      this.palmRefL.position.set(0.16, -0.065, 0.18);
      this.magSocket.position.set(0.0, -0.14, 0.045);
    } else if (isBow) {
      // NATURAL ARCHER READY BOW HOLD (zero chest/shoulder clipping!):
      // Left hand extends cleanly forward-left holding bow riser (0, 0.12, 0), right hand draws bowstring (0.03, 0.13, 0.16)!
      mesh.rotation.order = 'YXZ';
      mesh.rotation.set(0.04, Math.PI + 0.62, -0.14);
      mesh.scale.setScalar(0.92);
      this.gripSocketL.position.set(0.0, 0.12, 0.0);
      this.palmRefL.position.set(0.18, 0.12, 0.06);
      this.gripSocketR.position.set(0.03, 0.13, 0.16);
      this.palmRefR.position.set(-0.14, 0.13, 0.04);
      this.magSocket.position.set(0.0, 0.12, 0.0);
    } else {
      // MELEE WEAPONS (axe, machete, bat, hammer, spear):
      // Hero faces +Z while weapon cutting blade is at local -Z -> rotate Y by Math.PI so the sharp
      // cutting edge faces STRICTLY FORWARD (+Z away from the Hero — NEVER toward his face/chest!)
      // Negative rotX (-0.22) leans the upper blade/head FORWARD away from the Hero's face!
      mesh.rotation.order = 'YXZ';
      mesh.rotation.set(-0.22, Math.PI + 0.12, -0.08);
      mesh.scale.setScalar(wid === 'spear' ? 0.86 : 1.06);
      this.gripSocketR.position.set(0.0, -0.06, 0.0);
      this.palmRefR.position.set(-0.18, -0.06, 0.16);
      this.gripSocketL.position.set(0.0, 0.16, 0.0);
      this.palmRefL.position.set(0.18, 0.16, 0.16);
      this.magSocket.position.set(0.0, 0.06, 0.0);
    }
    mesh.add(this.gripSocketR, this.palmRefR, this.gripSocketL, this.palmRefL, this.magSocket);
    mesh.traverse((n) => { if (n.isMesh) { n.castShadow = true; n.receiveShadow = true; } });
    this.riflePivot.add(mesh);
    this.heroWeaponMesh = mesh;
    this.idleT = 0;
    this.inspectT = 0;
    this._applyPose(0);
  }

  _applyPose(dt) {
    const mode = this._heroWeaponMode || 'two_hand';
    let rPX = -0.02, rPY = 0.30, rPZ = 0.32;
    if (mode === 'sniper') { rPX = -0.26; rPY = 0.66; rPZ = -0.21; }
    else if (mode === 'two_hand' && this.currentWeaponId === 'm60') { rPX = 0.00; rPY = 0.28; rPZ = 0.35; }
    else if (mode === 'pistol') { rPX = -0.32; rPY = 0.56; rPZ = 0.24; }
    else if (mode === 'melee') { rPX = -0.31; rPY = 0.26; rPZ = 0.32; }
    else if (mode === 'bow') { rPX = 0.12; rPY = 0.29; rPZ = 0.38; }

    let rRX = 0, rRY = 0, rRZ = 0;
    let headRX = 0.02, headRY = 0.16 + Math.sin(this.t * 0.7) * 0.10;
    let torsoRY = mode === 'sniper' ? -0.10 : mode === 'pistol' ? -0.14 : -0.18;
    let magTapBlend = 0;

    // 10-Second Weapon-Specific Idle Inspection Animations in the Lobby!
    if (this.inspectT > 0) {
      const u = Math.min(1, this.inspectT / this.inspectDur);
      const env = Math.sin(u * Math.PI);
      if (mode === 'sniper') {
        // Sniper shoulder check: lifts barrel slightly off shoulder, tilts optic into view, glances left, then rests back!
        const tilt = Math.sin(u * Math.PI * 2);
        rPY += 0.07 * env;
        rPZ += 0.06 * env;
        rRX += -0.16 * env + tilt * 0.14 * env;
        rRY += 0.22 * env;
        rRZ += 0.14 * env;
        headRX = -0.08 * env;
        headRY = -0.24 * env + tilt * 0.14 * env;
      } else if (mode === 'pistol') {
        // 1-Handed Pistol Inspect: brings gun slightly forward to inspect slide/barrel side-to-side, then re-cocks!
        const flip = Math.sin(u * Math.PI * 2);
        rPX += 0.08 * env;
        rPY += 0.04 * env;
        rPZ += 0.12 * env;
        rRX += -0.32 * env;
        rRY += 0.35 * env + flip * 0.28 * env;
        rRZ += flip * 0.48 * env;
        headRX = 0.14 * env;
        headRY = -0.14 * env + flip * 0.12 * env;
      } else if (mode === 'melee') {
        // Melee Blade Inspect: raises axe/machete forward (sharp edge still facing strictly forward!) & tilts left/right!
        const sway = Math.sin(u * Math.PI * 2);
        rPX += 0.09 * env;
        rPY += 0.16 * env;
        rPZ += 0.08 * env;
        rRX += -0.18 * env + sway * 0.14 * env;
        rRY += sway * 0.26 * env;
        rRZ += sway * 0.22 * env;
        headRX = 0.14 * env;
        headRY = -0.12 * env + sway * 0.14 * env;
      } else if (mode !== 'hands') {
        if (this.inspectStyle === 0) {
          const tilt = Math.sin(u * Math.PI * 2);
          rPY += 0.12 * env;
          rPZ += 0.07 * env;
          rRX += 0.24 * env + tilt * 0.32 * env;
          rRY += 0.36 * env;
          rRZ += -0.22 * tilt * env;
          headRX = 0.22 * env;
          headRY = 0.06 + tilt * 0.18 * env;
        } else if (this.inspectStyle === 1 && mode === 'two_hand') {
          const tap = Math.pow(Math.max(0, Math.sin(u * Math.PI * 3)), 4);
          magTapBlend = Math.sin(Math.min(1, Math.max(0, (u - 0.15) / 0.70)) * Math.PI);
          rPX += 0.04 * env;
          rPY += 0.14 * env - tap * 0.03;
          rPZ += 0.06 * env;
          rRX += 0.36 * env - tap * 0.12;
          rRY += 0.22 * env;
          rRZ += 0.32 * env;
          headRX = 0.26 * env;
          headRY = 0.02 * env;
        } else {
          const sweep = Math.sin(u * Math.PI * 2);
          rPY += 0.13 * env;
          rPZ += 0.05 * env;
          rRX += -0.18 * env;
          rRY += 0.48 * env + sweep * 0.22 * env;
          rRZ += -0.22 * env;
          torsoRY = -0.18 - 0.10 * env;
          headRX = 0.10 * env;
          headRY = 0.26 + sweep * 0.16 * env;
        }
      }
    }

    const k = dt > 0 ? Math.min(1, dt * 10) : 1;
    const mix = (a, b) => a + (b - a) * k;

    this.riflePivot.position.x = mix(this.riflePivot.position.x, rPX);
    this.riflePivot.position.y = mix(this.riflePivot.position.y, rPY);
    this.riflePivot.position.z = mix(this.riflePivot.position.z, rPZ);
    this.riflePivot.rotation.x = mix(this.riflePivot.rotation.x, rRX);
    this.riflePivot.rotation.y = mix(this.riflePivot.rotation.y, rRY);
    this.riflePivot.rotation.z = mix(this.riflePivot.rotation.z, rRZ);

    this.charTorso.rotation.y = mix(this.charTorso.rotation.y, torsoRY);
    this.charHead.rotation.x = mix(this.charHead.rotation.x, headRX);
    this.charHead.rotation.y = mix(this.charHead.rotation.y, headRY);

    if (mode === 'hands') {
      // Heroic unarmed fighter guard pose (+ 10-second knuckle-check weave!)
      const u = this.inspectT > 0 ? Math.min(1, this.inspectT / this.inspectDur) : 0;
      const weave = this.inspectT > 0 ? Math.sin(u * Math.PI * 2) * Math.sin(u * Math.PI) * 0.28 : 0;
      this.armR.rotation.set(-0.36 - Math.abs(weave) * 0.4, 0.15 + weave, -0.12);
      this.forearmR.rotation.set(-0.78 - Math.abs(weave) * 0.35, 0, 0);
      this.armL.rotation.set(-0.42 - Math.abs(weave) * 0.4, -0.18 + weave, 0.12);
      this.forearmL.rotation.set(-0.84 - Math.abs(weave) * 0.35, 0, 0);
      return;
    }

    // Solve EXACT 2-Bone Arm IK in Torso Space so sculpted fingered hands lock cleanly onto the equipped weapon!
    this.charRoot.updateMatrixWorld(true);
    const toTorso = (obj, out) => {
      obj.getWorldPosition(out);
      this.charTorso.worldToLocal(out);
      return out;
    };

    toTorso(this.gripSocketR, this._ikTargetR);
    toTorso(this.palmRefR, this._ikPalmR).sub(this._ikTargetR).normalize();
    solveArmIK(this.armR, this.forearmR, this._ikTargetR, this._poleR, this._ikPalmR, 0.26, 0.265);

    if (mode === 'melee' || mode === 'pistol' || mode === 'sniper') {
      // Natural relaxed left arm for 1-handed Pistol, 1-handed Shoulder Sniper, and 1-handed Melee weapons!
      const idleSwing = Math.sin(this.t * 1.4) * 0.03;
      const lArmRX = mode === 'sniper' ? (-0.08 + idleSwing) : mode === 'pistol' ? (-0.14 + idleSwing) : (-0.22 + idleSwing);
      const lForeRX = mode === 'sniper' ? -0.26 : mode === 'pistol' ? -0.34 : -0.46;
      this.armL.rotation.set(lArmRX, -0.10, 0.12);
      this.forearmL.rotation.set(lForeRX, 0, 0);
    } else {
      toTorso(this.gripSocketL, this._ikTargetL);
      if (magTapBlend > 0.01) {
        toTorso(this.magSocket, this._ikMagPos);
        this._ikTargetL.lerp(this._ikMagPos, magTapBlend);
      }
      toTorso(this.palmRefL, this._ikPalmL).sub(this._ikTargetL).normalize();
      solveArmIK(this.armL, this.forearmL, this._ikTargetL, this._poleL, this._ikPalmL, 0.26, 0.265);
    }
  }

  applyOutfit(outfitId) {
    const o = getOutfit(outfitId);
    if (!this.mats) return;
    this.mats.jacket.color.setHex(o.jacket);
    this.mats.vest.color.setHex(o.vest);
    this.mats.pants.color.setHex(o.pants);
    this.mats.boots.color.setHex(o.boots);
    this.mats.pack.color.setHex(o.pack);
    this.mats.hair.color.setHex(o.hair);
    this.mats.skin.color.setHex(o.skin);
  }

  rotateBy(deltaRad) {
    this.targetYaw += deltaRad;
    if (Math.abs(deltaRad) > 0.005) {
      this.idleT = 0;
      this.inspectT = 0;
    }
  }

  resize(w, h) {
    this.camera.aspect = (w || 840) / (h || 390);
    this.camera.updateProjectionMatrix();
    if (this._camMode === 'vault') this.setCameraMode('vault');
  }

  render(dt) {
    if (!this.active || this._disposed || !this.G.renderer) return;
    this.t += dt;

    // Smooth camera glide between Panoramic 6-Player Lobby and Hero 🧰 Vault Close-Up!
    const camRate = Math.min(1, dt * 7.5);
    this._camPosCur.lerp(this._camPosTarget, camRate);
    this._camLookCur.lerp(this._camLookTarget, camRate);
    this.camera.position.copy(this._camPosCur);
    this.camera.lookAt(this._camLookCur);

    // Auto-upgrade Lobby Hero weapon & Rear Wall Weapon Rack as soon as real GLB weapon files finish preloading!
    if (this.currentWeaponId && !this._heroWeaponGlb && isWeaponGLBLoaded(this.currentWeaponId)) {
      this.applyWeapon(this.currentWeaponId);
    }
    const rackSigNow = ['m4', 'sniper', 'shotgun', 'rifle', 'pistol', 'machete'].map(k => isWeaponGLBLoaded(k) ? '1' : '0').join('');
    if (rackSigNow !== this._rackGlbSig) {
      this._buildWallWeaponRack();
    }

    this.charYaw += (this.targetYaw - this.charYaw) * Math.min(1, dt * 10);
    this.charRoot.rotation.y = this.charYaw;

    // 10-second Warzone Idle Weapon Inspection timer in Lobby
    if (this.inspectT > 0) {
      this.inspectT += dt;
      if (this.inspectT >= this.inspectDur) {
        this.inspectT = 0;
        this.idleT = 0;
      }
    } else {
      this.idleT += dt;
      if (this.idleT >= 10.0) {
        this.idleT = 0;
        this.inspectT = 0.001;
        this.inspectStyle = (this.inspectStyle + 1) % 3;
      }
    }

    // Gentle heroic breathing + smooth Warzone inspect pose
    this.charTorso.position.y = 0.86 + Math.sin(this.t * 2.1) * 0.011;
    this._applyPose(dt);

    // Repeating Back-Window Zombies (running past & waving/banging at the glass behind the player!)
    this._updateWindowZombies(dt);

    // Campfire flicker & embers
    this.fireLight.intensity = 3.6 + Math.sin(this.t * 14) * 0.55 + Math.cos(this.t * 23) * 0.3;
    this.flame.scale.set(1 + Math.sin(this.t * 11) * 0.12, 1 + Math.cos(this.t * 15) * 0.18, 1);
    for (const em of this.embers) {
      if (!em.visible) continue;
      em.position.y += em.userData.vy * dt;
      em.position.x += Math.sin(this.t * 1.8 + em.userData.ph) * 0.18 * dt;
      if (em.position.y > 2.7) {
        em.position.y = 0.15;
        em.position.x = 3.75 + (Math.random() - 0.5) * 0.7;
        em.position.z = 0.55 + (Math.random() - 0.5) * 0.7;
      }
    }
    if (this.sparkles && this.sparkles.length) {
      for (let i = 0; i < this.sparkles.length; i++) {
        const sp = this.sparkles[i];
        if (!sp.visible) continue;
        sp.position.y -= sp.userData.vy * dt;
        sp.position.x += Math.sin(this.t * 0.9 + sp.userData.ph) * 0.12 * dt;
        if (sp.position.y < 0.1) {
          sp.position.y = 4.6;
          sp.position.x = (Math.random() - 0.5) * 11.5;
        }
      }
    }
    if (this.godRays && this.godRays.visible) {
      this.godRays.rotation.y = Math.sin(this.t * 0.25) * 0.06;
    }

    // Twinkling multi-color Christmas tree bulbs, golden star spin & festive glow
    if (this.treeBulbs && this.treeBulbs.length) {
      for (let i = 0; i < this.treeBulbs.length; i++) {
        const b = this.treeBulbs[i];
        const pulse = 0.72 + 0.52 * (0.5 + 0.5 * Math.sin(this.t * b.userData.speed + b.userData.phase));
        b.scale.setScalar(pulse);
      }
    }
    if (this.treeStar) {
      this.treeStar.rotation.y = this.t * 1.1;
      const stS = 0.94 + 0.12 * Math.sin(this.t * 4.2);
      this.treeStar.scale.setScalar(stS);
    }
    if (this.treeLight) {
      this.treeLight.intensity = (this.lobbyHdr ? 4.2 : 3.4) + Math.sin(this.t * 3.1) * 0.48;
    }
    this._countdownTick += dt;
    if (this._countdownTick >= 30) {
      this._countdownTick = 0;
      this._refresh2027Countdown(false);
    }

    this.G.renderer.render(this.scene, this.camera);
  }

  // Display up to 5 joined friends standing on SQUAD_SLOTS_6 slots 1..5 wearing the EXACT SAME Spec-Ops Tactical Operator rig as the Hero!
  syncSquadMembers(remotes = []) {
    if (this._disposed || !this.scene) return;
    if (!this.squadMeshes) this.squadMeshes = [];
    for (const m of this.squadMeshes) this.scene.remove(m);
    this.squadMeshes = [];

    const list = Array.isArray(remotes) ? remotes.slice(0, 5) : [];
    for (let i = 0; i < list.length; i++) {
      const sl = SQUAD_SLOTS_6[i + 1];
      if (!sl) break;
      const op = buildSpecOpsOperatorRig(list[i].outfit || 'ranger', false);
      op.root.position.set(sl.x, 0.20, sl.z);
      op.root.rotation.y = sl.yaw;
      // Add crisp floating nametag above each joined friend in Lobby so teammates are instantly recognizable!
      try {
        if (typeof document !== 'undefined' && document.createElement) {
          const c = document.createElement('canvas');
          c.width = 256; c.height = 64;
          const ctx = c.getContext('2d');
          ctx.fillStyle = 'rgba(10, 15, 22, 0.80)';
          ctx.strokeStyle = 'rgba(74, 222, 128, 0.85)';
          ctx.lineWidth = 3;
          ctx.fillRect(10, 10, 236, 44);
          ctx.strokeRect(10, 10, 236, 44);
          ctx.fillStyle = '#ffffff';
          ctx.font = 'bold 24px sans-serif';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          const lbl = `${list[i].avatar || '🪖'} ${String(list[i].name || 'صديق').slice(0, 14)}`;
          ctx.fillText(lbl, 128, 32);
          const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(c), transparent: true, depthTest: false }));
          sp.scale.set(1.35, 0.34, 1);
          sp.position.set(0, 2.08, 0);
          op.root.add(sp);
        }
      } catch {}
      this.scene.add(op.root);
      this.squadMeshes.push(op.root);
    }
  }

  // Free Lobby 3D scene GPU geometries, textures & materials when entering the open world (RAM Pressure Relief)
  dispose() {
    if (this._disposed) return;
    this._disposed = true;
    this.active = false;
    const geos = new Set();
    const mats = new Set();
    if (this.scene) {
      this.scene.traverse((n) => {
        if (n.geometry) geos.add(n.geometry);
        if (n.material) {
          if (Array.isArray(n.material)) n.material.forEach(m => m && mats.add(m));
          else mats.add(n.material);
        }
      });
      this.scene.clear();
    }
    for (const g of geos) { try { g.dispose(); } catch {} }
    for (const m of mats) { try { m.dispose(); } catch {} }
    if (this._countdownTex) { try { this._countdownTex.dispose(); } catch {} this._countdownTex = null; }
    this.embers = [];
    this.sparkles = [];
    this.treeBulbs = [];
    this.squadMeshes = [];
    this.mats = null;
  }
}

// Reusable Full High-Detail Spec-Ops Tactical Operator Rig (used for BOTH 3D Lobby Squadmates AND 3D World Remote Players!)
// Matches the main player's exact helmet, visor, face mask, armored vest, mag pouches, radio, assault pack, utility belt, knee pads & gloves!
export function buildSpecOpsOperatorRig(outfitId = 'ranger', worldNegZ = false) {
  const o = getOutfit(outfitId || 'ranger');
  const mats = {
    skin:   new THREE.MeshStandardMaterial({ color: o.skin, roughness: 0.72 }),
    jacket: new THREE.MeshStandardMaterial({ color: o.jacket, roughness: 0.82 }),
    vest:   new THREE.MeshStandardMaterial({ color: o.vest, roughness: 0.76, metalness: 0.08 }),
    pants:  new THREE.MeshStandardMaterial({ color: o.pants, roughness: 0.86 }),
    boots:  new THREE.MeshStandardMaterial({ color: o.boots, roughness: 0.88 }),
    pack:   new THREE.MeshStandardMaterial({ color: o.pack, roughness: 0.84 }),
    hair:   new THREE.MeshStandardMaterial({ color: o.hair, roughness: 0.88 }),
    eye:    new THREE.MeshBasicMaterial({ color: 0x16191d }),
  };
  const gearDark = new THREE.MeshStandardMaterial({ color: 0x1a1e24, roughness: 0.65, metalness: 0.28 });
  const metalMat = new THREE.MeshStandardMaterial({ color: 0x6c7782, roughness: 0.36, metalness: 0.72 });
  const visorGlass = new THREE.MeshStandardMaterial({ color: 0x142b3c, roughness: 0.14, metalness: 0.85 });

  const f = worldNegZ ? -1 : 1; // +1 = facing +Z (Lobby camera), -1 = facing -Z (World player forward!)
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);

  // Articulated Combat Legs with Cargo Pockets, Leg Straps, Knee Pads & Combat Boots
  const mkLeg = (side) => {
    const hip = new THREE.Group();
    hip.position.set(side * 0.135, 0.86, 0);
    const thigh = new THREE.Mesh(new THREE.BoxGeometry(0.172, 0.44, 0.182), mats.pants);
    thigh.position.y = -0.22; thigh.castShadow = true;
    const cargo = new THREE.Mesh(new THREE.BoxGeometry(0.048, 0.17, 0.135), side < 0 ? gearDark : mats.vest);
    cargo.position.set(side * 0.095, -0.19, 0);
    const legStrap = new THREE.Mesh(new THREE.BoxGeometry(0.186, 0.042, 0.194), gearDark);
    legStrap.position.y = -0.19;
    hip.add(thigh, cargo, legStrap);

    const shin = new THREE.Group();
    shin.position.y = -0.43;
    const kneePad = new THREE.Mesh(new THREE.BoxGeometry(0.148, 0.105, 0.065), gearDark);
    kneePad.position.set(0, -0.02, f * 0.08);
    const calf = new THREE.Mesh(new THREE.BoxGeometry(0.154, 0.37, 0.164), mats.pants);
    calf.position.y = -0.185; calf.castShadow = true;
    const bootShaft = new THREE.Mesh(new THREE.BoxGeometry(0.168, 0.135, 0.185), mats.boots);
    bootShaft.position.set(0, -0.32, f * 0.01);
    const boot = new THREE.Mesh(new THREE.BoxGeometry(0.176, 0.115, 0.265), mats.boots);
    boot.position.set(0, -0.39, f * 0.05);
    shin.add(kneePad, calf, bootShaft, boot);
    hip.add(shin);
    body.add(hip);
    return { hip, shin };
  };
  const legL = mkLeg(worldNegZ ? -1 : 1);
  const legR = mkLeg(worldNegZ ? 1 : -1);
  if (!worldNegZ) {
    legL.hip.position.z = 0.04; legL.hip.rotation.set(-0.14, 0.12, 0.05); legL.shin.rotation.x = 0.16;
    legR.hip.position.z = -0.04; legR.hip.rotation.set(0.12, -0.12, -0.04); legR.shin.rotation.x = 0.08;
  }

  // Tactical Utility Belt, Metallic Buckle & Hip Pouch
  const belt = new THREE.Mesh(new THREE.BoxGeometry(0.47, 0.09, 0.28), gearDark);
  belt.position.y = 0.86;
  const buckle = new THREE.Mesh(new THREE.BoxGeometry(0.095, 0.072, 0.045), metalMat);
  buckle.position.set(0, 0.86, f * 0.15);
  const hipPouch = new THREE.Mesh(new THREE.BoxGeometry(0.085, 0.13, 0.125), mats.pack);
  hipPouch.position.set(f * 0.255, 0.85, -f * 0.02);
  body.add(belt, buckle, hipPouch);

  // Armored Torso, Plate Carrier, 3 Mag Pouches, Shoulder Radio & Assault Pack
  const torso = new THREE.Group();
  torso.position.y = 0.86;
  if (!worldNegZ) torso.rotation.y = -0.14;
  const chest = new THREE.Mesh(new THREE.BoxGeometry(0.47, 0.58, 0.25), mats.jacket);
  chest.position.y = 0.29; chest.castShadow = true;
  const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.13, 0.105, 8), gearDark);
  collar.position.y = 0.59;
  const vest = new THREE.Mesh(new THREE.BoxGeometry(0.50, 0.42, 0.29), mats.vest);
  vest.position.y = 0.31; vest.castShadow = true;
  const plateFront = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.31, 0.048), mats.vest);
  plateFront.position.set(0, 0.33, f * 0.155);
  const strapL = new THREE.Mesh(new THREE.BoxGeometry(0.088, 0.19, 0.28), gearDark);
  strapL.position.set(0.15, 0.50, 0);
  const strapR = strapL.clone(); strapR.position.x = -0.15;
  torso.add(chest, collar, vest, plateFront, strapL, strapR);

  for (const mx of [-0.11, 0, 0.11]) {
    const pouch = new THREE.Mesh(new THREE.BoxGeometry(0.088, 0.145, 0.068), gearDark);
    pouch.position.set(mx, 0.23, f * 0.18);
    torso.add(pouch);
  }
  const radio = new THREE.Mesh(new THREE.BoxGeometry(0.078, 0.135, 0.058), gearDark);
  radio.position.set(f * 0.185, 0.46, f * 0.16);
  const antenna = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.008, 0.30, 5), metalMat);
  antenna.position.set(f * 0.195, 0.66, f * 0.16);
  const pack = new THREE.Mesh(new THREE.BoxGeometry(0.35, 0.45, 0.18), mats.pack);
  pack.position.set(0, 0.31, -f * 0.21); pack.castShadow = true;
  const packRoll = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 0.36, 8), gearDark);
  packRoll.rotation.z = Math.PI / 2;
  packRoll.position.set(0, 0.55, -f * 0.21);
  const packPouch = new THREE.Mesh(new THREE.BoxGeometry(0.25, 0.19, 0.06), mats.vest);
  packPouch.position.set(0, 0.23, -f * 0.31);
  torso.add(radio, antenna, pack, packRoll, packPouch);
  body.add(torso);

  // Spec-Ops Head: FAST Helmet + NVG Mount + Reflective Visor + Face Gaiter + Tactical Ear Cups
  const head = new THREE.Group();
  head.position.y = 0.62;
  const skull = new THREE.Mesh(new THREE.BoxGeometry(0.265, 0.275, 0.265), mats.skin);
  skull.position.y = 0.135; skull.castShadow = true;
  const gaiter = new THREE.Mesh(new THREE.BoxGeometry(0.278, 0.12, 0.278), gearDark);
  gaiter.position.set(0, 0.065, f * 0.005);
  const helmetDome = new THREE.Mesh(new THREE.BoxGeometry(0.305, 0.16, 0.315), mats.vest);
  helmetDome.position.set(0, 0.245, -f * 0.005);
  const helmetCrown = new THREE.Mesh(new THREE.BoxGeometry(0.265, 0.052, 0.275), mats.vest);
  helmetCrown.position.set(0, 0.325, -f * 0.005);
  const helmetRim = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.036, 0.33), gearDark);
  helmetRim.position.set(0, 0.182, -f * 0.005);
  const nvgMount = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.068, 0.06), metalMat);
  nvgMount.position.set(0, 0.25, f * 0.175);
  const visorFrame = new THREE.Mesh(new THREE.BoxGeometry(0.265, 0.075, 0.052), gearDark);
  visorFrame.position.set(0, 0.16, f * 0.132);
  const visorLens = new THREE.Mesh(new THREE.BoxGeometry(0.228, 0.054, 0.028), visorGlass);
  visorLens.position.set(0, 0.16, f * 0.152);
  const earCupL = new THREE.Mesh(new THREE.BoxGeometry(0.048, 0.10, 0.09), gearDark);
  earCupL.position.set(0.162, 0.145, -f * 0.01);
  const earCupR = earCupL.clone(); earCupR.position.x = -0.162;
  const backHair = new THREE.Mesh(new THREE.BoxGeometry(0.27, 0.085, 0.055), mats.hair);
  backHair.position.set(0, 0.135, -f * 0.122);
  const eyeL = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.028, 0.02), mats.eye);
  eyeL.position.set(-0.06, 0.155, f * 0.135);
  const eyeR = eyeL.clone(); eyeR.position.x = 0.06;
  head.add(skull, gaiter, helmetDome, helmetCrown, helmetRim, nvgMount, visorFrame, visorLens, earCupL, earCupR, backHair, eyeL, eyeR);
  torso.add(head);

  // Articulated Arms with Pauldrons, Elbow Pads & Fingered Tactical Gloves
  const mkArm = (side) => {
    const shoulder = new THREE.Group();
    shoulder.position.set(side * 0.31, 0.51, 0);
    const pauldron = new THREE.Mesh(new THREE.BoxGeometry(0.172, 0.135, 0.185), mats.vest);
    pauldron.position.set(side * 0.01, -0.04, 0);
    const upper = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.28, 0.14), mats.jacket);
    upper.position.y = -0.14; upper.castShadow = true;
    shoulder.add(pauldron, upper);

    const forearm = new THREE.Group();
    forearm.position.y = -0.26;
    const elbow = new THREE.Mesh(new THREE.BoxGeometry(0.136, 0.075, 0.142), gearDark);
    elbow.position.set(0, -0.02, -f * 0.01);
    const lower = new THREE.Mesh(new THREE.BoxGeometry(0.122, 0.24, 0.122), mats.jacket);
    lower.position.y = -0.12;
    const handSign = worldNegZ ? (side > 0 ? -1 : 1) : (side > 0 ? 1 : -1);
    const hand = buildTacticalHand(mats.skin, gearDark, metalMat, handSign);
    if (worldNegZ && side > 0) hand.rotation.y = -Math.PI / 2; // Right hand curls cleanly across firing grip!
    forearm.add(elbow, lower, hand);
    shoulder.add(forearm);
    torso.add(shoulder);
    return { shoulder, forearm, hand };
  };
  const armL = mkArm(worldNegZ ? -1 : 1);
  const armR = mkArm(worldNegZ ? 1 : -1);
  const weaponSocket = new THREE.Group();
  if (worldNegZ) {
    weaponSocket.position.set(0, -0.265, 0);
    weaponSocket.rotation.x = -Math.PI / 2;
  } else {
    weaponSocket.position.set(0, -0.25, f * 0.08);
  }
  armR.forearm.add(weaponSocket);

  // For 3D Lobby squadmates: equip real 3D M4 rifle with IK grip lock just like the Hero!
  if (!worldNegZ) {
    const riflePivot = new THREE.Group();
    riflePivot.position.set(-0.04, 0.26, 0.30);
    const rifle = buildWeaponMesh('m4', false);
    rifle.rotation.set(0.06, -1.24, 0.14);
    rifle.scale.setScalar(1.06);
    const gripSocketR = new THREE.Object3D(); gripSocketR.position.set(0.005, -0.066, 0.074);
    const palmRefR = new THREE.Object3D();    palmRefR.position.set(0.18, -0.066, -0.18);
    const gripSocketL = new THREE.Object3D(); gripSocketL.position.set(0.0, 0.024, -0.27);
    const palmRefL = new THREE.Object3D();    palmRefL.position.set(0.24, 0.24, -0.27);
    rifle.add(gripSocketR, palmRefR, gripSocketL, palmRefL);
    riflePivot.add(rifle);
    torso.add(riflePivot);
    root.updateMatrixWorld(true);
    const toTorso = (obj, out) => {
      obj.getWorldPosition(out);
      torso.worldToLocal(out);
      return out;
    };
    const tR = new THREE.Vector3(), pR = new THREE.Vector3();
    const tL = new THREE.Vector3(), pL = new THREE.Vector3();
    const poleR = new THREE.Vector3(-0.85, -0.45, -0.32);
    const poleL = new THREE.Vector3( 0.85, -0.45, -0.26);
    toTorso(gripSocketR, tR);
    toTorso(palmRefR, pR).sub(tR).normalize();
    solveArmIK(armR.shoulder, armR.forearm, tR, poleR, pR, 0.26, 0.265);
    toTorso(gripSocketL, tL);
    toTorso(palmRefL, pL).sub(tL).normalize();
    solveArmIK(armL.shoulder, armL.forearm, tL, poleL, pL, 0.26, 0.265);
  }

  const applyOutfit = (nextId) => {
    const next = getOutfit(nextId || 'ranger');
    mats.skin.color.setHex(next.skin);
    mats.jacket.color.setHex(next.jacket);
    mats.vest.color.setHex(next.vest);
    mats.pants.color.setHex(next.pants);
    mats.boots.color.setHex(next.boots);
    mats.pack.color.setHex(next.pack);
    mats.hair.color.setHex(next.hair);
  };

  return {
    root, body, torso, head,
    legL: legL.hip, legR: legR.hip, shinL: legL.shin, shinR: legR.shin,
    armL: armL.shoulder, armR: armR.shoulder, foreL: armL.forearm, foreR: armR.forearm,
    weaponSocket, mats, applyOutfit,
    outfitId: o.id,
    weaponId: '',
    weaponMesh: null,
  };
}
