import * as THREE from 'three';
import { part, mergeGeometries } from './utils.js';
import { WATER } from './terrain.js';

function campfireGeo() {
  const P = [];
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    P.push(part(new THREE.DodecahedronGeometry(0.18, 0), 0x77746d, { x: Math.cos(a) * 0.55, y: 0.11, z: Math.sin(a) * 0.55, vary: 0.2 }));
  }
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI;
    P.push(part(new THREE.CylinderGeometry(0.06, 0.07, 0.85, 6), 0x5c3c22, { y: 0.14, rx: Math.PI / 2 - 0.35, ry: a }));
  }
  P.push(part(new THREE.ConeGeometry(0.28, 0.55, 6), 0xff7722, { y: 0.32 }));
  return mergeGeometries(P);
}

function wallGeo() {
  const P = [];
  for (let i = -3; i <= 3; i++) {
    const h = 2.3 + ((i * 7) % 3) * 0.08;
    P.push(part(new THREE.CylinderGeometry(0.16, 0.18, h, 6), 0x6f4c2f, { x: i * 0.35, y: h / 2, vary: 0.15 }));
    P.push(part(new THREE.ConeGeometry(0.16, 0.35, 6), 0x7c5737, { x: i * 0.35, y: h + 0.17 }));
  }
  P.push(part(new THREE.BoxGeometry(2.6, 0.18, 0.12), 0x5a3b22, { y: 0.7, z: 0.16 }));
  P.push(part(new THREE.BoxGeometry(2.6, 0.18, 0.12), 0x5a3b22, { y: 1.75, z: 0.16 }));
  return mergeGeometries(P);
}

function spikesGeo() {
  const P = [part(new THREE.BoxGeometry(1.7, 0.14, 1.3), 0x5d3e24, { y: 0.07 })];
  for (let ix = -1; ix <= 1; ix++) {
    for (let iz = -1; iz <= 1; iz++) {
      P.push(part(new THREE.ConeGeometry(0.08, 0.78, 5), 0x86613e, {
        x: ix * 0.48, y: 0.42, z: iz * 0.38, rx: (iz * 0.15), rz: (-ix * 0.15),
      }));
    }
  }
  return mergeGeometries(P);
}

function torchGeo() {
  return mergeGeometries([
    part(new THREE.CylinderGeometry(0.06, 0.09, 2.3, 6), 0x5b3d24, { y: 1.15 }),
    part(new THREE.CylinderGeometry(0.11, 0.07, 0.28, 6), 0x2e241c, { y: 2.35 }),
    part(new THREE.ConeGeometry(0.11, 0.32, 6), 0xffaa22, { y: 2.6 }),
  ]);
}

const HP_MAX = { campfire: 80, wall: 220, spikes: 140, torch_post: 70 };

