import * as THREE from 'three';
import { part, mergeGeometries, clamp, lerp, resolveCollisions, mulberry32 } from './utils.js';
import { WATER, LIMIT } from './terrain.js';

const SPECS = {
  pickup: { name: 'شاحنة بيك أب', maxSpeed: 29, accel: 20, brake: 26, turn: 2.15, hp: 260, fuelBurn: 0.45, color: 0x8c2c24, climb: 1.12, suspTravel: 0.36 },
  jeep:   { name: 'جيب عسكري',   maxSpeed: 27, accel: 23, brake: 28, turn: 2.45, hp: 320, fuelBurn: 0.50, color: 0x4b572a, climb: 1.28, suspTravel: 0.42 },
  sedan:  { name: 'سيارة سيدان', maxSpeed: 34, accel: 20, brake: 25, turn: 2.25, hp: 200, fuelBurn: 0.38, color: 0x3b5875, climb: 0.92, suspTravel: 0.28 },
};

const box = (w, h, d, c, o = {}) => part(new THREE.BoxGeometry(w, h, d), c, o);

function buildVehicleMesh(type, colorOverride) {
  const sp = SPECS[type];
  const col = colorOverride || sp.color;
  const dark = 0x202224, glass = 0x1e2c36, bumper = 0x2d2f30;
  const P = [];
  if (type === 'pickup') {
    // chassis & hood
    P.push(box(2.0, 0.58, 4.7, col, { y: 0.72, vary: 0.08 }));
    // cab
    P.push(box(1.9, 0.85, 1.7, col, { y: 1.4, z: 0.25, vary: 0.08 }));
    // windshield & side windows
    P.push(box(1.72, 0.56, 1.76, glass, { y: 1.44, z: 0.25 }));
    P.push(box(1.94, 0.5, 1.15, glass, { y: 1.44, z: 0.25 }));
    // pickup bed walls
    P.push(box(0.16, 0.48, 2.0, col, { x: -0.92, y: 1.24, z: -1.35 }));
    P.push(box(0.16, 0.48, 2.0, col, { x: 0.92, y: 1.24, z: -1.35 }));
    P.push(box(1.96, 0.48, 0.16, col, { y: 1.24, z: -2.28 }));
    P.push(box(1.72, 0.08, 1.9, dark, { y: 1.02, z: -1.35 }));
    // bumpers & grill
    P.push(box(2.06, 0.24, 0.26, bumper, { y: 0.52, z: 2.4 }));
    P.push(box(2.06, 0.24, 0.24, bumper, { y: 0.52, z: -2.4 }));
    P.push(box(1.3, 0.34, 0.08, dark, { y: 0.82, z: 2.36 }));
  } else if (type === 'jeep') {
    P.push(box(1.95, 0.62, 4.1, col, { y: 0.82, vary: 0.08 }));
    // windshield frame + rollbar
    P.push(box(1.82, 0.78, 0.14, col, { y: 1.5, z: 0.8, rx: -0.18 }));
    P.push(box(1.62, 0.55, 0.18, glass, { y: 1.52, z: 0.8, rx: -0.18 }));
    for (const [rx, rz] of [[-0.86, -1.6], [0.86, -1.6], [-0.86, -0.2], [0.86, -0.2]]) {
      P.push(part(new THREE.CylinderGeometry(0.05, 0.05, 0.95, 6), dark, { x: rx, y: 1.58, z: rz }));
    }
    P.push(box(1.78, 0.08, 0.08, dark, { y: 2.05, z: -1.6 }));
    P.push(box(1.78, 0.08, 0.08, dark, { y: 2.05, z: -0.2 }));
    P.push(box(0.08, 0.08, 2.5, dark, { x: -0.86, y: 2.05, z: -0.45 }));
    P.push(box(0.08, 0.08, 2.5, dark, { x: 0.86, y: 2.05, z: -0.45 }));
    // spare wheel on back
    P.push(part(new THREE.CylinderGeometry(0.38, 0.38, 0.24, 12), 0x1a1a1a, { y: 1.15, z: -2.14, rx: Math.PI / 2 }));
    P.push(box(2.04, 0.26, 0.28, bumper, { y: 0.58, z: 2.12 }));
  } else {
    // sedan
    P.push(box(1.92, 0.56, 4.45, col, { y: 0.66, vary: 0.08 }));
    P.push(box(1.72, 0.66, 2.05, col, { y: 1.24, z: -0.15, vary: 0.08 }));
    P.push(box(1.56, 0.48, 2.1, glass, { y: 1.26, z: -0.15 }));
    P.push(box(1.76, 0.44, 1.55, glass, { y: 1.26, z: -0.15 }));
    P.push(box(1.96, 0.2, 0.22, bumper, { y: 0.46, z: 2.26 }));
    P.push(box(1.96, 0.2, 0.22, bumper, { y: 0.46, z: -2.26 }));
  }

  // interior seats & steering wheel
  P.push(box(0.55, 0.55, 0.45, 0x3b342d, { x: -0.45, y: 1.05, z: 0.0 }));
  P.push(box(0.55, 0.55, 0.45, 0x3b342d, { x: 0.45, y: 1.05, z: 0.0 }));

  const bodyMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55, metalness: 0.25 });
  const root = new THREE.Group();
  const body = new THREE.Mesh(mergeGeometries(P), bodyMat);
  body.castShadow = true;
  body.receiveShadow = true;
  root.add(body);

  // headlights & taillights
  const hlMat = new THREE.MeshBasicMaterial({ color: 0xffffdd });
  const tlMat = new THREE.MeshBasicMaterial({ color: 0xcc2222 });
  const zFront = type === 'jeep' ? 2.08 : type === 'pickup' ? 2.36 : 2.24;
  const zBack = type === 'jeep' ? -2.06 : type === 'pickup' ? -2.36 : -2.24;
  const hlL = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.16, 0.08), hlMat);
  hlL.position.set(-0.68, 0.85, zFront);
  const hlR = hlL.clone(); hlR.position.x = 0.68;
  const tlL = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.16, 0.08), tlMat);
  tlL.position.set(-0.7, 0.84, zBack);
  const tlR = tlL.clone(); tlR.position.x = 0.7;
  root.add(hlL, hlR, tlL, tlR);

  // headlight beam (SpotLight)
  const beam = new THREE.SpotLight(0xfff4d6, 0, 55, Math.PI / 4.2, 0.55, 1.3);
  beam.position.set(0, 1.05, zFront + 0.1);
  const target = new THREE.Object3D();
  target.position.set(0, -1.2, zFront + 18);
  root.add(beam, target);
  beam.target = target;

  // 4 wheels
  const wheelGeo = mergeGeometries([
    part(new THREE.CylinderGeometry(0.4, 0.4, 0.3, 14), 0x1b1b1c, { rz: Math.PI / 2 }),
    part(new THREE.CylinderGeometry(0.22, 0.22, 0.32, 8), 0x8f9396, { rz: Math.PI / 2 }),
  ]);
  const wMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8, metalness: 0.2 });
  const wheelCoords = type === 'jeep'
    ? [[-0.98, 0.42, 1.35], [0.98, 0.42, 1.35], [-0.98, 0.42, -1.35], [0.98, 0.42, -1.35]]
    : [[-0.98, 0.4, 1.48], [0.98, 0.4, 1.48], [-0.98, 0.4, -1.45], [0.98, 0.4, -1.45]];
  const wheels = [];
  for (let i = 0; i < 4; i++) {
    const pivot = new THREE.Group();
    pivot.position.set(...wheelCoords[i]);
    const wm = new THREE.Mesh(wheelGeo, wMat);
    wm.castShadow = true;
    pivot.add(wm);
    root.add(pivot);
    wheels.push({ pivot, mesh: wm, front: i < 2, lx: wheelCoords[i][0], lz: wheelCoords[i][2], baseY: wheelCoords[i][1] });
  }

  return { root, wheels, beam, hlMat };
}

