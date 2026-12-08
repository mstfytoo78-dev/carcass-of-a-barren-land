// PUBG Mobile / COD Mobile Style Interactive 3D Lobby Stage, Character Outfits & Player Profile
import * as THREE from 'three';
import { buildWeaponMesh } from './weapons.js';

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

export function loadProfile() {
  const def = {
    name: 'مصطفى',
    avatar: '🪖',
    photo: '', // optional data URL uploaded from device
    outfit: 'ranger',
    id: 'JQ-' + String(Math.floor(100000 + Math.random() * 899999)),
  };
  try {
    const p = JSON.parse(localStorage.getItem(PROFILE_KEY) || '{}');
    const merged = { ...def, ...p };
    if (!p.id) localStorage.setItem(PROFILE_KEY, JSON.stringify(merged));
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
    this.scene.background = new THREE.Color(0x0c131b);
    this.scene.fog = new THREE.FogExp2(0x0c131b, 0.055);

    this.camera = new THREE.PerspectiveCamera(42, (window.innerWidth || 840) / (window.innerHeight || 390), 0.1, 80);
    this.camera.position.set(0, 1.48, 3.85);
    this.camera.lookAt(0, 1.08, 0);

    // Moody PUBG/COD Mobile style 3-point lighting + warm campfire rim light
    this.scene.add(new THREE.HemisphereLight(0x88b4e6, 0x2a1f16, 0.72));
    const key = new THREE.DirectionalLight(0xfff1dc, 1.45);
    key.position.set(3.5, 6.0, 4.5);
    this.scene.add(key);
    const rim = new THREE.DirectionalLight(0x4895ef, 1.15);
    rim.position.set(-4.0, 3.5, -3.5);
    this.scene.add(rim);
    this.fireLight = new THREE.PointLight(0xff7b29, 4.2, 11, 1.6);
    this.fireLight.position.set(1.55, 0.75, 0.45);
    this.scene.add(this.fireLight);

    // Survival Camp Ground & Stone Pedestal
    const ground = new THREE.Mesh(
      new THREE.CylinderGeometry(8.5, 9.5, 0.5, 24),
      new THREE.MeshStandardMaterial({ color: 0x222922, roughness: 0.96 })
    );
    ground.position.y = -0.25;
    this.scene.add(ground);

    const ped = new THREE.Mesh(
      new THREE.CylinderGeometry(0.95, 1.12, 0.18, 16),
      new THREE.MeshStandardMaterial({ color: 0x3b3d40, roughness: 0.85, metalness: 0.2 })
    );
    ped.position.y = 0.09;
    this.scene.add(ped);
    const pedRing = new THREE.Mesh(
      new THREE.TorusGeometry(0.98, 0.025, 8, 28),
      new THREE.MeshBasicMaterial({ color: 0xf0761f })
    );
    pedRing.rotation.x = Math.PI / 2;
    pedRing.position.y = 0.18;
    this.scene.add(pedRing);

    // Background tactical crates, fence silhouettes, and flickering campfire
    const crateMat = new THREE.MeshStandardMaterial({ color: 0x3d5438, roughness: 0.85 });
    const c1 = new THREE.Mesh(new THREE.BoxGeometry(0.85, 0.65, 0.65), crateMat);
    c1.position.set(-1.65, 0.32, -0.8); c1.rotation.y = 0.42;
    const c2 = new THREE.Mesh(new THREE.BoxGeometry(0.65, 0.55, 0.55), new THREE.MeshStandardMaterial({ color: 0x6b4b30, roughness: 0.9 }));
    c2.position.set(-1.35, 0.27, -1.55); c2.rotation.y = -0.3;
    const c3 = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.42, 0.48), new THREE.MeshStandardMaterial({ color: 0x9c2824, roughness: 0.78 }));
    c3.position.set(-1.65, 0.86, -0.8); c3.rotation.y = 0.18;
    this.scene.add(c1, c2, c3);

    // Flickering Campfire on the right
    const fireGroup = new THREE.Group();
    fireGroup.position.set(1.55, 0, 0.45);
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

    // Floating embers
    this.embers = [];
    const emGeo = new THREE.BoxGeometry(0.035, 0.035, 0.035);
    const emMat = new THREE.MeshBasicMaterial({ color: 0xffb347 });
    for (let i = 0; i < 18; i++) {
      const m = new THREE.Mesh(emGeo, emMat);
      m.position.set(
        (Math.random() - 0.5) * 4.5,
        Math.random() * 2.5,
        (Math.random() - 0.5) * 3.0 - 0.5
      );
      m.userData = { vy: 0.25 + Math.random() * 0.45, ph: Math.random() * 6.28 };
      this.scene.add(m);
      this.embers.push(m);
    }

    // Hero 3D Character on Pedestal
    this.charYaw = 0.22;
    this.targetYaw = 0.22;
    this.t = 0;
    this._buildCharacter();
    this.applyOutfit(G.profile ? G.profile.outfit : 'ranger');
  }

  _buildCharacter() {
    this.mats = {
      skin:   new THREE.MeshStandardMaterial({ color: 0xd2a37e, roughness: 0.72 }),
      jacket: new THREE.MeshStandardMaterial({ color: 0x3b4f3a, roughness: 0.85 }),
      vest:   new THREE.MeshStandardMaterial({ color: 0x262c28, roughness: 0.8 }),
      pants:  new THREE.MeshStandardMaterial({ color: 0x2c343d, roughness: 0.88 }),
      boots:  new THREE.MeshStandardMaterial({ color: 0x1d1b19, roughness: 0.9 }),
      pack:   new THREE.MeshStandardMaterial({ color: 0x6b4e30, roughness: 0.85 }),
      hair:   new THREE.MeshStandardMaterial({ color: 0x26201a, roughness: 0.9 }),
      eye:    new THREE.MeshBasicMaterial({ color: 0x16191d }),
    };

    const root = new THREE.Group();
    root.position.set(0, 0.18, 0);

    const body = new THREE.Group();
    root.add(body);

    // Legs
    for (const side of [-1, 1]) {
      const leg = new THREE.Mesh(new THREE.BoxGeometry(0.17, 0.76, 0.18), this.mats.pants);
      leg.position.set(side * 0.125, 0.44, 0);
      const boot = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.16, 0.26), this.mats.boots);
      boot.position.set(side * 0.125, 0.08, 0.04);
      body.add(leg, boot);
    }

    // Torso, tactical vest & backpack
    const torso = new THREE.Group();
    torso.position.y = 0.84;
    const chest = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.58, 0.25), this.mats.jacket);
    chest.position.y = 0.29;
    const vest = new THREE.Mesh(new THREE.BoxGeometry(0.49, 0.44, 0.28), this.mats.vest);
    vest.position.y = 0.29;
    const pack = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.46, 0.17), this.mats.pack);
    pack.position.set(0, 0.31, -0.2);
    torso.add(chest, vest, pack);
    body.add(torso);

    // Head facing +Z (toward camera!)
    const head = new THREE.Group();
    head.position.y = 0.62;
    const skull = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.30, 0.28), this.mats.skin);
    skull.position.y = 0.14;
    const hair = new THREE.Mesh(new THREE.BoxGeometry(0.30, 0.11, 0.30), this.mats.hair);
    hair.position.set(0, 0.27, -0.01);
    const eyeL = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.032, 0.02), this.mats.eye);
    eyeL.position.set(-0.065, 0.16, 0.145);
    const eyeR = eyeL.clone(); eyeR.position.x = 0.065;
    head.add(skull, hair, eyeL, eyeR);
    torso.add(head);

    // Arms holding tactical M4 rifle heroically across chest!
    const armL = new THREE.Group();
    armL.position.set(0.3, 0.52, 0);
    const uL = new THREE.Mesh(new THREE.BoxGeometry(0.145, 0.46, 0.15), this.mats.jacket);
    uL.position.y = -0.2;
    const hL = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.12, 0.11), this.mats.skin);
    hL.position.y = -0.46;
    armL.add(uL, hL);
    armL.rotation.set(-0.78, -0.35, -0.18);
    torso.add(armL);

    const armR = new THREE.Group();
    armR.position.set(-0.3, 0.52, 0);
    const uR = new THREE.Mesh(new THREE.BoxGeometry(0.145, 0.46, 0.15), this.mats.jacket);
    uR.position.y = -0.2;
    const hR = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.12, 0.11), this.mats.skin);
    hR.position.y = -0.46;
    armR.add(uR, hR);
    armR.rotation.set(-0.92, 0.32, 0.16);
    torso.add(armR);

    // Tactical M4 Rifle held across the chest!
    const rifle = buildWeaponMesh('m4', false);
    rifle.position.set(-0.02, 0.24, 0.26);
    rifle.rotation.set(0.12, -1.25, 0.18);
    rifle.scale.setScalar(1.08);
    torso.add(rifle);

    this.scene.add(root);
    this.charRoot = root;
    this.charTorso = torso;
    this.charHead = head;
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
  }

  resize(w, h) {
    this.camera.aspect = (w || 840) / (h || 390);
    this.camera.updateProjectionMatrix();
  }

  render(dt) {
    if (!this.active || !this.G.renderer) return;
    this.t += dt;
    this.charYaw += (this.targetYaw - this.charYaw) * Math.min(1, dt * 10);
    this.charRoot.rotation.y = this.charYaw;
    // Gentle heroic breathing & head glance
    this.charTorso.position.y = 0.84 + Math.sin(this.t * 2.1) * 0.012;
    this.charHead.rotation.y = Math.sin(this.t * 0.7) * 0.12;
    // Campfire flicker
    this.fireLight.intensity = 3.8 + Math.sin(this.t * 14) * 0.55 + Math.cos(this.t * 23) * 0.3;
    this.flame.scale.set(1 + Math.sin(this.t * 11) * 0.12, 1 + Math.cos(this.t * 15) * 0.18, 1);
    for (const em of this.embers) {
      em.position.y += em.userData.vy * dt;
      em.position.x += Math.sin(this.t * 1.8 + em.userData.ph) * 0.18 * dt;
      if (em.position.y > 2.7) {
        em.position.y = 0.15;
        em.position.x = 1.55 + (Math.random() - 0.5) * 0.7;
        em.position.z = 0.45 + (Math.random() - 0.5) * 0.7;
      }
    }
    this.G.renderer.render(this.scene, this.camera);
  }
}
