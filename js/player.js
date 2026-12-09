import * as THREE from 'three';
import { clamp, lerp, resolveCollisions, ceilingHeightAt, raycastCamera3D, pointInCollider, hasLineOfSight, buildTacticalHand, solveArmIK } from './utils.js';
import { WATER, LIMIT } from './terrain.js';
import { ITEMS } from './items.js';
import { buildWeaponMesh } from './weapons.js';
import { getOutfit } from './lobby.js';

const EYE_H = { stand: 1.65, crouch: 1.05, prone: 0.42 };
export const BODY_H = { stand: 1.72, crouch: 1.08, prone: 0.44 };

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
    this.stepDist = 0;
    this.hurtFlash = 0;
    this.interactTarget = null;
    this.sprinting = false;
    this.sprintToggle = false;
    this.autoWalk = false;

    // Stance ('stand' | 'crouch' | 'prone') & Perspective ('fp' | 'tp')
    this.stance = 'stand';
    this.eyeH = EYE_H.stand;
    this.viewMode = 'fp';
    this.animT = 0;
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
    this._upAxis = new THREE.Vector3(0, 1, 0);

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
    if (!this._tpWeapons[id]) {
      const holder = new THREE.Group();
      const mesh = buildWeaponMesh(id, false);
      // Seat each weapon's exact pistol grip / handle DEAD CENTER inside right hand's curled fingers!
      const gripOffsets = {
        m4:      [0,  0.064, -0.074],
        rifle:   [0,  0.062, -0.065],
        sniper:  [0,  0.062, -0.072],
        m60:     [0,  0.062, -0.065],
        shotgun: [0,  0.005, -0.095],
        pistol:  [0,  0.015, -0.022],
        axe:     [0,  0.075,  0.0],
        hammer:  [0,  0.070,  0.0],
        pickaxe: [0,  0.075,  0.0],
        bat:     [0,  0.075,  0.0],
        machete: [0,  0.025,  0.0],
        spear:   [0,  0.020, -0.080],
        bow:     [0, -0.100, -0.020],
      };
      const off = gripOffsets[id];
      if (off) mesh.position.set(off[0], off[1], off[2]);
      holder.add(mesh);

      // Attach exact Left Support Handguard / Forend IK anchor sockets for every two-handed weapon!
      const supportAnchors = {
        m4:      { pos: [0, 0.020, -0.27], palm: [0.22, 0.25, -0.27] },
        rifle:   { pos: [0, 0.012, -0.26], palm: [0.22, 0.25, -0.26] },
        sniper:  { pos: [0, 0.012, -0.25], palm: [0.22, 0.25, -0.25] },
        m60:     { pos: [0, 0.012, -0.33], palm: [0.22, 0.25, -0.33] },
        shotgun: { pos: [0, 0.000, -0.31], palm: [0.22, 0.25, -0.31] },
        pistol:  { pos: [-0.02, -0.020, 0.015], palm: [0.22, -0.02, -0.15] },
        spear:   { pos: [0, 0.13, -0.24], palm: [0.20, 0.30, -0.24] },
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
      this._tpWeapons[id] = holder;
    }
    this._tpWeaponMesh = this._tpWeapons[id];
    this.rig.weaponMount.add(this._tpWeaponMesh);
    if (this.G.engine) this.G.engine.applyToObject(this._tpWeaponMesh);
  }

  toggleViewMode() {
    this.viewMode = this.viewMode === 'fp' ? 'tp' : 'fp';
    this.driverLookYaw = 0;
    this.driverLookPitch = 0;
    if (this.G.ui) {
      if (this.G.ui.syncViewBtn) this.G.ui.syncViewBtn();
      this.G.ui.toast(this.viewMode === 'tp' ? '🎥 منظور الشخص الثالث' : '👁️ منظور الشخص الأول');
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
    if (this.vehicle || this.hp <= 0) return;
    const next = force !== undefined ? !!force : !this.sprintToggle;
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
      if (this.viewMode === 'fp') {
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
    if (this.vehicle || this.hp <= 0) return;
    if (this.stance === 'prone') { this.setStance('crouch'); return; }
    if (this.stance === 'crouch') { this.setStance('stand'); return; }
    if (this.onGround && this.stamina > 8) {
      // Peaks at ~1.60m -> easily vaults over fences (1.18-1.38m), rocks, and onto car hoods/beds/roofs!
      this.vel.y = 8.0;
      this.onGround = false;
      this.stamina = Math.max(0, this.stamina - 8);
      if (this.G.ach) this.G.ach.inc('jumps', 1);
    }
  }

  damage(amt, source = '') {
    if (this.hp <= 0) return;
    this.hp = Math.max(0, this.hp - amt);
    this.hurtFlash = 0.55;
    this.G.audio.hurt();
    if (this.hp <= 0) {
      if (this.vehicle) this.exitVehicle();
      this.G.onDeath(source);
    }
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

  enterVehicle(v) {
    if (this.vehicle) return;
    this.vehicle = v;
    this.stance = 'stand';
    this.sprinting = false;
    this.sprintToggle = false;
    this.autoWalk = false;
    this.driverLookYaw = 0;
    this.driverLookPitch = 0;
    this._fpVehInit = false;
    v.driver = true;
    this.bodyRoot.visible = false;
    // Immediately hide first-person hand/weapon & scope & placement ghost while driving!
    if (this.G.weapons) {
      this.G.weapons.triggerDown = false;
      this.G.weapons.toggleScope(false);
      this.G.weapons.rig.visible = false;
    }
    if (this.G.structures) this.G.structures.updateGhost(null, this);
    if (this.G.sky.isNight && !v.lights) this.G.vehicles.toggleLights(v);
    this.G.audio.setEngine(true, 0);
    this.G.ui.setDriveUI(true);
    if (this.G.ui.syncStanceUI) this.G.ui.syncStanceUI();
    if (this.G.ui.syncSprintUI) this.G.ui.syncSprintUI();
    if (this.G.ui.syncAutoWalkUI) this.G.ui.syncAutoWalkUI();
    this.G.ui.toast(`ركبت ${v.name} — اسحب الشاشة لتحريك الكاميرا و👁️ لتبديل المنظور`);
  }

  exitVehicle() {
    const v = this.vehicle;
    if (!v) return;
    v.driver = false;
    this.vehicle = null;
    this._fpVehInit = false;
    const lx = Math.cos(v.yaw) * 2.5, lz = -Math.sin(v.yaw) * 2.5;
    this.pos.set(v.pos.x + lx, this.G.terrain.getHeight(v.pos.x + lx, v.pos.z + lz), v.pos.z + lz);
    this.yaw = v.yaw + Math.PI;
    this.pitch = 0;
    if (this.G.weapons) this.G.weapons.rig.visible = this.hp > 0 && this.viewMode === 'fp';
    this.G.audio.setEngine(false, 0);
    this.G.ui.setDriveUI(false);
  }

  interact() {
    if (this.hp <= 0) return;
    if (this.vehicle) { this.exitVehicle(); return; }
    const t = this.interactTarget;
    if (!t) return;
    const G = this.G;
    if (t.kind === 'crate') {
      const loot = G.props.lootCrate(t);
      if (loot) {
        G.audio.pickup();
        if (t.table === 'red') G.ui.toast('🔥 فتحت صندوقاً أحمر نادراً!');
        for (const [id, n] of Object.entries(loot)) { G.inv.add(id, n); G.ui.gainToast(id, n); }
      } else {
        G.ui.toast(`⏳ الصندوق فارغ — يتجدد بعد ${G.ui.fmtTime(t.respawnT)}`);
      }
    } else if (t.kind === 'bush') {
      const loot = G.props.harvestBush(t);
      if (loot) {
        G.audio.pickup();
        for (const [id, n] of Object.entries(loot)) { G.inv.add(id, n); G.ui.gainToast(id, n); }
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
    } else if (t.kind === 'vehicle') {
      this.enterVehicle(t);
    } else if (t.kind === 'structure' && t.type === 'workbench') {
      G.ui.toggleCraft(true);
    }
  }

  _floorHeight(x, z) {
    const cInfo = this.G.caves ? this.G.caves.floorInfoAt(x, z, this.pos.y) : null;
    let h = cInfo ? cInfo.floorY : this.G.terrain.getHeight(x, z);
    const cols = this.G.grid.query(x, z, 2.2);
    const maxStep = this.pos.y + 0.42;
    const bodyH = BODY_H[this.stance] || BODY_H.stand;
    for (let i = 0; i < cols.length; i++) {
      const c = cols[i];
      if (c.disabled || c.top === undefined || c.top > maxStep) continue;
      if (cInfo && c.top > cInfo.ceilY + 0.5) continue; // ignore surface objects on mountain top when underground!
      if (c.minY !== undefined && this.pos.y + bodyH <= c.minY) continue;
      if (c.minY !== undefined && this.pos.y < c.minY - 0.45) continue;
      const pad = c.solid ? 0.24 : 0.0;
      if (pointInCollider(x, z, c, pad) && c.top > h) h = c.top;
    }
    return h;
  }

  _findInteractable() {
    if (this.vehicle) return null;
    const fx = -Math.sin(this.yaw), fz = -Math.cos(this.yaw);
    const eyeY = this.pos.y + this.eyeH;
    const cols = this.G.grid.query(this.pos.x + fx * 1.4, this.pos.z + fz * 1.4, 4.2);
    let best = null, bestScore = Infinity;
    const seen = new Set();
    for (const c of cols) {
      if (c.disabled || !c.ref) continue;
      const r = c.ref;
      if (seen.has(r)) continue;
      seen.add(r);
      if (r.kind === 'bush' && r.harvested >= 0) continue;
      const isWorkbench = r.kind === 'structure' && r.type === 'workbench';
      if (!isWorkbench && !['crate', 'bush', 'bag', 'corpse', 'vehicle'].includes(r.kind)) continue;
      const tx = r.kind === 'vehicle' ? r.pos.x : (r.x !== undefined ? r.x : c.x);
      const tz = r.kind === 'vehicle' ? r.pos.z : (r.z !== undefined ? r.z : c.z);
      const ty = r.kind === 'vehicle' ? r.pos.y : (r.y !== undefined ? r.y : this.pos.y);
      if (Math.abs(ty - this.pos.y) > 2.2) continue;
      const d = Math.hypot(tx - this.pos.x, tz - this.pos.z);
      const maxD = r.kind === 'vehicle' ? 4.2 : r.kind === 'corpse' ? 3.4 : isWorkbench ? 3.4 : 2.9;
      if (d > maxD) continue;
      const dot = ((tx - this.pos.x) * fx + (tz - this.pos.z) * fz) / (d || 1);
      if (dot < 0.05 && d > 1.7) continue;
      // Strict Line-of-Sight check: NEVER allow opening crates/bags/vehicles through solid walls!
      if (!hasLineOfSight(this.G.grid, this.pos.x, this.pos.z, tx, tz, eyeY, ty + 0.55, r)) continue;
      const score = d - dot * 0.8 - (r.kind === 'corpse' ? 0.5 : 0);
      if (score < bestScore) { bestScore = score; best = r; }
    }
    return best;
  }

  // Animate full articulated 3rd-person Spec-Ops operator for Stand, Crouch, Prone + Pro Weapon Holds + Warzone Idle Inspect!
  _animateBody(dt, moving, sprinting, speed) {
    const G = this.G;
    const showBody = !this.vehicle && this.hp > 0 && this.viewMode === 'tp' && !(G.weapons && G.weapons.scoped && G.weapons.def.scope);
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

    if (moving) {
      const animRate = isProne ? 5.2 : st === 'crouch' ? 7.0 : (sprinting ? 12.5 : 8.5);
      this.animT += dt * animRate;
    }
    const sw = moving ? Math.sin(this.animT) : 0;
    const cw = moving ? Math.cos(this.animT) : 0;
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

    // 1. Stance & Locomotion (Pro Tactical Bladed Combat Stance, Crouch Walk & Prone Belly Crawl!)
    if (st === 'stand') {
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
      // PRONE (انبطاح): body flat on belly facing forward (-Z), elbows braced, realistic army low-crawl!
      pelY = 0.17;
      pelRX = -1.46; // head forward (-Z), legs trailing backward (+Z)
      torsoRX = 0.16; // slight upper-chest lift off the ground
      headRX = 1.24 + clamp(this.pitch * 0.4, -0.35, 0.35);
      if (moving) {
        pelRZ = sw * 0.15;
        torsoRY = -sw * 0.18;
        legLRZ = -0.18 - Math.max(0, sw) * 0.38;
        legRRZ = 0.18 + Math.max(0, -sw) * 0.38;
        legLRX = Math.max(0, sw) * 0.52;
        legRRX = Math.max(0, -sw) * 0.52;
        shinLRX = -Math.max(0, sw) * 0.78 - 0.1;
        shinRRX = -Math.max(0, -sw) * 0.78 - 0.1;
      } else {
        legLRZ = -0.1; legRRZ = 0.1;
        shinLRX = -0.12; shinRRX = -0.12;
      }
    }

    // 2. Pro Tactical Weapon-Holding Poses across Standing, Crouching, AND Prone!
    const aimP = clamp(this.pitch, -0.85, 0.85);

    if (isProne) {
      const crawlL = moving ? sw * 0.42 : 0;
      const crawlR = moving ? -sw * 0.32 : 0;
      if (wid === 'hands') {
        armLRX = 2.45 + crawlL; armLRZ = -0.38; foreLRX = 0.75 - crawlL * 0.5;
        armRRX = 2.45 + crawlR; armRRZ = 0.38; foreRRX = 0.75 - crawlR * 0.5;
        if (swing > 0) { armRRX += swing * 0.45; foreRRX -= swing * 0.4; }
      } else if (isTwoHandGun || wid === 'pistol' || wid === 'bow') {
        armRRX = 2.45 + aimP * 0.45 - rec * 0.25 + crawlR * 0.35;
        armRRY = 0.22; armRRZ = 0.22; foreRRX = 0.54 + rec * 0.2;
        armLRX = 2.52 + aimP * 0.45 - rec * 0.2 + crawlL * 0.85;
        armLRY = -0.48; armLRZ = -0.18; foreLRX = 0.50;
      } else {
        armRRX = 2.38 + crawlR * 0.4 - swing * 0.9;
        armRRZ = 0.32; foreRRX = 0.55 + swing * 0.5;
        armLRX = 2.48 + crawlL; armLRZ = -0.38; foreLRX = 0.72;
      }
    } else {
      const crouchComp = st === 'crouch' ? 0.32 : 0;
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
      } else if (wid === 'pistol') {
        // Pro Modern Isosceles / Weaver Two-Handed Pistol Grip
        armRRX = 1.44 + aimP + crouchComp + rec * 0.4;
        armRRY = 0.26; armRRZ = 0.05; foreRRX = 0.22;
        armLRX = 1.42 + aimP + crouchComp + rec * 0.35;
        armLRY = -0.40; armLRZ = -0.05; foreLRX = 0.28;
      } else if (isTwoHandGun) {
        // Pro Spec-Ops Shouldered Rifle / M4 / Sniper / Shotgun / M60 Grip!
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
        // Pro Melee / Hammer Combat Ready Hold + Overhead Chop Swing
        armRRX = 0.82 + crouchComp + swing * 1.25;
        armRRY = 0.12 - swing * 0.25; armRRZ = 0.12;
        foreRRX = 0.66 - swing * 0.45;
        armLRX = (-sw * (moving ? 0.38 : 0)) + 0.44 + crouchComp * 0.4;
        armLRY = -0.22; foreLRX = 0.46;
      }

      // 3. 3rd-Person Warzone 10-Second Idle Weapon Inspection (Synced with Weapons.inspectT!)
      if (w && w.inspectT > 0 && !moving) {
        const u = clamp(w.inspectT / (w.inspectDur || 3.2), 0, 1);
        const env = Math.sin(u * Math.PI);
        const style = w.inspectStyle || 0;
        if (style === 0) {
          // Left/Right Tactical Receiver & Optic Check
          const flip = Math.sin(u * Math.PI * 2);
          armRRX += 0.26 * env; armRRY += 0.28 * env; foreRRX += 0.34 * env;
          armLRX += 0.22 * env; armLRY -= 0.16 * env; foreLRX += 0.28 * env;
          mountRY += 0.62 * env + flip * 0.36 * env;
          mountRZ += -0.42 * flip * env;
          headRX += 0.24 * env; headRY += flip * 0.18 * env;
        } else if (style === 1) {
          // Magazine Seating & Bolt / Chamber Tap Check
          const tap = Math.pow(Math.max(0, Math.sin(u * Math.PI * 3)), 4);
          armRRX += 0.34 * env; foreRRX += 0.42 * env;
          armLRX += 0.44 * env - tap * 0.22; armLRY -= 0.24 * env; foreLRX += 0.48 * env + tap * 0.26;
          mountRX += 0.35 * env; mountRY += 0.44 * env; mountRZ += 0.38 * env;
          headRX += 0.28 * env; headRY += 0.10 * env;
        } else if (style === 2) {
          // Pro Flourish / Panoramic Barrel Sweep
          const sweep = Math.sin(u * Math.PI * 2);
          armRRX += 0.30 * env; armRRZ += 0.16 * env; foreRRX += 0.28 * env;
          armLRX += 0.18 * env; foreLRX += 0.22 * env;
          mountRX += sweep * 0.45 * env;
          mountRY += 0.72 * env * Math.cos(u * Math.PI);
          mountRZ += 0.44 * env;
          headRX += 0.18 * env; headRY += -sweep * 0.22 * env;
        } else {
          // Tactical Cant & Firm Grip Reseat Slap
          const slap = Math.sin(clamp((u - 0.42) / 0.18, 0, 1) * Math.PI);
          armRRX += 0.20 * env - slap * 0.12; foreRRX += 0.28 * env;
          armLRX += 0.32 * env + slap * 0.28; foreLRX += 0.38 * env;
          mountRY += 0.38 * env; mountRZ += 0.52 * env - slap * 0.26;
          headRX += 0.20 * env;
        }
      }
    }

    // Smooth interpolation of every joint
    R.pelvis.position.y = lerp(R.pelvis.position.y, pelY, rate);
    R.pelvis.rotation.x = lerp(R.pelvis.rotation.x, pelRX, rate);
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

    this.bodyRoot.position.copy(this.pos);
    this.bodyRoot.rotation.y = this.yaw;

    // Exact 2-Bone Arm IK for Left Support Hand on ALL two-handed weapons (locked directly onto handguard/forend!)
    const supSock = this._tpWeaponMesh && this._tpWeaponMesh.userData && this._tpWeaponMesh.userData.supportSocket;
    if (supSock && !(isProne && moving)) {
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

    if (this.viewMode === 'fp') {
      // 100% RIGID CABIN-LOCKED 1ST-PERSON DRIVER VIEW:
      // Computed directly from post-physics v.root.matrixWorld -> ZERO receding/pull-back at 0..90 km/h,
      // ZERO acceleration wobble, horizontal LEFT/RIGHT look ONLY locked to the car's tilt/flip plane!
      v.root.updateMatrixWorld(false);
      G.camera.position.copy(v.eyeLocal).applyMatrix4(v.root.matrixWorld);
      const gPitch = v.groundPitch !== undefined ? v.groundPitch : v.pitch;
      const gRoll = v.groundRoll !== undefined ? v.groundRoll : v.roll;
      this._vehEuler.set(gPitch, v.yaw, gRoll, 'YXZ');
      this._vehQuat.setFromEuler(this._vehEuler);
      this.driverLookPitch = 0;
      this._yawQuat.setFromAxisAngle(this._upAxis, this.driverLookYaw);
      G.camera.quaternion.copy(this._vehQuat).multiply(this._flipYQuat).multiply(this._yawQuat);
    } else if (dt > 0) {
      // THIRD-PERSON CHASE CAMERA WITH FULL 360° FREE-LOOK ORBIT!
      const camD = G.settings.vehCam || 7.8;
      const orbitYaw = v.yaw + this.driverLookYaw;
      const camH = clamp(2.2 + camD * 0.16 - this.driverLookPitch * 3.8, 1.3, 6.8);
      const backX = v.pos.x - Math.sin(orbitYaw) * camD;
      const backZ = v.pos.z - Math.cos(orbitYaw) * camD;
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
    }
  }

  update(dt) {
    const G = this.G;
    if (this.hurtFlash > 0) this.hurtFlash = Math.max(0, this.hurtFlash - dt * 1.4);
    if (this.hp <= 0) {
      this.bodyRoot.visible = false;
      return;
    }

    // Survival vitals drain
    this.food = Math.max(0, this.food - dt * 0.09);
    this.water = Math.max(0, this.water - dt * 0.13);
    if (this.food <= 0) this.damage(dt * 2.2, 'الجوع');
    if (this.water <= 0) this.damage(dt * 3.0, 'العطش');
    if (this.food > 70 && this.water > 70 && this.hp < 100) {
      // v1.2.1: +30% faster healing when well fed & hydrated (0.55 -> 0.715 HP/s)
      this.hp = Math.min(100, this.hp + dt * 0.715);
    }

    if (this.vehicle) {
      this.bodyRoot.visible = false;
      const k = this.keys;
      const inp = G.input;
      let thr = inp
        ? ((inp.isKeyDown('vehGas') ? 1 : 0) - (inp.isKeyDown('vehRev') ? 1 : 0))
        : ((k['KeyW'] || k['ArrowUp'] ? 1 : 0) - (k['KeyS'] || k['ArrowDown'] ? 1 : 0));
      let str = inp
        ? ((inp.isKeyDown('vehLeft') ? 1 : 0) - (inp.isKeyDown('vehRight') ? 1 : 0))
        : ((k['KeyA'] || k['ArrowLeft'] ? 1 : 0) - (k['KeyD'] || k['ArrowRight'] ? 1 : 0));
      if (inp && Math.abs(inp.padDrive.throttle) > 0.05) thr = inp.padDrive.throttle;
      if (inp && Math.abs(inp.padDrive.steer) > 0.05) str = inp.padDrive.steer;
      if (Math.abs(this.touchDrive.throttle) > 0.05) thr = this.touchDrive.throttle;
      if (Math.abs(this.touchDrive.steer) > 0.05) str = this.touchDrive.steer;
      if (Math.abs(this.joy.y) > 0.15 && Math.abs(thr) < 0.05) thr = this.joy.y;
      if (Math.abs(this.joy.x) > 0.15 && Math.abs(str) < 0.05) str = -this.joy.x;
      this.driveInput.throttle = clamp(thr, -1, 1);
      this.driveInput.steer = clamp(str, -1, 1);
      this.driveInput.brake = (inp ? (inp.isKeyDown('vehBrake') || inp.padDrive.brake) : !!k['Space']) || this.touchDrive.brake;

      const v = this.vehicle;
      this.pos.copy(v.pos);
      G.audio.setEngine(v.fuel > 0 && v.hp > 0, v.speed);
      this.syncVehicleCamera(0);
      this.interactTarget = null;
      return;
    }

    // On-foot movement (Customizable Keyboard + Xbox/PS Controller + Touch Joystick + Auto-Walk Lock!)
    const k = this.keys;
    const inp = G.input;
    let mx = inp
      ? ((inp.isKeyDown('moveRight') ? 1 : 0) - (inp.isKeyDown('moveLeft') ? 1 : 0))
      : ((k['KeyD'] || k['ArrowRight'] ? 1 : 0) - (k['KeyA'] || k['ArrowLeft'] ? 1 : 0));
    let mz = inp
      ? ((inp.isKeyDown('moveForward') ? 1 : 0) - (inp.isKeyDown('moveBack') ? 1 : 0))
      : ((k['KeyW'] || k['ArrowUp'] ? 1 : 0) - (k['KeyS'] || k['ArrowDown'] ? 1 : 0));
    if (inp && Math.hypot(inp.padMove.x, inp.padMove.y) > 0.05) {
      mx = inp.padMove.x;
      mz = inp.padMove.y;
    }
    if (Math.hypot(this.joy.x, this.joy.y) > 0.05) { mx = this.joy.x; mz = this.joy.y; }
    // Cancel auto-walk if player pulls backward manually
    if (this.autoWalk && mz < -0.2) this.setAutoWalk(false);
    if (this.autoWalk && Math.hypot(mx, mz) < 0.08) {
      mz = 1.0;
    }
    const len = Math.hypot(mx, mz);
    if (len > 1) { mx /= len; mz /= len; }

    const moving = len > 0.08;
    const inWater = this.pos.y < WATER - 0.1;
    // Auto-stand if wading into water while prone
    if (inWater && this.stance === 'prone') this.setStance('stand');

    // Dedicated Sprint Control ONLY (NO auto-sprint when walking with joystick!):
    // Activates via dedicated customizable Sprint button (#t-sprint), Keyboard Sprint key, or Gamepad L3!
    const keySprint = inp ? inp.isKeyDown('sprint') : (!!k['ShiftLeft'] || !!k['ShiftRight']);
    const padSprint = !!(inp && inp.padSprintHeld);
    const explicitSprint = keySprint || padSprint || this.touchSprint || this.sprintToggle;
    const wantSprint = explicitSprint && mz > 0.15;
    if (wantSprint && (keySprint || this.touchSprint) && this.stance !== 'stand') {
      this.setStance('stand');
    }
    const sprinting = this.stance === 'stand' && moving && wantSprint && this.stamina > 2 && !inWater;
    this.sprinting = sprinting;

    // v1.2.1: Stamina improved by 40% — sprint drains 40% slower and recovers 40% faster
    if (sprinting) this.stamina = Math.max(0, this.stamina - dt * 9.6);
    else this.stamina = Math.min(100, this.stamina + dt * (moving ? 12.6 : 23.8));

    const baseSpd = this.stance === 'prone' ? 1.45 : this.stance === 'crouch' ? 2.75 : (sprinting ? 8.0 : 4.7);
    const speed = baseSpd * (inWater ? 0.55 : 1);
    const fx = -Math.sin(this.yaw), fz = -Math.cos(this.yaw);
    const rx = Math.cos(this.yaw), rz = -Math.sin(this.yaw);

    const stepX = (fx * mz + rx * mx) * speed * dt;
    const stepZ = (fz * mz + rz * mx) * speed * dt;
    this.pos.x = clamp(this.pos.x + stepX, -LIMIT, LIMIT);
    this.pos.z = clamp(this.pos.z + stepZ, -LIMIT, LIMIT);
    // True 3D Stance-Aware 2-Pass Collision (stand 1.72m / crouch 1.08m / prone 0.44m under stairs & roofs!)
    const bodyH = BODY_H[this.stance] || BODY_H.stand;
    resolveCollisions(G.grid, this.pos, 0.44, null, null, this.pos.y, bodyH, 0.38);

    // Gravity, solid floor & smooth cave ramp / ceiling clamping
    const floor = this._floorHeight(this.pos.x, this.pos.z);
    if (!this.onGround || this.pos.y > floor + 0.26) {
      this.vel.y -= 20 * dt;
      this.pos.y += this.vel.y * dt;
      if (this.pos.y <= floor) {
        this.pos.y = floor;
        this.vel.y = 0;
        this.onGround = true;
      }
    } else {
      this.pos.y = floor;
      this.vel.y = 0;
      this.onGround = true;
    }

    // Enforce solid overhead ceilings (buildings, roofs, stairs, free-build & caves) when jumping!
    const cInfo = G.caves ? G.caves.floorInfoAt(this.pos.x, this.pos.z, this.pos.y) : null;
    const structCeil = ceilingHeightAt(G.grid, this.pos.x, this.pos.z, this.pos.y, 0.22);
    let maxHeadY = structCeil - 0.04;
    if (cInfo && cInfo.ceilY - 0.18 < maxHeadY) maxHeadY = cInfo.ceilY - 0.18;
    if (this.pos.y + bodyH > maxHeadY && maxHeadY > floor + 0.4) {
      this.pos.y = Math.max(floor, maxHeadY - bodyH);
      if (this.vel.y > 0) this.vel.y = 0;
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

    // Smooth eye height interpolation (1.65 stand / 1.05 crouch / 0.42 prone)
    this.eyeH = lerp(this.eyeH, EYE_H[this.stance] || EYE_H.stand, Math.min(1, dt * 11));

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

    // Camera positioning (1st-person OR 3rd-person with Universal Overhead Ceiling Pull-In & 3D Raycast!)
    const bob = moving && this.onGround
      ? Math.sin(performance.now() * (this.stance === 'prone' ? 0.0055 : sprinting ? 0.013 : 0.0095))
        * (this.stance === 'prone' ? 0.018 : sprinting ? 0.075 : 0.045)
      : 0;

    const isScopeActive = !!(G.weapons && G.weapons.scoped && G.weapons.def.scope);
    if (this.viewMode === 'tp' && !isScopeActive) {
      const playerCeil = Math.min(
        ceilingHeightAt(G.grid, this.pos.x, this.pos.z, this.pos.y, 0.36),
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
      const pivotY = Math.min(
        this.pos.y + Math.max(0.38, this.eyeH - 0.1) + pivotLift,
        playerCeil - 0.26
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
      const camCave = G.caves ? G.caves.floorInfoAt(cx, cz, this.pos.y) : null;
      const camStructCeil = ceilingHeightAt(G.grid, cx, cz, this.pos.y, 0.24);
      const maxCamY = Math.min(playerCeil, camStructCeil, camCave ? camCave.ceilY : Infinity) - 0.28;
      const minCamY = camCave ? (camCave.floorY + 0.32) : (G.terrain.getHeight(cx, cz) + 0.32);
      const desiredY = pivotY + bdy * camDist;
      const cy = maxCamY > minCamY ? clamp(desiredY, minCamY, maxCamY) : Math.max(desiredY, minCamY);

      G.camera.position.set(cx, cy, cz);
      G.camera.rotation.order = 'YXZ';
      G.camera.rotation.y = this.yaw;
      G.camera.rotation.x = this.pitch;
      G.camera.rotation.z = 0;
    } else {
      G.camera.position.set(this.pos.x, this.pos.y + this.eyeH + bob, this.pos.z);
      G.camera.rotation.order = 'YXZ';
      G.camera.rotation.y = this.yaw;
      G.camera.rotation.x = this.pitch;
      G.camera.rotation.z = 0;
    }

    this.interactTarget = this._findInteractable();
    G.weapons.update(dt, moving, sprinting);
  }
}
