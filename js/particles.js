import * as THREE from 'three';
import { hasLineOfSight, pointInCollider } from './utils.js';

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
    // Persistent physical terrain-conforming ground blood pools & tumbling severed limbs
    this.bloodPools = [];
    this.maxBloodPools = 32;
    this.limbs = [];
    this.maxLimbs = 14;
    this._lastNetBloodT = 0;
    this._bloodPoolMat = new THREE.MeshStandardMaterial({
      color: 0x6a0909, roughness: 0.22, metalness: 0.08,
      transparent: true, opacity: 0.88, depthWrite: false,
      polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
    });
    this._bloodPoolDarkMat = new THREE.MeshStandardMaterial({
      color: 0x3f0404, roughness: 0.18, metalness: 0.10,
      transparent: true, opacity: 0.92, depthWrite: false,
      polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
    });
    this._stumpMat = new THREE.MeshStandardMaterial({ color: 0x8f0d0d, roughness: 0.35 });
    this._limbMats = new Map();
    this._limbGeo = new THREE.BoxGeometry(1, 1, 1);
    this._stumpCapGeo = new THREE.BoxGeometry(0.92, 0.18, 0.92);
  }

  _disposeBloodPool(bp) {
    if (!bp || !bp.mesh) return;
    this.scene.remove(bp.mesh);
    if (bp.mesh.geometry && typeof bp.mesh.geometry.dispose === 'function') {
      bp.mesh.geometry.dispose();
    }
  }

  _createConformedPoolGeo(segs = 12) {
    // 1 center vertex + inner ring (segs) + outer organic ring (segs) = 25 vertices, 36 triangles
    const vertCount = 1 + segs * 2;
    const pos = new Float32Array(vertCount * 3);
    const idx = [];
    // Center fan -> inner ring (1..segs)
    for (let i = 0; i < segs; i++) {
      const a = 1 + i;
      const b = 1 + ((i + 1) % segs);
      idx.push(0, b, a);
    }
    // Inner ring -> outer ring (1+segs .. 2*segs)
    for (let i = 0; i < segs; i++) {
      const a0 = 1 + i;
      const b0 = 1 + ((i + 1) % segs);
      const a1 = 1 + segs + i;
      const b1 = 1 + segs + ((i + 1) % segs);
      idx.push(a0, b0, a1, b0, b1, a1);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setIndex(idx);
    return geo;
  }

  _updatePoolVertices(bp, radius) {
    const geo = bp.mesh.geometry;
    const posAttr = geo.attributes.position;
    const arr = posAttr.array;
    const segs = bp.segs;
    const terr = this.G && this.G.terrain;
    const x0 = bp.x, y0 = bp.y, z0 = bp.z;
    const flat = bp.onFlat;
    const lift = 0.036;

    const sampleY = (wx, wz) => {
      if (flat || !terr) return y0 + lift;
      return terr.getHeight(wx, wz) + lift;
    };

    // Center vertex conforms directly to exact terrain surface
    const cY = sampleY(x0, z0);
    arr[0] = 0; arr[1] = cY - y0; arr[2] = 0;

    const cosR = Math.cos(bp.rotY), sinR = Math.sin(bp.rotY);
    const dFlowX = bp.flowX || 0, dFlowZ = bp.flowZ || 0, flowAmt = bp.flowAmt || 0;

    for (let ring = 0; ring < 2; ring++) {
      const ringFrac = ring === 0 ? 0.52 : 1.0;
      const baseIdx = 1 + ring * segs;
      for (let i = 0; i < segs; i++) {
        const ang = (i / segs) * Math.PI * 2;
        const lobe = ring === 0 ? (0.94 + bp.lobes[i] * 0.08) : bp.lobes[i];
        const lx = Math.cos(ang) * radius * ringFrac * lobe;
        const lz = Math.sin(ang) * radius * ringFrac * lobe * bp.aspect;
        let vx = lx * cosR - lz * sinR;
        let vz = lx * sinR + lz * cosR;
        // On hills/slopes, blood naturally stretches slightly downhill along the slope angle!
        if (flowAmt > 0.01) {
          const downDot = (vx * dFlowX + vz * dFlowZ) / Math.max(0.15, radius);
          if (downDot > 0) {
            const stretch = downDot * flowAmt * radius * ringFrac * 0.55;
            vx += dFlowX * stretch;
            vz += dFlowZ * stretch;
          }
        }
        const wy = sampleY(x0 + vx, z0 + vz);
        const vi = (baseIdx + i) * 3;
        arr[vi] = vx;
        arr[vi + 1] = wy - y0;
        arr[vi + 2] = vz;
      }
    }
    posAttr.needsUpdate = true;
    geo.computeVertexNormals();
    geo.computeBoundingSphere();
    bp.lastGeoR = radius;
  }

  trim() {
    let freed = 0;
    const cap = Math.min(this.maxParticles, 40);
    if (this.list.length > cap) {
      freed += this.list.length - cap;
      this.list.length = cap;
      this.mesh.count = cap;
    }
    while (this.bloodPools.length > Math.min(this.maxBloodPools, 14)) {
      const bp = this.bloodPools.shift();
      this._disposeBloodPool(bp);
      freed++;
    }
    while (this.limbs.length > 6) {
      const lb = this.limbs.shift();
      this.scene.remove(lb.mesh);
      freed++;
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

  // Directional arterial blood jet (bullet exit, car smash, dismemberment!)
  bloodSpray(x, y, z, dx = 0, dy = 0.3, dz = 1, count = 14, power = 5.4, addPool = true) {
    const cap = Math.min(MAX_P, this.maxParticles || MAX_P);
    const len = Math.hypot(dx, dy, dz) || 1;
    const nx = dx / len, ny = dy / len, nz = dz / len;
    for (let i = 0; i < count; i++) {
      if (this.list.length >= cap) this.list.shift();
      const sp = power * (0.45 + Math.random() * 0.95);
      const spread = 0.55;
      const col = (i % 3 === 0) ? 0xc81212 : (i % 3 === 1) ? 0x7e0a0a : 0x520505;
      this.list.push({
        x: x + (Math.random() - 0.5) * 0.16,
        y: y + (Math.random() - 0.5) * 0.16,
        z: z + (Math.random() - 0.5) * 0.16,
        vx: (nx + (Math.random() - 0.5) * spread) * sp,
        vy: (ny + 0.18 + (Math.random() - 0.35) * spread) * sp,
        vz: (nz + (Math.random() - 0.5) * spread) * sp,
        g: 14.5,
        color: col,
        s: (0.75 + Math.random() * 0.85),
        t: 0,
        life: 0.45 + Math.random() * 0.42,
      });
    }
    if (addPool && this.G && this.G.terrain) {
      const gx = x + nx * 0.45, gz = z + nz * 0.45;
      const surfY = this._surfaceHeightAt(gx, gz, y);
      this.bloodPool(gx, surfY, gz, 0.55 + Math.min(0.65, count * 0.03), count >= 16);
    }
  }

  _surfaceHeightAt(x, z, refY) {
    const G = this.G;
    const cInfo = (G && G.caves) ? G.caves.floorInfoAt(x, z, refY) : null;
    let h = cInfo ? cInfo.floorY : (G && G.terrain ? G.terrain.getHeight(x, z) : refY);
    if (G && G.grid) {
      const cols = G.grid.query(x, z, 1.8);
      const maxSurf = refY + 0.45;
      for (let i = 0; i < cols.length; i++) {
        const c = cols[i];
        if (!c || c.disabled || c.top === undefined || c.top > maxSurf) continue;
        if (cInfo && c.top > cInfo.ceilY + 0.5) continue;
        if (c.minY !== undefined && refY < c.minY - 0.55) continue;
        const pad = c.solid ? 0.16 : 0.04;
        if (pointInCollider(x, z, c, pad) && c.top > h) h = c.top;
      }
    }
    return h;
  }

  // Persistent physical terrain-conforming blood puddle (drapes cleanly along exact hill slopes & stays ON building floors + Co-Op synced!)
  bloodPool(x, y, z, radius = 0.78, dark = false, fromNet = false) {
    if (!this.scene) return null;
    const terr = this.G && this.G.terrain;
    const terrH = terr ? terr.getHeight(x, z) : y;
    const cInfo = (this.G && this.G.caves) ? this.G.caves.floorInfoAt(x, z, y) : null;
    const onFlat = !!cInfo || (terr && y > terrH + 0.08);
    const baseY = onFlat ? y : terrH;

    // Broadcast significant ground blood pools to Co-Op teammates (throttled cleanly to avoid flood!)
    if (!fromNet && radius >= 0.46 && this.G && this.G.mp && typeof this.G.mp.broadcastPhysEvent === 'function') {
      const now = Date.now();
      if (now - (this._lastNetBloodT || 0) >= 180) {
        this._lastNetBloodT = now;
        this.G.mp.broadcastPhysEvent('blood_pool', {
          x: Math.round(x * 100) / 100,
          y: Math.round(baseY * 100) / 100,
          z: Math.round(z * 100) / 100,
          r: Math.round(radius * 100) / 100,
          d: dark ? 1 : 0,
        });
      }
    }

    // Merge/grow existing pool if very close so ground pools naturally soak and widen without spam!
    for (let i = this.bloodPools.length - 1; i >= 0; i--) {
      const p = this.bloodPools[i];
      if (Math.hypot(p.x - x, p.z - z) < 0.85 && Math.abs(p.y - baseY) < 0.75) {
        p.targetR = Math.min(2.15, Math.max(p.targetR, radius) + 0.22);
        p.t = Math.min(p.t, 4.0);
        if (dark) p.mesh.material = this._bloodPoolDarkMat;
        return p;
      }
    }
    const maxP = Math.max(8, this.maxBloodPools || 32);
    while (this.bloodPools.length >= maxP) {
      const old = this.bloodPools.shift();
      this._disposeBloodPool(old);
    }

    const segs = 12;
    const geo = this._createConformedPoolGeo(segs);
    const mesh = new THREE.Mesh(geo, dark ? this._bloodPoolDarkMat : this._bloodPoolMat);
    mesh.position.set(x, baseY, z);
    this.scene.add(mesh);

    let flowX = 0, flowZ = 0, flowAmt = 0;
    if (!onFlat && terr && typeof terr.slopeGrad === 'function') {
      const sg = terr.slopeGrad(x, z, 0.75);
      if (sg && sg.mag > 0.20) {
        flowX = -sg.gx / sg.mag;
        flowZ = -sg.gz / sg.mag;
        flowAmt = Math.min(0.65, (sg.mag - 0.16) * 0.85);
      }
    }
    const lobes = new Float32Array(segs);
    for (let i = 0; i < segs; i++) lobes[i] = 0.84 + Math.random() * 0.30;

    const pool = {
      mesh, x, y: baseY, z,
      segs,
      onFlat,
      rotY: Math.random() * Math.PI * 2,
      lobes,
      flowX, flowZ, flowAmt,
      curR: 0.24,
      lastGeoR: 0,
      targetR: Math.max(0.32, Math.min(2.05, radius)),
      t: 0,
      life: 28,
      aspect: 0.80 + Math.random() * 0.38,
    };
    this._updatePoolVertices(pool, pool.curR);
    this.bloodPools.push(pool);
    return pool;
  }

  // Physical tumbling severed limb / gore chunk with gravity, ground bounce & blood trail!
  spawnLimb(x, y, z, vx = 0, vy = 4.2, vz = 0, color = 0x5c6e52, size = [0.16, 0.50, 0.16]) {
    if (!this.scene) return null;
    const maxL = Math.max(4, this.maxLimbs || 14);
    while (this.limbs.length >= maxL) {
      const old = this.limbs.shift();
      this.scene.remove(old.mesh);
    }
    let mat = this._limbMats.get(color);
    if (!mat) {
      mat = new THREE.MeshStandardMaterial({ color, roughness: 0.82 });
      this._limbMats.set(color, mat);
    }
    const grp = new THREE.Group();
    const core = new THREE.Mesh(this._limbGeo, mat);
    core.scale.set(size[0], size[1], size[2]);
    const cap = new THREE.Mesh(this._stumpCapGeo, this._stumpMat);
    cap.scale.set(size[0] * 1.05, Math.min(0.12, size[1] * 0.24), size[2] * 1.05);
    cap.position.y = size[1] * 0.46;
    grp.add(core, cap);
    grp.position.set(x, y, z);
    grp.rotation.set(Math.random() * 6, Math.random() * 6, Math.random() * 6);
    this.scene.add(grp);
    if (this.G && this.G.engine && this.G.engine.applyToObject) this.G.engine.applyToObject(grp);
    const lb = {
      mesh: grp,
      x, y, z,
      vx, vy, vz,
      rx: (Math.random() - 0.5) * 14,
      ry: (Math.random() - 0.5) * 12,
      rz: (Math.random() - 0.5) * 14,
      bounced: false,
      settled: false,
      t: 0,
      life: 18,
    };
    this.limbs.push(lb);
    return lb;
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

    // Persistent terrain-conforming ground blood pools (smooth organic expansion hugging slopes, then slow fade-out)
    for (let i = this.bloodPools.length - 1; i >= 0; i--) {
      const bp = this.bloodPools[i];
      bp.t += dt;
      if (bp.t >= bp.life) {
        this._disposeBloodPool(bp);
        this.bloodPools.splice(i, 1);
        continue;
      }
      if (bp.curR < bp.targetR) {
        bp.curR = Math.min(bp.targetR, bp.curR + (bp.targetR - bp.curR) * Math.min(1, dt * 6.5) + dt * 0.22);
      }
      const fade = bp.t > bp.life - 4 ? Math.max(0.04, (bp.life - bp.t) / 4) : 1.0;
      const r = bp.curR * fade;
      if (Math.abs(r - (bp.lastGeoR || 0)) > 0.035) {
        this._updatePoolVertices(bp, r);
      }
    }

    // Physical tumbling severed limbs / gore chunks (gravity + terrain bounce + blood trail!)
    for (let i = this.limbs.length - 1; i >= 0; i--) {
      const lb = this.limbs[i];
      lb.t += dt;
      if (lb.t >= lb.life) {
        this.scene.remove(lb.mesh);
        this.limbs.splice(i, 1);
        continue;
      }
      if (!lb.settled) {
        const sdt = Math.min(dt, 0.05);
        const prevY = lb.y;
        lb.vy -= 18.0 * sdt;
        lb.x += lb.vx * sdt;
        lb.y += lb.vy * sdt;
        lb.z += lb.vz * sdt;
        lb.mesh.rotation.x += lb.rx * sdt;
        lb.mesh.rotation.y += lb.ry * sdt;
        lb.mesh.rotation.z += lb.rz * sdt;
        if (Math.random() < sdt * 16) {
          this.burst(lb.x, lb.y, lb.z, 0x8f0d0d, 1, 1.2, 12, 0.55, 0.35);
        }
        const gh = this._surfaceHeightAt(lb.x, lb.z, Math.max(prevY, lb.y));
        if (lb.y <= gh + 0.08) {
          lb.y = gh + 0.08;
          if (!lb.bounced && Math.abs(lb.vy) > 2.2) {
            lb.bounced = true;
            lb.vy = Math.abs(lb.vy) * 0.32;
            lb.vx *= 0.45;
            lb.vz *= 0.45;
            lb.rx *= 0.5; lb.ry *= 0.5; lb.rz *= 0.5;
            this.bloodPool(lb.x, gh, lb.z, 0.48, false);
            this.burst(lb.x, gh + 0.1, lb.z, 0x990f0f, 5, 2.4, 12, 0.7, 0.4);
          } else {
            lb.vx = 0; lb.vy = 0; lb.vz = 0;
            lb.settled = true;
            lb.mesh.rotation.x = Math.PI / 2;
            this.bloodPool(lb.x, gh, lb.z, 0.55, true);
          }
        }
        lb.mesh.position.set(lb.x, lb.y, lb.z);
      } else if (lb.t > lb.life - 2.5) {
        lb.mesh.position.y -= dt * 0.16;
      }
    }
  }
}
