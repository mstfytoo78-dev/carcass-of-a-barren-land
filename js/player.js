import * as THREE from 'three';
import { clamp, lerp, resolveCollisions, ceilingHeightAt, raycastCamera3D, pointInCollider, hasLineOfSight, buildTacticalHand, solveArmIK } from './utils.js';
import { WATER, LIMIT } from './terrain.js';
import { ITEMS } from './items.js';
import { tr } from './i18n.js';
import { buildWeaponMesh } from './weapons.js';
import { getOutfit } from './lobby.js';
import { isWeaponGLBLoaded } from './glb.js';

const EYE_H = { stand: 1.65, crouch: 1.05, prone: 0.42 };
export const BODY_H = { stand: 1.72, crouch: 1.08, prone: 0.44 };

// Shared 3rd-person weapon holder (used by both local 3P operator AND remote Co-Op teammates!)
export function createThirdPersonWeaponHolder(id) {
  const holder = new THREE.Group();
  const mesh = buildWeaponMesh(id, false);
  // Seat each weapon's exact pistol grip / handle DEAD CENTER inside right hand's curled fingers!
  const gripOffsets = {
    m4:          [0,  0.056, -0.080],
    rifle:       [0,  0.056, -0.075],
    sniper:      [0,  0.044, -0.072],
    m60:         [0,  0.040, -0.072],
    shotgun:     [0,  0.008, -0.090],
    pistol:      [0,  0.012, -0.015],
    axe:         [0,  0.075,  0.0],
    hammer:      [0,  0.070,  0.0],
    pickaxe:     [0,  0.075,  0.0],
    fishing_rod: [0,  0.045, -0.060],
    bat:         [0,  0.075,  0.0],
    machete:     [0,  0.025,  0.0],
    spear:       [0,  0.020, -0.080],
    bow:         [0, -0.100, -0.020],
  };
  const off = gripOffsets[id];
  if (off) mesh.position.set(off[0], off[1], off[2]);
  holder.add(mesh);

  // Attach exact Left Support Handguard / Forend IK anchor sockets for every two-handed weapon!
  // Pistol is held ONE-HANDED raised at chest/head level (no left hand forcing two-hand grip!)
  const supportAnchors = {
    m4:          { pos: [0,  0.028, -0.292], palm: [0.22, 0.25, -0.292] },
    rifle:       { pos: [0,  0.020, -0.312], palm: [0.22, 0.25, -0.312] },
    sniper:      { pos: [0,  0.008, -0.245], palm: [0.22, 0.25, -0.245] },
    m60:         { pos: [0,  0.014, -0.330], palm: [0.22, 0.25, -0.330] },
    shotgun:     { pos: [0,  0.008, -0.315], palm: [0.22, 0.25, -0.315] },
    fishing_rod: { pos: [-0.032,  0.032, -0.085], palm: [0.22, 0.20, -0.085] },
    spear:       { pos: [0,  0.115, -0.220], palm: [0.20, 0.30, -0.220] },
  };
  const sup = supportAnchors[id];
  if (sup) {
    const sock = new THREE.Object3D();
    sock.position.set(sup.pos[0], sup.pos[1], sup.pos[2]);
    const pref = new THREE.Object3D();
    pref.position.set(sup.palm[0], sup.palm[1], sup.palm[2]);
    mesh.add(sock, pref);
    holder.userData.supportSocket = sock;
    holder.userData.supportPalmRef = pref;
  }
  holder.userData.glbReady = isWeaponGLBLoaded(id);
  holder.userData.weaponId = id;
  return holder;
}

export class Player {
  constructor(G) {
    this.G = G;
    this.pos = new THREE.Vector3(G.spawnPoint.x, 0, G.spawnPoint.z);
    this.pos.y = G.terrain.getHeight(this.pos.x, this.pos.z);
    this.vel = new THREE.Vector3();
    this.yaw = 0;
    this.pitch = 0;
    this.hp = 100;
    this.food = 100;
    this.water = 100;
    this.stamina = 100;
    this.onGround = true;
    this.vehicle = null;
    this.vehSeat = null; // 'driver' | 'passenger' | 'turret' | null
    this.vehSeatIdx = 0;
    this.turretTriggerDown = false;
    if (this.bodyRoot) this.bodyRoot.rotation.set(0, this.yaw, 0);
    if (this._tpWeaponMesh) this._tpWeaponMesh.visible = true;
    this.vehLeanOut = false;
    this.stepDist = 0;
    this.hurtFlash = 0;
    this.interactTarget = null;
    this.sprinting = false;
    this.sprintToggle = false;
    this.sprintExhausted = false;
    this.autoWalk = false;

    // v1.7.9.5–v1.7.9.8 Player Physics: tiered fall damage, live hill rolling + tree/rock impacts, slope-aligned ragdoll death
    this.stumbleT = 0;
    this.stumbleIntensity = 0;
    this.rolling = false;
    this._rollVel = new THREE.Vector3();
    this._rollTumble = 0;
    this._rollDistAcc = 0;
    this._rollObstacleCd = 0;
    this._rollBloodCd = 0;
    this._rollTime = 0;
    this._airPeakY = this.pos.y;
    this._airStartY = this.pos.y;
    this._airJumped = false;
    this._wasAirborne = false;
    this._lastImpactVy = 0;
    this._lastMoveVx = 0;
    this._lastMoveVz = 0;
    this.deathSceneActive = false;
    this.deathSceneT = 0;
    this.deathSource = '';
    this._deathShownUI = false;
    this._deathSeverStage = 0;
    this._deathZombieFinisher = false;
    this._finisherFlags = 0;
    this._finShake = 0;
    this._finJerkT = 0;
    this._deathOrbitYaw = 0;
    this._deathBloodCd = 0;
    this._deathFeedT = 0;
    this._deathIsFall = false;
    this._deathBounced = false;
    this._deathTumble = 0;
    this._deathRoll = 0;
    this._deathSpinX = 0;
    this._deathSpinZ = 0;
    this._deathVel = new THREE.Vector3();
    this._deathNormal = new THREE.Vector3(0, 1, 0);
    this._dSlopeN = new THREE.Vector3(0, 1, 0);
    this._dBasisX = new THREE.Vector3(1, 0, 0);
    this._dBasisZ = new THREE.Vector3(0, 0, 1);
    this._dBasisMat = new THREE.Matrix4();

    // Stance ('stand' | 'crouch' | 'prone'), Swimming & Perspective ('fp' | 'tp')
    this.stance = 'stand';
    this.eyeH = EYE_H.stand;
    this.viewMode = 'fp';
    this.swimming = false;
    this.underwater = false;
    this.oxygen = 100;
    this._swimBlend = 0;
    this._swimPitch = 0;
    this._swimSplashCd = 0;
    this._drownWarnCd = 0;
    this.animT = 0;
    this.downed = false;
    this.downHp = 100;
    this.downTimer = 0;
    this._downBloodCd = 0;
    this.reviveState = null;
    this.beingRevivedProg = 0;
    this.beingRevivedBy = '';
    this.beingRevivedT = 0;
    this.driverLookYaw = 0;
    this.driverLookPitch = 0;
    this._fpVehPitch = 0;
    this._fpVehRoll = 0;
    this._fpVehY = 0;
    this._fpVehInit = false;
    this._tpCamDist = 3.55;

    // Unified inputs (updated by keyboard/mouse, Xbox/PS controller, AND Android touch controls)
    this.keys = {};
    this.joy = { x: 0, y: 0 }; // x: right(+), y: forward(+)
    this.touchSprint = false;
    this.touchDrive = { throttle: 0, steer: 0, brake: false };
    this.driveInput = { throttle: 0, steer: 0, brake: false };
    this._camPos = new THREE.Vector3();
    this._camLook = new THREE.Vector3();
    this._camTarget = new THREE.Vector3();
    this._vehFwd = new THREE.Vector3();
    this._vehUp = new THREE.Vector3();
    this._vehEuler = new THREE.Euler(0, 0, 0, 'YXZ');
    this._vehQuat = new THREE.Quaternion();
    this._flipYQuat = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI);
    this._yawQuat = new THREE.Quaternion();
    this._pitchQuat = new THREE.Quaternion();
    this._upAxis = new THREE.Vector3(0, 1, 0);
    this._rightAxis = new THREE.Vector3(1, 0, 0);

