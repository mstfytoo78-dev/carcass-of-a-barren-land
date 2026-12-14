import * as THREE from 'three';
import { hasLineOfSight } from './utils.js';

const MAX_P = 320;

export class Particles {
  constructor(G) {
    this.G = G;
    this.scene = G.scene;
    const geo = new THREE.BoxGeometry(0.11, 0.11, 0.11);
    const mat = new THREE.MeshBasicMaterial({ color: 0xffffff });
    this.mesh = new THREE.InstancedMesh(geo, mat, MAX_P);
    this.mesh.frustumCulled = false;
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.setColorAt(0, new THREE.Color());
    this.mesh.count = 0;
    this.scene.add(this.mesh);
    this.maxParticles = MAX_P;
    this.list = [];
    this.tracers = [];
    this.projectiles = [];
    this._m = new THREE.Matrix4();
    this._q = new THREE.Quaternion();
    this._p = new THREE.Vector3();
    this._s = new THREE.Vector3();
    this._c = new THREE.Color();
    this._prev = new THREE.Vector3();
    this._look = new THREE.Vector3();
    this._arrowGeo = new THREE.CylinderGeometry(0.015, 0.015, 0.85, 5);
    this._arrowGeo.rotateX(Math.PI / 2);
    this._arrowMat = new THREE.MeshStandardMaterial({ color: 0x8b6b42, roughness: 0.8 });
    this._acidGeo = new THREE.IcosahedronGeometry(0.16, 1);
    this._acidMat = new THREE.MeshBasicMaterial({ color: 0x55ff33 });
    this._tracerPool = [];
  }

  trim() {
    let freed = 0;
    const cap = Math.min(this.maxParticles, 40);
    if (this.list.length > cap) {
      freed += this.list.length - cap;
      this.list.length = cap;
      this.mesh.count = cap;
    }
    for (const line of this._tracerPool) {
      line.geometry.dispose();
      line.material.dispose();
      freed++;
    }
    this._tracerPool.length = 0;
    return freed;
  }

  burst(x, y, z, color, n = 8, speed = 4, grav = 11, size = 1, life = 0.55) {
    const cap = Math.min(MAX_P, this.maxParticles || MAX_P);
    for (let i = 0; i < n; i++) {
      if (this.list.length >= cap) this.list.shift();
      const a = Math.random() * Math.PI * 2;
      const el = (Math.random() - 0.15) * Math.PI * 0.7;
      const sp = speed * (0.4 + Math.random() * 0.8);
      this.list.push({
        x, y, z,
        vx: Math.cos(a) * Math.cos(el) * sp,
        vy: Math.sin(el) * sp + speed * 0.25,
        vz: Math.sin(a) * Math.cos(el) * sp,
        g: grav,
        color,
        s: size * (0.6 + Math.random() * 0.7),
        t: 0,
        life: life * (0.65 + Math.random() * 0.55),
      });
    }
  }

  blood(x, y, z, head = false) {
    this.burst(x, y, z, head ? 0xd91818 : 0x8f1111, head ? 16 : 9, head ? 5.5 : 3.8, 13, head ? 1.25 : 0.9, 0.6);
  }
  wood(x, y, z) { this.burst(x, y, z, 0x8a5e34, 10, 4.2, 12, 1.0, 0.55); }
  stone(x, y, z) {
    this.burst(x, y, z, 0x9c988f, 9, 4.2, 13, 0.85, 0.5);
    this.burst(x, y, z, 0xffcc55, 4, 5.5, 8, 0.5, 0.22);
  }
  fire(x, y, z) {
    this.burst(x, y, z, Math.random() < 0.5 ? 0xff8822 : 0xffcc33, 1, 1.2, -2.6, 1.35, 0.5);
  }
  dust(x, y, z) { this.burst(x, y, z, 0x8c7b62, 2, 1.6, 1.2, 1.8, 0.55); }

