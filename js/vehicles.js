import * as THREE from 'three';
import { part, mergeGeometries, clamp, lerp, resolveCollisions, mulberry32 } from './utils.js';
import { WATER, LIMIT } from './terrain.js';

const SPECS = {
  pickup: { name: 'شاحنة بيك أب', maxSpeed: 28, accel: 17, brake: 24, turn: 2.1, hp: 260, fuelBurn: 0.45, color: 0x8c2c24 },
  jeep:   { name: 'جيب عسكري',   maxSpeed: 26, accel: 20, brake: 26, turn: 2.4, hp: 320, fuelBurn: 0.50, color: 0x4b572a },
  sedan:  { name: 'سيارة سيدان', maxSpeed: 33, accel: 19, brake: 25, turn: 2.2, hp: 200, fuelBurn: 0.38, color: 0x3b5875 },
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
    wheels.push({ pivot, mesh: wm, front: i < 2 });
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
    };
    v.col = this.grid.add({ kind: 'circle', x, z, r: 1.75, ref: v });
    this._align(v, 1, 0, 0);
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

  _align(v, rate, dynPitch = 0, dynRoll = 0) {
    const t = this.terrain;
    const fx = Math.sin(v.yaw), fz = Math.cos(v.yaw);
    const rx = Math.cos(v.yaw), rz = -Math.sin(v.yaw);
    const hf = t.getHeight(v.pos.x + fx * 1.6, v.pos.z + fz * 1.6);
    const hb = t.getHeight(v.pos.x - fx * 1.6, v.pos.z - fz * 1.6);
    const hl = t.getHeight(v.pos.x + rx * 1.0, v.pos.z + rz * 1.0);
    const hr = t.getHeight(v.pos.x - rx * 1.0, v.pos.z - rz * 1.0);
    const targetPitch = v.grounded ? clamp(-Math.atan2(hf - hb, 3.2), -0.58, 0.58) : clamp(-v.vel.y * 0.04, -0.45, 0.45);
    const targetRoll = v.grounded ? clamp(Math.atan2(hr - hl, 2.0), -0.48, 0.48) : 0;
    v.pitch = lerp(v.pitch, targetPitch + dynPitch, rate);
    v.roll = lerp(v.roll, targetRoll + dynRoll, rate);
    v.root.position.set(v.pos.x, v.pos.y + v.suspY, v.pos.z);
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

      // Compute terrain surface slope gradient under vehicle
      const e = 1.4;
      const gx = (t.getHeight(v.pos.x + e, v.pos.z) - t.getHeight(v.pos.x - e, v.pos.z)) / (2 * e);
      const gz = (t.getHeight(v.pos.x, v.pos.z + e) - t.getHeight(v.pos.x, v.pos.z - e)) / (2 * e);
      const slopeMag = Math.hypot(gx, gz);
      const onRoad = t.roadDist(v.pos.x, v.pos.z) < 6;
      const biome = t.biomeAt(v.pos.x, v.pos.z);
      const inWater = v.pos.y < WATER + 0.25;
      const maxSpd = sp.maxSpeed * (inWater ? 0.35 : onRoad ? 1.05 : 0.84);

      // Decompose horizontal velocity into forward & lateral components
      let fwd = v.vel.x * fx + v.vel.z * fz;
      let lat = v.vel.x * rx + v.vel.z * rz;

      // Engine & braking forces (only when grounded!)
      let accelPitch = 0;
      if (v.grounded) {
        // Steep cliffs kill traction so cars cannot climb vertical mountains!
        const traction = clamp(1 - Math.max(0, slopeMag - 0.32) * 2.1, 0.06, 1.0);
        if (throttle > 0.05) {
          if (fwd < -0.5) { fwd += sp.brake * traction * dt; accelPitch = 0.07; }
          else { fwd += sp.accel * throttle * traction * dt; accelPitch = -0.055 * throttle; }
        } else if (throttle < -0.05) {
          if (fwd > 0.5) { fwd -= sp.brake * traction * dt; accelPitch = 0.08; }
          else { fwd += sp.accel * 0.55 * throttle * traction * dt; accelPitch = 0.04; }
        } else {
          // Natural rolling resistance (parked cars brake harder unless on a steep slope)
          const drag = (v.driver ? 2.4 : (slopeMag > 0.42 ? 1.2 : 9.0)) * dt;
          if (Math.abs(fwd) <= drag) fwd = 0;
          else fwd -= Math.sign(fwd) * drag;
        }
        if (handbrake) {
          const b = sp.brake * 1.45 * dt;
          if (Math.abs(fwd) <= b) fwd = 0;
          else fwd -= Math.sign(fwd) * b;
          accelPitch = Math.sign(fwd) * 0.09;
        }

        // Lateral tire grip (lower grip on snow/sand/handbrake creates realistic drifting!)
        const grip = handbrake ? 2.2 : (onRoad ? 9.5 : (biome === 'snow' ? 3.8 : biome === 'desert' ? 5.2 : 6.4));
        lat *= Math.max(0, 1 - grip * dt);
      }

      fwd = clamp(fwd, -maxSpd * 0.42, maxSpd);
      v.vel.x = fx * fwd + rx * lat;
      v.vel.z = fz * fwd + rz * lat;

      // Real downhill gravity pull on slopes & cliffs!
      if (v.grounded && slopeMag > 0.08) {
        const gravScale = slopeMag > 0.5 ? 24.0 : 12.0;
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
      const speedFactor = clamp(Math.abs(v.speed) / 4.5, 0, 1);
      if (v.grounded && Math.abs(v.speed) > 0.18) {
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

      // Integrate 3D position + real gravity / hill-crest jumping + spring suspension!
      const prevX = v.pos.x, prevZ = v.pos.z;
      const prevGroundY = t.getHeight(prevX, prevZ);
      v.pos.x = clamp(v.pos.x + v.vel.x * dt, -LIMIT, LIMIT);
      v.pos.z = clamp(v.pos.z + v.vel.z * dt, -LIMIT, LIMIT);
      const groundY = t.getHeight(v.pos.x, v.pos.z);

      if (v.grounded) {
        // Launch airborne if driving fast off a crest!
        const dropRate = (groundY - prevGroundY) / (dt || 0.016);
        if (dropRate < -4.2 && hSpd > 8) {
          v.grounded = false;
          v.vel.y = Math.max(-2.5, (groundY - prevGroundY) * 0.45 / (dt || 0.016));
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
          // Suspension landing bounce!
          v.suspVel -= Math.min(impactY, 14) * 0.14;
          if (impactY > 5.5) {
            G.audio.carHit();
            G.particles.dust(v.pos.x, v.pos.y + 0.25, v.pos.z);
          }
        }
      }

      // Spring-damper suspension physics
      v.suspVel += (-72 * v.suspY - 10.5 * v.suspVel) * dt;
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

      this._align(v, Math.min(1, dt * 10), v.bodyPitch, v.bodyRoll);
    }
  }

  toJSON() {
    return this.list.map(v => ({
      type: v.type, x: v.pos.x, z: v.pos.z, yaw: v.yaw,
      fuel: Math.round(v.fuel), hp: Math.round(v.hp), color: v.color,
    }));
  }
}