export class Vehicles {
  constructor(G) {
    this.G = G;
    this.scene = G.scene;
    this.terrain = G.terrain;
    this.grid = G.grid;
    this.list = [];
  }

  build(seed, save) {
    if (save && save.length) {
      for (const s of save) this.spawn(s.type, s.x, s.z, s.yaw, s.fuel, s.hp, s.color);
      return;
    }
    const rng = mulberry32(seed + 4242);
    const t = this.terrain;
    const sp = this.G.spawnPoint;
    // 1. Always spawn a starter pickup near the road close to spawn (~28m away)
    let bestRp = null, bestD = Infinity;
    for (const rp of t.roadPoints) {
      const d = Math.hypot(rp.x - sp.x, rp.z - sp.z);
      if (d > 22 && d < 55 && d < bestD && t.getHeight(rp.x, rp.z) > WATER + 1) {
        bestD = d; bestRp = rp;
      }
    }
    if (bestRp) this.spawn('pickup', bestRp.x + bestRp.nx * 2.2, bestRp.z + bestRp.nz * 2.2, bestRp.yaw, 85);

    // 2. Spawn military jeep near the military camp, pickup/sedan near gas station
    for (const site of t.sites) {
      if (site.type === 'camp') this.spawn('jeep', site.x + 2, site.z + 23, Math.PI, 95);
      else if (site.type === 'station') this.spawn('sedan', site.x + 4, site.z + 11, site.rot, 100, undefined, 0x9c8635);
    }

    // 3. Scatter 4 more vehicles across road points
    const types = ['pickup', 'jeep', 'sedan', 'pickup'];
    const colors = [0x3c5f80, 0x4b572a, 0x7c3333, 0x5d6452];
    const rps = t.roadPoints;
    for (let i = 0; i < types.length && rps.length > 0; i++) {
      for (let tries = 0; tries < 25; tries++) {
        const rp = rps[Math.floor(rng() * rps.length)];
        if (t.getHeight(rp.x, rp.z) < WATER + 1.2) continue;
        if (this.list.some(v => Math.hypot(v.pos.x - rp.x, v.pos.z - rp.z) < 90)) continue;
        this.spawn(types[i], rp.x + rp.nx * 2.4, rp.z + rp.nz * 2.4, rp.yaw, 45 + Math.floor(rng() * 50), undefined, colors[i]);
        break;
      }
    }
  }

