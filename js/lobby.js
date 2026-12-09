// PUBG Mobile / COD Mobile Style Interactive 3D Lobby Stage, Character Outfits & Player Profile
import * as THREE from 'three';
import { buildWeaponMesh } from './weapons.js';
import { buildTacticalHand, solveArmIK } from './utils.js';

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
    this.scene.background = new THREE.Color(0x0c131b);
    this.scene.fog = new THREE.FogExp2(0x0c131b, 0.052);

    this.camera = new THREE.PerspectiveCamera(42, (window.innerWidth || 840) / (window.innerHeight || 390), 0.1, 80);
    this.camera.position.set(0, 1.44, 3.65);
    this.camera.lookAt(0, 1.05, 0);

    // Moody PUBG/COD Mobile style 3-point lighting + crisp front fill + warm campfire rim light
    this.scene.add(new THREE.HemisphereLight(0x8db8eb, 0x2a1f16, 0.82));
    const key = new THREE.DirectionalLight(0xfff1dc, 1.55);
    key.position.set(3.5, 6.0, 4.5);
    this.scene.add(key);
    const fill = new THREE.DirectionalLight(0xd8e8ff, 0.62);
    fill.position.set(0.3, 1.9, 5.2);
    this.scene.add(fill);
    const rim = new THREE.DirectionalLight(0x4895ef, 1.25);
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

    // Background tactical crates & flickering campfire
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

    // Hero 3D Spec-Ops Operator on Pedestal + 10-second Warzone Idle Weapon Inspection
    this.charYaw = 0.20;
    this.targetYaw = 0.20;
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
    this.applyOutfit(G.profile ? G.profile.outfit : 'ranger');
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
    root.position.set(0, 0.18, 0);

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

  // Free Lobby 3D scene GPU geometries & materials when entering the open world (RAM Pressure Relief)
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
    this.embers = [];
    this.mats = null;
  }
}