    this._tpWeapons = {};
    this._tpWeaponMesh = null;
    this._buildBody();
    this.applyOutfit(G.profile ? G.profile.outfit : 'ranger');
  }

  // Full articulated 3D Spec-Ops Tactical Operator for Third-Person perspective (Stand, Crouch, Prone + Weapon Grips + Warzone Inspect!)
  _buildBody() {
    const skin = new THREE.MeshStandardMaterial({ color: 0xd2a37e, roughness: 0.72 });
    const jacket = new THREE.MeshStandardMaterial({ color: 0x3b4f3a, roughness: 0.82 });
    const vest = new THREE.MeshStandardMaterial({ color: 0x262c28, roughness: 0.76, metalness: 0.08 });
    const pants = new THREE.MeshStandardMaterial({ color: 0x2c343d, roughness: 0.86 });
    const boots = new THREE.MeshStandardMaterial({ color: 0x1d1b19, roughness: 0.88 });
    const pack = new THREE.MeshStandardMaterial({ color: 0x6b4e30, roughness: 0.84 });
    const hair = new THREE.MeshStandardMaterial({ color: 0x26201a, roughness: 0.88 });
    const gearDark = new THREE.MeshStandardMaterial({ color: 0x1a1e24, roughness: 0.65, metalness: 0.28 });
    const metalMat = new THREE.MeshStandardMaterial({ color: 0x646e78, roughness: 0.4, metalness: 0.65 });
    const visorGlass = new THREE.MeshStandardMaterial({ color: 0x142b3c, roughness: 0.14, metalness: 0.82 });
    const eyeMat = new THREE.MeshBasicMaterial({ color: 0x16191d });
    this.bodyMats = { skin, jacket, vest, pants, boots, pack, hair };

    const root = new THREE.Group();
    root.visible = false;

    const pelvis = new THREE.Group();
    pelvis.position.y = 0.88;
    root.add(pelvis);

    // Tactical Utility Belt with metallic buckle & side gear pouches
    const belt = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.085, 0.27), gearDark);
    belt.position.y = 0.03;
    const buckle = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.07, 0.04), metalMat);
    buckle.position.set(0, 0.03, -0.145);
    const hipPouchL = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.12, 0.12), pack);
    hipPouchL.position.set(-0.24, 0.02, 0.02);
    pelvis.add(belt, buckle, hipPouchL);

    const torso = new THREE.Group();
    pelvis.add(torso);

    // Broad athletic combat jacket + armored neck collar
    const chest = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.56, 0.24), jacket);
    chest.position.y = 0.28; chest.castShadow = true;
    const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.105, 0.125, 0.10, 8), gearDark);
    collar.position.y = 0.57;

    // Layered Tactical Plate Carrier Vest + Shoulder Webbing + 3D Rifle Mag Pouches
    const armor = new THREE.Mesh(new THREE.BoxGeometry(0.47, 0.40, 0.28), vest);
    armor.position.y = 0.31; armor.castShadow = true;
    const plateFront = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.30, 0.045), vest);
    plateFront.position.set(0, 0.33, -0.15);
    const strapL = new THREE.Mesh(new THREE.BoxGeometry(0.085, 0.18, 0.27), gearDark);
    strapL.position.set(-0.145, 0.49, 0);
    const strapR = strapL.clone(); strapR.position.x = 0.145;
    torso.add(chest, collar, armor, plateFront, strapL, strapR);

    // Tactical Chest-Mounted Flashlight on front chest strap (glows bright LED when ON!)
    const lampMount = new THREE.Group();
    lampMount.position.set(0.115, 0.42, -0.18);
    const lampBody = new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.024, 0.095, 8), gearDark);
    lampBody.rotation.x = Math.PI / 2;
    const lampBezel = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.028, 0.024, 8), metalMat);
    lampBezel.rotation.x = Math.PI / 2;
    lampBezel.position.z = -0.048;
    this.chestLampLensMat = new THREE.MeshBasicMaterial({ color: 0x3b444d });
    const lampLens = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.008, 8), this.chestLampLensMat);
    lampLens.rotation.x = Math.PI / 2;
    lampLens.position.z = -0.060;
    const lampEmitter = new THREE.Object3D();
    lampEmitter.position.set(0, 0, -0.075);
    lampMount.add(lampBody, lampBezel, lampLens, lampEmitter);
    torso.add(lampMount);
    this.chestLampEmitter = lampEmitter;

    for (const mx of [-0.105, 0, 0.105]) {
      const magPouch = new THREE.Mesh(new THREE.BoxGeometry(0.085, 0.14, 0.065), gearDark);
      magPouch.position.set(mx, 0.23, -0.175);
      torso.add(magPouch);
    }

    // Tactical Shoulder Radio + Whip Antenna + Assault Pack with Bedroll
    const radio = new THREE.Mesh(new THREE.BoxGeometry(0.075, 0.13, 0.055), gearDark);
    radio.position.set(-0.18, 0.45, -0.155);
    const antenna = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.008, 0.28, 5), metalMat);
    antenna.position.set(-0.19, 0.64, -0.155);
    const backpack = new THREE.Mesh(new THREE.BoxGeometry(0.33, 0.42, 0.17), pack);
    backpack.position.set(0, 0.30, 0.20); backpack.castShadow = true;
    const packTop = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.065, 0.34, 8), gearDark);
    packTop.rotation.z = Math.PI / 2;
    packTop.position.set(0, 0.53, 0.20);
    const packPocket = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.18, 0.06), vest);
    packPocket.position.set(0, 0.22, 0.30);
    torso.add(radio, antenna, backpack, packTop, packPocket);

    // Spec-Ops Head: Sculpted Skull + Tactical Half-Mask + Reflective Goggles + FAST Combat Helmet + NVG Mount + Headset!
    const head = new THREE.Group();
    head.position.set(0, 0.60, 0);
    const skull = new THREE.Mesh(new THREE.BoxGeometry(0.25, 0.26, 0.25), skin);
    skull.position.y = 0.13; skull.castShadow = true;
    const gaiter = new THREE.Mesh(new THREE.BoxGeometry(0.262, 0.115, 0.262), gearDark);
    gaiter.position.set(0, 0.06, -0.005);
    const helmetDome = new THREE.Mesh(new THREE.BoxGeometry(0.29, 0.15, 0.30), vest);
    helmetDome.position.set(0, 0.235, 0.005); helmetDome.castShadow = true;
    const helmetCrown = new THREE.Mesh(new THREE.BoxGeometry(0.25, 0.05, 0.26), vest);
    helmetCrown.position.set(0, 0.31, 0.005);
    const helmetRim = new THREE.Mesh(new THREE.BoxGeometry(0.305, 0.035, 0.315), gearDark);
    helmetRim.position.set(0, 0.175, 0.005);
    const nvgMount = new THREE.Mesh(new THREE.BoxGeometry(0.085, 0.065, 0.055), metalMat);
    nvgMount.position.set(0, 0.24, -0.165);
    const visorFrame = new THREE.Mesh(new THREE.BoxGeometry(0.25, 0.072, 0.05), gearDark);
    visorFrame.position.set(0, 0.155, -0.125);
    const visorLens = new THREE.Mesh(new THREE.BoxGeometry(0.215, 0.052, 0.025), visorGlass);
    visorLens.position.set(0, 0.155, -0.145);
    const earCupL = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.095, 0.085), gearDark);
    earCupL.position.set(-0.155, 0.14, 0.01);
    const earCupR = earCupL.clone(); earCupR.position.x = 0.155;
    const backHair = new THREE.Mesh(new THREE.BoxGeometry(0.255, 0.08, 0.05), hair);
    backHair.position.set(0, 0.13, 0.115);
    const eL = new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.025, 0.02), eyeMat); eL.position.set(-0.055, 0.15, -0.125);
    const eR = eL.clone(); eR.position.x = 0.055;
    head.add(skull, gaiter, helmetDome, helmetCrown, helmetRim, nvgMount, visorFrame, visorLens, earCupL, earCupR, backHair, eL, eR);
    torso.add(head);

    // Articulated Arms (Shoulder Pad -> Upper Arm -> Elbow Pad -> Forearm -> Sculpted Fingered Tactical Hand)
    const makeArm = (side) => {
      const shoulder = new THREE.Group();
      shoulder.position.set(side * 0.295, 0.49, 0);
      const pauldron = new THREE.Mesh(new THREE.BoxGeometry(0.165, 0.13, 0.175), vest);
      pauldron.position.set(side * 0.01, -0.04, 0); pauldron.castShadow = true;
      const upper = new THREE.Mesh(new THREE.BoxGeometry(0.135, 0.28, 0.135), jacket);
      upper.position.y = -0.14; upper.castShadow = true;
      shoulder.add(pauldron, upper);

      const forearm = new THREE.Group();
      forearm.position.y = -0.26;
      const elbowPad = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.075, 0.135), gearDark);
      elbowPad.position.set(0, -0.02, 0.01);
      const lower = new THREE.Mesh(new THREE.BoxGeometry(0.118, 0.24, 0.118), jacket);
      lower.position.y = -0.12; lower.castShadow = true;
      const hand = buildTacticalHand(skin, gearDark, metalMat, side > 0 ? -1 : 1);
      if (side > 0) hand.rotation.y = -Math.PI / 2; // Right hand fingers curl across front of pistol grip & thumb locks top!
      forearm.add(elbowPad, lower, hand);
      shoulder.add(forearm);
      torso.add(shoulder);
      return { shoulder, forearm, hand };
    };
    const rightArm = makeArm(1);
    const leftArm = makeArm(-1);

    // Hidden bloody stumps (arm, neck & legs — revealed ONLY during zombie finisher when zombies tear limbs/head!)
    const stumpMat = new THREE.MeshStandardMaterial({ color: 0x990b0b, roughness: 0.30 });
    const stumpArmR = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.14, 0.14), stumpMat);
    stumpArmR.position.set(0.27, 0.46, 0);
    stumpArmR.visible = false;
    const stumpArmL = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.14, 0.14), stumpMat);
    stumpArmL.position.set(-0.27, 0.46, 0);
    stumpArmL.visible = false;
    const stumpHead = new THREE.Mesh(new THREE.CylinderGeometry(0.095, 0.11, 0.12, 8), stumpMat);
    stumpHead.position.set(0, 0.61, 0);
    stumpHead.visible = false;
    torso.add(stumpArmR, stumpArmL, stumpHead);

    // Weapon socket seated DEAD CENTER inside right hand's palm & curled fingertips (-Z weapon forward aligns with forearm -Y!)
    const weaponMount = new THREE.Group();
    weaponMount.position.set(0, -0.265, 0);
    weaponMount.rotation.x = -Math.PI / 2;
    rightArm.forearm.add(weaponMount);

    // Articulated Legs (Hip -> Thigh + Cargo/Holster -> Tactical Knee Pad -> Shin -> Heavy Combat Boot)
    const makeLeg = (side) => {
      const hip = new THREE.Group();
      hip.position.set(side * 0.128, 0, 0);
      const thigh = new THREE.Mesh(new THREE.BoxGeometry(0.165, 0.44, 0.175), pants);
      thigh.position.y = -0.22; thigh.castShadow = true;
      const cargo = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.16, 0.13), side > 0 ? gearDark : vest);
      cargo.position.set(side * 0.09, -0.19, 0);
      const legStrap = new THREE.Mesh(new THREE.BoxGeometry(0.178, 0.04, 0.186), gearDark);
      legStrap.position.y = -0.19;
      hip.add(thigh, cargo, legStrap);

      const shin = new THREE.Group();
      shin.position.y = -0.43;
      const kneePad = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.10, 0.06), gearDark);
      kneePad.position.set(0, -0.02, -0.075);
      const calf = new THREE.Mesh(new THREE.BoxGeometry(0.148, 0.37, 0.158), pants);
      calf.position.y = -0.185; calf.castShadow = true;
      const bootShaft = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.13, 0.18), boots);
      bootShaft.position.set(0, -0.32, -0.01);
      const boot = new THREE.Mesh(new THREE.BoxGeometry(0.168, 0.11, 0.255), boots);
      boot.position.set(0, -0.40, -0.045); boot.castShadow = true;
      shin.add(kneePad, calf, bootShaft, boot);
      hip.add(shin);
      pelvis.add(hip);
      return { hip, shin };
    };
    const leftLeg = makeLeg(-1);
    const rightLeg = makeLeg(1);

    const stumpLegL = new THREE.Mesh(new THREE.BoxGeometry(0.155, 0.14, 0.165), stumpMat);
    stumpLegL.position.set(-0.128, -0.42, 0);
    stumpLegL.visible = false;
    const stumpLegR = new THREE.Mesh(new THREE.BoxGeometry(0.155, 0.14, 0.165), stumpMat);
    stumpLegR.position.set(0.128, -0.08, 0);
    stumpLegR.visible = false;
    pelvis.add(stumpLegL, stumpLegR);

    // Ensure EVERY player body mesh casts & receives crisp shadows!
    root.traverse((n) => {
      if (n.isMesh) {
        n.castShadow = true;
        n.receiveShadow = true;
      }
    });

    // Invisible shadow-only humanoid proxy so the player casts a realistic full-body shadow even in 1st-person mode!
    const shOnlyMat = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false });
    const fpSh = new THREE.Group();
    const shTorso = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.70, 0.26), shOnlyMat);
    shTorso.position.y = 1.12; shTorso.castShadow = true;
    const shHead = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.28, 0.26), shOnlyMat);
    shHead.position.y = 1.62; shHead.castShadow = true;
    const shArmL = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.62, 0.14), shOnlyMat);
    shArmL.position.set(-0.30, 1.12, -0.04); shArmL.castShadow = true;
    const shArmR = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.62, 0.14), shOnlyMat);
    shArmR.position.set(0.30, 1.12, -0.04); shArmR.castShadow = true;
    const shLegL = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.78, 0.18), shOnlyMat);
    shLegL.position.set(-0.11, 0.39, 0); shLegL.castShadow = true;
    const shLegR = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.78, 0.18), shOnlyMat);
    shLegR.position.set(0.11, 0.39, 0); shLegR.castShadow = true;
    fpSh.add(shTorso, shHead, shArmL, shArmR, shLegL, shLegR);
    fpSh.visible = false;
    this.G.scene.add(fpSh);
    this.fpShadowProxy = fpSh;

    this.G.scene.add(root);
    this.bodyRoot = root;
    this._ikTargetL = new THREE.Vector3();
    this._ikPalmL = new THREE.Vector3();
    this._ikPoleL = new THREE.Vector3(-0.85, -0.45, 0.30);
    this.rig = {
      pelvis, torso, head, weaponMount,
      armR: rightArm.shoulder, forearmR: rightArm.forearm,
      armL: leftArm.shoulder, forearmL: leftArm.forearm,
      stumpArmR, stumpArmL, stumpHead, stumpLegL, stumpLegR,
      legL: leftLeg.hip, shinL: leftLeg.shin,
      legR: rightLeg.hip, shinR: rightLeg.shin,
    };
  }

  applyOutfit(outfitId) {
    if (!this.bodyMats) return;
    const o = getOutfit(outfitId);
    this.bodyMats.skin.color.setHex(o.skin);
    this.bodyMats.jacket.color.setHex(o.jacket);
    this.bodyMats.vest.color.setHex(o.vest);
    this.bodyMats.pants.color.setHex(o.pants);
    this.bodyMats.boots.color.setHex(o.boots);
    this.bodyMats.pack.color.setHex(o.pack);
    this.bodyMats.hair.color.setHex(o.hair);
    if (this.G && this.G.weapons && this.G.weapons.applyOutfit) {
      this.G.weapons.applyOutfit(o);
    }
  }

  setChestLampOn(on) {
    if (this.chestLampLensMat) {
      this.chestLampLensMat.color.setHex(on ? 0xfffce6 : 0x3b444d);
    }
  }

  getChestLampOrigin(out) {
    if (this.bodyRoot && this.bodyRoot.visible && this.chestLampEmitter) {
      this.bodyRoot.updateMatrixWorld(false);
      this.chestLampEmitter.getWorldPosition(out);
      return out;
    }
    const chestH = this.stance === 'prone' ? 0.30 : this.stance === 'crouch' ? 0.82 : 1.32;
    const fx = -Math.sin(this.yaw), fz = -Math.cos(this.yaw);
    return out.set(this.pos.x + fx * 0.16, this.pos.y + chestH, this.pos.z + fz * 0.16);
  }

  syncWeaponMesh(id) {
    if (!this.rig || !this.rig.weaponMount) return;
    if (this._tpWeaponMesh) this.rig.weaponMount.remove(this._tpWeaponMesh);
    const cached = this._tpWeapons[id];
    const glbNow = isWeaponGLBLoaded(id);
    if (!cached || (glbNow && !(cached.userData && cached.userData.glbReady))) {
      this._tpWeapons[id] = createThirdPersonWeaponHolder(id);
    }
    this._tpWeaponMesh = this._tpWeapons[id];
    this.rig.weaponMount.add(this._tpWeaponMesh);
    if (this.G.engine) this.G.engine.applyToObject(this._tpWeaponMesh);
  }

  toggleViewMode() {
    this.viewMode = this.viewMode === 'fp' ? 'tp' : this.viewMode === 'tp' ? 'front' : 'fp';
    // Keep aim yaw/pitch intact when switching perspective during Vehicle Attack Mode or Turret!
    const keepAim = !!(this.vehicle && ((this.vehSeat === 'passenger' && this.vehLeanOut) || this.vehSeat === 'turret'));
    if (!keepAim) {
      this.driverLookYaw = 0;
      this.driverLookPitch = 0;
    }
    if (this.vehicle && this.vehSeat === 'passenger' && this.vehLeanOut && this.G.weapons) {
      this.G.weapons.rig.visible = (this.viewMode === 'fp') && !(this.G.weapons.scoped && this.G.weapons.def.scope);
    }
    if (this.G.ui) {
      if (this.G.ui.syncViewBtn) this.G.ui.syncViewBtn();
      const lang = (this.G.settings && this.G.settings.lang) || 'ar';
      const lbl = this.viewMode === 'tp' ? tr('view_tp', lang)
        : this.viewMode === 'front' ? tr('view_front', lang)
        : tr('view_fp', lang);
      this.G.ui.toast(lbl);
    }
  }

  _ceilingClearance(x = this.pos.x, z = this.pos.z) {
    let ceilY = ceilingHeightAt(this.G.grid, x, z, this.pos.y, 0.24);
    const cInfo = this.G.caves ? this.G.caves.floorInfoAt(x, z, this.pos.y) : null;
    if (cInfo && cInfo.ceilY < ceilY) ceilY = cInfo.ceilY;
    return ceilY - this.pos.y;
  }

  setStance(next) {
    if (this.vehicle || this.hp <= 0) return;
    if (this.downed && next !== 'prone') return;
    if (!EYE_H[next]) return;
    // Prevent standing or crouching up through low staircases, ceilings, or overhangs!
    const needH = BODY_H[next] || BODY_H.stand;
    const curH = BODY_H[this.stance] || BODY_H.stand;
    if (needH > curH) {
      const clear = this._ceilingClearance();
      if (clear < needH + 0.04) {
        if (next === 'stand' && clear >= BODY_H.crouch + 0.04) {
          next = 'crouch';
        } else {
          return;
        }
      }
    }
    this.stance = next;
    if (next !== 'stand') this.sprintToggle = false;
    if (this.G.ui && this.G.ui.syncStanceUI) this.G.ui.syncStanceUI();
    if (this.G.ui && this.G.ui.syncSprintUI) this.G.ui.syncSprintUI();
  }

  toggleCrouch() {
    this.setStance(this.stance === 'crouch' ? 'stand' : 'crouch');
  }

  toggleProne() {
    this.setStance(this.stance === 'prone' ? 'stand' : 'prone');
  }

  toggleSprint(force) {
    if (this.vehicle || this.hp <= 0 || this.downed) return;
    const next = force !== undefined ? !!force : !this.sprintToggle;
    if (next && (this.sprintExhausted || this.stamina < 30)) {
      this.sprintExhausted = true;
      this.sprintToggle = false;
      if (this.G.ui && this.G.ui.syncSprintUI) this.G.ui.syncSprintUI();
      return;
    }
    if (next && this.stance !== 'stand') {
      this.setStance('stand');
      if (this.stance !== 'stand') return; // blocked by low ceiling
    }
    this.sprintToggle = next;
    if (this.G.ui && this.G.ui.syncSprintUI) this.G.ui.syncSprintUI();
  }

  setAutoWalk(on) {
    this.autoWalk = !!on;
    if (this.G.ui && this.G.ui.syncAutoWalkUI) this.G.ui.syncAutoWalkUI();
  }

  load(d) {
    if (!d) return;
    if (d.pos) this.pos.set(d.pos[0], d.pos[1], d.pos[2]);
    this.yaw = d.yaw || 0;
    this.pitch = d.pitch || 0;
    this.hp = d.hp !== undefined ? d.hp : 100;
    this.food = d.food !== undefined ? d.food : 100;
    this.water = d.water !== undefined ? d.water : 100;
    this.stamina = d.stamina !== undefined ? d.stamina : 100;
  }

  toJSON() {
    return {
      pos: [this.pos.x, this.pos.y, this.pos.z],
      yaw: this.yaw,
      pitch: this.pitch,
      hp: Math.round(this.hp),
      food: Math.round(this.food),
      water: Math.round(this.water),
      stamina: Math.round(this.stamina),
    };
  }

  look(dx, dy) {
    const zoomScale = (this.G.weapons && this.G.weapons.scoped) ? (this.G.weapons.def.scope ? 0.32 : 0.65) : 1;
    const sens = (this.G.settings.sens || 0.0024) * zoomScale;
    if (this.vehicle) {
      if (this.vehSeat === 'turret') {
        // Armored Humvee Roof Turret: FULL 360° rotation + realistic gun elevation/depression!
        this.driverLookYaw -= dx * sens;
        this.driverLookPitch = clamp(this.driverLookPitch - dy * sens, -0.52, 0.72);
      } else if (this.vehSeat === 'passenger' && this.vehLeanOut) {
        // Leaning out the passenger door window in Attack Stance: FULL 360° yaw + pitch aiming at zombies!
        this.driverLookYaw -= dx * sens;
        this.driverLookPitch = clamp(this.driverLookPitch - dy * sens, -0.78, 0.85);
      } else if (this.viewMode === 'fp') {
        // 1st-Person Interior Vehicle Look: LEFT & RIGHT ONLY (NO up/down pitch!), locked to car's tilt plane!
        this.driverLookYaw = clamp(this.driverLookYaw - dx * sens, -2.45, 2.45);
        this.driverLookPitch = 0;
      } else {
        // Full 360° orbit camera around vehicle in 3rd-person driving!
        this.driverLookYaw -= dx * sens;
        this.driverLookPitch = clamp(this.driverLookPitch - dy * sens, -0.45, 0.75);
      }
      return;
    }
    this.yaw -= dx * sens;
    this.pitch = clamp(this.pitch - dy * sens, -1.35, 1.35);
    if (Math.hypot(dx, dy) > 14 && this.G.weapons && this.G.weapons.cancelInspect) {
      this.G.weapons.cancelInspect();
    }
  }

  jump() {
    if (this.vehicle || this.hp <= 0 || this.downed) return;
    if (this.swimming) {
      // Smooth upward breaststroke kick toward water surface!
      this.vel.y = 3.8;
      return;
    }
    if (this.stance === 'prone') { this.setStance('crouch'); return; }
    if (this.stance === 'crouch') { this.setStance('stand'); return; }
    if (this.onGround && this.stamina > 8) {
      // Peaks at ~1.60m -> easily vaults over fences (1.18-1.38m), rocks, and onto car hoods/beds/roofs!
      this._airStartY = this.pos.y;
      this._airPeakY = this.pos.y;
      this._airJumped = true;
      this._wasAirborne = true;
      this.vel.y = 8.0;
      this.onGround = false;
      this.stamina = Math.max(0, this.stamina - 8);
      if (this.G.ach) this.G.ach.inc('jumps', 1);
    }
  }

  triggerStumble(dur = 0.75, intensity = 0.65) {
    if (this.hp <= 0 || this.vehicle) return;
    this.stumbleT = Math.max(this.stumbleT || 0, dur);
    this.stumbleIntensity = Math.max(this.stumbleIntensity || 0, clamp(intensity, 0.25, 1.0));
    this.sprintToggle = false;
    this.sprinting = false;
    if (this.G.ui && this.G.ui.syncSprintUI) this.G.ui.syncSprintUI();
  }

  // Exact tiered fall damage: ~2m -> 5%, high (~9.5m) -> 70%, very high (>=13.5m) -> 100%!
  // Zero damage on any jump or drop below ~2 meters (1.95m)!
  computeFallDamage(fallDist) {
    const d = Number(fallDist) || 0;
    if (d < 1.95) return 0;
    if (d <= 2.55) return 5;
    if (d <= 9.50) return Math.round(5 + ((d - 2.55) / 6.95) * 65);
    if (d < 13.50) return Math.round(70 + ((d - 9.50) / 4.0) * 30);
    return 100;
  }

  startHillRoll(sg, fallDist = 1.0) {
    if (this.hp <= 0 || this.vehicle || !sg || sg.mag < 0.30) return false;
    const dirX = -sg.gx / (sg.mag || 1);
    const dirZ = -sg.gz / (sg.mag || 1);
    // Controlled, natural downhill roll velocity (never exaggerated!)
    const initSpd = clamp(2.8 + Math.min(fallDist, 6.0) * 0.45 + sg.mag * 2.1, 3.0, 7.6);
    this.rolling = true;
    this._rollTime = 0;
    this._rollStartY = this.pos.y;
    this._rollInitDrop = Math.max(0, Number(fallDist) || 0);
    this._rollDistAcc = 0;
    this._rollObstacleCd = 0;
    this._rollSameObsCd = 0;
    this._rollLastObsRef = null;
    this._rollBloodCd = 1.35;
    this._rollYaw = Math.atan2(-dirX, -dirZ); // face downhill so somersault rolls FORWARD!
    this.sprintToggle = false;
    this.sprinting = false;
    this.stance = 'stand';
    this._rollVel.set(
      dirX * initSpd + (this._lastMoveVx || 0) * 0.22,
      0,
      dirZ * initSpd + (this._lastMoveVz || 0) * 0.22
    );
    if (this.G.ui && this.G.ui.syncSprintUI) this.G.ui.syncSprintUI();
    if (this.G.mp && typeof this.G.mp.broadcastPhysEvent === 'function') {
      this.G.mp.broadcastPhysEvent('p_roll', {
        on: 1,
        x: Math.round(this.pos.x * 100) / 100,
        y: Math.round(this.pos.y * 100) / 100,
        z: Math.round(this.pos.z * 100) / 100,
      });
    }
    return true;
  }

  _updateHillRoll(dt) {
    const G = this.G;
    const sdt = Math.min(dt, 0.05);
    this._rollTime += sdt;
    if (this._rollObstacleCd > 0) this._rollObstacleCd = Math.max(0, this._rollObstacleCd - sdt);
    if (this._rollSameObsCd > 0) this._rollSameObsCd = Math.max(0, this._rollSameObsCd - sdt);

    const cInfo = G.caves ? G.caves.floorInfoAt(this.pos.x, this.pos.z, this.pos.y) : null;
    const floorBefore = this._floorHeight(this.pos.x, this.pos.z);
    const terrH = G.terrain ? G.terrain.getHeight(this.pos.x, this.pos.z) : floorBefore;
    const onFlatStruct = !!cInfo || floorBefore > terrH + 0.25;
    const sg = (!onFlatStruct && G.terrain && G.terrain.slopeGrad)
      ? G.terrain.slopeGrad(this.pos.x, this.pos.z, 0.7)
      : { gx: 0, gz: 0, mag: 0, nx: 0, ny: 1, nz: 0 };

    // Realistic downhill gravity on steep slopes only (controlled speed, no exaggerated sliding!)
    if (sg.mag >= 0.30) {
      const inv = 1 / (1 + sg.mag * sg.mag);
      const acc = 11.8 * (sg.mag - 0.20) * inv;
      this._rollVel.x += (-sg.gx / sg.mag) * acc * sdt;
      this._rollVel.z += (-sg.gz / sg.mag) * acc * sdt;
    }

    // Natural rolling friction: gentle on steep slopes, brisk recovery once slope eases
    const drag = sg.mag >= 0.36 ? 1.65 : sg.mag >= 0.26 ? 3.8 : 7.2;
    const damp = Math.max(0, 1 - drag * sdt);
    this._rollVel.x *= damp;
    this._rollVel.z *= damp;

    let spd = Math.hypot(this._rollVel.x, this._rollVel.z);
    if (spd > 8.6) {
      const sc = 8.6 / spd;
      this._rollVel.x *= sc;
      this._rollVel.z *= sc;
      spd = 8.6;
    }
    if (spd > 0.6) {
      this._rollYaw = Math.atan2(-this._rollVel.x, -this._rollVel.z);
    }

    const oldX = this.pos.x, oldZ = this.pos.z;
    this.pos.x = clamp(this.pos.x + this._rollVel.x * sdt, -LIMIT, LIMIT);
    this.pos.z = clamp(this.pos.z + this._rollVel.z * sdt, -LIMIT, LIMIT);

    // Total vertical drop since jump/fall peak: ZERO damage unless cumulative drop >= 2.0m!
    const totalDrop = (this._rollInitDrop || 0) + Math.max(0, (this._rollStartY || this.pos.y) - this.pos.y);

    // Check collisions with trees, cacti, rocks, ores & cliff boulders during hill rolling (20% impact damage!)
    const hitCol = resolveCollisions(G.grid, this.pos, 0.48, null, null, this.pos.y, 0.85, 0.35);
    if (hitCol && hitCol.ref) {
      const kind = hitCol.ref.kind;
      const isTreeOrRock = (kind === 'tree' || kind === 'cactus' || kind === 'rock' || kind === 'ore' || kind === 'cave');
      const sameObs = this._rollLastObsRef === hitCol.ref;
      const cdReady = sameObs ? (this._rollSameObsCd <= 0) : (this._rollObstacleCd <= 0);
      if (isTreeOrRock && cdReady && spd >= 1.8) {
        this._rollObstacleCd = 0.55;
        this._rollSameObsCd = 1.35;
        this._rollLastObsRef = hitCol.ref;
        const ox = this.pos.x - (hitCol.x !== undefined ? hitCol.x : this.pos.x);
        const oz = this.pos.z - (hitCol.z !== undefined ? hitCol.z : this.pos.z);
        const olen = Math.hypot(ox, oz) || 1;
        const nx = ox / olen, nz = oz / olen;
        const dot = this._rollVel.x * nx + this._rollVel.z * nz;
        if (dot < 0) {
          this._rollVel.x -= 1.35 * dot * nx;
          this._rollVel.z -= 1.35 * dot * nz;
        }
        const sideSign = (this._rollVel.x * (-nz) + this._rollVel.z * nx) >= 0 ? 1 : -1;
        this._rollVel.multiplyScalar(0.58);
        this._rollVel.x += nx * 1.0 + (-nz) * sideSign * 2.1;
        this._rollVel.z += nz * 1.0 + ( nx) * sideSign * 2.1;

        if (totalDrop >= 1.95) {
          const obsLabel = (kind === 'tree' || kind === 'cactus')
            ? 'الارتطام بشجرة أثناء التدحرج'
            : 'الارتطام بصخرة أثناء التدحرج';
          if (G.audio && G.audio.boneCrunch) {
            G.audio.boneCrunch(0.90, this.pos.x, this.pos.y + 0.45, this.pos.z, 1.25);
          }
          if (G.particles) {
            G.particles.dust(this.pos.x, this.pos.y + 0.25, this.pos.z);
            if (G.particles.bloodSpray && Math.random() < 0.45) {
              G.particles.bloodSpray(this.pos.x, this.pos.y + 0.50, this.pos.z, nx, 1.0, nz, 8, 3.6, false);
            }
          }
          if (G.mp && typeof G.mp.broadcastPhysEvent === 'function') {
            G.mp.broadcastPhysEvent('p_roll_hit', {
              kind,
              x: Math.round(this.pos.x * 100) / 100,
              y: Math.round(this.pos.y * 100) / 100,
              z: Math.round(this.pos.z * 100) / 100,
            });
          }
          this._lastMoveVx = this._rollVel.x;
          this._lastMoveVz = this._rollVel.z;
          this._lastImpactVy = -6.0;
          this.damage(20, obsLabel);
          if (this.hp <= 0) {
            this.rolling = false;
            return;
          }
        }
      }
    }

    const stepD = Math.hypot(this.pos.x - oldX, this.pos.z - oldZ);
    // Only deal ~1% roll damage per meter AFTER total vertical drop reaches >= 2.0 meters!
    if (totalDrop >= 1.95) {
      this._rollDistAcc += stepD;
      while (this._rollDistAcc >= 1.0 && this.hp > 0) {
        this._rollDistAcc -= 1.0;
        this._lastMoveVx = this._rollVel.x;
        this._lastMoveVz = this._rollVel.z;
        this._lastImpactVy = -4.6;
        this.damage(1, 'التدحرج من تلة');
        if (this.hp <= 0) {
          this.rolling = false;
          return;
        }
      }
    }

    // Track ground height & advance FORWARD tumbling rotation
    const floor = this._floorHeight(this.pos.x, this.pos.z);
    if (this.pos.y > floor + 0.65) {
      this.vel.y -= 20 * sdt;
      this.pos.y += this.vel.y * sdt;
      if (this.pos.y <= floor) {
        this.pos.y = floor;
        this.vel.y = 0;
        this.onGround = true;
      } else {
        this.onGround = false;
      }
    } else {
      this.pos.y = floor;
      this.vel.y = 0;
      this.onGround = true;
    }
    this._rollTumble += Math.max(1.8, spd) * sdt * 1.95;

    // Subtle dust + RARE blood droplets (only occasionally when hurt from a >=2m fall, never excessive!)
    this._rollBloodCd -= sdt;
    if (this._rollBloodCd <= 0 && spd > 1.8 && G.particles) {
      this._rollBloodCd = 1.45;
      G.particles.dust(this.pos.x, floor + 0.12, this.pos.z);
      if (totalDrop >= 2.0 && Math.random() < 0.22 && G.particles.bloodPool) {
        G.particles.bloodPool(this.pos.x, floor, this.pos.z, 0.34, false);
      }
    }

    // Enter water cleanly if rolling into river/lake
    if (!cInfo && (WATER - floor) >= 1.12) {
      this.rolling = false;
      this._rollVel.set(0, 0, 0);
      this.swimming = true;
      this.onGround = false;
      if (G.mp && typeof G.mp.broadcastPhysEvent === 'function') G.mp.broadcastPhysEvent('p_roll', { on: 0 });
      return;
    }

    // Come to rest cleanly once slope eases or momentum settles (max 6.5s so never exaggerated!)
    const curSpd = Math.hypot(this._rollVel.x, this._rollVel.z);
    if ((curSpd < 1.35 && sg.mag < 0.30) || curSpd < 0.55 || this._rollTime > 6.5) {
      this.rolling = false;
      this._rollVel.set(0, 0, 0);
      this._lastImpactVy = 0;
      this.triggerStumble(0.40, 0.45);
      if (G.mp && typeof G.mp.broadcastPhysEvent === 'function') G.mp.broadcastPhysEvent('p_roll', { on: 0 });
    }
  }

  startDeathScene(source = '') {
    const G = this.G;
    if (G.structures && typeof G.structures.cancelMoveStructure === 'function') {
      G.structures.cancelMoveStructure(true);
    }
    if (G.ui && typeof G.ui.closeBuildMenu === 'function') {
      G.ui.closeBuildMenu();
    }
    if (G.ui && typeof G.ui.closeTraderShop === 'function') {
      G.ui.closeTraderShop();
    }
    this.deathSceneActive = true;
    this.deathSceneT = 0;
    this.deathSource = source || 'زومبي';
    this._deathShownUI = false;
    this._deathSeverStage = 0;
    this._finisherFlags = 0;
    this._finShake = 0;
    this._finJerkT = 0;
    this._deathFeedT = 0;
    this._deathOrbitYaw = this.yaw + 0.65;
    this._deathBloodCd = 0.25;
    this._deathBounced = false;
    this._deathTumble = 0;
    this._deathRoll = 0;
    this.stumbleT = 0;
    this.rolling = false;
    this._rollVel.set(0, 0, 0);

    // Preserve fall/roll momentum & sample mountain slope so body falls, bounces & slides realistically!
    const impactVy = Math.abs(this._lastImpactVy || this.vel.y || 0);
    const fallSources = ['السقوط من مرتفع', 'التدحرج من تلة', 'الارتطام بشجرة أثناء التدحرج', 'الارتطام بصخرة أثناء التدحرج'];
    const isFall = fallSources.includes(source) || impactVy > 6.5;
    this._deathIsFall = isFall;

    // Multi-zombie choreographed finisher triggers STRICTLY on zombie kills (NEVER on fall/roll/drown/hunger/thirst/bleed!)
    const nonZombieSources = [...fallSources, 'الغرق', 'الجوع', 'العطش', 'نزيف'];
    this._deathZombieFinisher = !isFall && !nonZombieSources.includes(this.deathSource);

    const terr = G.terrain;
    const floorY = this._floorHeight(this.pos.x, this.pos.z);
    const terrH = terr ? terr.getHeight(this.pos.x, this.pos.z) : floorY;
    const onFlatStruct = floorY > terrH + 0.08;
    const sg = (!onFlatStruct && terr && terr.slopeGrad)
      ? terr.slopeGrad(this.pos.x, this.pos.z, 0.7)
      : { gx: 0, gz: 0, mag: 0, nx: 0, ny: 1, nz: 0 };
    this._deathNormal.set(sg.nx, sg.ny, sg.nz).normalize();

    const fx = -Math.sin(this.yaw), fz = -Math.cos(this.yaw);
    if (isFall || sg.mag > 0.30) {
      const slideBoost = clamp(impactVy * 0.36 + sg.mag * 3.8, 1.8, 7.8);
      const downX = sg.mag > 0.05 ? (-sg.gx / sg.mag) : 0;
      const downZ = sg.mag > 0.05 ? (-sg.gz / sg.mag) : 0;
      const vx = clamp((this._lastMoveVx || 0) * 0.65 + downX * slideBoost, -11, 11);
      const vz = clamp((this._lastMoveVz || 0) * 0.65 + downZ * slideBoost, -11, 11);
      const vy = isFall ? clamp(impactVy * 0.24, 1.4, 3.8) : 0.35;
      this._deathVel.set(vx, vy, vz);
      this._deathSpinX = isFall ? (4.8 + Math.min(4.5, impactVy * 0.28)) : 2.6;
      this._deathSpinZ = (Math.random() < 0.5 ? 1 : -1) * (isFall ? 2.8 : 1.4);
    } else {
      // Flat-ground melee/other death: subtle realistic stagger-back collapse
      this._deathVel.set(-fx * 1.15, 0.15, -fz * 1.15);
      this._deathSpinX = 0;
      this._deathSpinZ = 0;
    }

    if (G.weapons) {
      G.weapons.triggerDown = false;
      G.weapons.toggleScope(false);
      G.weapons.rig.visible = false;
    }
    if (this.bodyRoot) {
      this.bodyRoot.visible = true;
      this.bodyRoot.position.copy(this.pos);
      this.bodyRoot.rotation.set(0, this.yaw, 0);
    }
    if (this._tpWeaponMesh) this._tpWeaponMesh.visible = false;
    if (G.particles) {
      if (G.particles.bloodSpray) G.particles.bloodSpray(this.pos.x, this.pos.y + 0.55, this.pos.z, this._deathVel.x * 0.35, 1.2, this._deathVel.z * 0.35, isFall ? 16 : 22, 4.8, true);
      if (G.particles.bloodPool) G.particles.bloodPool(this.pos.x, floorY, this.pos.z, 1.15, true);
      if (isFall && G.particles.dust) G.particles.dust(this.pos.x, floorY + 0.12, this.pos.z);
    }
    if (G.audio && G.audio.boneCrunch) {
      G.audio.boneCrunch(isFall ? 0.98 : 0.86, this.pos.x, this.pos.y + 0.4, this.pos.z, isFall ? 1.55 : 1.25);
    }
    if (G.mp && typeof G.mp.broadcastPhysEvent === 'function') {
      G.mp.broadcastPhysEvent('p_death', {
        x: Math.round(this.pos.x * 100) / 100,
        y: Math.round(this.pos.y * 100) / 100,
        z: Math.round(this.pos.z * 100) / 100,
        yaw: Math.round(this.yaw * 100) / 100,
        vx: Math.round(this._deathVel.x * 10) / 10,
        vy: Math.round(this._deathVel.y * 10) / 10,
        vz: Math.round(this._deathVel.z * 10) / 10,
        fall: isFall ? 1 : 0,
        zf: this._deathZombieFinisher ? 1 : 0,
      });
    }
    if (G.mp && typeof G.mp._sendMyStateNow === 'function') G.mp._sendMyStateNow(true);
  }

  getOutfitColorsHex() {
    const m = this.bodyMats || {};
    return {
      jacket: (m.jacket && m.jacket.color) ? m.jacket.color.getHex() : 0x3b4d3b,
      skin:   (m.skin && m.skin.color) ? m.skin.color.getHex() : 0xd8a67f,
      pants:  (m.pants && m.pants.color) ? m.pants.color.getHex() : 0x2c332d,
      vest:   (m.vest && m.vest.color) ? m.vest.color.getHex() : 0x2b342b,
    };
  }

  // Physical corpse tugging/dragging during multi-zombie finisher (yanks corpse on ground + blood drag trail!)
  applyFinisherTug(dx, dz, strength = 1.0, dragBlood = false) {
    if (!this.deathSceneActive || !this._deathZombieFinisher) return false;
    const len = Math.hypot(dx, dz) || 1;
    const pull = clamp(strength, 0.15, 2.2) * 1.15;
    this._deathVel.x = clamp(this._deathVel.x + (dx / len) * pull, -2.6, 2.6);
    this._deathVel.z = clamp(this._deathVel.z + (dz / len) * pull, -2.6, 2.6);
    this._finJerkT = Math.max(this._finJerkT || 0, 0.18);
    if (dragBlood && this.G.particles && this.G.particles.bloodPool && Math.random() < 0.48) {
      this.G.particles.bloodPool(this.pos.x, this.pos.y, this.pos.z, 0.52, false);
    }
    return true;
  }

  // Choreographed Zombie-Only Finisher Dismemberment Bits (v1.7.9.7: Physical Impulse + Camera Shake + Debris + Synced Real M4A Audio!)
  // bit 1 = Zombie #1 cuts right arm (armR)
  // bit 2 = Zombie #2 takes feet/legs (shinL + legR)
  // bit 4 = Zombie #3 decapitates head & drinks its dripping blood (head)
  // bit 8 = Zombies #4 & #5 brawl over torso then tear armL & devour body
  applyFinisherBit(bit) {
    if (!this.deathSceneActive || !this._deathZombieFinisher) return false;
    if (this._finisherFlags & bit) return false;
    this._finisherFlags |= bit;

    const G = this.G;
    const R = this.rig;
    const cols = this.getOutfitColorsHex();
    const px = this.pos.x, py = this.pos.y, pz = this.pos.z;
    const backX = Math.sin(this.yaw), backZ = Math.cos(this.yaw);
    const rightX = Math.cos(this.yaw), rightZ = -Math.sin(this.yaw);

    if (bit === 1) {
      this._deathSeverStage = Math.max(this._deathSeverStage, 1);
      this._deathVel.x = clamp(this._deathVel.x + rightX * 1.45, -3.2, 3.2);
      this._deathVel.z = clamp(this._deathVel.z + rightZ * 1.45, -3.2, 3.2);
      this._deathVel.y = Math.max(this._deathVel.y, 0.45);
      this._finShake = Math.max(this._finShake || 0, 0.24);
      this._finJerkT = 0.34;
      if (R) {
        if (R.armR) R.armR.visible = false;
        if (R.stumpArmR) R.stumpArmR.visible = true;
      }
      if (G.particles) {
        if (G.particles.bloodSpray) G.particles.bloodSpray(px + rightX * 0.28, py + 0.30, pz + rightZ * 0.28, rightX * 1.8, 2.3, rightZ * 1.8, 26, 5.8, true);
        if (G.particles.bloodPool) G.particles.bloodPool(px, py, pz, 1.55, true);
        if (G.particles.spawnLimb) {
          G.particles.spawnLimb(
            px + rightX * 0.32, py + 0.34, pz + rightZ * 0.32,
            rightX * 3.1 + (Math.random() - 0.5) * 1.8, 3.6 + Math.random() * 1.4, rightZ * 3.1 + (Math.random() - 0.5) * 1.8,
            cols.jacket, [0.11, 0.30, 0.11]
          );
        }
      }
      if (G.audio) {
        if (G.audio.boneCrunch) G.audio.boneCrunch(0.98, px, py + 0.4, pz, 1.45);
        if (G.audio.fleshTear) G.audio.fleshTear(0.96, px, py + 0.4, pz, 1.05);
        if (G.audio.hurt) G.audio.hurt();
      }
    } else if (bit === 2) {
      this._deathSeverStage = Math.max(this._deathSeverStage, 2);
      this._deathVel.x = clamp(this._deathVel.x - backX * 1.85, -3.5, 3.5);
      this._deathVel.z = clamp(this._deathVel.z - backZ * 1.85, -3.5, 3.5);
      this._deathVel.y = Math.max(this._deathVel.y, 0.55);
      this._finShake = Math.max(this._finShake || 0, 0.28);
      this._finJerkT = 0.38;
      if (R) {
        if (R.shinL) R.shinL.visible = false;
        if (R.legR) R.legR.visible = false;
        if (R.stumpLegL) R.stumpLegL.visible = true;
        if (R.stumpLegR) R.stumpLegR.visible = true;
      }
      if (G.particles) {
        if (G.particles.bloodSpray) G.particles.bloodSpray(px - backX * 0.45, py + 0.24, pz - backZ * 0.45, -backX * 1.8, 2.1, -backZ * 1.8, 26, 5.6, true);
        if (G.particles.bloodPool) G.particles.bloodPool(px, py, pz, 1.75, true);
        if (G.particles.spawnLimb) {
          G.particles.spawnLimb(
            px - backX * 0.55, py + 0.24, pz - backZ * 0.55,
            -backX * 3.4 + (Math.random() - 0.5) * 2.0, 3.3 + Math.random() * 1.5, -backZ * 3.4 + (Math.random() - 0.5) * 2.0,
            cols.pants, [0.13, 0.34, 0.13]
          );
        }
      }
      if (G.audio) {
        if (G.audio.boneCrunch) G.audio.boneCrunch(1.0, px, py + 0.4, pz, 1.55);
        if (G.audio.fleshBlood) G.audio.fleshBlood(0.92, px, py + 0.4, pz, 1.40);
        else if (G.audio.fleshTear) G.audio.fleshTear(0.94, px, py + 0.4, pz, 1.05);
      }
    } else if (bit === 4) {
      this._deathSeverStage = Math.max(this._deathSeverStage, 2);
      this._deathVel.x = clamp(this._deathVel.x - backX * 1.35, -3.2, 3.2);
      this._deathVel.z = clamp(this._deathVel.z - backZ * 1.35, -3.2, 3.2);
      this._deathVel.y = Math.max(this._deathVel.y, 0.62);
      this._finShake = Math.max(this._finShake || 0, 0.34);
      this._finJerkT = 0.42;
      if (R) {
        if (R.head) R.head.visible = false;
        if (R.stumpHead) R.stumpHead.visible = true;
      }
      // Dramatic arterial neck blood fountain spraying upward!
      if (G.particles) {
        if (G.particles.bloodSpray) G.particles.bloodSpray(px + backX * 0.36, py + 0.34, pz + backZ * 0.36, 0, 3.5, 0, 32, 6.8, true);
        if (G.particles.bloodPool) G.particles.bloodPool(px, py, pz, 1.95, true);
        if (G.particles.spawnLimb) {
          G.particles.spawnLimb(
            px + backX * 0.42, py + 0.38, pz + backZ * 0.42,
            (Math.random() - 0.5) * 3.0, 4.4 + Math.random() * 1.6, (Math.random() - 0.5) * 3.0,
            0x8f0d0d, [0.12, 0.12, 0.12]
          );
        }
      }
      if (G.audio) {
        if (G.audio.boneCrunch) G.audio.boneCrunch(1.0, px, py + 0.45, pz, 1.70);
        if (G.audio.fleshTear) G.audio.fleshTear(1.0, px, py + 0.45, pz, 1.05);
      }
    } else if (bit === 8) {
      this._deathSeverStage = Math.max(this._deathSeverStage, 2);
      this._deathVel.x = clamp(this._deathVel.x - rightX * 1.40, -3.2, 3.2);
      this._deathVel.z = clamp(this._deathVel.z - rightZ * 1.40, -3.2, 3.2);
      this._deathVel.y = Math.max(this._deathVel.y, 0.40);
      this._finShake = Math.max(this._finShake || 0, 0.25);
      this._finJerkT = 0.36;
      if (R) {
        if (R.armL) R.armL.visible = false;
        if (R.stumpArmL) R.stumpArmL.visible = true;
      }
      if (G.particles) {
        if (G.particles.bloodSpray) G.particles.bloodSpray(px - rightX * 0.26, py + 0.30, pz - rightZ * 0.26, -rightX * 1.7, 2.3, -rightZ * 1.7, 28, 6.2, true);
        if (G.particles.bloodPool) G.particles.bloodPool(px, py, pz, 2.20, true);
        if (G.particles.spawnLimb) {
          G.particles.spawnLimb(
            px - rightX * 0.30, py + 0.32, pz - rightZ * 0.30,
            -rightX * 3.1 + (Math.random() - 0.5) * 1.8, 3.5 + Math.random() * 1.4, -rightZ * 3.1 + (Math.random() - 0.5) * 1.8,
            cols.jacket, [0.11, 0.30, 0.11]
          );
        }
      }
      if (G.audio) {
        if (G.audio.fleshTear) G.audio.fleshTear(0.98, px, py + 0.4, pz, 1.05);
        if (G.audio.fleshBlood) G.audio.fleshBlood(0.95, px, py + 0.4, pz, 1.55);
      }
    }

    if (G.mp && typeof G.mp.broadcastPhysEvent === 'function') {
      G.mp.broadcastPhysEvent('p_finisher', {
        bit,
        flags: this._finisherFlags,
        x: Math.round(px * 100) / 100,
        y: Math.round(py * 100) / 100,
        z: Math.round(pz * 100) / 100,
        jacket: cols.jacket,
        skin: cols.skin,
        pants: cols.pants,
        vest: cols.vest,
      });
      if (bit === 1 || bit === 8) {
        G.mp.broadcastPhysEvent('p_sever', { stage: bit === 1 ? 1 : 2, col: cols.jacket });
      }
    }
    if (G.mp && typeof G.mp._sendMyStateNow === 'function') G.mp._sendMyStateNow(true);
    return true;
  }

  resetAfterRespawn() {
    this.deathSceneActive = false;
    this.deathSceneT = 0;
    this._deathShownUI = false;
    this._deathSeverStage = 0;
    this._deathZombieFinisher = false;
    this._finisherFlags = 0;
    this._finShake = 0;
    this._finJerkT = 0;
    this._deathFeedT = 0;
    this._deathIsFall = false;
    this._deathBounced = false;
    this._deathTumble = 0;
    this._deathRoll = 0;
    this._deathVel.set(0, 0, 0);
    this._deathNormal.set(0, 1, 0);
    this._lastImpactVy = 0;
    this._lastMoveVx = 0;
    this._lastMoveVz = 0;
    this.stumbleT = 0;
    this.stumbleIntensity = 0;
    this.rolling = false;
    this.downed = false;
    this.downHp = 100;
    this.downTimer = 0;
    this._downBloodCd = 0;
    this.reviveState = null;
    this.beingRevivedProg = 0;
    this.beingRevivedBy = '';
    this.beingRevivedT = 0;
    this._rollVel.set(0, 0, 0);
    this._rollTumble = 0;
    this._rollDistAcc = 0;
    this._rollObstacleCd = 0;
    this._rollTime = 0;
    this._wasAirborne = false;
    this._airPeakY = this.pos.y;
    if (this.rig) {
      if (this.rig.head) this.rig.head.visible = true;
      if (this.rig.armR) this.rig.armR.visible = true;
      if (this.rig.armL) this.rig.armL.visible = true;
      if (this.rig.legL) this.rig.legL.visible = true;
      if (this.rig.legR) this.rig.legR.visible = true;
      if (this.rig.shinL) this.rig.shinL.visible = true;
      if (this.rig.shinR) this.rig.shinR.visible = true;
      if (this.rig.stumpHead) this.rig.stumpHead.visible = false;
      if (this.rig.stumpArmR) this.rig.stumpArmR.visible = false;
      if (this.rig.stumpArmL) this.rig.stumpArmL.visible = false;
      if (this.rig.stumpLegL) this.rig.stumpLegL.visible = false;
      if (this.rig.stumpLegR) this.rig.stumpLegR.visible = false;
      this.rig.pelvis.position.set(0, 0.90, 0);
      this.rig.pelvis.rotation.set(0, 0, 0);
      this.rig.torso.rotation.set(0, 0, 0);
      this.rig.head.rotation.set(0, 0, 0);
    }
    if (this.G.zombies && typeof this.G.zombies.clearFinisherProps === 'function') {
      this.G.zombies.clearFinisherProps();
    }
    if (this.bodyRoot) {
      this.bodyRoot.quaternion.identity();
      this.bodyRoot.rotation.set(0, this.yaw, 0);
      this.bodyRoot.visible = this.viewMode !== 'fp';
    }
    if (this._tpWeaponMesh) this._tpWeaponMesh.visible = true;
    if (this.G.mp && typeof this.G.mp._sendMyStateNow === 'function') this.G.mp._sendMyStateNow(true);
  }

  _updateDeathScene(dt) {
    const G = this.G;
    this.deathSceneT += dt;
    const t = this.deathSceneT;
    const sdt = Math.min(dt, 0.05);
    if (this._finShake > 0) this._finShake = Math.max(0, this._finShake - dt * 0.85);
    if (this._finJerkT > 0) this._finJerkT = Math.max(0, this._finJerkT - dt);

    // 1. Realistic gravity, momentum, wall collision, bounce & downhill slope sliding (swept floor check prevents tunneling through thin building/roof slabs!)
    const prevX = this.pos.x, prevY = this.pos.y, prevZ = this.pos.z;
    this._deathVel.y -= 19.0 * sdt;
    this.pos.x = clamp(this.pos.x + this._deathVel.x * sdt, -LIMIT + 2, LIMIT - 2);
    this.pos.z = clamp(this.pos.z + this._deathVel.z * sdt, -LIMIT + 2, LIMIT - 2);
    if (G.grid) {
      resolveCollisions(G.grid, this.pos, 0.42, null, null, prevY, 0.65, 0.30);
    }
    this.pos.y += this._deathVel.y * sdt;

    let floorY = this._floorHeight(this.pos.x, this.pos.z, Math.max(prevY, this.pos.y));
    // During zombie finisher on ANY building/upper floor, never let zombie tugs yank the corpse off a slab edge into the room below!
    if (this._deathZombieFinisher && floorY < prevY - 1.05) {
      const prevFloor = this._floorHeight(prevX, prevZ, prevY);
      if (prevFloor > floorY + 0.85) {
        this.pos.x = prevX;
        this.pos.z = prevZ;
        this._deathVel.x = 0;
        this._deathVel.z = 0;
        floorY = prevFloor;
      }
    }
    const terr = G.terrain;
    const terrH = terr ? terr.getHeight(this.pos.x, this.pos.z) : floorY;
    const onFlatStruct = floorY > terrH + 0.08;
    const sg = (!onFlatStruct && terr && terr.slopeGrad)
      ? terr.slopeGrad(this.pos.x, this.pos.z, 0.7)
      : { gx: 0, gz: 0, mag: 0, nx: 0, ny: 1, nz: 0 };

    let airborne = true;
    if (this.pos.y <= floorY) {
      this.pos.y = floorY;
      if (!this._deathBounced && this._deathVel.y < -3.0) {
        this._deathBounced = true;
        this._deathVel.y = Math.min(3.1, -this._deathVel.y * 0.28);
        this._deathVel.x = this._deathVel.x * 0.62 - sg.gx * 1.45;
        this._deathVel.z = this._deathVel.z * 0.62 - sg.gz * 1.45;
        this._deathSpinX *= 0.5;
        this._deathSpinZ *= 0.5;
        if (G.particles) {
          if (G.particles.dust) G.particles.dust(this.pos.x, floorY + 0.12, this.pos.z);
          if (G.particles.bloodPool) G.particles.bloodPool(this.pos.x, floorY, this.pos.z, 0.95, true);
        }
        if (G.audio && G.audio.boneCrunch) G.audio.boneCrunch(0.75, this.pos.x, floorY + 0.3, this.pos.z, 1.1);
      } else {
        airborne = false;
        this._deathVel.y = 0;
        // Steep mountain/cliff slope: gravity slides the fallen body realistically downhill!
        if (sg.mag > 0.34) {
          const inv = 1 / (1 + sg.mag * sg.mag);
          const slideAcc = 15.8 * (sg.mag - 0.24) * inv;
          this._deathVel.x += (-sg.gx / sg.mag) * slideAcc * sdt;
          this._deathVel.z += (-sg.gz / sg.mag) * slideAcc * sdt;
        }
        const drag = sg.mag > 0.46 ? 1.85 : 5.8;
        const damp = Math.max(0, 1 - drag * sdt);
        this._deathVel.x *= damp;
        this._deathVel.z *= damp;
        const hSpdNow = Math.hypot(this._deathVel.x, this._deathVel.z);
        if (hSpdNow > 11.5) {
          const sc = 11.5 / hSpdNow;
          this._deathVel.x *= sc;
          this._deathVel.z *= sc;
        }
      }
    }

    const hSpd = Math.hypot(this._deathVel.x, this._deathVel.z);
    // Align yaw smoothly toward downhill slide direction when sliding fast down a cliff
    if (!airborne && hSpd > 1.35) {
      const slideYaw = Math.atan2(-this._deathVel.x, -this._deathVel.z);
      let dYaw = slideYaw - this.yaw;
      while (dYaw > Math.PI) dYaw -= Math.PI * 2;
      while (dYaw < -Math.PI) dYaw += Math.PI * 2;
      this.yaw += dYaw * Math.min(1, sdt * 3.8);
      if (Math.random() < sdt * 8 && G.particles) {
        if (G.particles.dust) G.particles.dust(this.pos.x, this.pos.y + 0.12, this.pos.z);
        if (G.particles.bloodPool && Math.random() < 0.35) G.particles.bloodPool(this.pos.x, this.pos.y, this.pos.z, 0.45, false);
      }
    }

    // 2. Check if ANY alive, non-sleeping zombie is ACTUALLY right beside the dead body feeding!
    // (Prevents phantom limb tearing when dying alone from fall damage on a mountain!)
    let hasFeedingZombie = false;
    if (G.zombies && G.zombies.list) {
      for (let i = 0; i < G.zombies.list.length; i++) {
        const z = G.zombies.list[i];
        if (!z.alive || z.sleeping) continue;
        if (Math.hypot(z.pos.x - this.pos.x, z.pos.z - this.pos.z) < 2.65 && Math.abs(z.pos.y - this.pos.y) < 2.3) {
          hasFeedingZombie = true;
          break;
        }
      }
    }
    if (hasFeedingZombie) this._deathFeedT += dt;

    // 3. Orient player body FLUSH onto the exact terrain surface normal (ZERO mountain/cliff clipping!)
    this._dSlopeN.set(sg.nx, sg.ny, sg.nz).normalize();
    this._deathNormal.lerp(this._dSlopeN, Math.min(1, sdt * (airborne ? 4 : 11))).normalize();

    if (this.bodyRoot && this.rig) {
      this.bodyRoot.visible = true;
      // Lift slightly along the surface normal so torso/limbs always rest cleanly ON TOP of steep terrain!
      this.bodyRoot.position.set(
        this.pos.x + this._deathNormal.x * 0.06,
        this.pos.y + this._deathNormal.y * 0.06,
        this.pos.z + this._deathNormal.z * 0.06
      );
      // Orthonormal basis: local +Y = terrain surface normal, local +Z = player backward projected onto slope!
      this._dBasisZ.set(Math.sin(this.yaw), 0, Math.cos(this.yaw));
      this._dBasisX.crossVectors(this._deathNormal, this._dBasisZ);
      if (this._dBasisX.lengthSq() < 1e-4) this._dBasisX.set(1, 0, 0);
      else this._dBasisX.normalize();
      this._dBasisZ.crossVectors(this._dBasisX, this._deathNormal).normalize();
      this._dBasisMat.makeBasis(this._dBasisX, this._deathNormal, this._dBasisZ);
      this.bodyRoot.quaternion.setFromRotationMatrix(this._dBasisMat);

      if (this._tpWeaponMesh) this._tpWeaponMesh.visible = false;
      if (this.fpShadowProxy) this.fpShadowProxy.visible = false;

      const fallF = Math.min(1, t / 0.38);
      const slidingHard = airborne || hSpd > 1.45;
      const agony = hasFeedingZombie
        ? (t < 3.2 ? Math.max(0.14, 1 - t / 3.4) : 0.04)
        : (t < 1.35 ? Math.max(0, 1 - t / 1.35) * 0.32 : 0);
      const jerkF = this._finJerkT > 0 ? Math.sin(this._finJerkT * 42) * Math.min(1, this._finJerkT * 3.5) : 0;
      const R = this.rig;

      if (slidingHard) {
        this._deathTumble += (this._deathSpinX || (hSpd * 1.4)) * sdt;
        this._deathRoll += (this._deathSpinZ || (hSpd * 0.65)) * sdt;
        R.pelvis.position.y = airborne ? 0.42 : 0.22;
        R.pelvis.rotation.x = 1.48 + Math.sin(this._deathTumble) * (airborne ? 0.95 : 0.34);
        R.pelvis.rotation.z = Math.sin(this._deathRoll) * (airborne ? 0.85 : 0.45);
        R.torso.rotation.x = -0.18 + Math.sin(this._deathTumble * 1.3) * 0.25;
        R.torso.rotation.y = Math.cos(this._deathRoll) * 0.28;
        R.head.rotation.x = -0.3 + Math.sin(this._deathTumble * 1.7) * 0.35;
        R.head.rotation.y = Math.sin(this._deathRoll * 1.4) * 0.4;
        R.legL.rotation.x = 0.4 + Math.sin(this._deathTumble * 1.6) * 0.65;
        R.legR.rotation.x = 0.4 - Math.sin(this._deathTumble * 1.6) * 0.65;
        R.shinL.rotation.x = -0.55 - Math.abs(Math.sin(this._deathTumble)) * 0.6;
        R.shinR.rotation.x = -0.55 - Math.abs(Math.cos(this._deathTumble)) * 0.6;
        if (R.armR && R.armR.visible) {
          R.armR.rotation.set(1.5 + Math.cos(this._deathTumble) * 0.8, 0.35, 0.65);
          R.forearmR.rotation.x = 0.55;
        }
        if (R.armL && R.armL.visible) {
          R.armL.rotation.set(1.5 - Math.cos(this._deathTumble) * 0.8, -0.35, -0.65);
          R.forearmL.rotation.x = 0.55;
        }
      } else {
        // Settled naturally along the terrain/slope tangent plane (+ kinetic twitch when zombies tug/sever!)
        R.pelvis.position.y = lerp(R.pelvis.position.y, lerp(0.90, 0.20, fallF) + Math.abs(jerkF) * 0.055, Math.min(1, sdt * 12));
        R.pelvis.rotation.x = lerp(R.pelvis.rotation.x, fallF * 1.50 + jerkF * 0.14, Math.min(1, sdt * 12));
        R.pelvis.rotation.z = lerp(R.pelvis.rotation.z, Math.sin(t * 9.5) * 0.14 * agony + jerkF * 0.24, Math.min(1, sdt * 12));
        R.torso.rotation.x = lerp(R.torso.rotation.x, -0.08 + Math.sin(t * 11.0) * 0.12 * agony + jerkF * 0.18, Math.min(1, sdt * 12));
        R.torso.rotation.y = lerp(R.torso.rotation.y, Math.sin(t * 7.5) * 0.18 * agony + jerkF * 0.26, Math.min(1, sdt * 12));
        R.head.rotation.x = lerp(R.head.rotation.x, -0.20 + Math.sin(t * 14.0) * 0.26 * agony, Math.min(1, sdt * 10));
        R.head.rotation.y = lerp(R.head.rotation.y, 0.22 + Math.sin(t * 10.5) * 0.45 * agony, Math.min(1, sdt * 10));
        R.legL.rotation.x = lerp(R.legL.rotation.x, 0.16 + Math.sin(t * 12.0) * 0.42 * agony, Math.min(1, sdt * 10));
        R.legR.rotation.x = lerp(R.legR.rotation.x, 0.22 - Math.sin(t * 12.0 + 1.1) * 0.42 * agony, Math.min(1, sdt * 10));
        R.shinL.rotation.x = lerp(R.shinL.rotation.x, -0.32 - Math.abs(Math.sin(t * 12.0)) * 0.40 * agony, Math.min(1, sdt * 10));
        R.shinR.rotation.x = lerp(R.shinR.rotation.x, -0.44 - Math.abs(Math.cos(t * 12.0)) * 0.40 * agony, Math.min(1, sdt * 10));
        if (R.armR && R.armR.visible) {
          R.armR.rotation.x = lerp(R.armR.rotation.x, 1.15 + Math.sin(t * 13.0) * 0.60 * agony, Math.min(1, sdt * 10));
          R.armR.rotation.y = 0.28; R.armR.rotation.z = 0.42;
          R.forearmR.rotation.x = lerp(R.forearmR.rotation.x, 0.52 + Math.sin(t * 15.0) * 0.35 * agony, Math.min(1, sdt * 10));
        }
        if (R.armL && R.armL.visible) {
          R.armL.rotation.x = lerp(R.armL.rotation.x, 1.05 - Math.sin(t * 13.0) * 0.60 * agony, Math.min(1, sdt * 10));
          R.armL.rotation.y = -0.32; R.armL.rotation.z = -0.48;
          R.forearmL.rotation.x = lerp(R.forearmL.rotation.x, 0.48 - Math.sin(t * 15.0) * 0.35 * agony, Math.min(1, sdt * 10));
        }
      }

      // 4. Zombie-ONLY finisher dismemberment (NEVER runs on fall, drown, hunger, thirst or bleed deaths!):
      // Multi-zombie swarm roles in zombies.js trigger bits 1 (arm), 2 (legs), 4 (head + blood drinking), 8 (brawlers eating torso).
      // Solo-zombie fallback ensures even a single killer zombie still performs an aggressive maul!
      if (this._deathZombieFinisher && hasFeedingZombie) {
        if (this._deathFeedT >= 0.85 && !(this._finisherFlags & 1)) {
          this.applyFinisherBit(1);
        }
        if (this._deathFeedT >= 2.15 && !(this._finisherFlags & 8)) {
          this.applyFinisherBit(8);
        }
      }
    }

    // Periodic visceral blood spurts ONLY while zombies perform the death finisher
    this._deathBloodCd -= dt;
    if (this._deathZombieFinisher && hasFeedingZombie && this._deathBloodCd <= 0 && t < 4.9 && G.particles && G.particles.bloodSpray) {
      this._deathBloodCd = 0.48;
      if (this._finisherFlags & 4) {
        // Arterial pulse from decapitated neck stump!
        G.particles.bloodSpray(this.pos.x, this.pos.y + 0.32, this.pos.z + 0.25, (Math.random() - 0.5) * 0.8, 2.35, (Math.random() - 0.5) * 0.8, 12, 4.4, true);
      } else {
        G.particles.bloodSpray(
          this.pos.x + (Math.random() - 0.5) * 0.35,
          this.pos.y + 0.24,
          this.pos.z + (Math.random() - 0.5) * 0.35,
          (Math.random() - 0.5) * 1.4, 1.5, (Math.random() - 0.5) * 1.4, 10, 3.8, true
        );
      }
    }

    // Dramatic slow-orbiting death camera framing the full zombie swarm finisher or mountain fall cleanly (+ physical sever shake!)
    const isFullFinisher = !!(this._deathZombieFinisher && (hasFeedingZombie || this._finisherFlags > 0));
    if (G.camera) {
      this._deathOrbitYaw += dt * (isFullFinisher ? 0.36 : 0.42);
      const dist = isFullFinisher ? 3.70 : 3.25;
      const shakeAmp = this._finShake > 0 ? this._finShake * 0.32 : 0;
      const sx = shakeAmp ? Math.sin(t * 58) * shakeAmp : 0;
      const sy = shakeAmp ? Math.cos(t * 71) * shakeAmp * 0.72 : 0;
      const sz = shakeAmp ? Math.sin(t * 49 + 1.3) * shakeAmp : 0;
      const cx = this.pos.x + Math.sin(this._deathOrbitYaw) * dist + sx;
      const cz = this.pos.z + Math.cos(this._deathOrbitYaw) * dist + sz;
      const cg = G.terrain ? G.terrain.getHeight(cx, cz) : this.pos.y;
      const cy = Math.max(cg + 0.82, this.pos.y + (isFullFinisher ? 1.92 : 1.65)) + sy;
      G.camera.position.set(cx, cy, cz);
      G.camera.lookAt(this.pos.x, this.pos.y + (isFullFinisher ? 0.55 : 0.30), this.pos.z);
    }

    // Reveal Game Over / Respawn screen after full finisher (5.2s) or normal/fall death (3.6s)!
    const sceneDur = isFullFinisher ? 5.2 : 3.6;
    if (!this._deathShownUI && t >= sceneDur) {
      this._deathShownUI = true;
      if (G.onDeath) G.onDeath(this.deathSource);
    }
  }

  damage(amt, source = '') {
    if (this.hp <= 0) return;
    const lang = (this.G.settings && this.G.settings.lang) || 'ar';
    if (this.downed) {
      // Further zombie/fall damage while already downed accelerates bleed-out!
      this.downHp = Math.max(0, (this.downHp || 0) - amt * 0.72);
      this.downTimer = this.downHp / 3.35;
      this.hurtFlash = 0.45;
      if (this.G.audio) this.G.audio.hurt();
      if (this.downHp <= 0) {
        this.downed = false;
        this.downTimer = 0;
        this.hp = 0;
        if (this.G.mp && this.G.mp.broadcastDowned) this.G.mp.broadcastDowned(false, 0);
        this.startDeathScene(source || 'نزيف');
      }
      return;
    }

    this.hp = Math.max(0, this.hp - amt);
    this.hurtFlash = 0.55;
    this.G.audio.hurt();
    if (this.reviveState && amt >= 8) {
      this.cancelRevive(false);
    }
    if (this.hp <= 0) {
      const hasCoopFriend = !!(this.G.mp && this.G.mp.remotePlayers && this.G.mp.remotePlayers.size > 0);
      if (hasCoopFriend && !this.downed) {
        if (this.vehicle) this.exitVehicle();
        this.cancelRevive(true);
        this.downed = true;
        this.downHp = 100;
        this.downTimer = 30;
        this._downBloodCd = 1.6;
        this.beingRevivedProg = 0;
        this.beingRevivedBy = '';
        this.beingRevivedT = 0;
        this.hp = 1;
        this.stance = 'prone';
        this.sprinting = false;
        this.sprintToggle = false;
        this.autoWalk = false;
        this.rolling = false;
        if (this.G.weapons) {
          this.G.weapons.triggerDown = false;
          this.G.weapons.toggleScope(false);
        }
        if (this.G.ui) {
          if (this.G.ui.syncStanceUI) this.G.ui.syncStanceUI();
          if (this.G.ui.syncSprintUI) this.G.ui.syncSprintUI();
          if (this.G.ui.syncAutoWalkUI) this.G.ui.syncAutoWalkUI();
          this.G.ui.toast(tr('downed_toast', lang) || '🩸 سقطت في وضع المصاب! يمكنك الزحف ببطء حتى يعالجك صديقك بالدواء');
        }
        if (this.G.mp && this.G.mp.broadcastDowned) this.G.mp.broadcastDowned(true, this.downHp);
        if (this.G.mp && this.G.mp._sendMyStateNow) this.G.mp._sendMyStateNow(true);
        return;
      }
      this.downed = false;
      this.downTimer = 0;
      this.downHp = 0;
      if (this.vehicle) this.exitVehicle();
      this.startDeathScene(source);
    }
  }

  getReviveMedicine() {
    const inv = this.G && this.G.inv;
    if (!inv || !inv.has) return null;
    if (inv.has('bandage', 1)) return { id: 'bandage', healHp: 45, name: ITEMS.bandage.name, icon: ITEMS.bandage.icon };
    if (inv.has('medkit', 1)) return { id: 'medkit', healHp: 75, name: ITEMS.medkit.name, icon: ITEMS.medkit.icon };
    return null;
  }

  startRevive(peer) {
    if (!peer || !peer.downed || this.downed || this.vehicle || this.hp <= 0) return false;
    const lang = (this.G.settings && this.G.settings.lang) || 'ar';
    if (this.reviveState && this.reviveState.peerId === peer.id) return true;
    const med = this.getReviveMedicine();
    if (!med) {
      if (this.G.audio && this.G.audio.empty) this.G.audio.empty();
      if (this.G.ui) this.G.ui.toast(tr('revive_need_med', lang) || '⚠️ تحتاج ضمادة 🩹 أو حقيبة إسعاف 💊 لمعالجة صديقك!');
      return false;
    }
    this.reviveState = {
      peerId: peer.id,
      peerName: peer.name || '',
      medId: med.id,
      medIcon: med.icon,
      medName: med.name,
      healHp: med.healHp,
      elapsed: 0,
      duration: 2.5,
      _txAcc: 0,
    };
    this.sprintToggle = false;
    this.sprinting = false;
    if (this.stance === 'stand') this.setStance('crouch');
    if (this.G.audio && this.G.audio.pickup) this.G.audio.pickup();
    if (this.G.mp && this.G.mp.broadcastReviveProgress) {
      this.G.mp.broadcastReviveProgress(peer.id, 0.02, med.id);
    }
    return true;
  }

  cancelRevive(silent = false) {
    const st = this.reviveState;
    if (!st) return;
    this.reviveState = null;
    if (this.G.mp && this.G.mp.broadcastReviveProgress) {
      this.G.mp.broadcastReviveProgress(st.peerId, -1, st.medId);
    }
    if (!silent && this.G.ui) {
      const lang = (this.G.settings && this.G.settings.lang) || 'ar';
      this.G.ui.toast(tr('revive_cancelled', lang) || '⚠️ تم إلغاء المعالجة — ابقَ قريباً من صديقك');
    }
  }

  _updateReviveChannel(dt) {
    const st = this.reviveState;
    if (!st) return;
    const G = this.G;
    const mp = G.mp;
    const rp = mp && mp.remotePlayers ? mp.remotePlayers.get(st.peerId) : null;
    if (!rp || !rp.downed || this.downed || this.vehicle || this.hp <= 0) {
      this.cancelRevive(true);
      return;
    }
    const dist = Math.hypot(rp.pos.x - this.pos.x, rp.pos.z - this.pos.z);
    if (dist > 4.2 || !G.inv || !G.inv.has(st.medId, 1)) {
      this.cancelRevive(false);
      return;
    }
    st.elapsed += dt;
    st._txAcc += dt;
    const prog = clamp(st.elapsed / st.duration, 0, 1);
    if (st._txAcc >= 0.24 && mp && mp.broadcastReviveProgress) {
      st._txAcc = 0;
      mp.broadcastReviveProgress(st.peerId, prog, st.medId);
    }
    if (st.elapsed >= st.duration) {
      this.reviveState = null;
      G.inv.remove(st.medId, 1);
      if (G.ui && G.ui.updateHotbar) G.ui.updateHotbar();
      rp.downed = false;
      rp.downHp = 100;
      rp.hp = st.healHp;
      if (mp && mp.broadcastRevive) mp.broadcastRevive(st.peerId, st.medId, st.healHp);
      if (G.audio && G.audio.pickup) G.audio.pickup();
      if (G.ui) {
        const lang = (G.settings && G.settings.lang) || 'ar';
        const lbl = tr('revive_done_rescuer', lang) || '💚 عالجت صديقك';
        G.ui.toast(`${lbl} ${st.peerName} (${st.medIcon} ${st.medName})!`);
      }
    }
  }

  revive(byName = '', healHp = 45, medId = 'bandage') {
    if (!this.downed) return false;
    const lang = (this.G.settings && this.G.settings.lang) || 'ar';
    this.downed = false;
    this.downHp = 100;
    this.downTimer = 0;
    this.beingRevivedProg = 0;
    this.beingRevivedBy = '';
    this.beingRevivedT = 0;
    this.hp = clamp(Number(healHp) || 45, 25, 100);
    this.stance = 'stand';
    if (this.G.audio) this.G.audio.pickup();
    if (this.G.ui) {
      if (this.G.ui.syncStanceUI) this.G.ui.syncStanceUI();
      const medDef = ITEMS[medId];
      const medTag = medDef ? ` (${medDef.icon})` : '';
      const base = tr('revive_done_self', lang) || '💚 تم علاجك وإنعاشك بواسطة';
      this.G.ui.toast(byName ? `${base} ${byName}${medTag}!` : '💚 تم إنعاشك!');
    }
    if (this.G.mp && this.G.mp.broadcastDowned) this.G.mp.broadcastDowned(false, 100);
    if (this.G.mp && this.G.mp._sendMyStateNow) this.G.mp._sendMyStateNow(true);
    return true;
  }

  fireHumveeTurret() {
    const v = this.vehicle;
    const G = this.G;
    if (!v || !v.hasTurret || this.vehSeat !== 'turret' || (v.turretCd || 0) > 0 || (v.turretReloadT || 0) > 0) return false;
    if ((v.turretMag || 0) <= 0) {
      this.reloadHumveeTurret();
      return false;
    }

    v.turretMag = Math.max(0, (v.turretMag || 0) - 1);
    v.turretCd = 0.105; // Realistic heavy machine gun full-auto cadence (~570 RPM)
    v.turretRecoil = 0.125;
    v.turretFlashT = 0.055;

    // Subtle realistic heavy-MG recoil kick
    this.driverLookPitch = clamp(this.driverLookPitch + 0.0065, -0.52, 0.72);
    this.driverLookYaw += (Math.random() - 0.5) * 0.005;

    v.root.updateMatrixWorld(true);
    const dir = new THREE.Vector3(0, 0, -1).applyQuaternion(G.camera.quaternion).normalize();
    // Slight realistic automatic MG dispersion
    dir.x += (Math.random() - 0.5) * 0.016;
    dir.y += (Math.random() - 0.5) * 0.016;
    dir.z += (Math.random() - 0.5) * 0.016;
    dir.normalize();

    const origin = G.camera.position.clone();
    const muzzlePos = new THREE.Vector3(v.pos.x, v.pos.y + 2.38, v.pos.z);
    if (v.turretMuzzle) {
      v.turretMuzzle.getWorldPosition(muzzlePos);
    }

    if (G.audio && G.audio.shot) G.audio.shot('m60');
    if (G.zombies && G.zombies.alertNoise) G.zombies.alertNoise(v.pos.x, v.pos.z, 64);

    // Hit detection against glass, bosses, zombies, cave dwellers, animals & terrain
    const maxDist = 115;
    let hitDist = maxDist;
    let hitPoint = origin.clone().addScaledVector(dir, maxDist);

    if (G.events && G.events.hitGlassRay) G.events.hitGlassRay(origin, dir, maxDist);
    let didHit = false;
    if (G.events && G.events.hitBossRay && G.events.hitBossRay(origin, dir, maxDist, 58)) {
      didHit = true;
      if (G.ui && G.ui.flashHit) G.ui.flashHit(true);
    }
    const zhit = G.zombies && G.zombies.raycast ? G.zombies.raycast(origin, dir, hitDist) : null;
    if (zhit && zhit.zombie && zhit.dist < hitDist) {
      hitDist = zhit.dist;
      hitPoint = zhit.point ? zhit.point.clone() : origin.clone().addScaledVector(dir, hitDist);
      if (G.zombies.damage) G.zombies.damage(zhit.zombie, 58, zhit.head, dir.x * 4.2, dir.z * 4.2, hitPoint);
      if (G.ui && G.ui.flashHit) G.ui.flashHit(!!zhit.head);
      didHit = true;
    }
    if (!didHit && G.caves && G.caves.raycastDwellers) {
      const dhit = G.caves.raycastDwellers(origin, dir, hitDist);
      if (dhit && dhit.dweller) {
        hitDist = dhit.dist;
        hitPoint = dhit.point ? dhit.point.clone() : origin.clone().addScaledVector(dir, hitDist);
        if (G.caves.damageDweller) G.caves.damageDweller(dhit.dweller, 58, dhit.head);
        if (G.ui && G.ui.flashHit) G.ui.flashHit(!!dhit.head);
        didHit = true;
      }
    }
    if (!didHit && G.animals && G.animals.raycast) {
      const ahit = G.animals.raycast(origin, dir, hitDist);
      if (ahit && ahit.animal) {
        hitDist = ahit.dist;
        hitPoint = ahit.point ? ahit.point.clone() : origin.clone().addScaledVector(dir, hitDist);
        G.animals.damage(ahit.animal, 58, ahit.head, dir.x * 3.5, dir.z * 3.5, hitPoint);
        if (G.ui && G.ui.flashHit) G.ui.flashHit(!!ahit.head);
      }
    }

    if (G.particles) {
      G.particles.burst(muzzlePos.x, muzzlePos.y, muzzlePos.z, 0xfacc15, 5, 3.2, 1.5, 0.12, 0.08);
      if (G.particles.tracer) G.particles.tracer(muzzlePos, hitPoint, 0xfef08a);
      if (!didHit && G.particles.spark) G.particles.spark(hitPoint.x, hitPoint.y, hitPoint.z);
    }
    if (G.mp && typeof G.mp.broadcastShoot === 'function') {
      G.mp.broadcastShoot('m60', muzzlePos, hitPoint);
    }
    if (v.turretMag <= 0 && G.inv && G.inv.count && G.inv.count('ammo_rifle') > 0) {
      this.reloadHumveeTurret();
    }
    return true;
  }

  reloadHumveeTurret() {
    const v = this.vehicle;
    const G = this.G;
    if (!v || !v.hasTurret || this.vehSeat !== 'turret') return false;
    const maxMag = v.turretMaxMag || 250;
    if ((v.turretReloadT || 0) > 0 || (v.turretMag || 0) >= maxMag) return false;
    const avail = G.inv && G.inv.count ? G.inv.count('ammo_rifle') : 0;
    if (avail <= 0) {
      if (G.audio && G.audio.empty) G.audio.empty();
      if (G.ui) G.ui.toast(tr('turret_no_ammo') || '⚠️ لا توجد ذخيرة بندقية (M4) لإعادة تلقيم مدفع المدرعة!');
      return false;
    }
    v.turretReloadT = v.turretReloadDur || 2.6;
    if (G.audio && G.audio.reload) G.audio.reload();
    if (G.ui) G.ui.toast(tr('turret_reloading') || '🔄 جاري إعادة تلقيم المدفع المدرع (250 طلقة)...');
    return true;
  }

  _finishTurretReload(v) {
    if (!v || !v.hasTurret) return;
    const G = this.G;
    const maxMag = v.turretMaxMag || 250;
    const need = Math.max(0, maxMag - (v.turretMag || 0));
    const avail = G.inv && G.inv.count ? G.inv.count('ammo_rifle') : 0;
    const take = Math.min(need, avail);
    if (take > 0) {
      G.inv.remove('ammo_rifle', take);
      v.turretMag = (v.turretMag || 0) + take;
      if (G.audio && G.audio.pickup) G.audio.pickup();
      if (G.ui && G.ui.updateHotbar) G.ui.updateHotbar();
    }
  }

  _isVehicleSeatOccupiedByRemote(v, seatIdx) {
    const mp = this.G.mp;
    if (!mp || !mp.remotePlayers || !this.G.vehicles) return false;
    const vIdx = this.G.vehicles.list.indexOf(v);
    if (vIdx < 0) return false;
    for (const rp of mp.remotePlayers.values()) {
      if (rp.vehIdx === vIdx && Number(rp.vehSeat || 0) === seatIdx) return true;
    }
    if (seatIdx === 0 && v.remoteDriverId) return true;
    return false;
  }

  switchVehicleSeat(targetIdx) {
    const v = this.vehicle;
    if (!v || this.hp <= 0) return false;
    const seats = v.seats || [];
    const idx = Number(targetIdx);
    if (!Number.isInteger(idx) || idx < 0 || idx >= seats.length) return false;
    if (idx === this.vehSeatIdx) return true;
    if (this._isVehicleSeatOccupiedByRemote(v, idx)) {
      if (this.G.audio && this.G.audio.empty) this.G.audio.empty();
      if (this.G.ui) this.G.ui.toast(tr('seat_occupied') || '⚠️ هذا المقعد مشغول بلاعب آخر!');
      return false;
    }
    const nextSeat = seats[idx];
    const role = nextSeat.role || (idx === 0 ? 'driver' : 'passenger');

    this.vehSeatIdx = idx;
    this.vehSeat = role;
    this.vehLeanOut = false;
    this.turretTriggerDown = false;
    this.driverLookYaw = 0;
    this.driverLookPitch = 0;

    v.driver = (role === 'driver');
    v.passengerLocal = (role !== 'driver');
    if (role === 'driver' && this.G.sky && this.G.sky.isNight && !v.lights) {
      this.G.vehicles.toggleLights(v);
    }

    if (this.G.weapons) {
      this.G.weapons.triggerDown = false;
      this.G.weapons.toggleScope(false);
      this.G.weapons.rig.visible = false;
    }
    if (this.G.audio && this.G.audio.pickup) this.G.audio.pickup();
    if (this.G.ui) {
      this.G.ui.setDriveUI(true, role);
      if (this.G.ui.syncVehicleSeatsUI) this.G.ui.syncVehicleSeatsUI();
      if (role === 'turret') {
        this.G.ui.toast(tr('seat_turret_toast') || '🔫 انتقلت لمدفع المدرعة (250 طلقة — ذخيرة M4)!');
      } else if (role === 'driver') {
        this.G.ui.toast(tr('seat_driver_toast') || '🛞 انتقلت لمقعد السائق');
      } else {
        this.G.ui.toast(`${tr('seat_pass_toast') || '👤 انتقلت للمقعد'} ${idx + 1}`);
      }
    }
    if (this.G.mp && typeof this.G.mp._sendMyStateNow === 'function') {
      this.G.mp._sendMyStateNow(true);
    }
    return true;
  }

  consume(id) {
    const def = ITEMS[id];
    if (!def || !this.G.inv.has(id)) return false;
    if (def.type !== 'food' && def.type !== 'med') return false;
    this.G.inv.remove(id, 1);
    if (def.heal) this.hp = Math.min(100, this.hp + def.heal);
    if (def.food) this.food = Math.min(100, this.food + def.food);
    if (def.water) this.water = Math.min(100, this.water + def.water);
    if (def.stamina) this.stamina = Math.min(100, this.stamina + def.stamina);
    if (def.water && !def.food) this.G.audio.drink();
    else this.G.audio.eat();
    if (this.G.ach) this.G.ach.inc('consumed', 1);
    this.G.ui.toast(`استخدمت ${def.name}`);
    return true;
  }

  enterVehicle(v, seat = 'auto') {
    if (this.vehicle || !v || this.downed || this.hp <= 0) return;
    const seats = v.seats && v.seats.length ? v.seats : [{ idx: 0, role: 'driver' }, { idx: 1, role: 'passenger' }];
    let seatIdx = 0;
    if (seat === 'passenger') {
      seatIdx = seats.findIndex((s, i) => i > 0 && !this._isVehicleSeatOccupiedByRemote(v, i));
      if (seatIdx < 0) seatIdx = Math.min(1, seats.length - 1);
    } else if (seat === 'turret') {
      const ti = seats.findIndex(s => s.role === 'turret');
      seatIdx = ti >= 0 ? ti : 0;
    } else if (seat === 'auto') {
      if (this._isVehicleSeatOccupiedByRemote(v, 0)) {
        seatIdx = seats.findIndex((s, i) => i > 0 && !this._isVehicleSeatOccupiedByRemote(v, i));
        if (seatIdx < 0) {
          if (this.G.ui) this.G.ui.toast(tr('veh_full') || '⚠️ المركبة ممتلئة بالكامل!');
          return;
        }
      } else {
        seatIdx = 0;
      }
    }
    const resolvedSeat = (seats[seatIdx] && seats[seatIdx].role) || (seatIdx === 0 ? 'driver' : 'passenger');
    if (this.G.props && this.G.props.heldFuelPump && this.G.props.detachFuelPump) {
      this.G.props.detachFuelPump(this.G.props.heldFuelPump);
    }
    this.vehicle = v;
    this.vehSeatIdx = seatIdx;
    this.vehSeat = resolvedSeat;
    this.vehLeanOut = false;
    this.turretTriggerDown = false;
    this.stance = 'stand';
    this.swimming = false;
    this.underwater = false;
    this.rolling = false;
    this._rollVel.set(0, 0, 0);
    this.sprinting = false;
    this.sprintToggle = false;
    this.autoWalk = false;
    this.driverLookYaw = 0;
    this.driverLookPitch = 0;
    this._fpVehInit = false;
    if (resolvedSeat !== 'driver') {
      v.driver = false;
      v.passengerLocal = true;
    } else {
      v.driver = true;
      v.passengerLocal = false;
      if (this.G.sky.isNight && !v.lights) this.G.vehicles.toggleLights(v);
    }
    this.bodyRoot.visible = false;
    // Immediately hide first-person hand/weapon & scope & placement ghost while inside cabin!
    if (this.G.weapons) {
      this.G.weapons.triggerDown = false;
      this.G.weapons.toggleScope(false);
      this.G.weapons.rig.visible = false;
    }
    if (this.G.structures) {
      if (this.G.structures.cancelMoveStructure) this.G.structures.cancelMoveStructure(true);
      this.G.structures.updateGhost(null, this);
    }
    if (this.G.ui && this.G.ui.closeBuildMenu) this.G.ui.closeBuildMenu();
    this.G.audio.setEngine(true, v.speed || 0);
    this.G.ui.setDriveUI(true, resolvedSeat);
    if (this.G.ui.syncVehicleSeatsUI) this.G.ui.syncVehicleSeatsUI();
    if (this.G.ui.syncStanceUI) this.G.ui.syncStanceUI();
    if (this.G.ui.syncSprintUI) this.G.ui.syncSprintUI();
    if (this.G.ui.syncAutoWalkUI) this.G.ui.syncAutoWalkUI();
    if (resolvedSeat === 'turret') {
      this.G.ui.toast(tr('seat_turret_toast') || '🔫 ركبت مدفع المدرعة (250 طلقة — ذخيرة M4)!');
    } else if (resolvedSeat === 'passenger') {
      this.G.ui.toast(`🚗 ركبت في ${v.name} (مقعد ${seatIdx + 1})! اضغط «🔫 هجوم من النافذة» أو بدّل مقعدك`);
    } else {
      this.G.ui.toast(`ركبت ${v.name} — بدّل المقاعد من الأسفل على اليمين`);
    }
    if (this.G.vehicles && this.G.vehicles.syncSideWindows) this.G.vehicles.syncSideWindows();
    if (this.G.mp && typeof this.G.mp._sendMyStateNow === 'function') {
      this.G.mp._sendMyStateNow(true);
    }
  }

  toggleVehicleLean(force) {
    if (!this.vehicle || this.vehSeat !== 'passenger' || this.hp <= 0) return false;
    const next = force !== undefined ? !!force : !this.vehLeanOut;
    if (this.vehLeanOut === next) return next;
    this.vehLeanOut = next;
    this.driverLookPitch = 0;
    if (next) {
      if (this.G.weapons) {
        this.G.weapons.rig.visible = (this.viewMode === 'fp') && !(this.G.weapons.scoped && this.G.weapons.def.scope);
      }
      if (this.G.ui && this.G.ui.syncPassengerLeanUI) this.G.ui.syncPassengerLeanUI(true);
      this.G.ui.toast(tr('veh_lean_on') || '🔫 خرجت من نافذة السيارة في وضعية الهجوم! يمكنك تبديل المنظور والتصويب');
    } else {
      if (this.G.weapons) {
        this.G.weapons.triggerDown = false;
        this.G.weapons.toggleScope(false);
        this.G.weapons.rig.visible = false;
      }
      if (this.G.ui && this.G.ui.syncPassengerLeanUI) this.G.ui.syncPassengerLeanUI(false);
      this.G.ui.toast(tr('veh_lean_off') || '🚗 عدت للداخل وأُغلقت النافذة');
    }
    if (this.G.vehicles && this.G.vehicles.syncSideWindows) this.G.vehicles.syncSideWindows();
    if (this.G.mp && typeof this.G.mp._sendMyStateNow === 'function') {
      this.G.mp._sendMyStateNow(true);
    }
    return this.vehLeanOut;
  }

  exitVehicle() {
    const v = this.vehicle;
    if (!v) return;
    const wasDriver = this.vehSeat === 'driver';
    if (!wasDriver) {
      v.passengerLocal = false;
    } else {
      v.driver = false;
    }
    this.vehicle = null;
    this.vehSeat = null;
    this.vehSeatIdx = 0;
    this.vehLeanOut = false;
    this.turretTriggerDown = false;
    this._fpVehInit = false;
    const sideSign = !wasDriver ? -1 : 1;
    const lx = Math.cos(v.yaw) * 2.5 * sideSign, lz = -Math.sin(v.yaw) * 2.5 * sideSign;
    this.pos.set(v.pos.x + lx, this.G.terrain.getHeight(v.pos.x + lx, v.pos.z + lz), v.pos.z + lz);
    this.yaw = v.yaw + Math.PI;
    this.pitch = 0;
    if (this.G.weapons) {
      this.G.weapons.triggerDown = false;
      this.G.weapons.toggleScope(false);
      this.G.weapons.rig.visible = this.hp > 0 && this.viewMode === 'fp';
    }
    this.G.audio.setEngine(false, 0);
    this.G.ui.setDriveUI(false);
    if (this.G.ui && this.G.ui.syncVehicleSeatsUI) this.G.ui.syncVehicleSeatsUI();
    if (this.G.vehicles && this.G.vehicles.syncSideWindows) this.G.vehicles.syncSideWindows();
    if (this.G.mp && typeof this.G.mp._sendMyStateNow === 'function') {
      this.G.mp._sendMyStateNow(true);
    }
  }

  // Drop an item from player inventory onto the ground (visible & pickable by both you and co-op friends!)
  dropItem(itemId, amount = 1) {
    const G = this.G;
    if (!G || !G.inv || !G.props || !itemId || itemId === 'hands') return false;
    const have = G.inv.count ? G.inv.count(itemId) : (G.inv.items[itemId] || 0);
    const n = Math.min(have, Math.max(1, Math.floor(Number(amount) || 1)));
    if (n <= 0) return false;
    G.inv.remove(itemId, n);
    if (G.weapons && G.weapons.current === itemId && !(G.inv.items[itemId] > 0)) {
      G.weapons.equip('hands');
    }
    const fx = -Math.sin(this.yaw), fz = -Math.cos(this.yaw);
    const sy = this.pos.y + 1.05;
    let sx = this.pos.x + fx * 0.65;
    let sz = this.pos.z + fz * 0.65;
    let fwdSpd = 2.1;
    if (G.props._hitsDropWall && G.props._hitsDropWall(sx, sz, sy)) {
      sx = this.pos.x + fx * 0.22;
      sz = this.pos.z + fz * 0.22;
      fwdSpd = 0.7;
    }
    const baseFloor = this._floorHeight(this.pos.x, this.pos.z);
    let d = null;
    try {
      d = G.props.spawnDrop(itemId, n, sx, sy, sz, {
        vx: fx * fwdSpd + (Math.random() - 0.5) * 0.35,
        vy: 3.2,
        vz: fz * fwdSpd + (Math.random() - 0.5) * 0.35,
        floorY: baseFloor,
      });
    } catch (err) {
      console.error('dropItem failed', itemId, err);
    }
    if (!d) {
      G.inv.add(itemId, n);
      if (G.ui) G.ui.updateHotbar();
      return false;
    }
    if (G.audio) G.audio.pickup();
    if (G.ui) {
      const def = ITEMS[itemId];
      const lang = (G.settings && G.settings.lang) || 'ar';
      G.ui.toast(`${tr('toast_dropped', lang)} ${def ? def.icon + ' ' + def.name : itemId} ×${n}`);
      G.ui.updateHotbar();
    }
    if (d && G.mp && G.mp.broadcastLootSpawn) G.mp.broadcastLootSpawn(d);
    return true;
  }

  interact() {
    if (this.hp <= 0 || this.downed) return;
    if (this.vehicle) { this.exitVehicle(); return; }
    const t = this.interactTarget;
    if (!t) return;
    const G = this.G;
    if (t.kind === 'revive' && t.peer) {
      this.startRevive(t.peer);
      return;
    }
    if (t.kind === 'airdrop') {
      if (G.events && G.events.openAirdrop) G.events.openAirdrop();
      return;
    }
    if (t.kind === 'trader') {
      if (G.events && G.events.isTraderClosed && G.events.isTraderClosed()) {
        if (G.ui) G.ui.toast('🌙 محل التاجر مغلق ليلاً! عُد في الصباح للشراء.', 3.5);
        return;
      }
      if (G.ui && G.ui.openTraderShop) G.ui.openTraderShop();
      return;
    }
    if (t.kind === 'drop') {
      const taken = G.props.takeDrop(t);
      if (taken) {
        G.audio.pickup();
        G.inv.add(taken.itemId, taken.count);
        G.ui.gainToast(taken.itemId, taken.count);
        G.ui.updateHotbar();
        if (G.mp && G.mp.broadcastLootTake) G.mp.broadcastLootTake(taken.id, taken.itemId, taken.count);
      }
      return;
    }
    if (t.kind === 'crate') {
      const loot = G.props.lootCrate(t);
      if (loot) {
        G.audio.pickup();
        const burstCol = t.table === 'red' ? 0xfacc15 : t.table === 'green' ? 0x4ade80 : 0xfbbf24;
        if (G.particles) G.particles.burst(t.x, t.y + 0.75, t.z, burstCol, 22, 4.5, 5.5, 0.85, 0.28);
        const lang = (G.settings && G.settings.lang) || 'ar';
        if (t.table === 'red') G.ui.toast(tr('toast_crate_red', lang));
        else G.ui.toast(tr('toast_crate_open', lang));
        // Fortnite-style fountain pop aimed toward the player so items NEVER clip behind walls or through floors!
        const entries = Object.entries(loot);
        const spawned = [];
        const toPx = this.pos.x - t.x;
        const toPz = this.pos.z - t.z;
        const toAng = Math.atan2(toPx, toPz);
        for (let i = 0; i < entries.length; i++) {
          const [id, n] = entries[i];
          const spread = entries.length > 1 ? ((i / (entries.length - 1)) - 0.5) * 1.15 : 0;
          const ang = toAng + spread + (Math.random() - 0.5) * 0.18;
          const spd = 1.05 + Math.random() * 0.65;
          const sx = t.x + Math.sin(ang) * 0.35;
          const sz = t.z + Math.cos(ang) * 0.35;
          const d = G.props.spawnDrop(id, n, sx, t.y + 0.68, sz, {
            vx: Math.sin(ang) * spd,
            vy: 3.7 + Math.random() * 0.9,
            vz: Math.cos(ang) * spd,
            floorY: t.y,
          });
          if (d) spawned.push(d);
        }
        if (G.mp && G.mp.broadcastChestOpen) G.mp.broadcastChestOpen(t.id, spawned);
      } else {
        G.ui.toast(`${tr('toast_crate_empty', (G.settings && G.settings.lang) || 'ar')} ${G.ui.fmtTime(t.respawnT)}`);
      }
    } else if (t.kind === 'bush') {
      const loot = G.props.harvestBush(t);
      if (loot) {
        G.audio.pickup();
        for (const [id, n] of Object.entries(loot)) { G.inv.add(id, n); G.ui.gainToast(id, n); }
      }
    } else if (t.kind === 'ore') {
      const toolDef = G.weapons ? G.weapons.def : ITEMS.hands;
      const res = G.props.hitOre(t, toolDef);
      if (res) {
        const pCol = t.type === 2 ? 0xffd54f : t.type === 1 ? 0xd0dae5 : 0x333840;
        G.particles.burst(t.x, t.y + 0.5, t.z, pCol, 10, 3.0, 4, 0.5, 0.3);
        G.audio.mine();
        for (const [id, n] of Object.entries(res.gained)) { G.inv.add(id, n); G.ui.gainToast(id, n); }
      }
    } else if (t.kind === 'fish') {
      const res = G.props.catchFish(t);
      if (res) {
        G.particles.burst(t.x, t.y, t.z, 0x8be6ff, 10, 3.0, 4, 0.5, 0.3);
        G.audio.pickup();
        for (const [id, n] of Object.entries(res)) { G.inv.add(id, n); G.ui.gainToast(id, n); }
        G.ui.toast('🐟 اصطدت سمكة طازجة تحت الماء!');
      }
    } else if (t.kind === 'bag') {
      const loot = G.props.takeBag(t);
      G.audio.pickup();
      for (const [id, n] of Object.entries(loot)) { G.inv.add(id, n); G.ui.gainToast(id, n); }
    } else if (t.kind === 'corpse') {
      const data = G.props.lootCorpse(t);
      if (data) {
        G.audio.pickup();
        for (const [id, n] of Object.entries(data.items || {})) {
          if (id === 'hands' || n <= 0) continue;
          G.inv.add(id, n);
        }
        for (const [gid, m] of Object.entries(data.mag || {})) {
          G.inv.mag[gid] = Math.max(G.inv.mag[gid] || 0, m);
        }
        for (const [tid, dv] of Object.entries(data.dur || {})) {
          if (dv > 0) G.inv.dur[tid] = dv;
        }
        G.ui.updateHotbar();
        G.save();
        if (G.ach) G.ach.inc('corpsesRecovered', 1);
        G.ui.toast('💀 استعدت جميع أغراضك من جثتك!');
      }
    } else if (t.kind === 'door') {
      if (G.props && G.props.toggleDoor) G.props.toggleDoor(t);
    } else if (t.kind === 'fuel_pump') {
      if (G.props && G.props.interactFuelPump) G.props.interactFuelPump(t);
    } else if (t.kind === 'fuel_cap' && t.vehicle) {
      if (G.props && G.props.attachNozzleToVehicle) G.props.attachNozzleToVehicle(t.vehicle);
    } else if (t.kind === 'vehicle') {
      if (G.props && G.props.heldFuelPump && G.props.attachNozzleToVehicle) {
        G.props.attachNozzleToVehicle(t);
      } else {
        this.enterVehicle(t);
      }
    } else if (t.kind === 'structure' && t.type === 'workbench') {
      G.ui.toggleCraft(true);
    } else if (t.kind === 'animal') {
      G.animals.shear(t.animal);
    } else if (t.kind === 'structure' && t.type === 'bed') {
      this.trySleep();
    }
  }

  trySleep(fromNet = false) {
    const G = this.G;
    const sky = G.sky;
    if (!sky || this.hp <= 0) return false;
    if (sky.bloodMoon) { G.ui.toast('🩸 لا يمكنك النوم أثناء القمر الأحمر! الزومبي في هيجان'); return false; }
    if (!sky.isNight) { G.ui.toast('☀️ لا يمكنك النوم إلا في الليل'); return false; }
    if (!fromNet && G.zombies && G.zombies.list) {
      for (const z of G.zombies.list) {
        if (!z.alive || z.sleeping) continue;
        if (Math.hypot(z.pos.x - this.pos.x, z.pos.z - this.pos.z) < 22) { G.ui.toast('⚠️ لا يمكنك النوم، هناك أعداء قريبون!'); return false; }
      }
    }
    if (this._sleeping) return false;
    this._sleeping = true;
    let ov = document.getElementById('sleep-fade');
    if (!ov) {
      ov = document.createElement('div');
      ov.id = 'sleep-fade';
      ov.style.cssText = 'position:fixed;inset:0;background:#000;opacity:0;pointer-events:none;z-index:9999;transition:opacity 1.1s ease;display:flex;align-items:center;justify-content:center;color:#cfd8ff;font-size:28px;font-family:inherit';
      document.body.appendChild(ov);
    }
    ov.textContent = '💤';
    requestAnimationFrame(() => { ov.style.opacity = '1'; });
    setTimeout(() => {
      if (!fromNet) {
        sky.skipToMorning();
        this.hp = Math.min(100, this.hp + 30);
        this.stamina = 100;
        this.food = Math.max(5, this.food - 10);
        this.water = Math.max(5, this.water - 10);
        if (G.mp && G.mp.broadcastSleep) G.mp.broadcastSleep();
        if (G.save) G.save();
      }
      if (G.ui) { G.ui.toast('🌅 نمت جيداً وتخطيت الليل'); if (G.ui.updateHotbar) G.ui.updateHotbar(); }
      ov.style.opacity = '0';
      this._sleeping = false;
    }, 1800);
    return true;
  }

  _floorHeight(x, z, refY = this.pos.y) {
    const cInfo = this.G.caves ? this.G.caves.floorInfoAt(x, z, refY) : null;
    let h = cInfo ? cInfo.floorY : this.G.terrain.getHeight(x, z);
    const cols = this.G.grid.query(x, z, 2.2);
    const maxStep = refY + 0.42;
    const bodyH = BODY_H[this.stance] || BODY_H.stand;
    for (let i = 0; i < cols.length; i++) {
      const c = cols[i];
      if (c.disabled || c.top === undefined || c.top > maxStep) continue;
      if (cInfo && c.top > cInfo.ceilY + 0.5) continue; // ignore surface objects on mountain top when underground!
      if (c.minY !== undefined && refY + bodyH <= c.minY) continue;
      if (c.minY !== undefined && refY < c.minY - 0.45) continue;
      const pad = c.solid ? 0.24 : 0.0;
      if (pointInCollider(x, z, c, pad) && c.top > h) h = c.top;
    }
    return h;
  }

  // Real walkable floor/stair/roof height beneath a camera XZ point so camera NEVER sinks beneath stairs!
  _cameraFloorAt(x, z, refY) {
    const cInfo = this.G.caves ? this.G.caves.floorInfoAt(x, z, refY) : null;
    let h = cInfo ? cInfo.floorY : this.G.terrain.getHeight(x, z);
    const cols = this.G.grid.query(x, z, 1.8);
    const maxSurf = refY + 0.34;
    for (let i = 0; i < cols.length; i++) {
      const c = cols[i];
      if (c.disabled || c.top === undefined || c.top > maxSurf) continue;
      if (cInfo && c.top > cInfo.ceilY + 0.5) continue;
      if (c.minY !== undefined && refY < c.minY - 0.35) continue;
      if (pointInCollider(x, z, c, 0.14) && c.top > h) h = c.top;
    }
    return h;
  }

  _findInteractable() {
    if (this.vehicle || this.downed) return null;
    const fx = -Math.sin(this.yaw), fz = -Math.cos(this.yaw);
    const eyeY = this.pos.y + this.eyeH;

    // Co-Op Medical Revive has top priority whenever standing near a downed teammate (within 3.6m)!
    if (this.G.mp && this.G.mp.remotePlayers) {
      let bestPeer = null, bestPeerD = 3.6;
      for (const rp of this.G.mp.remotePlayers.values()) {
        if (!rp.downed || (rp.deathStage || 0) > 0) continue;
        const d = Math.hypot(rp.pos.x - this.pos.x, rp.pos.z - this.pos.z);
        if (d < bestPeerD && Math.abs(rp.pos.y - this.pos.y) < 2.6) {
          bestPeerD = d;
          bestPeer = rp;
        }
      }
      if (bestPeer) {
        return { kind: 'revive', peer: bestPeer, x: bestPeer.pos.x, y: bestPeer.pos.y, z: bestPeer.pos.z };
      }
    }

    // When holding a Gas Station fuel hose nozzle, prioritize a nearby vehicle's dedicated fuel filler cap!
    if (this.G.props && this.G.props.heldFuelPump && this.G.vehicles && this.G.vehicles.list) {
      let bestCap = null, bestCapD = 3.8;
      for (const v of this.G.vehicles.list) {
        if (!v || v.hp <= 0) continue;
        const cp = v.getFuelCapWorldPos ? v.getFuelCapWorldPos(new THREE.Vector3()) : v.pos;
        const dCap = Math.hypot(cp.x - this.pos.x, cp.z - this.pos.z);
        const dVeh = Math.hypot(v.pos.x - this.pos.x, v.pos.z - this.pos.z);
        const dEff = Math.min(dCap, dVeh + 0.35);
        if (dEff < bestCapD && Math.abs(v.pos.y - this.pos.y) < 2.5) {
          bestCapD = dEff;
          bestCap = { kind: 'fuel_cap', vehicle: v, x: cp.x, y: cp.y, z: cp.z };
        }
      }
      if (bestCap) return bestCap;
    }

    const cols = this.G.grid.query(this.pos.x + fx * 1.4, this.pos.z + fz * 1.4, 4.8);
    let best = null, bestScore = Infinity;
    const seen = new Set();
    for (const c of cols) {
      if (c.disabled || !c.ref) continue;
      const r = c.ref;
      if (seen.has(r)) continue;
      seen.add(r);
      if (r.kind === 'bush' && r.harvested >= 0) continue;
      if (r.kind === 'ore' && !r.alive) continue;
      if (r.kind === 'door' && r.broken) continue;
      const isWorkbench = r.kind === 'structure' && (r.type === 'workbench' || r.type === 'bed');
      if (!isWorkbench && !['crate', 'bush', 'bag', 'corpse', 'vehicle', 'ore', 'airdrop', 'trader', 'door', 'fuel_pump'].includes(r.kind)) continue;
      const tx = r.kind === 'vehicle' ? r.pos.x : (r.x !== undefined ? r.x : c.x);
      const tz = r.kind === 'vehicle' ? r.pos.z : (r.z !== undefined ? r.z : c.z);
      const ty = r.kind === 'vehicle' ? r.pos.y : (r.y !== undefined ? r.y : this.pos.y);
      if (Math.abs(ty - this.pos.y) > ((r.kind === 'ore' || r.kind === 'trader') ? 2.8 : 2.2)) continue;
      const d = Math.hypot(tx - this.pos.x, tz - this.pos.z);
      const maxD = r.kind === 'trader' ? 4.6 : r.kind === 'vehicle' ? 4.2 : r.kind === 'corpse' ? 3.4 : (isWorkbench || r.kind === 'fuel_pump') ? 3.4 : r.kind === 'door' ? 3.1 : r.kind === 'ore' ? 3.3 : 2.9;
      if (d > maxD) continue;
      const dot = ((tx - this.pos.x) * fx + (tz - this.pos.z) * fz) / (d || 1);
      if (dot < 0.05 && d > (r.kind === 'trader' ? 2.8 : 1.7)) continue;
      // Strict Line-of-Sight check: NEVER allow opening crates/bags/vehicles through solid walls!
      // Exempt 'trader' because the Trader cabin's own front serving counter & porch pillars sit right at its window!
      if (r.kind !== 'ore' && r.kind !== 'door' && r.kind !== 'fuel_pump' && r.kind !== 'trader' && !hasLineOfSight(this.G.grid, this.pos.x, this.pos.z, tx, tz, eyeY, ty + 0.55, r)) continue;
      const score = d - dot * 0.8 - (r.kind === 'trader' ? 0.65 : r.kind === 'corpse' ? 0.5 : r.kind === 'door' ? 0.35 : r.kind === 'fuel_pump' ? 0.45 : 0);
      if (score < bestScore) { bestScore = score; best = r; }
    }
    if (this.G.animals && !best) {
      const sh = this.G.animals.findShearable(this.pos.x, this.pos.z, fx, fz);
      if (sh) return { kind: 'animal', animal: sh, x: sh.pos.x, y: sh.pos.y, z: sh.pos.z };
    }
    // Underwater close fish catching via interact button too!
    if ((this.swimming || this.underwater) && this.G.props && this.G.props.fish) {
      for (const f of this.G.props.fish) {
        if (!f.alive) continue;
        const d3 = Math.hypot(f.x - this.pos.x, f.y - eyeY, f.z - this.pos.z);
        if (d3 < 2.6 && d3 < bestScore) { bestScore = d3; best = f; }
      }
    }
    // Crosshair-precise targeting for physical ground loot drops (selects the EXACT item under center crosshair!)
    if (this.G.props && this.G.props.drops && this.G.props.drops.length) {
      const cp = Math.cos(this.pitch), sp = Math.sin(this.pitch);
      const rx = fx * cp, ry = sp, rz = fz * cp;
      let bestDrop = null;
      let bestDropScore = Infinity;
      for (const d of this.G.props.drops) {
        d.highlighted = false;
        const dx = d.x - this.pos.x;
        const dy = (d.y + 0.30) - eyeY;
        const dz = d.z - this.pos.z;
        const dist = Math.hypot(dx, dy, dz);
        if (dist > 4.2 || dist < 0.05) continue;
        const proj = dx * rx + dy * ry + dz * rz;
        if (proj < 0.15) continue;
        const cosAng = proj / dist;
        // Center-crosshair cone (~24° max, strongly preferring the item directly under the crosshair!)
        if (cosAng < 0.91 && dist > 1.8) continue;
        const perp = Math.sqrt(Math.max(0, dist * dist - proj * proj));
        if (perp > 0.72) continue;
        if (dist > 2.4 && !hasLineOfSight(this.G.grid, this.pos.x, this.pos.z, d.x, d.z, eyeY, d.y + 0.45, null)) continue;
        const score = perp * 3.8 + dist * 0.25;
        if (score < bestDropScore) {
          bestDropScore = score;
          bestDrop = d;
        }
      }
      if (bestDrop) {
        bestDrop.highlighted = true;
        // Prefer directly aimed ground drop over nearby crates/bushes when crosshair is right on it!
        if (!best || bestDropScore < 1.35) best = bestDrop;
      }
    }
    return best;
  }

  // Animate full articulated 3rd-person Spec-Ops operator for Stand, Crouch, Prone + Pro Weapon Holds + Warzone Idle Inspect!
  _animateBody(dt, moving, sprinting, speed) {
    const G = this.G;
    const showBody = !this.vehicle && this.hp > 0 && (this.viewMode === 'tp' || this.viewMode === 'front') && !(G.weapons && G.weapons.scoped && G.weapons.def.scope);
    this.bodyRoot.visible = showBody;
    if (!showBody) return;

    const R = this.rig;
    const st = this.stance;
    const w = G.weapons;
    const wid = w ? w.current : 'hands';
    const swing = w && w.swingT > 0 ? Math.sin((w.swingT / 0.34) * Math.PI) : 0;
    const rec = w ? w.recoil : 0;
    const rate = Math.min(1, dt * 14);
    const isTwoHandGun = ['shotgun', 'rifle', 'm4', 'm60', 'sniper'].includes(wid);
    const isProne = st === 'prone';
    const isSwim = this.swimming;

    if (isSwim) {
      this.animT += dt * (moving ? (sprinting ? 9.5 : 7.0) : 3.2);
    } else if (moving) {
      const animRate = isProne ? 5.2 : st === 'crouch' ? 7.0 : (sprinting ? 12.5 : 8.5);
      this.animT += dt * animRate;
    }
    const sw = (moving || isSwim) ? Math.sin(this.animT) : 0;
    const cw = (moving || isSwim) ? Math.cos(this.animT) : 0;
    const breathe = Math.sin(performance.now() * 0.0024);

    // Default target joint angles
    let pelY = 0.88, pelRX = 0, pelRZ = 0;
    let torsoRX = 0, torsoRY = 0;
    let headRX = clamp(this.pitch * 0.55, -0.5, 0.5);
    let headRY = 0;
    let legLRX = 0, legRRX = 0, legLRZ = 0, legRRZ = 0, shinLRX = 0, shinRRX = 0;
    let armRRX = 0, armRRY = 0, armRRZ = 0, foreRRX = 0.15;
    let armLRX = 0, armLRY = 0, armLRZ = 0, foreLRX = 0.15;
    let mountRX = isProne ? -Math.PI / 2 - 0.15 : -Math.PI / 2;
    let mountRY = 0, mountRZ = 0;

    // 1. Stance & Locomotion (Swimming/Diving, Bladed Combat Stance, Crouch Walk & Prone Belly Crawl!)
    if (isSwim) {
      if (moving) {
        // Horizontal freestyle / diving posture tilting smoothly with look dive angle!
        const diveTilt = clamp(this._swimPitch, -0.85, 0.72);
        pelY = 0.92 + Math.sin(this.animT * 0.5) * 0.04;
        pelRX = -1.36 + diveTilt * 0.85; // pitches head-down when diving, tilts up when rising to surface!
        pelRZ = sw * 0.14;
        torsoRX = 0.12;
        torsoRY = sw * 0.16;
        headRX = 0.92 - diveTilt * 0.35;
        // Continuous rhythmic flutter kicks
        const kick = Math.sin(this.animT * 1.85);
        legLRX = kick * 0.44 - 0.12;
        legRRX = -kick * 0.44 - 0.12;
        shinLRX = -Math.max(0, -kick) * 0.55 - 0.14;
        shinRRX = -Math.max(0, kick) * 0.55 - 0.14;
      } else {
        // Treading water upright near surface (gentle scissor kicks & floating bob!)
        pelY = 0.88 + breathe * 0.05;
        pelRX = -0.24;
        torsoRX = -0.10;
        const tread = Math.sin(this.animT);
        legLRX = 0.25 + tread * 0.36;
        legRRX = 0.25 - tread * 0.36;
        shinLRX = -0.52 - Math.max(0, -tread) * 0.28;
        shinRRX = -0.52 - Math.max(0, tread) * 0.28;
      }
    } else if (st === 'stand') {
      if (!this.onGround) {
        pelY = 0.88;
        torsoRX = -0.08;
        legLRX = 0.45; shinLRX = -0.60;
        legRRX = -0.25; shinRRX = -0.45;
      } else if (moving) {
        pelY = 0.88 + Math.abs(cw) * 0.04;
        torsoRX = sprinting ? -0.18 : -0.06;
        const amp = sprinting ? 0.85 : 0.58;
        legLRX = sw * amp;
        legRRX = -sw * amp;
        shinLRX = Math.min(0, -Math.max(0, -sw) * amp * 1.15 - 0.08);
        shinRRX = Math.min(0, -Math.max(0, sw) * amp * 1.15 - 0.08);
        torsoRY = sw * 0.08 + (isTwoHandGun && !sprinting ? 0.14 : 0);
        headRY = -torsoRY * 0.7;
      } else {
        // Pro Athletic Bladed Combat Stance (realistic Call of Duty / Spec-Ops planted idle!)
        pelY = 0.865 + breathe * 0.008;
        torsoRX = -0.05;
        torsoRY = (isTwoHandGun || wid === 'pistol' || wid === 'bow') ? 0.24 : 0.14;
        headRY = -torsoRY * 0.85;
        legLRX = 0.14; shinLRX = -0.18; legLRZ = -0.045;
        legRRX = -0.14; shinRRX = -0.14; legRRZ = 0.045;
      }
    } else if (st === 'crouch') {
      // Deep stealth crouch + smooth crouched stride
      pelY = 0.54 + (moving ? Math.abs(cw) * 0.03 : breathe * 0.006);
      torsoRX = -0.34;
      headRX = 0.32 + clamp(this.pitch * 0.55, -0.45, 0.45);
      if (moving) {
        legLRX = 0.92 + sw * 0.48;
        legRRX = 0.92 - sw * 0.48;
        shinLRX = -1.32 - Math.max(0, -sw) * 0.35;
        shinRRX = -1.32 - Math.max(0, sw) * 0.35;
        pelRZ = sw * 0.05;
        torsoRY = sw * 0.1 + 0.14;
        headRY = -torsoRY * 0.6;
      } else {
        torsoRY = 0.20;
        headRY = -0.16;
        legLRX = 0.88; legRRX = 0.72;
        shinLRX = -1.35; shinRRX = -1.25;
      }
    } else {
      // PRONE & DOWNED CRAWLING: body cleanly ABOVE ground (pelY = 0.24, zero floor-sinking!),
      // smooth alternating elbow-and-knee military crawl when moving, labored wounded pose when downed & still!
      const isDown = !!this.downed;
      pelY = isDown ? (0.23 + breathe * 0.012) : 0.24;
      pelRX = -1.44;
      torsoRX = isDown ? (0.20 + breathe * 0.03) : 0.22;
      headRX = (isDown ? 1.06 : 1.16) + clamp(this.pitch * 0.35, -0.32, 0.32);
      if (moving) {
        const c = sw;
        const cPos = Math.max(0, c);
        const cNeg = Math.max(0, -c);
        pelRZ = c * 0.10;
        torsoRY = -c * 0.14;
        headRY = c * 0.10;
        // Contralateral knee-drive crawl (cleanly above ground, smooth hip flare)
        legLRZ = -0.14 - cNeg * 0.28;
        legRRZ =  0.14 + cPos * 0.28;
        legLRX = cNeg * 0.46;
        legRRX = cPos * 0.46;
        shinLRX = -0.14 - cNeg * 0.62;
        shinRRX = -0.14 - cPos * 0.62;
      } else {
        pelRZ = isDown ? (0.06 + breathe * 0.025) : 0;
        torsoRY = isDown ? -0.06 : 0;
        legLRZ = -0.12; legRRZ = 0.12;
        legLRX = isDown ? 0.10 : 0.04;
        legRRX = isDown ? 0.14 : 0.04;
        shinLRX = isDown ? -0.26 : -0.14;
        shinRRX = isDown ? -0.32 : -0.14;
      }
    }

    // 2. Pro Tactical Weapon-Holding Poses across Swimming, Standing, Crouching, AND Prone!
    const aimP = clamp(this.pitch, -0.85, 0.85);

    if (isSwim) {
      if (moving) {
        // Real alternating freestyle / breaststroke swimming arm strokes!
        armRRX = 1.95 + sw * 1.15;
        armRRZ = 0.28 + Math.max(0, cw) * 0.45;
        foreRRX = 0.35 + Math.max(0, -sw) * 0.55;
        armLRX = 1.95 - sw * 1.15;
        armLRZ = -0.28 - Math.max(0, -cw) * 0.45;
        foreLRX = 0.35 + Math.max(0, sw) * 0.55;
        if (swing > 0) { armRRX = 2.1 + swing * 0.65; foreRRX = 0.25; }
      } else {
        // Gentle treading-water sculling strokes with both arms
        armRRX = 0.55 + sw * 0.32; armRRZ = 0.48 + cw * 0.22; foreRRX = 0.55;
        armLRX = 0.55 - sw * 0.32; armLRZ = -0.48 - cw * 0.22; foreLRX = 0.55;
      }
    } else if (isProne) {
      const isDown = !!this.downed;
      const c = moving ? sw : 0;
      if (isDown) {
        if (moving) {
          // Smooth alternating wounded belly-crawl: forearms plant cleanly above floor & pull forward!
          armLRX = 2.38 + c * 0.42; armLRY = -0.16; armLRZ = -0.34 - Math.max(0, c) * 0.14; foreLRX = 0.92 - c * 0.34;
          armRRX = 2.38 - c * 0.42; armRRY =  0.16; armRRZ =  0.34 + Math.max(0, -c) * 0.14; foreRRX = 0.92 + c * 0.34;
        } else {
          // Downed wounded idle: braced weakly on left elbow, right hand clutching chest/ground!
          armLRX = 2.28; armLRY = -0.22; armLRZ = -0.38; foreLRX = 1.05;
          armRRX = 1.92; armRRY =  0.44; armRRZ =  0.22; foreRRX = 1.28;
        }
      } else if (moving) {
        // Smooth tactical army low-crawl with natural alternating forearm pull (zero arm-clipping!)
        armLRX = 2.38 + c * 0.42; armLRY = -0.18; armLRZ = -0.34 - Math.max(0, c) * 0.14; foreLRX = 0.90 - c * 0.32;
        armRRX = 2.38 - c * 0.36; armRRY =  0.18; armRRZ =  0.32 + Math.max(0, -c) * 0.12; foreRRX = 0.88 + c * 0.28;
      } else if (wid === 'hands') {
        armLRX = 2.36; armLRZ = -0.36; foreLRX = 0.88;
        armRRX = 2.36; armRRZ =  0.36; foreRRX = 0.88;
        if (swing > 0) { armRRX += swing * 0.45; foreRRX -= swing * 0.4; }
      } else if (isTwoHandGun || wid === 'pistol' || wid === 'bow') {
        armRRX = 2.38 + aimP * 0.40 - rec * 0.25;
        armRRY = 0.22; armRRZ = 0.22; foreRRX = 0.62 + rec * 0.2;
        armLRX = 2.46 + aimP * 0.40 - rec * 0.2;
        armLRY = -0.46; armLRZ = -0.18; foreLRX = 0.58;
      } else {
        armRRX = 2.34 - swing * 0.9;
        armRRZ = 0.32; foreRRX = 0.68 + swing * 0.5;
        armLRX = 2.38; armLRZ = -0.36; foreLRX = 0.86;
      }
    } else {
      const crouchComp = st === 'crouch' ? 0.32 : 0;
      const sniperAiming = wid === 'sniper' && ((w && (w.scoped || w.triggerDown || w.recoil > 0.05 || w.reloadT > 0)) || isProne || st === 'crouch');
      const sniperOnShoulder = wid === 'sniper' && !sniperAiming && !isSwim && !this.rolling;

      if (wid === 'hands') {
        if (moving) {
          const amp = sprinting ? 0.85 : 0.48;
          armLRX = -sw * amp + crouchComp * 0.5; foreLRX = 0.24 + (sprinting ? 0.65 : 0.14);
          armRRX = sw * amp + crouchComp * 0.5; foreRRX = 0.24 + (sprinting ? 0.65 : 0.14);
        } else {
          // Athletic ready combat guard instead of stiff arms!
          armRRX = 0.32 + crouchComp * 0.4 + breathe * 0.02; armRRY = 0.14; armRRZ = 0.08; foreRRX = 0.62;
          armLRX = 0.38 + crouchComp * 0.4 - breathe * 0.02; armLRY = -0.18; armLRZ = -0.08; foreLRX = 0.68;
        }
        if (swing > 0) { armRRX = 1.48 + swing * 0.55; foreRRX = 0.5 - swing * 0.4; }
      } else if (wid === 'pistol' || wid === 'flare_gun') {
        // 1-HANDED TACTICAL RAISED PISTOL HOLD (chest / head-line level, left arm relaxed & balanced!)
        armRRX = 1.62 + aimP + crouchComp + rec * 0.38;
        armRRY = 0.14; armRRZ = 0.05; foreRRX = 0.24;
        mountRX = -Math.PI / 2 - 0.12;
        armLRX = (-sw * (moving ? 0.38 : 0)) + 0.18 + crouchComp * 0.3;
        armLRY = -0.14; armLRZ = -0.08; foreLRX = 0.36;
      } else if (sniperOnShoulder) {
        // SIGNATURE 1-HANDED SNIPER RIGHT-SHOULDER CARRY (right hand holds grip on right shoulder, barrel/muzzle points LEFT with wide helmet clearance!)
        armRRX = 1.46 + crouchComp * 0.35;
        armRRY = -0.18; armRRZ = 0.16; foreRRX = 1.18;
        mountRX = -1.12;
        mountRY = 1.16; // sweeps barrel (-Z) cleanly across toward player's LEFT (-X)!
        mountRZ = -0.22;
        armLRX = (-sw * (moving ? 0.44 : 0)) + 0.12;
        armLRY = -0.10; armLRZ = -0.06; foreLRX = 0.28;
      } else if (isTwoHandGun) {
        // Pro Spec-Ops Shouldered Rifle / M4 / Aiming Sniper / Shotgun / M60 Grip!
        const heavyDrop = wid === 'm60' ? -0.24 : 0;
        const sprintTuck = sprinting ? -0.38 : 0;
        armRRX = 1.14 + aimP + crouchComp + heavyDrop + sprintTuck + rec * 0.32;
        armRRY = 0.24; armRRZ = 0.12; foreRRX = 0.56;
        armLRX = 1.24 + aimP + crouchComp + heavyDrop + sprintTuck * 0.7 + rec * 0.28;
        armLRY = -0.64; armLRZ = -0.08; foreLRX = 0.52;
        mountRY = -0.10;
      } else if (wid === 'bow') {
        armLRX = 1.50 + aimP + crouchComp; armLRY = -0.16; foreLRX = 0.10;
        armRRX = 1.38 + aimP + crouchComp; armRRY = 0.42; foreRRX = 1.18 - swing * 0.6;
      } else if (wid === 'spear') {
        armRRX = 1.02 + crouchComp + swing * 0.95; armRRY = 0.16; armRRZ = 0.08; foreRRX = 0.52 - swing * 0.4;
        armLRX = 1.22 + crouchComp + swing * 0.5; armLRY = -0.46; foreLRX = 0.44;
      } else {
        // Pro Melee / Axe / Machete / Hammer Combat Ready Hold (sharp blade strictly FORWARD -Z!) + Overhead Chop Swing
        armRRX = 0.82 + crouchComp + swing * 1.25;
        armRRY = 0.12 - swing * 0.25; armRRZ = 0.12;
        foreRRX = 0.66 - swing * 0.45;
        armLRX = (-sw * (moving ? 0.38 : 0)) + 0.44 + crouchComp * 0.4;
        armLRY = -0.22; foreLRX = 0.46;
      }

      // 3. 3rd-Person Warzone 10-Second Idle Weapon Inspection (Synced with Weapons.inspectT & Co-Op!)
      if (w && w.inspectT > 0 && !moving) {
        const u = clamp(w.inspectT / (w.inspectDur || 3.2), 0, 1);
        const env = Math.sin(u * Math.PI);
        const style = w.inspectStyle || 0;
        if (sniperOnShoulder) {
          const tilt = Math.sin(u * Math.PI * 2);
          armRRX -= 0.18 * env;
          foreRRX -= 0.14 * env;
          mountRX += 0.20 * env;
          mountRY -= 0.28 * env + tilt * 0.16 * env;
          headRX += -0.10 * env; headRY += 0.28 * env + tilt * 0.14 * env;
        } else if (wid === 'pistol' || wid === 'flare_gun') {
          const flip = Math.sin(u * Math.PI * 2);
          armRRX += 0.16 * env; armRRY += 0.28 * env; foreRRX += 0.36 * env;
          mountRY += 0.45 * env + flip * 0.34 * env;
          mountRZ += flip * 0.52 * env;
          headRX += 0.20 * env; headRY += -0.14 * env + flip * 0.12 * env;
        } else if (style === 0) {
          const flip = Math.sin(u * Math.PI * 2);
          armRRX += 0.26 * env; armRRY += 0.28 * env; foreRRX += 0.34 * env;
          armLRX += 0.22 * env; armLRY -= 0.16 * env; foreLRX += 0.28 * env;
          mountRY += 0.62 * env + flip * 0.36 * env;
          mountRZ += -0.42 * flip * env;
          headRX += 0.24 * env; headRY += flip * 0.18 * env;
        } else if (style === 1) {
          const tap = Math.pow(Math.max(0, Math.sin(u * Math.PI * 3)), 4);
          armRRX += 0.34 * env; foreRRX += 0.42 * env;
          armLRX += 0.44 * env - tap * 0.22; armLRY -= 0.24 * env; foreLRX += 0.48 * env + tap * 0.26;
          mountRX += 0.35 * env; mountRY += 0.44 * env; mountRZ += 0.38 * env;
          headRX += 0.28 * env; headRY += 0.10 * env;
        } else if (style === 2) {
          const sweep = Math.sin(u * Math.PI * 2);
          armRRX += 0.30 * env; armRRZ += 0.16 * env; foreRRX += 0.28 * env;
          armLRX += 0.18 * env; foreLRX += 0.22 * env;
          mountRX += sweep * 0.45 * env;
          mountRY += 0.72 * env * Math.cos(u * Math.PI);
          mountRZ += 0.44 * env;
          headRX += 0.18 * env; headRY += -sweep * 0.22 * env;
        } else {
          const slap = Math.sin(clamp((u - 0.42) / 0.18, 0, 1) * Math.PI);
          armRRX += 0.20 * env - slap * 0.12; foreRRX += 0.28 * env;
          armLRX += 0.32 * env + slap * 0.28; foreLRX += 0.38 * env;
          mountRY += 0.38 * env; mountRZ += 0.52 * env - slap * 0.26;
          headRX += 0.20 * env;
        }
      }
      this._sniperOnShoulder = sniperOnShoulder;
    }

    // Live continuous FORWARD downhill rolling somersault animation (3rd-person)!
    if (this.rolling) {
      pelY = 0.36;
      pelRX = -(this._rollTumble || 0); // negative X = head pitches FORWARD (-Z) downhill!
      pelRZ = Math.sin((this._rollTumble || 0) * 0.55) * 0.24;
      torsoRX = -0.38;
      headRX = -0.45;
      legLRX = 1.15; shinLRX = -1.65;
      legRRX = 1.05; shinRRX = -1.55;
      armLRX = 1.45; foreLRX = 1.25;
      armRRX = 1.45; foreRRX = 1.25;
    }

    // Physical stumble/trip animation after hard landing or crawler leg-grab!
    if (this.stumbleT > 0 && !this.rolling) {
      const sf = Math.min(1, this.stumbleT / 0.55) * (this.stumbleIntensity || 0.65);
      pelY -= 0.24 * sf;
      pelRX += -0.26 * sf;
      pelRZ += Math.sin(this.stumbleT * 16) * 0.20 * sf;
      torsoRX += -0.34 * sf;
      legLRX += 0.45 * sf;
      shinLRX -= 0.55 * sf;
      armLRX += 0.65 * sf;
      armRRX += 0.55 * sf;
    }

    // Smooth interpolation of every joint
    R.pelvis.position.y = lerp(R.pelvis.position.y, pelY, rate);
    R.pelvis.rotation.x = this.rolling ? pelRX : lerp(R.pelvis.rotation.x, pelRX, rate);
    R.pelvis.rotation.z = lerp(R.pelvis.rotation.z, pelRZ, rate);
    R.torso.rotation.x = lerp(R.torso.rotation.x, torsoRX, rate);
    R.torso.rotation.y = lerp(R.torso.rotation.y, torsoRY, rate);
    R.head.rotation.x = lerp(R.head.rotation.x, headRX, rate);
    R.head.rotation.y = lerp(R.head.rotation.y, headRY, rate);

    R.legL.rotation.x = lerp(R.legL.rotation.x, legLRX, rate);
    R.legR.rotation.x = lerp(R.legR.rotation.x, legRRX, rate);
    R.legL.rotation.z = lerp(R.legL.rotation.z, legLRZ, rate);
    R.legR.rotation.z = lerp(R.legR.rotation.z, legRRZ, rate);
    R.shinL.rotation.x = lerp(R.shinL.rotation.x, shinLRX, rate);
    R.shinR.rotation.x = lerp(R.shinR.rotation.x, shinRRX, rate);

    R.armR.rotation.x = lerp(R.armR.rotation.x, armRRX, rate);
    R.armR.rotation.y = lerp(R.armR.rotation.y, armRRY, rate);
    R.armR.rotation.z = lerp(R.armR.rotation.z, armRRZ, rate);
    R.forearmR.rotation.x = lerp(R.forearmR.rotation.x, foreRRX, rate);

    if (R.weaponMount) {
      R.weaponMount.rotation.x = lerp(R.weaponMount.rotation.x, mountRX, rate);
      R.weaponMount.rotation.y = lerp(R.weaponMount.rotation.y, mountRY, rate);
      R.weaponMount.rotation.z = lerp(R.weaponMount.rotation.z, mountRZ, rate);
    }

    if (this._tpWeaponMesh) this._tpWeaponMesh.visible = !this.rolling && !this.downed;
    this.bodyRoot.position.copy(this.pos);
    this.bodyRoot.rotation.set(0, this.rolling && Number.isFinite(this._rollYaw) ? this._rollYaw : this.yaw, 0);

    // Exact 2-Bone Arm IK for Left Support Hand on two-handed weapons (skip during 1-hand Sniper Shoulder Carry & downed crawl!)
    const supSock = this._tpWeaponMesh && this._tpWeaponMesh.userData && this._tpWeaponMesh.userData.supportSocket;
    if (supSock && !this._sniperOnShoulder && !this.downed && !(isProne && moving) && !isSwim && !this.rolling) {
      this.bodyRoot.updateMatrixWorld(true);
      supSock.getWorldPosition(this._ikTargetL);
      R.torso.worldToLocal(this._ikTargetL);
      const pref = this._tpWeaponMesh.userData.supportPalmRef;
      pref.getWorldPosition(this._ikPalmL);
      R.torso.worldToLocal(this._ikPalmL).sub(this._ikTargetL).normalize();
      solveArmIK(R.armL, R.forearmL, this._ikTargetL, this._ikPoleL, this._ikPalmL, 0.26, 0.265);
    } else {
      R.armL.rotation.x = lerp(R.armL.rotation.x, armLRX, rate);
      R.armL.rotation.y = lerp(R.armL.rotation.y, armLRY, rate);
      R.armL.rotation.z = lerp(R.armL.rotation.z, armLRZ, rate);
      R.forearmL.rotation.set(lerp(R.forearmL.rotation.x, foreLRX, rate), 0, 0);
    }
  }

  // Called IMMEDIATELY AFTER vehicles.update(dt) in main.js so camera & cabin share the EXACT same post-physics frame (0.000mm lag!)
  syncVehicleCamera(dt = 0) {
    const G = this.G;
    const v = this.vehicle;
    if (!v) return;
    this.pos.copy(v.pos);

    const seatDef = (v.seats && v.seats[this.vehSeatIdx]) || null;
    const isTurret = this.vehSeat === 'turret' && v.hasTurret;
    const isPassenger = this.vehSeat === 'passenger';
    const isLeaning = isPassenger && this.vehLeanOut;

    if (isTurret) {
      // ARMORED HUMVEE ROOF GUNNER TURRET: 360° gun ring rotation + pitch elevation + full FP / TP / Front views!
      if (v.turretGrp) v.turretGrp.rotation.y = this.driverLookYaw;
      if (v.turretPitchGrp) v.turretPitchGrp.rotation.x = -this.driverLookPitch;
      v.turretYaw = this.driverLookYaw;
      v.turretPitch = this.driverLookPitch;
      v.root.updateMatrixWorld(true);

      const gPitch = v.groundPitch !== undefined ? v.groundPitch : v.pitch;
      const gRoll = v.groundRoll !== undefined ? v.groundRoll : v.roll;
      this._vehEuler.set(gPitch * 0.45, v.yaw, gRoll * 0.45, 'YXZ');
      this._vehQuat.setFromEuler(this._vehEuler);
      this._yawQuat.setFromAxisAngle(this._upAxis, this.driverLookYaw);
      this._pitchQuat.setFromAxisAngle(this._rightAxis, this.driverLookPitch);
      G.camera.quaternion.copy(this._vehQuat).multiply(this._flipYQuat).multiply(this._yawQuat).multiply(this._pitchQuat);

      const fwd = this._vehFwd.set(0, 0, -1).applyQuaternion(G.camera.quaternion);
      this.yaw = Math.atan2(-fwd.x, -fwd.z);
      this.pitch = Math.asin(clamp(fwd.y, -0.99, 0.99));

      const pivotLocal = (seatDef && seatDef.eyeLocal) || new THREE.Vector3(0, 2.58, -0.22);
      if (!this._tmpTurretEye) this._tmpTurretEye = new THREE.Vector3();
      this._tmpTurretEye.copy(pivotLocal).applyMatrix4(v.root.matrixWorld);
      if (this.viewMode === 'fp') {
        G.camera.position.copy(this._tmpTurretEye).addScaledVector(fwd, -0.42);
      } else if (this.viewMode === 'front') {
        G.camera.position.copy(this._tmpTurretEye).addScaledVector(fwd, 2.65);
        G.camera.position.y += 0.35;
        G.camera.lookAt(this._tmpTurretEye.x, this._tmpTurretEye.y - 0.15, this._tmpTurretEye.z);
      } else {
        G.camera.position.copy(this._tmpTurretEye).addScaledVector(fwd, -2.65);
        G.camera.position.y += 0.55;
      }
    } else if (isLeaning) {
      // LEANING OUT PASSENGER WINDOW IN ATTACK STANCE — FULL 1ST-PERSON, 3RD-PERSON & FRONT PERSPECTIVES!
      v.root.updateMatrixWorld(true);
      const eyeLocal = (seatDef && seatDef.leanEyeLocal) || v.passengerLeanEyeLocal || v.passengerEyeLocal || v.eyeLocal;
      if (!this._tmpLeanEye) this._tmpLeanEye = new THREE.Vector3();
      this._tmpLeanEye.copy(eyeLocal).applyMatrix4(v.root.matrixWorld);

      const gPitch = v.groundPitch !== undefined ? v.groundPitch : v.pitch;
      const gRoll = v.groundRoll !== undefined ? v.groundRoll : v.roll;
      this._vehEuler.set(gPitch * 0.45, v.yaw, gRoll * 0.45, 'YXZ');
      this._vehQuat.setFromEuler(this._vehEuler);
      this._yawQuat.setFromAxisAngle(this._upAxis, this.driverLookYaw);
      this._pitchQuat.setFromAxisAngle(this._rightAxis, this.driverLookPitch);
      if (!this._tmpLeanQuat) this._tmpLeanQuat = new THREE.Quaternion();
      this._tmpLeanQuat.copy(this._vehQuat).multiply(this._flipYQuat).multiply(this._yawQuat).multiply(this._pitchQuat);

      const fwd = this._vehFwd.set(0, 0, -1).applyQuaternion(this._tmpLeanQuat).normalize();
      this.yaw = Math.atan2(-fwd.x, -fwd.z);
      this.pitch = Math.asin(clamp(fwd.y, -0.99, 0.99));

      const sideSign = (seatDef && seatDef.side !== undefined) ? seatDef.side : -1;
      // Outward lateral vector from the passenger door in world space
      const doorOutX = Math.cos(v.yaw) * sideSign;
      const doorOutZ = -Math.sin(v.yaw) * sideSign;

      if (this.viewMode === 'fp') {
        G.camera.position.copy(this._tmpLeanEye);
        G.camera.quaternion.copy(this._tmpLeanQuat);
        if (G.weapons) G.weapons.rig.visible = !(G.weapons.scoped && G.weapons.def.scope);
      } else if (this.viewMode === 'front') {
        // FULL FRONT PERSPECTIVE: clear unobstructed view of your entire perched character sitting on the door holding weapon!
        if (G.weapons) G.weapons.rig.visible = false;
        const cx = this._tmpLeanEye.x + fwd.x * 2.45 + doorOutX * 0.85;
        const cz = this._tmpLeanEye.z + fwd.z * 2.45 + doorOutZ * 0.85;
        const gh = G.terrain ? G.terrain.getHeight(cx, cz) : v.pos.y;
        const cy = Math.max(this._tmpLeanEye.y + 0.18 - fwd.y * 0.9, gh + 0.72);
        G.camera.position.set(cx, cy, cz);
        G.camera.lookAt(this._tmpLeanEye.x - doorOutX * 0.12, this._tmpLeanEye.y - 0.18, this._tmpLeanEye.z - doorOutZ * 0.12);
      } else {
        // FULL 3RD-PERSON OVER-THE-SHOULDER ATTACK PERSPECTIVE: shows full character perched on door frame aiming & shooting!
        if (G.weapons) G.weapons.rig.visible = false;
        const cx = this._tmpLeanEye.x - fwd.x * 2.95 + doorOutX * 0.58;
        const cz = this._tmpLeanEye.z - fwd.z * 2.95 + doorOutZ * 0.58;
        const gh = G.terrain ? G.terrain.getHeight(cx, cz) : v.pos.y;
        const cy = Math.max(this._tmpLeanEye.y + 0.52 - fwd.y * 1.35, gh + 0.78);
        G.camera.position.set(cx, cy, cz);
        G.camera.lookAt(
          this._tmpLeanEye.x + fwd.x * 16,
          this._tmpLeanEye.y + fwd.y * 16 - 0.05,
          this._tmpLeanEye.z + fwd.z * 16
        );
      }
    } else if (this.viewMode === 'fp') {
      // 100% RIGID CABIN-LOCKED 1ST-PERSON DRIVER / PASSENGER VIEW:
      v.root.updateMatrixWorld(false);
      const eye = (seatDef && seatDef.eyeLocal) || ((isPassenger && v.passengerEyeLocal) ? v.passengerEyeLocal : v.eyeLocal);
      G.camera.position.copy(eye).applyMatrix4(v.root.matrixWorld);
      const gPitch = v.groundPitch !== undefined ? v.groundPitch : v.pitch;
      const gRoll = v.groundRoll !== undefined ? v.groundRoll : v.roll;
      this._vehEuler.set(gPitch, v.yaw, gRoll, 'YXZ');
      this._vehQuat.setFromEuler(this._vehEuler);
      this.driverLookPitch = 0;
      this._yawQuat.setFromAxisAngle(this._upAxis, this.driverLookYaw);
      G.camera.quaternion.copy(this._vehQuat).multiply(this._flipYQuat).multiply(this._yawQuat);
      this.yaw = v.yaw + Math.PI + this.driverLookYaw;
      this.pitch = 0;
    } else if (dt > 0) {
      // THIRD-PERSON CHASE CAMERA WITH FULL 360° FREE-LOOK ORBIT!
      const camD = G.settings.vehCam || 7.8;
      const orbitYaw = v.yaw + this.driverLookYaw;
      const camH = clamp(2.2 + camD * 0.16 - this.driverLookPitch * 3.8, 1.3, 6.8);
      const dirSign = this.viewMode === 'front' ? 1 : -1;
      const backX = v.pos.x + dirSign * Math.sin(orbitYaw) * camD;
      const backZ = v.pos.z + dirSign * Math.cos(orbitYaw) * camD;
      const gh = G.terrain.getHeight(backX, backZ);
      const midGh = G.terrain.getHeight((v.pos.x + backX) * 0.5, (v.pos.z + backZ) * 0.5);
      this._camTarget.set(backX, Math.max(v.pos.y + camH + Math.sin(v.pitch) * 1.1, gh + 1.4, midGh + 1.0), backZ);
      this._camPos.lerp(this._camTarget, Math.min(1, dt * 9));
      const lead = Math.abs(this.driverLookYaw) < 0.25 ? 2.4 : 0.4;
      this._camLook.set(
        v.pos.x + Math.sin(orbitYaw) * lead,
        v.pos.y + 1.38 - Math.sin(v.pitch) * 1.4,
        v.pos.z + Math.cos(orbitYaw) * lead
      );
      G.camera.position.copy(this._camPos);
      G.camera.lookAt(this._camLook);
      this.yaw = v.yaw + Math.PI;
    }

    // Seat the player's actual chosen 3D outfit rig inside the vehicle, perched on door window sill, or standing in turret!
    this._syncSeatedBody(v, isPassenger, isLeaning, isTurret, seatDef);
  }

  _syncSeatedBody(v, isPassenger, isLeaning, isTurret = false, seatDef = null) {
    if (!this.bodyRoot || !this.rig) return;
    // Show full 3D character body in TP & Front views — INCLUDING when perched on the open car door in Attack Mode!
    const showSeated = this.hp > 0 && (this.viewMode === 'tp' || this.viewMode === 'front');
    this.bodyRoot.visible = showSeated;
    if (!showSeated) return;

    v.root.updateMatrixWorld(false);
    const seatLocal = isLeaning
      ? ((seatDef && seatDef.leanSeatLocal) || v.passengerLeanSeatLocal || new THREE.Vector3(-0.94, 1.12, 0.10))
      : ((seatDef && seatDef.seatLocal) || (isPassenger
        ? (v.passengerSeatLocal || new THREE.Vector3(-0.44, 0.78, -0.05))
        : (v.driverSeatLocal || new THREE.Vector3(0.44, 0.78, -0.05))));
    if (!this._tmpSeatWorld) this._tmpSeatWorld = new THREE.Vector3();
    this._tmpSeatWorld.copy(seatLocal).applyMatrix4(v.root.matrixWorld);
    this.bodyRoot.position.copy(this._tmpSeatWorld);

    const R = this.rig;
    if (isLeaning) {
      // PERCHED ON OPEN CAR DOOR WINDOW SILL HOLDING REAL EQUIPPED WEAPON & TRACKING LIVE AIM!
      const sideSign = (seatDef && seatDef.side !== undefined) ? seatDef.side : -1;
      const w = this.G.weapons;
      const wid = w ? w.current : 'hands';
      const rec = w ? (w.recoil || 0) : 0;
      const swing = (w && w.swingT > 0) ? Math.sin((w.swingT / 0.34) * Math.PI) : 0;
      const isTwoHandGun = ['shotgun', 'rifle', 'm4', 'm60', 'sniper'].includes(wid);

      // Rotate character smoothly to face live aim yaw while anchored to the door sill
      this.bodyRoot.quaternion.copy(v.root.quaternion).multiply(this._flipYQuat);
      this._yawQuat.setFromAxisAngle(this._upAxis, this.driverLookYaw);
      this.bodyRoot.quaternion.multiply(this._yawQuat);

      if (this._tpWeaponMesh) this._tpWeaponMesh.visible = true;

      const aimP = clamp(this.driverLookPitch || 0, -0.78, 0.85);
      // Hips seated squarely on door sill, legs tucked inside the open window down into the car cabin!
      R.pelvis.position.y = 0.06;
      R.pelvis.rotation.set(0, 0, -sideSign * 0.10);
      R.torso.rotation.set(-0.08 + aimP * 0.18, 0.16, 0);
      R.head.rotation.set(clamp(aimP * 0.65, -0.5, 0.5), -0.12, 0);
      R.legL.rotation.set(1.22, 0, -0.10);
      R.legR.rotation.set(1.22, 0,  0.10);
      R.shinL.rotation.set(-1.35, 0, 0);
      R.shinR.rotation.set(-1.35, 0, 0);

      let mountRX = -Math.PI / 2, mountRY = 0, mountRZ = 0;
      if (wid === 'pistol' || wid === 'flare_gun') {
        R.armR.rotation.set(1.62 + aimP + rec * 0.38, 0.14, 0.04);
        R.forearmR.rotation.set(0.24, 0, 0);
        R.armL.rotation.set(0.32, -0.18, -0.16); // resting hand steadying on door frame!
        R.forearmL.rotation.set(0.55, 0, 0);
        mountRX = -Math.PI / 2 - 0.12;
      } else if (isTwoHandGun) {
        R.armR.rotation.set(1.22 + aimP + rec * 0.30, 0.24, 0.10);
        R.forearmR.rotation.set(0.52, 0, 0);
        R.armL.rotation.set(1.28 + aimP + rec * 0.26, -0.62, -0.06);
        R.forearmL.rotation.set(0.50, 0, 0);
        mountRY = -0.10;
      } else if (wid === 'bow') {
        R.armL.rotation.set(1.50 + aimP, -0.16, 0); R.forearmL.rotation.set(0.10, 0, 0);
        R.armR.rotation.set(1.38 + aimP,  0.42, 0); R.forearmR.rotation.set(1.18 - swing * 0.6, 0, 0);
      } else {
        R.armR.rotation.set(0.95 + aimP * 0.5 + swing * 1.15, 0.12, 0.12);
        R.forearmR.rotation.set(0.58 - swing * 0.4, 0, 0);
        R.armL.rotation.set(0.35, -0.20, -0.16);
        R.forearmL.rotation.set(0.56, 0, 0);
      }
      if (R.weaponMount) R.weaponMount.rotation.set(mountRX, mountRY, mountRZ);

      const supSock = this._tpWeaponMesh && this._tpWeaponMesh.userData && this._tpWeaponMesh.userData.supportSocket;
      if (supSock && isTwoHandGun) {
        this.bodyRoot.updateMatrixWorld(true);
        supSock.getWorldPosition(this._ikTargetL);
        R.torso.worldToLocal(this._ikTargetL);
        const pref = this._tpWeaponMesh.userData.supportPalmRef;
        pref.getWorldPosition(this._ikPalmL);
        R.torso.worldToLocal(this._ikPalmL).sub(this._ikTargetL).normalize();
        solveArmIK(R.armL, R.forearmL, this._ikTargetL, this._ikPoleL, this._ikPalmL, 0.26, 0.265);
      }
      return;
    }

    this.bodyRoot.quaternion.copy(v.root.quaternion).multiply(this._flipYQuat);
    if (isTurret) {
      this._yawQuat.setFromAxisAngle(this._upAxis, this.driverLookYaw);
      this.bodyRoot.quaternion.multiply(this._yawQuat);
    }

    if (this._tpWeaponMesh) this._tpWeaponMesh.visible = false;

    if (isTurret) {
      // Standing armored roof gunner gripping the twin heavy MG spade handles!
      R.pelvis.position.y = 0.20;
      R.pelvis.rotation.set(0, 0, 0);
      R.torso.rotation.set(-0.14, 0, 0);
      R.head.rotation.set(clamp(this.driverLookPitch * 0.5, -0.35, 0.35), 0, 0);
      R.legL.rotation.set(0.15, 0, 0);
      R.legR.rotation.set(-0.12, 0, 0);
      R.shinL.rotation.set(-0.22, 0, 0);
      R.shinR.rotation.set(-0.18, 0, 0);
      R.armR.rotation.set(1.22 + this.driverLookPitch * 0.4, 0.16, 0);
      R.forearmR.rotation.set(0.42, 0, 0);
      R.armL.rotation.set(1.22 + this.driverLookPitch * 0.4, -0.16, 0);
      R.forearmL.rotation.set(0.42, 0, 0);
      return;
    }

    R.pelvis.position.y = 0.08;
    R.pelvis.rotation.set(0, 0, 0);
    R.torso.rotation.set(-0.06, 0, 0);
    R.head.rotation.set(0, clamp((this.driverLookYaw || 0) * 0.22, -0.45, 0.45), 0);
    R.legL.rotation.set(1.48, 0, 0);
    R.legR.rotation.set(1.48, 0, 0);
    R.shinL.rotation.set(-1.42, 0, 0);
    R.shinR.rotation.set(-1.42, 0, 0);

    if (!isPassenger) {
      const stTilt = clamp((v.steer || 0) * 0.35, -0.35, 0.35);
      R.armR.rotation.set(1.12 + stTilt * 0.25, 0.22, -0.06);
      R.forearmR.rotation.set(0.44, 0, 0);
      R.armL.rotation.set(1.12 - stTilt * 0.25, -0.22, 0.06);
      R.forearmL.rotation.set(0.44, 0, 0);
    } else {
      R.armR.rotation.set(0.58, 0.16, 0);
      R.forearmR.rotation.set(0.72, 0, 0);
      R.armL.rotation.set(0.58, -0.16, 0);
      R.forearmL.rotation.set(0.72, 0, 0);
    }
  }

  update(dt) {
    const G = this.G;
    if (this.hurtFlash > 0) this.hurtFlash = Math.max(0, this.hurtFlash - dt * 1.4);
    if (this.hp <= 0) {
      if (this.deathSceneActive) {
        this._updateDeathScene(dt);
      } else {
        this.bodyRoot.visible = false;
      }
      return;
    }

    // Survival vitals drain (v1.7.9.4: thirst slowed by an additional 10% so player does not get thirsty too fast!)
    this.food = Math.max(0, this.food - dt * 0.09 * 0.95);
    this.water = Math.max(0, this.water - dt * 0.13 * 0.95 * 0.90);
    if (this.vehicle) {
      if (this.vehicle.turretCd > 0) this.vehicle.turretCd = Math.max(0, this.vehicle.turretCd - dt);
      if (this.vehicle.turretReloadT > 0) {
        this.vehicle.turretReloadT = Math.max(0, this.vehicle.turretReloadT - dt);
        if (this.vehicle.turretReloadT <= 0) this._finishTurretReload(this.vehicle);
      }
    }
    if (this.beingRevivedT > 0) {
      this.beingRevivedT = Math.max(0, this.beingRevivedT - dt);
      if (this.beingRevivedT <= 0) {
        this.beingRevivedProg = 0;
        this.beingRevivedBy = '';
      }
    }
    if (this.reviveState) {
      this._updateReviveChannel(dt);
    }
    if (this.downed) {
      this.stance = 'prone';
      this.sprinting = false;
      this.sprintToggle = false;
      // Continuous bleed-out HP drain BOTH when crawling AND when stationary (paused ONLY while teammate actively treats you!)
      if (this.beingRevivedT <= 0) {
        const isCrawling = Math.hypot(this.joy.x, this.joy.y) > 0.1 || !!(this.keys && (this.keys['KeyW'] || this.keys['KeyS'] || this.keys['KeyA'] || this.keys['KeyD']));
        const bleedRate = isCrawling ? 3.55 : 3.35; // ~28–30s total bleed-out
        this.downHp = Math.max(0, (this.downHp !== undefined ? this.downHp : 100) - dt * bleedRate);
        this.downTimer = this.downHp / 3.35;
        this._downBloodCd -= dt;
        if (this._downBloodCd <= 0 && G.particles && G.particles.bloodPool) {
          this._downBloodCd = isCrawling ? 2.4 : 3.2;
          G.particles.bloodPool(this.pos.x, this.pos.y, this.pos.z, 0.34, false);
        }
        if (this.downHp <= 0) {
          this.downed = false;
          this.downTimer = 0;
          this.hp = 0;
          if (this.G.mp && this.G.mp.broadcastDowned) this.G.mp.broadcastDowned(false, 0);
          this.startDeathScene('نزيف');
          return;
        }
      }
    }
    if (this.food <= 0 && !this.downed) this.damage(dt * 2.2, 'الجوع');
    if (this.water <= 0 && !this.downed) this.damage(dt * 3.0, 'العطش');
    if (this.hp < 100 && !this.downed) {
      // v1.7.9.3: +70% health regeneration speed from food (>70), plus +10% health regeneration speed from drink (>70)
      let regenRate = 0;
      if (this.food > 70) regenRate += 0.715 * 1.70;
      if (this.water > 70) regenRate += 0.715 * 0.10;
      if (regenRate > 0) this.hp = Math.min(100, this.hp + dt * regenRate);
    }

    const uiBlockingInput = !!(G.ui && (G.ui.pauseOpen || G.ui.settingsOpen || G.ui.editorMode || G.ui.traderOpen || G.ui.worldMapOpen));

    if (this.vehicle) {
      const v = this.vehicle;
      if (this.vehSeat === 'turret') {
        // Armored Humvee Roof Gunner Turret: full-auto 250-round heavy MG using real M4 ammo!
        this.driveInput.throttle = 0;
        this.driveInput.steer = 0;
        this.driveInput.brake = false;
        this.pos.copy(v.pos);
        G.audio.setEngine(v.fuel > 0 && v.hp > 0, v.speed);
        this.syncVehicleCamera(dt);
        if (G.weapons) {
          G.weapons.triggerDown = false;
          G.weapons.rig.visible = false;
        }
        if (this.turretTriggerDown && !uiBlockingInput) {
          this.fireHumveeTurret();
        }
        this.interactTarget = null;
        return;
      }
      if (this.vehSeat === 'passenger') {
        // Co-Op / Multi-Seat Passenger: rides or leans out the door window to shoot!
        this.driveInput.throttle = 0;
        this.driveInput.steer = 0;
        this.driveInput.brake = false;
        this.pos.copy(v.pos);
        G.audio.setEngine(v.fuel > 0 && v.hp > 0, v.speed);
        this.syncVehicleCamera(dt);
        if (this.vehLeanOut && G.weapons) {
          G.weapons.update(dt, false, false);
        } else if (G.weapons) {
          G.weapons.triggerDown = false;
          G.weapons.rig.visible = false;
        }
        this.interactTarget = null;
        return;
      }

      const k = this.keys;
      const inp = G.input;
      let thr = uiBlockingInput ? 0 : (inp
        ? ((inp.isKeyDown('vehGas') ? 1 : 0) - (inp.isKeyDown('vehRev') ? 1 : 0))
        : ((k['KeyW'] || k['ArrowUp'] ? 1 : 0) - (k['KeyS'] || k['ArrowDown'] ? 1 : 0)));
      let str = uiBlockingInput ? 0 : (inp
        ? ((inp.isKeyDown('vehLeft') ? 1 : 0) - (inp.isKeyDown('vehRight') ? 1 : 0))
        : ((k['KeyA'] || k['ArrowLeft'] ? 1 : 0) - (k['KeyD'] || k['ArrowRight'] ? 1 : 0)));
      if (!uiBlockingInput && inp && Math.abs(inp.padDrive.throttle) > 0.05) thr = inp.padDrive.throttle;
      if (!uiBlockingInput && inp && Math.abs(inp.padDrive.steer) > 0.05) str = inp.padDrive.steer;
      if (!uiBlockingInput && Math.abs(this.touchDrive.throttle) > 0.05) thr = this.touchDrive.throttle;
      if (!uiBlockingInput && Math.abs(this.touchDrive.steer) > 0.05) str = this.touchDrive.steer;
      if (!uiBlockingInput && Math.abs(this.joy.y) > 0.15 && Math.abs(thr) < 0.05) thr = this.joy.y;
      if (!uiBlockingInput && Math.abs(this.joy.x) > 0.15 && Math.abs(str) < 0.05) str = -this.joy.x;
      this.driveInput.throttle = clamp(thr, -1, 1);
      this.driveInput.steer = clamp(str, -1, 1);
      this.driveInput.brake = uiBlockingInput ? true : ((inp ? (inp.isKeyDown('vehBrake') || inp.padDrive.brake) : !!k['Space']) || this.touchDrive.brake);

      this.pos.copy(v.pos);
      G.audio.setEngine(v.fuel > 0 && v.hp > 0, v.speed);
      this.syncVehicleCamera(0);
      this.interactTarget = null;
      return;
    }

    // On-foot movement (Customizable Keyboard + Xbox/PS Controller + Touch Joystick + Auto-Walk Lock!)
    const k = this.keys;
    const inp = G.input;
    let mx = uiBlockingInput ? 0 : (inp
      ? ((inp.isKeyDown('moveRight') ? 1 : 0) - (inp.isKeyDown('moveLeft') ? 1 : 0))
      : ((k['KeyD'] || k['ArrowRight'] ? 1 : 0) - (k['KeyA'] || k['ArrowLeft'] ? 1 : 0)));
    let mz = uiBlockingInput ? 0 : (inp
      ? ((inp.isKeyDown('moveForward') ? 1 : 0) - (inp.isKeyDown('moveBack') ? 1 : 0))
      : ((k['KeyW'] || k['ArrowUp'] ? 1 : 0) - (k['KeyS'] || k['ArrowDown'] ? 1 : 0)));
    if (!uiBlockingInput && inp && Math.hypot(inp.padMove.x, inp.padMove.y) > 0.05) {
      mx = inp.padMove.x;
      mz = inp.padMove.y;
    }
    if (!uiBlockingInput && Math.hypot(this.joy.x, this.joy.y) > 0.05) { mx = this.joy.x; mz = this.joy.y; }
    // Cancel auto-walk if player pulls backward manually
    if (this.autoWalk && mz < -0.2) this.setAutoWalk(false);
    if (!uiBlockingInput && this.autoWalk && Math.hypot(mx, mz) < 0.08) {
      mz = 1.0;
    }
    const len = Math.hypot(mx, mz);
    if (len > 1) { mx /= len; mz /= len; }

    const moving = len > 0.08;
    const cInfoPre = G.caves ? G.caves.floorInfoAt(this.pos.x, this.pos.z, this.pos.y) : null;
    const preFloor = this._floorHeight(this.pos.x, this.pos.z);
    const preWaterDepth = cInfoPre ? 0 : (WATER - preFloor);
    const SWIM_ENTER_DEPTH = 1.12; // Begins swimming once water rises slightly above the stomach!
    const SWIM_EXIT_DEPTH  = 0.92; // Reaches shallow shore edge -> places feet cleanly on ground & walks!
    const SURFACE_Y = WATER - 1.26; // Floating cruise height (shoulders submerged, head cleanly above surface)

    if (!cInfoPre && !this.swimming && preWaterDepth >= SWIM_ENTER_DEPTH && (WATER - this.pos.y) >= SWIM_ENTER_DEPTH - 0.04) {
      this.swimming = true;
      this.onGround = false;
      this.stance = 'stand';
      this.vel.y = Math.max(this.vel.y * 0.25, -1.2);
      if (G.particles) G.particles.burst(this.pos.x, WATER + 0.06, this.pos.z, 0x99e6ff, 12, 3.2, 8, 0.55, 0.35);
      if (G.audio) G.audio.step(true);
      if (G.ui && G.ui.syncStanceUI) G.ui.syncStanceUI();
    }

    const inWater = !cInfoPre && (this.swimming || (WATER - this.pos.y) > 0.12);
    // Auto-stand if wading into water while prone (unless downed!)
    if (inWater && this.stance === 'prone' && !this.downed) this.setStance('stand');

    // Dedicated Sprint Control ONLY (NO auto-sprint when walking with joystick!):
    // Activates via dedicated customizable Sprint button (#t-sprint), Keyboard Sprint key, or Gamepad L3!
    // v1.7.9.3: Auto-turns OFF sprint when stamina depletes (0%) and unlocks at >= 30% recovery!
    if (this.stamina <= 0.5) {
      const wasActive = !this.sprintExhausted || this.sprintToggle || this.touchSprint;
      this.sprintExhausted = true;
      this.sprintToggle = false;
      this.touchSprint = false;
      if (wasActive && G.ui && G.ui.syncSprintUI) G.ui.syncSprintUI();
    } else if (this.sprintExhausted && this.stamina >= 30) {
      this.sprintExhausted = false;
      if (G.ui && G.ui.syncSprintUI) G.ui.syncSprintUI();
    }

    const keySprint = inp ? inp.isKeyDown('sprint') : (!!k['ShiftLeft'] || !!k['ShiftRight']);
    const padSprint = !!(inp && inp.padSprintHeld);
    const explicitSprint = keySprint || padSprint || this.touchSprint || this.sprintToggle;
    const wantSprint = !this.downed && explicitSprint && mz > 0.15 && !this.sprintExhausted;
    if (wantSprint && (keySprint || this.touchSprint) && this.stance !== 'stand') {
      this.setStance('stand');
    }
    const sprinting = !this.downed && !this.sprintExhausted && this.stance === 'stand' && moving && wantSprint && this.stamina > 0.5 && (!inWater || this.swimming);
    this.sprinting = sprinting;

    // v1.2.1: Stamina improved by 40% — sprint drains 40% slower and recovers 40% faster
    if (sprinting) {
      this.stamina = Math.max(0, this.stamina - dt * (this.swimming ? 6.8 : 9.6));
      if (this.stamina <= 0.5) {
        this.stamina = 0;
        this.sprintExhausted = true;
        this.sprintToggle = false;
        this.touchSprint = false;
        this.sprinting = false;
        if (G.ui && G.ui.syncSprintUI) G.ui.syncSprintUI();
      }
    } else {
      this.stamina = Math.min(100, this.stamina + dt * (moving ? 12.6 : 23.8));
      if (this.sprintExhausted && this.stamina >= 30) {
        this.sprintExhausted = false;
        if (G.ui && G.ui.syncSprintUI) G.ui.syncSprintUI();
      }
    }

    const fx = -Math.sin(this.yaw), fz = -Math.cos(this.yaw);
    const rx = Math.cos(this.yaw), rz = -Math.sin(this.yaw);

    let stepX = 0, stepZ = 0, speed = 0;
    if (this.swimming) {
      // 3D Look-Driven Swimming & Diving:
      // Look DOWN while moving forward -> dives deep underwater; Look UP -> climbs smoothly to surface!
      speed = sprinting ? 5.6 : 3.8;
      const diveSin = Math.sin(this.pitch);
      const diveCos = Math.max(0.32, Math.cos(this.pitch));
      const horizFwd = mz * diveCos;
      stepX = (fx * horizFwd + rx * mx * 0.8) * speed * dt;
      stepZ = (fz * horizFwd + rz * mx * 0.8) * speed * dt;
      this.pos.x = clamp(this.pos.x + stepX, -LIMIT, LIMIT);
      this.pos.z = clamp(this.pos.z + stepZ, -LIMIT, LIMIT);
      const bodyH = BODY_H.stand;
      resolveCollisions(G.grid, this.pos, 0.44, null, null, this.pos.y, bodyH, 0.38);

      const floor = this._floorHeight(this.pos.x, this.pos.z);
      const waterDepth = WATER - floor;

      // Vertical diving / rising thrust driven directly by camera pitch!
      let targetVy = 0;
      if (moving && mz > 0.1 && Math.abs(this.pitch) > 0.14) {
        // Looking down (pitch < 0) -> negative vy (dive deep!); Looking up (pitch > 0) -> positive vy (surface!)
        targetVy = diveSin * speed * mz * 1.15;
        this._swimPitch = lerp(this._swimPitch, this.pitch, Math.min(1, dt * 8));
      } else {
        this._swimPitch = lerp(this._swimPitch, 0, Math.min(1, dt * 6));
        if (this.pos.y >= SURFACE_Y - 0.55) {
          // Gentle surface buoyancy keeps head cleanly above water when cruising or treading at the surface
          targetVy = (SURFACE_Y - this.pos.y) * 3.8;
        } else {
          // Deep underwater neutral buoyancy (very gentle natural rise so you can easily mine Gold/Iron/Coal!)
          targetVy = 0.22;
        }
      }
      // Jump button adds an immediate upward swim kick toward the surface
      if (this.vel.y > targetVy) {
        this.vel.y = lerp(this.vel.y, targetVy, Math.min(1, dt * 4.5));
      } else {
        this.vel.y = lerp(this.vel.y, targetVy, Math.min(1, dt * 7.0));
      }
      this.pos.y += this.vel.y * dt;

      // Clamp between seabed and water surface (prevent leaping out like a dolphin)
      const minSwimY = floor + 0.08;
      if (this.pos.y < minSwimY) {
        this.pos.y = minSwimY;
        if (this.vel.y < 0) this.vel.y = 0;
      }
      if (this.pos.y > SURFACE_Y + 0.08) {
        this.pos.y = SURFACE_Y + 0.08;
        if (this.vel.y > 0) this.vel.y = 0;
      }
      this.onGround = false;

      // Smooth Shore Exit: once swimmer reaches shallow bank edge (< SWIM_EXIT_DEPTH), place feet on ground & walk!
      if (waterDepth < SWIM_EXIT_DEPTH && (this.pos.y <= floor + 0.52 || waterDepth < 0.65)) {
        this.swimming = false;
        this.pos.y = floor;
        this.vel.y = 0;
        this.onGround = true;
        this._swimPitch = 0;
        if (G.audio) G.audio.step(true);
      }

      // Swimming water splash / bubble particles & subtle water stroke sound
      this._swimSplashCd -= dt;
      if (moving && this._swimSplashCd <= 0) {
        this._swimSplashCd = sprinting ? 0.34 : 0.52;
        const pY = this.pos.y + 1.35 < WATER - 0.15 ? (this.pos.y + 1.35) : (WATER + 0.05);
        if (G.particles) G.particles.burst(this.pos.x, pY, this.pos.z, 0xa8ecff, 4, 1.8, this.underwater ? -2.2 : 5.5, 0.35, 0.28);
        if (!this.underwater && G.audio) G.audio.step(true);
      }
    } else if (this.rolling) {
      this._updateHillRoll(dt);
      if (this.hp <= 0) return;
    } else {
      if (this.stumbleT > 0) this.stumbleT = Math.max(0, this.stumbleT - dt);
      const stumbleSlow = this.stumbleT > 0 ? 0.36 : 1.0;
      const baseSpd = this.downed ? 1.25 : this.stance === 'prone' ? 1.55 : this.stance === 'crouch' ? 2.75 : (sprinting ? 8.0 : 4.7);
      speed = baseSpd * (inWater ? 0.68 : 1) * stumbleSlow;
      stepX = (fx * mz + rx * mx) * speed * dt;
      stepZ = (fz * mz + rz * mx) * speed * dt;
      this.pos.x = clamp(this.pos.x + stepX, -LIMIT, LIMIT);
      this.pos.z = clamp(this.pos.z + stepZ, -LIMIT, LIMIT);
      // True 3D Stance-Aware 2-Pass Collision (stand 1.72m / crouch 1.08m / prone 0.44m under stairs & roofs!)
      const bodyH = BODY_H[this.stance] || BODY_H.stand;
      resolveCollisions(G.grid, this.pos, 0.44, null, null, this.pos.y, bodyH, 0.38);

      // Gravity, solid floor, exact tiered fall damage (~2m=5%, high=70%, very high=100%) & live hill rolling!
      // Measures REAL vertical drop below takeoff ground (_airStartY) when jumping so normal jumps on flat
      // or gently sloped ground NEVER take fall damage or trigger unwanted rolling!
      const floor = this._floorHeight(this.pos.x, this.pos.z);
      if (!this.onGround || this.pos.y > floor + 0.26) {
        if (!this._wasAirborne) {
          this._wasAirborne = true;
          this._airStartY = this.pos.y;
          this._airPeakY = this.pos.y;
          this._airJumped = false;
        } else if (this.pos.y > this._airPeakY) {
          this._airPeakY = this.pos.y;
        }
        this.vel.y -= 20 * dt;
        this.pos.y += this.vel.y * dt;
        if (this.pos.y <= floor) {
          const takeoffDrop = Math.max(0, (this._airStartY !== undefined ? this._airStartY : this._airPeakY) - floor);
          const fallDist = this._airJumped ? takeoffDrop : Math.max(takeoffDrop, this._airPeakY - floor);
          const landingWaterDepth = cInfoPre ? 0 : (WATER - floor);
          this._lastImpactVy = this.vel.y;
          this._lastMoveVx = dt > 0.001 ? (stepX / dt) : 0;
          this._lastMoveVz = dt > 0.001 ? (stepZ / dt) : 0;
          this.pos.y = floor;
          this.vel.y = 0;
          this.onGround = true;
          this._wasAirborne = false;
          this._airJumped = false;
          this._airPeakY = floor;
          this._airStartY = floor;

          if (landingWaterDepth < 1.1) {
            const terrH = G.terrain ? G.terrain.getHeight(this.pos.x, this.pos.z) : floor;
            const onFlatStruct = !!cInfoPre || floor > terrH + 0.25;
            const sg = (!onFlatStruct && G.terrain && G.terrain.slopeGrad)
              ? G.terrain.slopeGrad(this.pos.x, this.pos.z, 0.7)
              : { gx: 0, gz: 0, mag: 0, nx: 0, ny: 1, nz: 0 };

            const fallDmg = this.computeFallDamage(fallDist);
            if (fallDmg > 0) {
              this.triggerStumble(clamp(0.42 + fallDist * 0.07, 0.45, 1.15), clamp(fallDist / 7.5, 0.35, 1.0));
              if (G.audio && G.audio.boneCrunch) {
                G.audio.boneCrunch(clamp(fallDist / 8.5, 0.42, 0.98), this.pos.x, floor + 0.3, this.pos.z, fallDmg >= 40 ? 1.35 : 0.95);
              }
              if (G.particles) {
                G.particles.dust(this.pos.x, floor + 0.15, this.pos.z);
                if (G.particles.bloodSpray) {
                  G.particles.bloodSpray(this.pos.x, floor + 0.35, this.pos.z, 0, 1.0, 0, fallDmg >= 35 ? 16 : fallDmg >= 12 ? 10 : 5, 3.8, fallDmg >= 12);
                } else {
                  G.particles.blood(this.pos.x, floor + 0.35, this.pos.z, false);
                }
              }
              this.damage(fallDmg, 'السقوط من مرتفع');
              if (this.hp <= 0) return;
            }
            // Landing from a real >=1m elevation drop onto a genuinely steep hill begins natural forward rolling
            // (NEVER triggered by a normal jump on flat or gently sloped terrain!)
            if (!onFlatStruct && sg.mag >= 0.36 && (fallDist >= 1.0 || fallDmg > 0)) {
              this.startHillRoll(sg, fallDist);
            }
          }
          // Survived landing -> clear transient landing impact velocity so future zombie kills are never misclassified as falls!
          if (!this.rolling) this._lastImpactVy = 0;
        }
      } else {
        this.pos.y = floor;
        this.vel.y = 0;
        this.onGround = true;
        this._wasAirborne = false;
        this._airJumped = false;
        this._airPeakY = floor;
        this._airStartY = floor;
      }

      // Check post-step water depth so walking smoothly off a ledge/slope enters swim at exact chest/stomach height!
      if (!cInfoPre && (WATER - floor) >= SWIM_ENTER_DEPTH && (WATER - this.pos.y) >= SWIM_ENTER_DEPTH) {
        this.swimming = true;
        this.onGround = false;
        this._wasAirborne = false;
        this.stance = 'stand';
        this.vel.y = 0;
      }
    }

    // Enforce solid overhead ceilings (buildings, roofs, stairs, free-build & caves) when jumping!
    const cInfo = G.caves ? G.caves.floorInfoAt(this.pos.x, this.pos.z, this.pos.y) : null;
    const floorNow = this._floorHeight(this.pos.x, this.pos.z);
    const bodyHNow = BODY_H[this.stance] || BODY_H.stand;
    const camMinClear = this.stance === 'prone' ? 0.34 : this.stance === 'crouch' ? 0.80 : 1.18;
    const structCeil = ceilingHeightAt(G.grid, this.pos.x, this.pos.z, this.pos.y, 0.22, camMinClear);
    let maxHeadY = structCeil - 0.04;
    if (cInfo && cInfo.ceilY - 0.18 < maxHeadY) maxHeadY = cInfo.ceilY - 0.18;
    if (this.pos.y + bodyHNow > maxHeadY && maxHeadY > floorNow + 0.4) {
      this.pos.y = Math.max(floorNow, maxHeadY - bodyHNow);
      if (this.vel.y > 0) this.vel.y = 0;
    }

    // Underwater Oxygen / Breath Management (drains gently underwater, refills fast upon surfacing!)
    const targetEyeH = this.swimming ? 1.46 : (EYE_H[this.stance] || EYE_H.stand);
    this.eyeH = lerp(this.eyeH, targetEyeH, Math.min(1, dt * 11));
    this.underwater = !cInfo && (this.pos.y + this.eyeH < WATER - 0.06);
    if (this.underwater) {
      this.oxygen = Math.max(0, this.oxygen - dt * 4.2);
      if (this.oxygen <= 0) {
        this.damage(dt * 7.5, 'الغرق');
        this._drownWarnCd -= dt;
        if (this._drownWarnCd <= 0) {
          this._drownWarnCd = 2.4;
          if (G.ui) G.ui.toast('🫧 نفد الأكسجين! انظر للأعلى للطفو والتنفس!');
        }
      }
    } else {
      this.oxygen = Math.min(100, this.oxygen + dt * 32);
    }

    // Footstep sound (silent when crouching/prone — stealth!) + Walking distance achievement
    if (moving && this.onGround) {
      const moveD = Math.hypot(stepX, stepZ);
      this.stepDist += moveD;
      if (G.ach) {
        this._walkAcc = (this._walkAcc || 0) + moveD;
        if (this._walkAcc >= 10) {
          const addM = Math.floor(this._walkAcc);
          this._walkAcc -= addM;
          G.ach.inc('walkMeters', addM);
        }
      }
      const stride = this.stance === 'prone' ? 1.3 : this.stance === 'crouch' ? 1.85 : (sprinting ? 2.6 : 2.1);
      if (this.stepDist > stride) {
        this.stepDist = 0;
        if (this.stance === 'stand') G.audio.step(inWater);
      }
    }

    // Animate 3rd-person Spec-Ops operator character
    this._animateBody(dt, moving, sprinting, speed);

    // Sync invisible 1st-person shadow caster so player casts a real crisp shadow in 1st-person too!
    if (this.fpShadowProxy) {
      const showFpSh = this.hp > 0 && !this.vehicle && !this.bodyRoot.visible;
      this.fpShadowProxy.visible = showFpSh;
      if (showFpSh) {
        this.fpShadowProxy.position.copy(this.pos);
        this.fpShadowProxy.rotation.y = this.yaw;
        const scY = this.stance === 'prone' ? 0.30 : this.stance === 'crouch' ? 0.65 : 1.0;
        this.fpShadowProxy.scale.set(1, scY, this.stance === 'prone' ? 2.4 : 1);
      }
    }

    // Camera positioning (1st-person OR 3rd-person with Universal Overhead Ceiling Pull-In & Stair Anti-Clip!)
    const bob = moving && this.onGround
      ? Math.sin(performance.now() * (this.stance === 'prone' ? 0.0055 : sprinting ? 0.013 : 0.0095))
        * (this.stance === 'prone' ? 0.018 : sprinting ? 0.075 : 0.045)
      : 0;
    const stumbleRoll = this.rolling
      ? Math.sin(this._rollTumble || 0) * 0.56
      : (this.stumbleT > 0 ? Math.sin(this.stumbleT * 15) * 0.14 * (this.stumbleIntensity || 0.6) : 0);
    const stumbleDip = this.rolling
      ? -0.92
      : (this.stumbleT > 0 ? -Math.min(0.28, this.stumbleT * 0.32) * (this.stumbleIntensity || 0.6) : 0);

    const isScopeActive = !!(G.weapons && G.weapons.scoped && G.weapons.def.scope);
    const minPivotY = this.pos.y + Math.max(0.36, Math.min(this.eyeH * 0.65, 0.95));
    if (this.viewMode === 'tp' && !isScopeActive) {
      const playerCeil = Math.min(
        ceilingHeightAt(G.grid, this.pos.x, this.pos.z, this.pos.y, 0.30, camMinClear),
        cInfo ? cInfo.ceilY : Infinity
      );
      const headRoom = playerCeil - this.pos.y;
      const underOverhead = headRoom < 4.8;

      const baseDist = this.stance === 'prone' ? 2.65 : this.stance === 'crouch' ? 3.1 : 3.55;
      // Whenever inside ANY building, house, canopy, cave, or under stairs, smoothly zoom camera closer!
      const desiredDist = underOverhead
        ? Math.min(baseDist, clamp((headRoom - 0.55) * 0.78, 1.35, 2.20))
        : baseDist;

      const shOff = underOverhead ? 0.24 : 0.36;
      const pivotX = this.pos.x + rx * shOff;
      const pivotZ = this.pos.z + rz * shOff;
      const pivotLift = underOverhead ? 0.06 : 0.22;
      const pivotY = Math.max(
        minPivotY,
        Math.min(
          this.pos.y + Math.max(0.38, this.eyeH - 0.1) + pivotLift,
          playerCeil - 0.26
        )
      );

      const cp = Math.cos(this.pitch), sp = Math.sin(this.pitch);
      const bdx = -fx * cp, bdy = -sp, bdz = -fz * cp;

      // Exact 3D slab raycast against ALL walls, roofs, floors, stairs, pillars & canopies!
      const hitCenter = raycastCamera3D(G.grid, this.pos.x, pivotY, this.pos.z, bdx, bdy, bdz, desiredDist);
      const hitShoulder = raycastCamera3D(G.grid, pivotX, pivotY, pivotZ, bdx, bdy, bdz, desiredDist);
      const hitDist = Math.min(hitCenter, hitShoulder);
      const targetDist = hitDist < desiredDist ? Math.max(0.55, hitDist - 0.28) : desiredDist;

      // Fast inward pull-in (ZERO wall/roof clipping), smooth gentle pull-out when stepping outdoors!
      const camRate = targetDist < this._tpCamDist ? Math.min(1, dt * 22) : Math.min(1, dt * 7.5);
      this._tpCamDist = lerp(this._tpCamDist, targetDist, camRate);
      const camDist = Math.min(this._tpCamDist, targetDist + 0.04);

      const cx = pivotX + bdx * camDist;
      const cz = pivotZ + bdz * camDist;
      const camFloorRefY = Math.max(this.pos.y + 0.45, pivotY - 0.12);
      const camFloor = this._cameraFloorAt(cx, cz, camFloorRefY);
      const camCave = G.caves ? G.caves.floorInfoAt(cx, cz, this.pos.y) : null;
      const camStructCeil = ceilingHeightAt(G.grid, cx, cz, Math.max(this.pos.y, camFloor), 0.24, camMinClear);
      const maxCamY = Math.min(playerCeil, camStructCeil, camCave ? camCave.ceilY : Infinity) - 0.28;
      const minCamY = Math.max(
        camCave ? (camCave.floorY + 0.34) : (G.terrain.getHeight(cx, cz) + 0.34),
        camFloor + 0.34
      );
      const desiredY = pivotY + bdy * camDist;
      const cy = maxCamY > minCamY ? clamp(desiredY, minCamY, maxCamY) : Math.max(desiredY, minCamY);

      G.camera.position.set(cx, cy, cz);
      G.camera.rotation.order = 'YXZ';
      G.camera.rotation.y = this.yaw;
      G.camera.rotation.x = this.pitch;
      G.camera.rotation.z = stumbleRoll * 0.7;
    } else if (this.viewMode === 'front' && !isScopeActive) {
      // Front / Reverse 3rd-Person Camera: looks directly at player's face, weapon & everything behind!
      const playerCeil = Math.min(
        ceilingHeightAt(G.grid, this.pos.x, this.pos.z, this.pos.y, 0.30, camMinClear),
        cInfo ? cInfo.ceilY : Infinity
      );
      const desiredDist = this.stance === 'prone' ? 2.4 : this.stance === 'crouch' ? 2.75 : 3.25;
      const pivotY = Math.max(
        minPivotY,
        Math.min(this.pos.y + Math.max(0.42, this.eyeH - 0.12), playerCeil - 0.25)
      );
      const cp = Math.cos(clamp(this.pitch, -0.55, 0.55));
      const sp = Math.sin(clamp(this.pitch, -0.55, 0.55));
      // Place camera IN FRONT of the player (+fx, +fz)
      const fdx = fx * cp, fdy = sp * 0.5 + 0.08, fdz = fz * cp;
      const hitDist = raycastCamera3D(G.grid, this.pos.x, pivotY, this.pos.z, fdx, fdy, fdz, desiredDist);
      const targetDist = hitDist < desiredDist ? Math.max(0.75, hitDist - 0.28) : desiredDist;
      const camRate = targetDist < this._tpCamDist ? Math.min(1, dt * 22) : Math.min(1, dt * 8.0);
      this._tpCamDist = lerp(this._tpCamDist, targetDist, camRate);
      const camDist = Math.min(this._tpCamDist, targetDist + 0.04);

      const cx = this.pos.x + fdx * camDist;
      const cz = this.pos.z + fdz * camDist;
      const camFloorRefY = Math.max(this.pos.y + 0.45, pivotY - 0.12);
      const camFloor = this._cameraFloorAt(cx, cz, camFloorRefY);
      const camCave = G.caves ? G.caves.floorInfoAt(cx, cz, this.pos.y) : null;
      const camStructCeil = ceilingHeightAt(G.grid, cx, cz, Math.max(this.pos.y, camFloor), 0.24, camMinClear);
      const maxCamY = Math.min(playerCeil, camStructCeil, camCave ? camCave.ceilY : Infinity) - 0.28;
      const minCamY = Math.max(
        camCave ? (camCave.floorY + 0.34) : (G.terrain.getHeight(cx, cz) + 0.34),
        camFloor + 0.34
      );
      const desiredY = pivotY + fdy * camDist;
      const cy = maxCamY > minCamY ? clamp(desiredY, minCamY, maxCamY) : Math.max(desiredY, minCamY);

      G.camera.position.set(cx, cy, cz);
      G.camera.lookAt(this.pos.x, pivotY, this.pos.z);
    } else {
      G.camera.position.set(this.pos.x, this.pos.y + this.eyeH + bob + stumbleDip, this.pos.z);
      G.camera.rotation.order = 'YXZ';
      G.camera.rotation.y = this.yaw;
      G.camera.rotation.x = this.pitch;
      G.camera.rotation.z = stumbleRoll;
    }

    this.interactTarget = this._findInteractable();
    G.weapons.update(dt, moving, sprinting);
  }
}