  spawn(type, x, z, yaw = 0, fuel = 80, hp, color) {
    const sp = SPECS[type] || SPECS.pickup;
    const { root, wheels, beam, hlMat } = buildVehicleMesh(type, color);
    const y = this.terrain.getHeight(x, z);
    root.position.set(x, y, z);
    root.rotation.y = yaw;
    this.scene.add(root);

    const v = {
      kind: 'vehicle',
      type,
      name: sp.name,
      spec: sp,
      color: color || sp.color,
      pos: new THREE.Vector3(x, y, z),
      vel: new THREE.Vector3(),
      yaw,
      speed: 0,
      steer: 0,
      fuel: clamp(fuel, 0, 100),
      hp: hp !== undefined ? hp : sp.hp,
      maxHp: sp.hp,
      lights: false,
      driver: false,
      grounded: true,
      suspY: 0,
      suspVel: 0,
      bodyPitch: 0,
      bodyRoll: 0,
      noiseCd: 0,
      root, wheels, beam, hlMat,
      pitch: 0, roll: 0,
      // v1.2.1: independent 4-corner suspension (FL, FR, RL, RR):
      // cE = body offset from ground, cEV = its velocity, cG/cGV = last ground height / vertical speed
      cE: [0, 0, 0, 0],
      cEV: [0, 0, 0, 0],
      cG: [y, y, y, y],
      cGV: [0, 0, 0, 0],
    };
    v.col = this.grid.add({ kind: 'circle', x, z, r: 1.75, ref: v });
    this._align(v, 1, 0, 0, true);
    this.list.push(v);
    return v;
  }

  toggleLights(v) {
    v.lights = !v.lights;
    v.beam.intensity = v.lights ? 18 : 0;
    v.hlMat.color.set(v.lights ? 0xfffff0 : 0x666655);
  }