export class Structures {
  constructor(G) {
    this.G = G;
    this.scene = G.scene;
    this.grid = G.grid;
    this.list = [];
    this.geos = {
      campfire: campfireGeo(),
      wall: wallGeo(),
      spikes: spikesGeo(),
      torch_post: torchGeo(),
    };
    this.mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.88 });
    this.ghostMat = new THREE.MeshBasicMaterial({ color: 0x33ff88, transparent: true, opacity: 0.45, depthWrite: false });
    this.ghost = null;
    this.ghostType = null;
    this.ghostValid = false;
    this.ghostPos = new THREE.Vector3();
    this.ghostRot = 0;
  }

  load(saved) {
    if (!saved) return;
    for (const s of saved) this.place(s.type, s.x, s.z, s.rot, s.hp);
  }

  place(type, x, z, rot, hp) {
    const geo = this.geos[type];
    if (!geo) return null;
    const y = this.G.terrain.getHeight(x, z);
    const mesh = new THREE.Mesh(geo, this.mat);
    mesh.position.set(x, y, z);
    mesh.rotation.y = rot;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    this.scene.add(mesh);

    const s = {
      kind: 'structure',
      type, x, y, z, rot,
      hp: hp !== undefined ? hp : HP_MAX[type],
      mesh,
      light: null,
      t: Math.random() * 10,
    };

    if (type === 'campfire' || type === 'torch_post') {
      const ly = type === 'campfire' ? y + 0.85 : y + 2.7;
      const light = new THREE.PointLight(0xff8833, type === 'campfire' ? 8 : 6, type === 'campfire' ? 18 : 15, 1.8);
      light.position.set(x, ly, z);
      this.scene.add(light);
      s.light = light;
    }

    if (type === 'wall') {
      const odd = Math.abs(Math.sin(rot)) > 0.7;
      s.col = this.grid.add({ kind: 'box', x, z, hx: odd ? 0.3 : 1.35, hz: odd ? 1.35 : 0.3, ref: s });
    } else if (type === 'campfire') {
      s.col = this.grid.add({ kind: 'circle', x, z, r: 0.65, ref: s });
    } else if (type === 'torch_post') {
      s.col = this.grid.add({ kind: 'circle', x, z, r: 0.22, ref: s });
    } else if (type === 'spikes') {
      s.col = this.grid.add({ kind: 'circle', x, z, r: 0.9, solid: false, ref: s });
    }

    this.list.push(s);
    return s;
  }

  damage(s, amt) {
    s.hp -= amt;
    if (s.hp <= 0) this.remove(s);
  }

  remove(s) {
    const idx = this.list.indexOf(s);
    if (idx < 0) return;
    this.list.splice(idx, 1);
    this.scene.remove(s.mesh);
    if (s.light) this.scene.remove(s.light);
    if (s.col) this.grid.remove(s.col);
    this.G.particles.wood(s.x, s.y + 0.6, s.z);
  }

  updateGhost(type, player) {
    if (!type || !this.geos[type]) {
      if (this.ghost) this.ghost.visible = false;
      this.ghostType = null;
      return;
    }
    if (this.ghostType !== type) {
      if (this.ghost) this.scene.remove(this.ghost);
      this.ghost = new THREE.Mesh(this.geos[type], this.ghostMat);
      this.scene.add(this.ghost);
      this.ghostType = type;
    }
    const dist = 3.5;
    const fx = -Math.sin(player.yaw), fz = -Math.cos(player.yaw);
    const x = player.pos.x + fx * dist;
    const z = player.pos.z + fz * dist;
    const y = this.G.terrain.getHeight(x, z);
    const valid = y > WATER + 0.4 && this.G.terrain.slope(x, z) < 0.85;
    this.ghostPos.set(x, y, z);
    this.ghostRot = player.yaw;
    this.ghostValid = valid;
    this.ghost.position.set(x, y + 0.02, z);
    this.ghost.rotation.y = player.yaw;
    this.ghost.visible = true;
    this.ghostMat.color.set(valid ? 0x33ff88 : 0xff3344);
  }

  tryPlaceCurrent() {
    if (!this.ghostType || !this.ghostValid) return false;
    if (!this.G.inv.has(this.ghostType)) return false;
    this.G.inv.remove(this.ghostType, 1);
    this.place(this.ghostType, this.ghostPos.x, this.ghostPos.z, this.ghostRot);
    this.G.audio.place();
    this.G.ui.toast('تم البناء بنجاح');
    return true;
  }

  update(dt) {
    const p = this.G.player;
    for (const s of this.list) {
      s.t += dt;
      if (s.light) {
        const base = s.type === 'campfire' ? 8 : 6;
        s.light.intensity = base + Math.sin(s.t * 11) * 1.2 + Math.sin(s.t * 23) * 0.6;
        if (Math.random() < dt * (s.type === 'campfire' ? 9 : 4)) {
          this.G.particles.fire(s.x, s.y + (s.type === 'campfire' ? 0.35 : 2.55), s.z);
        }
      }
      if (s.type === 'campfire') {
        const d = Math.hypot(p.pos.x - s.x, p.pos.z - s.z);
        if (d < 4.5 && p.hp > 0 && p.hp < 100 && p.food > 20) {
          p.hp = Math.min(100, p.hp + dt * 2.5);
        }
      }
    }
  }

  toJSON() {
    return this.list.map(s => ({ type: s.type, x: s.x, z: s.z, rot: s.rot, hp: Math.round(s.hp) }));
  }
}
