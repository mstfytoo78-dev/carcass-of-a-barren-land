// PUBG Mobile / COD Mobile Style Interactive 3D Lobby Stage, Character Outfits & Player Profile
import * as THREE from 'three';
import { buildWeaponMesh } from './weapons.js';
import { buildTacticalHand, solveArmIK } from './utils.js';
import { SQUAD_SLOTS_6 } from './coop.js';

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

export const AVATARS = ['🪖', '💀', '🐺', '🦅', '🔥', '🎯', '⚔️', '🛡️', '🧟', '👑'];

const PROFILE_KEY = 'zs_profile_v1';

export const DEFAULT_PLAYER_NAME = 'أسم لاعب';

export function loadProfile() {
  const def = {
    name: DEFAULT_PLAYER_NAME,
    avatar: '🪖',
    photo: '', // optional data URL uploaded from device
    outfit: 'ranger',
    id: 'JQ-' + String(Math.floor(100000 + Math.random() * 899999)),
  };
  try {
    const p = JSON.parse(localStorage.getItem(PROFILE_KEY) || '{}');
    const merged = { ...def, ...p };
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
    this.scene.fog = new THREE.FogExp2(0x0b121b, 0.026);

    // Wide cinematic 6-player squad framing showing the enlarged circular platform, Hero, Christmas tree & 2027 countdown wall!
    this.camera = new THREE.PerspectiveCamera(47, (window.innerWidth || 840) / (window.innerHeight || 390), 0.1, 80);
    this.camera.position.set(0, 1.68, 4.95);
    this.camera.lookAt(0, 1.50, -0.50);

    // Moody PUBG/COD Mobile style 3-point lighting + crisp front fill + warm campfire & festive tree glow
    this.hemiLight = new THREE.HemisphereLight(0x95c0f0, 0x261d16, 0.88);
    this.scene.add(this.hemiLight);
    const key = new THREE.DirectionalLight(0xfff1dc, 1.55);
    key.position.set(3.5, 6.2, 4.8);
    key.shadow.bias = -0.0005;
    key.shadow.normalBias = 0.025;
    Object.assign(key.shadow.camera, { left: -5.5, right: 5.5, top: 5.5, bottom: -5.5, near: 0.5, far: 22 });
    this.keyLight = key;
    this.scene.add(key);
    const fill = new THREE.DirectionalLight(0xd8e8ff, 0.65);
    fill.position.set(0.3, 2.0, 5.4);
    this.fillLight = fill;
    this.scene.add(fill);
    const rim = new THREE.DirectionalLight(0x4895ef, 1.25);
    rim.position.set(-4.2, 3.8, -3.5);
    this.rimLight = rim;
    this.scene.add(rim);
    this.fireLight = new THREE.PointLight(0xff7b29, 4.0, 12, 1.6);
    this.fireLight.position.set(2.85, 0.85, 0.45);
    this.scene.add(this.fireLight);

    // Survival Camp Ground
    this.groundMat = new THREE.MeshStandardMaterial({ color: 0x1e2521, roughness: 0.96, metalness: 0.05 });
    const ground = new THREE.Mesh(
      new THREE.CylinderGeometry(11.5, 12.5, 0.5, 32),
      this.groundMat
    );
    ground.position.y = -0.25;
    ground.receiveShadow = true;
    this.groundMesh = ground;
    this.scene.add(ground);

    // ENLARGED 6-Player Squad Circular Platform (radius 2.55m — ready for 6 players together!)
    this.pedestalRadius = 2.55;
    this.pedMat = new THREE.MeshStandardMaterial({ color: 0x35393e, roughness: 0.82, metalness: 0.24 });
    const ped = new THREE.Mesh(
      new THREE.CylinderGeometry(2.55, 2.82, 0.20, 36),
      this.pedMat
    );
    ped.position.y = 0.10;
    ped.receiveShadow = true;
    ped.castShadow = true;
    this.pedMesh = ped;
    this.scene.add(ped);
    const pedRing = new THREE.Mesh(
      new THREE.TorusGeometry(2.58, 0.036, 8, 48),
      new THREE.MeshBasicMaterial({ color: 0xf0761f })
    );
    pedRing.rotation.x = Math.PI / 2;
    pedRing.position.y = 0.205;
    this.pedRing = pedRing;
    this.scene.add(pedRing);
    const innerRing = new THREE.Mesh(
      new THREE.TorusGeometry(1.58, 0.016, 6, 36),
      new THREE.MeshBasicMaterial({ color: 0x38bdf8 })
    );
    innerRing.rotation.x = Math.PI / 2;
    innerRing.position.y = 0.203;
    this.innerRing = innerRing;
    this.scene.add(innerRing);

    // Ultra-quality glossy reflective rim glow disc & cinematic volumetric studio light beams!
    this.ultraReflectDisc = new THREE.Mesh(
      new THREE.CircleGeometry(2.50, 48),
      new THREE.MeshStandardMaterial({ color: 0x4b5c70, roughness: 0.10, metalness: 0.88, transparent: true, opacity: 0.42 })
    );
    this.ultraReflectDisc.rotation.x = -Math.PI / 2;
    this.ultraReflectDisc.position.y = 0.202;
    this.ultraReflectDisc.receiveShadow = true;
    this.ultraReflectDisc.visible = false;
    this.scene.add(this.ultraReflectDisc);

    this.godRays = new THREE.Group();
    const rayMat = new THREE.MeshBasicMaterial({
      color: 0x8ec5ff, transparent: true, opacity: 0.065, depthWrite: false,
      blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
    });
    for (let ri = 0; ri < 3; ri++) {
      const cone = new THREE.Mesh(new THREE.ConeGeometry(1.4 + ri * 0.28, 7.2, 16, 1, true), rayMat);
      cone.position.set((ri - 1) * 1.9, 3.6, -1.6);
      cone.rotation.z = (ri - 1) * -0.18;
      cone.rotation.x = 0.12;
      this.godRays.add(cone);
    }
    this.godRays.visible = false;
    this.scene.add(this.godRays);

    // Subtle 6-player formation floor pads on the enlarged platform (dormant slots ready for Online Co-Op!)
    this.squadPadMeshes = [];
    const padHostMat = new THREE.MeshBasicMaterial({ color: 0xffb24c, transparent: true, opacity: 0.55 });
    const padSlotMat = new THREE.MeshBasicMaterial({ color: 0x60a5fa, transparent: true, opacity: 0.24 });
    for (const sl of SQUAD_SLOTS_6) {
      const pad = new THREE.Mesh(
        new THREE.RingGeometry(0.28, 0.35, 20),
        sl.slot === 0 ? padHostMat : padSlotMat
      );
      pad.rotation.x = -Math.PI / 2;
      pad.position.set(sl.x, 0.206, sl.z);
      this.scene.add(pad);
      this.squadPadMeshes.push(pad);
    }

    // Background tactical crates (flanking left of expanded circle) & flickering campfire (flanking right)
    const crateMat = new THREE.MeshStandardMaterial({ color: 0x3d5438, roughness: 0.85 });
    const c1 = new THREE.Mesh(new THREE.BoxGeometry(0.85, 0.65, 0.65), crateMat);
    c1.position.set(-2.95, 0.32, -0.75); c1.rotation.y = 0.42; c1.castShadow = true; c1.receiveShadow = true;
    const c2 = new THREE.Mesh(new THREE.BoxGeometry(0.65, 0.55, 0.55), new THREE.MeshStandardMaterial({ color: 0x6b4b30, roughness: 0.9 }));
    c2.position.set(-2.65, 0.27, -1.65); c2.rotation.y = -0.3; c2.castShadow = true; c2.receiveShadow = true;
    const c3 = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.42, 0.48), new THREE.MeshStandardMaterial({ color: 0x9c2824, roughness: 0.78 }));
    c3.position.set(-2.95, 0.86, -0.75); c3.rotation.y = 0.18; c3.castShadow = true; c3.receiveShadow = true;
    this.scene.add(c1, c2, c3);

    // Flickering Campfire flanking right of expanded circle
    const fireGroup = new THREE.Group();
    fireGroup.position.set(2.85, 0, 0.45);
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

    // Glowing Multi-Color 3D Christmas Tree behind the player + Illuminated 2027 Live Countdown Backdrop Wall!
    this.treeBulbs = [];
    this.treeStar = null;
    this._countdownDays = -1;
    this._countdownTick = 0;
    this._buildChristmasTree();
    this._build2027Wall();

    // Floating embers
    this.embers = [];
    const emGeo = new THREE.BoxGeometry(0.035, 0.035, 0.035);
    const emMat = new THREE.MeshBasicMaterial({ color: 0xffb347 });
    for (let i = 0; i < 18; i++) {
      const m = new THREE.Mesh(emGeo, emMat);
      m.position.set(
        2.85 + (Math.random() - 0.5) * 1.4,
        Math.random() * 2.5,
        0.45 + (Math.random() - 0.5) * 1.4
      );
      m.userData = { vy: 0.25 + Math.random() * 0.45, ph: Math.random() * 6.28 };
      this.scene.add(m);
      this.embers.push(m);
    }

    // Atmospheric festive snow/light sparkles (scale up on Medium/High/Ultra!)
    this.sparkles = [];
    const spGeo = new THREE.BoxGeometry(0.028, 0.028, 0.028);
    const spMat = new THREE.MeshBasicMaterial({ color: 0xdbf4ff, transparent: true, opacity: 0.78 });
    for (let i = 0; i < 28; i++) {
      const sp = new THREE.Mesh(spGeo, spMat);
      sp.position.set((Math.random() - 0.5) * 8.5, Math.random() * 4.2, -3.5 + Math.random() * 5.5);
      sp.userData = { vy: 0.14 + Math.random() * 0.24, ph: Math.random() * 6.28 };
      sp.visible = false;
      this.scene.add(sp);
      this.sparkles.push(sp);
    }

    // Hero 3D Spec-Ops Operator on Pedestal + 10-second Warzone Idle Weapon Inspection
    this.charYaw = 0.18;
    this.targetYaw = 0.18;
    this.t = 0;
    this.idleT = 0;
    this.inspectT = 0;
    this.inspectDur = 3.2;
    this.inspectStyle = 0;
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
    this.lobbyQuality = 'medium';
    this.lobbyHdr = false;
    this.applyGraphics(
      (G.settings && G.settings.quality) || 'medium',
      (G.settings && G.settings.shadows) !== undefined ? G.settings.shadows : 'medium',
      !!(G.settings && G.settings.hdr)
    );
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

    // 1. Dynamic studio lighting richness per quality tier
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

    // 2. Glossy reflective ray-tracing-style platform on High/Ultra!
    if (this.pedMat) {
      this.pedMat.roughness = qRank === 3 ? 0.16 : qRank === 2 ? 0.42 : qRank === 1 ? 0.72 : 0.92;
      this.pedMat.metalness = qRank === 3 ? 0.74 : qRank === 2 ? 0.48 : qRank === 1 ? 0.24 : 0.08;
      this.pedMat.needsUpdate = true;
    }
    if (this.ultraReflectDisc) this.ultraReflectDisc.visible = qRank >= 3;

    // 3. Volumetric studio light rays on High/Ultra!
    if (this.godRays) {
      this.godRays.visible = qRank >= 2;
      const op = qRank >= 3 ? (hdr ? 0.11 : 0.085) : 0.05;
      this.godRays.children.forEach(c => { if (c.material) c.material.opacity = op; });
    }

    // 4. Atmospheric sparkles & embers density scaled smoothly with quality
    if (this.embers) {
      const emLimit = qRank === 0 ? 6 : qRank === 1 ? 12 : 18;
      for (let i = 0; i < this.embers.length; i++) this.embers[i].visible = i < emLimit;
    }
    if (this.sparkles) {
      const spLimit = qRank === 0 ? 0 : qRank === 1 ? 10 : qRank === 2 ? 20 : 28;
      for (let i = 0; i < this.sparkles.length; i++) this.sparkles[i].visible = i < spLimit;
    }

    // 5. Richer atmospheric backdrop & HDR depth
    if (this.scene && this.scene.background && this.scene.fog) {
      const bgHex = hdr ? 0x070e18 : (qRank >= 3 ? 0x091320 : 0x0b121b);
      this.scene.background.setHex(bgHex);
      this.scene.fog.color.setHex(bgHex);
      this.scene.fog.density = qRank >= 3 ? 0.020 : qRank === 2 ? 0.023 : 0.028;
    }
    if (this.G && this.G.renderer && this.G.renderer.toneMappingExposure !== undefined) {
      this.G.renderer.toneMappingExposure = hdr ? 1.24 : (qRank >= 3 ? 1.14 : 1.08);
    }
  }

  _buildChristmasTree() {
    const grp = new THREE.Group();
    grp.position.set(0, 0, -2.55);

    // Sturdy pine trunk + festive red tree skirt
    const trunk = new THREE.Mesh(
      new THREE.CylinderGeometry(0.16, 0.22, 0.52, 8),
      new THREE.MeshStandardMaterial({ color: 0x4e321e, roughness: 0.92 })
    );
    trunk.position.y = 0.26;
    const skirt = new THREE.Mesh(
      new THREE.CylinderGeometry(0.85, 1.0, 0.06, 16),
      new THREE.MeshStandardMaterial({ color: 0x8f1d24, roughness: 0.85 })
    );
    skirt.position.y = 0.03;
    grp.add(trunk, skirt);

    // 4 lush layered evergreen pine tiers with frost-dusted accents
    const pineMat = new THREE.MeshStandardMaterial({ color: 0x125a30, roughness: 0.82 });
    const pineDarkMat = new THREE.MeshStandardMaterial({ color: 0x0d4724, roughness: 0.84 });
    const tiers = [
      { y: 0.86, r: 1.24, h: 1.05, mat: pineDarkMat },
      { y: 1.44, r: 0.98, h: 0.92, mat: pineMat },
      { y: 1.94, r: 0.72, h: 0.78, mat: pineDarkMat },
      { y: 2.38, r: 0.44, h: 0.62, mat: pineMat },
    ];
    for (const tr of tiers) {
      const cone = new THREE.Mesh(new THREE.ConeGeometry(tr.r, tr.h, 12), tr.mat);
      cone.position.y = tr.y;
      grp.add(cone);
    }

    // 42 Twinkling Multi-Color Glowing Christmas Lights & Ornaments spiraled across all 4 tiers!
    const palette = [0xff2e4c, 0xffd700, 0x00e5ff, 0x39ff14, 0xff44ee, 0xff9500, 0xffffff];
    const bulbGeo = new THREE.SphereGeometry(0.052, 7, 7);
    const bulbMats = palette.map(c => new THREE.MeshBasicMaterial({ color: c }));
    const totalBulbs = 42;
    for (let i = 0; i < totalBulbs; i++) {
      const frac = i / (totalBulbs - 1);
      const y = 0.46 + frac * 2.12;
      const rad = (1.16 * (1 - frac * 0.76)) + 0.04;
      const ang = frac * Math.PI * 11.5;
      const b = new THREE.Mesh(bulbGeo, bulbMats[i % bulbMats.length]);
      b.position.set(Math.cos(ang) * rad, y, Math.sin(ang) * rad);
      b.userData = { phase: i * 0.65, speed: 2.8 + (i % 4) * 0.7 };
      grp.add(b);
      this.treeBulbs.push(b);
    }

    // Glowing 3D Golden Star Topper
    const starGroup = new THREE.Group();
    starGroup.position.y = 2.78;
    const starMat = new THREE.MeshBasicMaterial({ color: 0xffe45e });
    const s1 = new THREE.Mesh(new THREE.OctahedronGeometry(0.18, 0), starMat);
    const s2 = new THREE.Mesh(new THREE.OctahedronGeometry(0.14, 0), new THREE.MeshBasicMaterial({ color: 0xffffff }));
    s2.rotation.y = Math.PI / 4;
    s2.rotation.z = Math.PI / 4;
    starGroup.add(s1, s2);
    grp.add(starGroup);
    this.treeStar = starGroup;

    // Wrapped festive gift boxes nestled around the tree base
    const gifts = [
      { x: -0.68, z:  0.48, w: 0.34, h: 0.28, d: 0.34, c: 0xd62828, r: 0xffd166 },
      { x:  0.72, z:  0.42, w: 0.38, h: 0.26, d: 0.32, c: 0x1d4ed8, r: 0xf8fafc },
      { x: -0.92, z: -0.08, w: 0.30, h: 0.32, d: 0.30, c: 0x15803d, r: 0xfef08a },
      { x:  0.94, z: -0.10, w: 0.32, h: 0.24, d: 0.34, c: 0x9333ea, r: 0x38bdf8 },
    ];
    for (const g of gifts) {
      const boxMesh = new THREE.Mesh(new THREE.BoxGeometry(g.w, g.h, g.d), new THREE.MeshStandardMaterial({ color: g.c, roughness: 0.65 }));
      boxMesh.position.set(g.x, g.h / 2, g.z);
      boxMesh.rotation.y = g.x * 0.7;
      const rib = new THREE.Mesh(new THREE.BoxGeometry(g.w + 0.02, g.h + 0.02, 0.055), new THREE.MeshBasicMaterial({ color: g.r }));
      boxMesh.add(rib);
      grp.add(boxMesh);
    }

    // Warm festive accent light illuminating the tree & platform rim
    this.treeLight = new THREE.PointLight(0xffd27d, 3.2, 8.5, 1.5);
    this.treeLight.position.set(0, 2.0, -1.65);
    this.scene.add(this.treeLight);

    this.scene.add(grp);
    this.christmasTree = grp;
  }

  _build2027Wall() {
    const wallGrp = new THREE.Group();
    wallGrp.position.set(0, 0, -3.95);

    // Tactical concrete/brick backdrop wall standing behind the Christmas tree
    const wallMat = new THREE.MeshStandardMaterial({ color: 0x1b232d, roughness: 0.9, metalness: 0.12 });
    const trimMat = new THREE.MeshStandardMaterial({ color: 0x2c3846, roughness: 0.72, metalness: 0.35 });
    const wallSlab = new THREE.Mesh(new THREE.BoxGeometry(12.2, 5.8, 0.35), wallMat);
    wallSlab.position.y = 2.9;
    const topLedge = new THREE.Mesh(new THREE.BoxGeometry(12.4, 0.18, 0.46), trimMat);
    topLedge.position.y = 5.75;
    wallGrp.add(wallSlab, topLedge);

    // Side structural pilasters framing the countdown wall
    for (const px of [-3.1, 3.1]) {
      const pil = new THREE.Mesh(new THREE.BoxGeometry(0.36, 5.8, 0.48), trimMat);
      pil.position.set(px, 2.9, 0.05);
      wallGrp.add(pil);
    }

    // Illuminated 2027 + Live Days Countdown Billboard mounted high on the wall ABOVE the tree & Hero!
    const frame = new THREE.Mesh(
      new THREE.BoxGeometry(4.82, 1.62, 0.14),
      new THREE.MeshStandardMaterial({ color: 0x24303e, roughness: 0.45, metalness: 0.65 })
    );
    frame.position.set(0, 3.66, 0.18);
    wallGrp.add(frame);

    this._countdownCanvas = document.createElement('canvas');
    this._countdownCanvas.width = 1024;
    this._countdownCanvas.height = 340;
    this._countdownTex = new THREE.CanvasTexture(this._countdownCanvas);
    const signMat = new THREE.MeshBasicMaterial({ map: this._countdownTex });
    const signMesh = new THREE.Mesh(new THREE.PlaneGeometry(4.62, 1.46), signMat);
    signMesh.position.set(0, 3.66, 0.26);
    wallGrp.add(signMesh);

    this.countdownWall = wallGrp;
    this.countdownSign = signMesh;
    this._refresh2027Countdown(true);
    this.scene.add(wallGrp);
  }

  _refresh2027Countdown(force = false) {
    const days = daysUntil2027();
    if (!force && days === this._countdownDays) return;
    this._countdownDays = days;
    const cv = this._countdownCanvas;
    if (!cv) return;
    const ctx = cv.getContext('2d');
    if (!ctx) return;

    const W = cv.width, H = cv.height;
    // Sleek dark midnight festive panel
    const grad = ctx.createLinearGradient(0, 0, W, H);
    grad.addColorStop(0, '#0a1422');
    grad.addColorStop(0.5, '#132236');
    grad.addColorStop(1, '#0b1524');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, W, H);

    // Neon gold/amber festive border
    ctx.strokeStyle = '#fbbf24';
    ctx.lineWidth = 8;
    ctx.strokeRect(10, 10, W - 20, H - 20);
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.45)';
    ctx.lineWidth = 3;
    ctx.strokeRect(22, 22, W - 44, H - 44);

    // Subtle festive sparkle dots on left & right flanks
    const stars = [[90, 90, '#ffd700'], [145, 165, '#38bdf8'], [110, 245, '#ff4d6d'], [934, 90, '#ffd700'], [880, 165, '#38bdf8'], [915, 245, '#4ade80']];
    for (const [sx, sy, col] of stars) {
      ctx.fillStyle = col;
      ctx.beginPath();
      ctx.arc(sx, sy, 7, 0, Math.PI * 2);
      ctx.fill();
    }

    // Big bold glowing "2027"
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#fde68a';
    ctx.font = '900 150px system-ui, -apple-system, sans-serif';
    ctx.fillText('2027', W / 2, 128);

    // Live Days Countdown directly underneath 2027!
    const subText = days > 0
      ? `⏳ باقي ${days} ${days === 1 ? 'يوم' : days === 2 ? 'يومان' : days <= 10 ? 'أيام' : 'يوماً'} على عام 2027`
      : '🎉 أهلاً بعام 2027 السعيد! 🎉';
    ctx.fillStyle = '#7dd3fc';
    ctx.font = '800 54px system-ui, -apple-system, sans-serif';
    ctx.fillText(subText, W / 2, 258);

    if (this._countdownTex) this._countdownTex.needsUpdate = true;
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

    // Pro Tactical M4 Rifle with exact Pistol Grip, Handguard & Magazine Anchor Sockets for 0mm-error IK!
    const riflePivot = new THREE.Group();
    riflePivot.position.set(-0.04, 0.26, 0.30);
    const rifle = buildWeaponMesh('m4', false);
    rifle.rotation.set(0.06, -1.24, 0.14);
    rifle.scale.setScalar(1.08);

    const gripSocketR = new THREE.Object3D();
    gripSocketR.position.set(0.005, -0.066, 0.074); // EXACT M4 Pistol Grip center!
    const palmRefR = new THREE.Object3D();
    palmRefR.position.set(0.18, -0.066, -0.18);     // Curled fingertips wrap around FRONT of pistol grip & trigger!

    const gripSocketL = new THREE.Object3D();
    gripSocketL.position.set(0.0, 0.024, -0.27);    // EXACT M4 Front Handguard underside!
    const palmRefL = new THREE.Object3D();
    palmRefL.position.set(0.24, 0.24, -0.27);       // Curled fingertips wrap UP & OVER camera-facing outer rail!

    const magSocket = new THREE.Object3D();
    magSocket.position.set(0.0, -0.15, -0.095);     // EXACT M4 Magazine base for Style 1 mag-tap inspect!

    rifle.add(gripSocketR, palmRefR, gripSocketL, palmRefL, magSocket);
    riflePivot.add(rifle);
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
    this.gripSocketR = gripSocketR;
    this.palmRefR = palmRefR;
    this.gripSocketL = gripSocketL;
    this.palmRefL = palmRefL;
    this.magSocket = magSocket;
    this._applyPose(0);
  }

  _applyPose(dt) {
    // Base Warzone Low-Ready Tactical Carry
    let rPX = -0.04, rPY = 0.26, rPZ = 0.30;
    let rRX = 0, rRY = 0, rRZ = 0;
    let headRX = 0.02, headRY = 0.18 + Math.sin(this.t * 0.7) * 0.10;
    let torsoRY = -0.18;
    let magTapBlend = 0;

    // 10-Second Warzone Idle Weapon Inspection Animations in the Lobby (Hands stay IK-LOCKED to Rifle!)
    if (this.inspectT > 0) {
      const u = Math.min(1, this.inspectT / this.inspectDur);
      const env = Math.sin(u * Math.PI);
      if (this.inspectStyle === 0) {
        // Style 0: Raise M4 & tilt receiver left/right to inspect optic & rail
        const tilt = Math.sin(u * Math.PI * 2);
        rPY += 0.12 * env;
        rPZ += 0.07 * env;
        rRX += 0.24 * env + tilt * 0.32 * env;
        rRY += 0.36 * env;
        rRZ += -0.22 * tilt * env;
        headRX = 0.22 * env;
        headRY = 0.06 + tilt * 0.18 * env;
      } else if (this.inspectStyle === 1) {
        // Style 1: Magazine Seating Check — left hand smoothly reaches to tap the magazine base then returns to handguard!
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
        // Style 2: High-Ready Shoulder Check & Heroic Barrel Sweep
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

    // Solve EXACT 2-Bone Arm IK in Torso Space so BOTH sculpted fingered hands stay 100% locked onto M4 grip & handguard!
    this.charRoot.updateMatrixWorld(true);
    const toTorso = (obj, out) => {
      obj.getWorldPosition(out);
      this.charTorso.worldToLocal(out);
      return out;
    };

    toTorso(this.gripSocketR, this._ikTargetR);
    toTorso(this.palmRefR, this._ikPalmR).sub(this._ikTargetR).normalize();
    solveArmIK(this.armR, this.forearmR, this._ikTargetR, this._poleR, this._ikPalmR, 0.26, 0.265);

    toTorso(this.gripSocketL, this._ikTargetL);
    if (magTapBlend > 0.01) {
      toTorso(this.magSocket, this._ikMagPos);
      this._ikTargetL.lerp(this._ikMagPos, magTapBlend);
    }
    toTorso(this.palmRefL, this._ikPalmL).sub(this._ikTargetL).normalize();
    solveArmIK(this.armL, this.forearmL, this._ikTargetL, this._poleL, this._ikPalmL, 0.26, 0.265);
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
  }

  render(dt) {
    if (!this.active || this._disposed || !this.G.renderer) return;
    this.t += dt;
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

    // Campfire flicker & embers
    this.fireLight.intensity = 3.6 + Math.sin(this.t * 14) * 0.55 + Math.cos(this.t * 23) * 0.3;
    this.flame.scale.set(1 + Math.sin(this.t * 11) * 0.12, 1 + Math.cos(this.t * 15) * 0.18, 1);
    for (const em of this.embers) {
      if (!em.visible) continue;
      em.position.y += em.userData.vy * dt;
      em.position.x += Math.sin(this.t * 1.8 + em.userData.ph) * 0.18 * dt;
      if (em.position.y > 2.7) {
        em.position.y = 0.15;
        em.position.x = 2.85 + (Math.random() - 0.5) * 0.7;
        em.position.z = 0.45 + (Math.random() - 0.5) * 0.7;
      }
    }
    if (this.sparkles && this.sparkles.length) {
      for (let i = 0; i < this.sparkles.length; i++) {
        const sp = this.sparkles[i];
        if (!sp.visible) continue;
        sp.position.y -= sp.userData.vy * dt;
        sp.position.x += Math.sin(this.t * 0.9 + sp.userData.ph) * 0.12 * dt;
        if (sp.position.y < 0.1) {
          sp.position.y = 4.1;
          sp.position.x = (Math.random() - 0.5) * 8.5;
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
      this.treeLight.intensity = (this.lobbyHdr ? 3.8 : 3.0) + Math.sin(this.t * 3.1) * 0.45;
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