  refuel(v) {
    if (!this.G.inv.has('fuel')) return false;
    if (v.fuel >= 99) { this.G.ui.toast('الخزان ممتلئ بالفعل'); return false; }
    this.G.inv.remove('fuel', 1);
    v.fuel = Math.min(100, v.fuel + 55);
    this.G.audio.drink();
    this.G.ui.toast(`تم تعبئة الوقود (${Math.round(v.fuel)}%)`);
    return true;
  }

  repair(v) {
    if (!this.G.inv.has('repair_kit')) return false;
    if (v.hp >= v.maxHp - 1) { this.G.ui.toast('المركبة سليمة'); return false; }
    this.G.inv.remove('repair_kit', 1);
    v.hp = Math.min(v.maxHp, v.hp + v.maxHp * 0.65);
    this.G.audio.craft();
    this.G.ui.toast(`تم إصلاح المركبة (${Math.round((v.hp / v.maxHp) * 100)}%)`);
    return true;
  }

  // v1.2.1: Realistic 4-corner independent suspension.
  // Each wheel samples its own patch of terrain. Per-corner spring-dampers work in coordinates
  // RELATIVE to the ground (driven by the ground's vertical acceleration), so a bump lifts one
  // corner first, a dip drops that corner, and steady slopes never make the car float.
  _align(v, dt, dynPitch = 0, dynRoll = 0, snap = false) {
    const t = this.terrain;
    const h = Math.min(Math.max(dt || 0.016, 0.001), 0.05);
    const fx = Math.sin(v.yaw), fz = Math.cos(v.yaw);
    const rx = Math.cos(v.yaw), rz = -Math.sin(v.yaw);
    const W = v.wheels;
    const G4 = this._g4 || (this._g4 = [0, 0, 0, 0]);
    const B4 = this._b4 || (this._b4 = [0, 0, 0, 0]);

    for (let i = 0; i < 4; i++) {
      const w = W[i];
      const g = t.getHeight(v.pos.x + rx * w.lx + fx * w.lz, v.pos.z + rz * w.lx + fz * w.lz);
      G4[i] = g;
      if (snap || !v.grounded) {
        if (snap) { v.cE[i] = 0; v.cEV[i] = 0; }
        v.cG[i] = g; v.cGV[i] = 0;
      } else {
        const gv = (g - v.cG[i]) / h;
        const ga = clamp((gv - v.cGV[i]) / h, -90, 90);
        v.cG[i] = g; v.cGV[i] = gv;
        // e'' = -k·e - c·e' - ground''   (expressive real off-road suspension)
        const lim = v.spec.suspTravel || 0.35;
        v.cEV[i] += (-135 * v.cE[i] - 15.5 * v.cEV[i] - ga) * h;
        v.cE[i] += v.cEV[i] * h;
        // suspension travel limits (bump stops)
        if (v.cE[i] > lim) { v.cE[i] = lim; if (v.cEV[i] > 0) v.cEV[i] = 0; }
        if (v.cE[i] < -lim * 0.85) { v.cE[i] = -lim * 0.85; if (v.cEV[i] < 0) v.cEV[i] = 0; }
      }
      B4[i] = g + v.cE[i];
    }

    const L = W[0].lz - W[2].lz;           // wheelbase
    const T = W[1].lx - W[0].lx;           // track width (+x side minus -x side)
    let targetPitch, targetRoll, centerY;
    if (v.grounded) {
      const front = (B4[0] + B4[1]) * 0.5, rear = (B4[2] + B4[3]) * 0.5;
      const plusX = (B4[1] + B4[3]) * 0.5, minusX = (B4[0] + B4[2]) * 0.5;
      const kz = (front - rear) / L, kx = (plusX - minusX) / T;
      const midZ = (W[0].lz + W[2].lz) * 0.5;
      centerY = (B4[0] + B4[1] + B4[2] + B4[3]) * 0.25 - midZ * kz;
      // +rotation.x lowers the nose; +rotation.z raises the +x side
      targetPitch = clamp(-Math.atan(kz), -0.88, 0.88);
      targetRoll = clamp(Math.atan(kx), -0.72, 0.72);
      // Wheels articulate independently to stay planted on their own ground
      const wLim = (v.spec.suspTravel || 0.35) + 0.08;
      for (let i = 0; i < 4; i++) {
        const w = W[i];
        const planeH = centerY + w.lz * kz + w.lx * kx;
        w.pivot.position.y = w.baseY + clamp(G4[i] - planeH, -wLim, wLim);
      }
    } else {
      centerY = v.pos.y;
      targetPitch = clamp(v.pitch - v.vel.y * 0.006, -0.7, 0.7);
      targetRoll = v.roll * 0.97;
      for (const w of W) w.pivot.position.y = lerp(w.pivot.position.y, w.baseY - 0.18, Math.min(1, h * 9));
    }

    const rate = snap ? 1 : Math.min(1, h * 18);
    v.pitch = lerp(v.pitch, targetPitch + dynPitch, rate);
    v.roll = lerp(v.roll, targetRoll + dynRoll, rate);
    v.root.position.set(v.pos.x, centerY + v.suspY, v.pos.z);
    v.root.rotation.order = 'YXZ';
    v.root.rotation.set(v.pitch, v.yaw, v.roll);
  }