  tracer(from, to, color = 0xffee88) {
    let line = this._tracerPool.pop();
    if (!line) {
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(6), 3));
      const mat = new THREE.LineBasicMaterial({ color, transparent: true, opacity: 0.9 });
      line = new THREE.Line(geo, mat);
      line.frustumCulled = false;
    }
    const pos = line.geometry.attributes.position.array;
    pos[0] = from.x; pos[1] = from.y; pos[2] = from.z;
    pos[3] = to.x;   pos[4] = to.y;   pos[5] = to.z;
    line.geometry.attributes.position.needsUpdate = true;
    line.material.color.setHex(color);
    line.material.opacity = 0.9;
    line.visible = true;
    if (!line.parent) this.scene.add(line);
    this.tracers.push({ line, t: 0, life: 0.08 });
  }

  shootArrow(origin, dir, dmg) {
    const m = new THREE.Mesh(this._arrowGeo, this._arrowMat);
    m.position.copy(origin);
    this._look.copy(origin).add(dir);
    m.lookAt(this._look);
    this.scene.add(m);
    this.projectiles.push({
      kind: 'arrow', mesh: m, pos: origin.clone(), vel: dir.clone().multiplyScalar(58),
      g: 10, dmg, t: 0, life: 4.0,
    });
  }

  spitAcid(origin, dir, dmg) {
    const m = new THREE.Mesh(this._acidGeo, this._acidMat);
    m.position.copy(origin);
    this.scene.add(m);
    this.projectiles.push({
      kind: 'acid', mesh: m, pos: origin.clone(), vel: dir.clone().multiplyScalar(22),
      g: 7.5, dmg, t: 0, life: 3.5,
    });
  }

  update(dt) {
    // particles
    for (let i = this.list.length - 1; i >= 0; i--) {
      const p = this.list[i];
      p.t += dt;
      if (p.t >= p.life) { this.list.splice(i, 1); continue; }
      p.vy -= p.g * dt;
      p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
    }
    const n = this.list.length;
    this.mesh.count = n;
    if (n > 0) {
      for (let i = 0; i < n; i++) {
        const p = this.list[i];
        const sc = p.s * (1 - p.t / p.life);
        this._p.set(p.x, p.y, p.z);
        this._s.setScalar(Math.max(0.01, sc));
        this._m.compose(this._p, this._q, this._s);
        this.mesh.setMatrixAt(i, this._m);
        this.mesh.setColorAt(i, this._c.setHex(p.color));
      }
      this.mesh.instanceMatrix.needsUpdate = true;
      if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
    }

    // pooled tracers (zero BufferGeometry alloc/dispose per shot!)
    for (let i = this.tracers.length - 1; i >= 0; i--) {
      const tr = this.tracers[i];
      tr.t += dt;
      tr.line.material.opacity = Math.max(0, 1 - tr.t / tr.life);
      if (tr.t >= tr.life) {
        tr.line.visible = false;
        this.tracers.splice(i, 1);
        if (this._tracerPool.length < 16) this._tracerPool.push(tr.line);
        else {
          this.scene.remove(tr.line);
          tr.line.geometry.dispose();
          tr.line.material.dispose();
        }
      }
    }

    // projectiles (zero per-frame .clone() allocations!)
    const G = this.G;
    const prev = this._prev;
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const pr = this.projectiles[i];
      pr.t += dt;
      prev.copy(pr.pos);
      pr.vel.y -= pr.g * dt;
      pr.pos.addScaledVector(pr.vel, dt);
      pr.mesh.position.copy(pr.pos);
      if (pr.kind === 'arrow') {
        this._look.copy(pr.pos).add(pr.vel);
        pr.mesh.lookAt(this._look);
      } else if (Math.random() < 0.5) {
        this.burst(pr.pos.x, pr.pos.y, pr.pos.z, 0x66ff33, 1, 1.2, 2, 0.7, 0.25);
      }

      let dead = pr.t >= pr.life;
      const cInfo = G.caves ? G.caves.floorInfoAt(pr.pos.x, pr.pos.z, pr.pos.y) : null;
      const gh = cInfo ? cInfo.floorY : G.terrain.getHeight(pr.pos.x, pr.pos.z);
      if (pr.pos.y <= gh || (cInfo && pr.pos.y >= cInfo.ceilY)) {
        dead = true;
        if (pr.kind === 'acid') {
          this.burst(pr.pos.x, gh + 0.1, pr.pos.z, 0x55ff33, 12, 4, 9, 1.2, 0.5);
          G.audio.splat();
        }
      }
      if (!dead && !hasLineOfSight(G.grid, prev.x, prev.z, pr.pos.x, pr.pos.z, prev.y, pr.pos.y, null, true)) {
        dead = true;
        if (pr.kind === 'acid') {
          this.burst(prev.x, prev.y, prev.z, 0x55ff33, 12, 4, 9, 1.1, 0.45);
          G.audio.splat();
        } else {
          this.stone(prev.x, prev.y, prev.z);
        }
      }
      if (!dead && pr.kind === 'arrow') {
        const hit = G.zombies.hitSegment(prev, pr.pos, pr.dmg)
          || (G.caves && G.caves.hitSegment(prev, pr.pos, pr.dmg))
          || (G.animals && G.animals.hitSegment(prev, pr.pos, pr.dmg));
        if (hit) {
          dead = true;
          G.ui.hitMarker(hit.head);
          G.audio.hit();
        }
      } else if (!dead && pr.kind === 'acid') {
        const p = G.player.pos;
        const dx = pr.pos.x - p.x, dz = pr.pos.z - p.z, dy = pr.pos.y - (p.y + 1.1);
        if (dx * dx + dy * dy + dz * dz < 1.15 * 1.15) {
          dead = true;
          G.player.damage(pr.dmg, 'حمض سام');
          this.burst(pr.pos.x, pr.pos.y, pr.pos.z, 0x55ff33, 14, 4.5, 9, 1.2, 0.5);
          G.audio.splat();
        }
      }
      if (dead) {
        this.scene.remove(pr.mesh);
        this.projectiles.splice(i, 1);
      }
    }
  }
}