  update(dt) {
    const G = this.G;
    const t = this.terrain;
    for (const v of this.list) {
      let throttle = 0, steerIn = 0, handbrake = false;
      if (v.driver) {
        throttle = G.player.driveInput.throttle;
        steerIn = G.player.driveInput.steer;
        handbrake = G.player.driveInput.brake;
        if (v.fuel <= 0 || v.hp <= 0) throttle = 0;
      }

      const sp = v.spec;
      const fx = Math.sin(v.yaw), fz = Math.cos(v.yaw);
      const rx = Math.cos(v.yaw), rz = -Math.sin(v.yaw);

      // Compute terrain surface slope gradient & normal force under vehicle
      const e = 1.4;
      const gx = (t.getHeight(v.pos.x + e, v.pos.z) - t.getHeight(v.pos.x - e, v.pos.z)) / (2 * e);
      const gz = (t.getHeight(v.pos.x, v.pos.z + e) - t.getHeight(v.pos.x, v.pos.z - e)) / (2 * e);
      const slopeMag = Math.hypot(gx, gz);
      const cosSlope = 1 / Math.sqrt(1 + slopeMag * slopeMag);
      const onRoad = t.roadDist(v.pos.x, v.pos.z) < 6;
      const biome = t.biomeAt(v.pos.x, v.pos.z);
      const inWater = v.pos.y < WATER + 0.25;
      const maxSpd = sp.maxSpeed * (inWater ? 0.38 : onRoad ? 1.05 : 0.88);

      // Decompose horizontal velocity into forward & lateral components
      let fwd = v.vel.x * fx + v.vel.z * fz;
      let lat = v.vel.x * rx + v.vel.z * rz;

      // Engine & braking forces (4x4 off-road hill & mountain climbing!)
      let accelPitch = 0;
      if (v.grounded) {
        // Real tire normal-force traction: 4x4 vehicles climb hills & mountains smoothly,
        // losing traction only on extreme sheer cliff walls (> ~53°)
        const climbGrip = sp.climb || 1.0;
        const cliffFade = slopeMag > 1.25 ? clamp(1 - (slopeMag - 1.25) * 2.2, 0.12, 1.0) : 1.0;
        const traction = clamp(cosSlope * climbGrip * cliffFade, 0.14, 1.2);
        // Low-gear torque boost at low speeds so cars can start climbing from a standstill on mountains
        const lowGear = Math.abs(fwd) < 9 ? 1.38 : 1.0;

        if (throttle > 0.05) {
          if (fwd < -0.5) { fwd += sp.brake * Math.min(1, traction) * dt; accelPitch = 0.075; }
          else { fwd += sp.accel * lowGear * throttle * traction * dt; accelPitch = -0.06 * throttle; }
        } else if (throttle < -0.05) {
          if (fwd > 0.5) { fwd -= sp.brake * Math.min(1, traction) * dt; accelPitch = 0.085; }
          else { fwd += sp.accel * lowGear * 0.62 * throttle * traction * dt; accelPitch = 0.045; }
        } else {
          // Natural rolling resistance (parked cars engage parking brake on moderate hills)
          const drag = (v.driver ? 2.2 : (slopeMag > 0.72 ? 1.6 : 11.0)) * dt;
          if (Math.abs(fwd) <= drag) fwd = 0;
          else fwd -= Math.sign(fwd) * drag;
        }
        if (handbrake) {
          const b = sp.brake * 1.55 * dt;
          if (Math.abs(fwd) <= b) fwd = 0;
          else fwd -= Math.sign(fwd) * b;
          accelPitch = Math.sign(fwd) * 0.095;
        }

        // Lateral tire grip (drifting on snow/sand/handbrake, strong control on hills)
        const grip = handbrake ? 2.2 : (onRoad ? 9.5 : (biome === 'snow' ? 4.2 : biome === 'desert' ? 5.6 : 6.8));
        lat *= Math.max(0, 1 - grip * dt);
      }

      fwd = clamp(fwd, -maxSpd * 0.45, maxSpd);
      v.vel.x = fx * fwd + rx * lat;
      v.vel.z = fz * fwd + rz * lat;

      // Real downhill gravity projection along the slope (g * sin(theta) * cos(theta))
      // Parked cars on moderate slopes hold still; driving/coasting feels genuine weight on mountains!
      if (v.grounded && slopeMag > 0.06 && (v.driver || slopeMag > 0.72) && !handbrake) {
        const gravScale = (slopeMag > 1.2 ? 22.0 : 13.5) / (1 + slopeMag * slopeMag);
        v.vel.x -= gx * gravScale * dt;
        v.vel.z -= gz * gravScale * dt;
      }

      // Air drag at high speeds
      const hSpd = Math.hypot(v.vel.x, v.vel.z);
      if (hSpd > 1) {
        const air = Math.min(0.35, 0.004 * hSpd) * dt;
        v.vel.x *= (1 - air);
        v.vel.z *= (1 - air);
      }

      // Steering (smooth speed-sensitive turn rate)
      v.steer = lerp(v.steer, steerIn * 0.58, Math.min(1, dt * 8));
      v.speed = v.vel.x * fx + v.vel.z * fz;
      const speedFactor = clamp(Math.abs(v.speed) / 4.2, 0, 1);
      if (v.grounded && Math.abs(v.speed) > 0.16) {
        v.yaw += v.steer * sp.turn * speedFactor * Math.sign(v.speed) * (handbrake ? 1.35 : 1.0) * dt;
      }

      // Fuel burn & loud engine noise alert
      if (v.driver && Math.abs(v.speed) > 0.5 && v.fuel > 0) {
        v.fuel = Math.max(0, v.fuel - sp.fuelBurn * dt * (0.4 + Math.abs(v.speed) / sp.maxSpeed));
        v.noiseCd -= dt;
        if (v.noiseCd <= 0) {
          v.noiseCd = 0.65;
          G.zombies.alertNoise(v.pos.x, v.pos.z, 26 + Math.abs(v.speed) * 0.9);
        }
      }

      // Integrate 3D position + real gravity / hill-crest jumping + 4-corner landing compression!
      const prevX = v.pos.x, prevZ = v.pos.z;
      const prevGroundY = t.getHeight(prevX, prevZ);
      v.pos.x = clamp(v.pos.x + v.vel.x * dt, -LIMIT, LIMIT);
      v.pos.z = clamp(v.pos.z + v.vel.z * dt, -LIMIT, LIMIT);
      const groundY = t.getHeight(v.pos.x, v.pos.z);

      if (v.grounded) {
        // Launch airborne if driving fast off a crest!
        const dropRate = (groundY - prevGroundY) / (dt || 0.016);
        if (dropRate < -4.8 && hSpd > 9) {
          v.grounded = false;
          v.vel.y = Math.max(-2.2, (groundY - prevGroundY) * 0.42 / (dt || 0.016));
          v.pos.y = prevGroundY + v.vel.y * dt;
        } else {
          v.pos.y = groundY;
          v.vel.y = 0;
        }
      } else {
        v.vel.y -= 20.0 * dt;
        v.pos.y += v.vel.y * dt;
        if (v.pos.y <= groundY) {
          const impactY = Math.abs(v.vel.y);
          v.pos.y = groundY;
          v.vel.y = 0;
          v.grounded = true;
          // Suspension landing bounce across body & all 4 independent corners!
          v.suspVel -= Math.min(impactY, 14) * 0.14;
          for (let ci = 0; ci < 4; ci++) v.cEV[ci] -= Math.min(impactY, 12) * 0.25;
          if (impactY > 5.5) {
            G.audio.carHit();
            G.particles.dust(v.pos.x, v.pos.y + 0.25, v.pos.z);
          }
        }
      }

      // Chassis secondary spring-damper suspension
      v.suspVel += (-68 * v.suspY - 10.0 * v.suspVel) * dt;
      v.suspY = clamp(v.suspY + v.suspVel * dt, -0.35, 0.35);

      // Collisions with trees/buildings/rocks
      if (Math.hypot(v.pos.x - prevX, v.pos.z - prevZ) > 0.005) {
        const hit = resolveCollisions(this.grid, v.pos, 1.7, v, c => c.ref !== v && (!c.ref || c.ref.kind !== 'bush'));
        if (hit) {
          const impact = Math.hypot(v.vel.x, v.vel.z);
          if (impact > 6.5) {
            v.hp = Math.max(0, v.hp - (impact - 5.5) * 2.5);
            G.audio.carHit();
            G.particles.stone(v.pos.x, v.pos.y + 0.8, v.pos.z);
            v.suspVel -= 0.4;
          }
          v.vel.x *= -0.32;
          v.vel.z *= -0.32;
        }

        // Ram zombies!
        if (hSpd > 5.5) {
          for (const z of G.zombies.list) {
            if (!z.alive) continue;
            const d = Math.hypot(z.pos.x - v.pos.x, z.pos.z - v.pos.z);
            if (d < 2.2) {
              const dmg = hSpd * 6.8;
              const kx = (z.pos.x - v.pos.x) / (d || 1) + fx * 0.8;
              const kz = (z.pos.z - v.pos.z) / (d || 1) + fz * 0.8;
              G.zombies.damage(z, dmg, false, kx * hSpd * 0.5, kz * hSpd * 0.5);
              v.hp = Math.max(10, v.hp - 3);
              v.vel.x *= 0.88; v.vel.z *= 0.88;
              G.audio.carHit();
            }
          }
        }

        v.col.x = v.pos.x; v.col.z = v.pos.z;
        this.grid.move(v.col);

        // Tire dust / snow spray while drifting or driving off-road
        if (v.grounded && (!onRoad || Math.abs(lat) > 2.2) && hSpd > 5.5 && Math.random() < dt * 14) {
          const pCol = biome === 'snow' ? 0xeef6ff : biome === 'desert' ? 0xdcc07c : 0x8c7b62;
          G.particles.burst(v.pos.x - fx * 2, v.pos.y + 0.25, v.pos.z - fz * 2, pCol, 2, 1.8, 2.0, 1.7, 0.55);
        }
      }

      // Dynamic suspension body roll (leans outward in turns) & pitch (squat/dive)
      v.bodyPitch = lerp(v.bodyPitch, accelPitch, Math.min(1, dt * 8));
      const targetBodyRoll = clamp(-v.steer * clamp(v.speed / 12, -1, 1) * 0.16, -0.18, 0.18);
      v.bodyRoll = lerp(v.bodyRoll, targetBodyRoll, Math.min(1, dt * 8));

      // Animate wheels
      for (const w of v.wheels) {
        if (w.front) w.pivot.rotation.y = v.steer;
        w.mesh.rotation.x += (v.speed / 0.4) * dt;
      }

      this._align(v, dt, v.bodyPitch, v.bodyRoll);
    }
  }

  toJSON() {
    return this.list.map(v => ({
      type: v.type, x: v.pos.x, z: v.pos.z, yaw: v.yaw,
      fuel: Math.round(v.fuel), hp: Math.round(v.hp), color: v.color,
    }));
  }
}
