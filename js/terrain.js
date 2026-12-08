import * as THREE from 'three';
import { createNoise2D, fbm, mulberry32, smoothstep, clamp, lerp, hash2 } from './utils.js';

export const WORLD = 1000;
export const HALF = WORLD / 2;
export const WATER = -3;
export const LIMIT = HALF - 25; // playable boundary

export class Terrain {
  constructor(seed) {
    this.seed = seed;
    const r = mulberry32(seed);
    this.n1 = createNoise2D(r);
    this.n2 = createNoise2D(r);
    this.n3 = createNoise2D(r);
    this.n4 = createNoise2D(r);
    this.N = 220;
    this.cell = WORLD / this.N;
    this.heights = new Float32Array((this.N + 1) * (this.N + 1));
    this.clearZones = [];
    this.sites = [];
    this.caveSites = [];
    this._pickSites();
  }

  // ----- roads -----
  fA(x) { return 110 * Math.sin(x * 0.006 + 0.5) + 35 * Math.sin(x * 0.017 + 1.3); }
  dfA(x) { return 0.66 * Math.cos(x * 0.006 + 0.5) + 0.595 * Math.cos(x * 0.017 + 1.3); }
  fB(z) { return 80 * Math.sin(z * 0.007 + 2.0) + 30 * Math.sin(z * 0.019) + 40; }
  dfB(z) { return 0.56 * Math.cos(z * 0.007 + 2.0) + 0.57 * Math.cos(z * 0.019); }
  roadDist(x, z) {
    const a = Math.abs(z - this.fA(x)) / Math.sqrt(1 + this.dfA(x) ** 2);
    const b = Math.abs(x - this.fB(z)) / Math.sqrt(1 + this.dfB(z) ** 2);
    return Math.min(a, b);
  }

  // ----- height function -----
  _components(x, z) {
    const c = fbm(this.n1, x * 0.0022, z * 0.0022, 4);
    const hills = fbm(this.n2, x * 0.009, z * 0.009, 4);
    const detail = this.n3(x * 0.06, z * 0.06);
    const rid = 1 - Math.abs(this.n4(x * 0.004, z * 0.004));
    const e = Math.max(Math.abs(x), Math.abs(z)) / HALF;
    const base = c * 42 + 5 + smoothstep(0.15, 0.55, c) * rid * rid * 38 + smoothstep(0.78, 0.98, e) * 75;
    return { raw: base + hills * 8 + detail * 0.5, low: base + hills * 2.5 };
  }
  rawHeight(x, z) { return this._components(x, z).raw; }
  height(x, z) {
    const { raw, low } = this._components(x, z);
    const rd = this.roadDist(x, z);
    let h = lerp(Math.max(low, WATER + 1.3), raw, smoothstep(5, 15, rd));
    for (const s of this.sites) {
      const dx = x - s.x, dz = z - s.z;
      const d = Math.sqrt(dx * dx + dz * dz);
      if (d < s.r + 10) h = lerp(s.h, h, smoothstep(s.r, s.r + 10, d));
    }
    // Raise natural rocky hill/mountain over each deep underground cave so cavern floor (-12m) stays dry above WATER!
    for (const cs of this.caveSites) {
      const rx = x - cs.x, rz = z - cs.z;
      const lx = rx * cs.cos - rz * cs.sin;
      const lz = rx * cs.sin + rz * cs.cos;
      // Entrance plaza & ramp collar (flat at cs.h)
      const dMouth = Math.hypot(lx, lz - 13);
      if (dMouth < 26) {
        h = lerp(cs.h, h, smoothstep(10, 26, dMouth));
      }
      // Mountain dome covering the huge underground cavern (lz around -28)
      const dDome = Math.hypot(lx * 0.85, (lz + 26) * 0.72);
      if (dDome < 36) {
        const domeH = cs.h + 4.2 * (1 - smoothstep(10, 32, dDome));
        h = lerp(Math.max(h, domeH), h, smoothstep(16, 36, dDome));
      }
    }
    return h;
  }

  // ----- biomes: forest (center/west), snow (north), desert (south/east) -----
  biomeWeights(x, z) {
    const warp = this.n4(x * 0.0024, z * 0.0024) * 65;
    const snow = smoothstep(-75, -175, z + warp);
    const desert = smoothstep(80, 185, z - warp * 0.75 + x * 0.35) * (1 - snow);
    return { snow, desert };
  }
  biomeAt(x, z) {
    const { snow, desert } = this.biomeWeights(x, z);
    if (snow > 0.52) return 'snow';
    if (desert > 0.52) return 'desert';
    return 'forest';
  }

  _pickSites() {
    const rng = mulberry32(this.seed + 77);
    const tryAdd = (px, pz, rot, type, r) => {
      if (Math.abs(px) > 400 || Math.abs(pz) > 400) return false;
      for (const s of this.sites) if (Math.hypot(s.x - px, s.z - pz) < s.r + r + 12) return false;
      if (this.roadDist(px, pz) < r + 4) return false;
      const { raw, low } = this._components(px, pz);
      const rd = this.roadDist(px, pz);
      const h = lerp(Math.max(low, WATER + 1.3), raw, smoothstep(5, 15, rd));
      if (h < WATER + 2.2 || h > 42) return false;
      this.sites.push({ x: px, z: pz, rot, type, r, h: h + 0.15 });
      this.clearZones.push({ x: px, z: pz, r: r + 2.5 });
      return true;
    };
    const snap = a => Math.round(a / (Math.PI / 2)) * (Math.PI / 2);

    // Huge multi-story buildings (mega towers) — placed FIRST so they always appear in all 3 biomes!
    const megaSpots = [
      [55, this.fA(55) + 34, Math.PI],          // near starting road (forest)
      [-145, this.fA(-145) - 34, 0],            // west forest
      [this.fB(-215) + 36, -215, -Math.PI / 2], // snow biome north
      [this.fB(215) - 36, 215, Math.PI / 2],    // desert biome south
      [210, this.fA(210) + 34, Math.PI],        // east highway / desert border
    ];
    for (const [mx, mz, rot] of megaSpots) {
      if (!tryAdd(mx, mz, snap(rot), 'mega', 13)) {
        // fallback nearby offset if first spot was underwater/steep
        for (const [ox, oz] of [[25, 0], [-25, 0], [0, 28], [0, -28], [45, 25], [-45, -25]]) {
          if (tryAdd(mx + ox, mz + oz, snap(rot), 'mega', 13)) break;
        }
      }
    }

    // military camp: far from spawn, near road B
    const zs = [-300, 300, -220, 220, -150, 150];
    for (const z of zs) {
      let ok = false;
      for (const side of [1, -1]) {
        const px = this.fB(z) + side * 48;
        if (tryAdd(px, z, 0, 'camp', 20)) { ok = true; break; }
      }
      if (ok) break;
    }
    // gas station near road A
    for (const x of [140, -160, 260, -260]) {
      const z0 = this.fA(x);
      if (tryAdd(x, z0 + 22, Math.PI, 'station', 9) || tryAdd(x, z0 - 22, 0, 'station', 9)) break;
    }
    // ruined industrial warehouses
    for (const [wx, wz] of [[-110, 90], [180, -130], [-240, -180], [95, 220]]) {
      tryAdd(wx, wz, snap(rng() * Math.PI * 2), 'warehouse', 10);
    }
    // houses & ruined buildings along road A
    for (let x = -400; x < 400; x += 38 + rng() * 42) {
      const z0 = this.fA(x), d = this.dfA(x), len = Math.sqrt(1 + d * d);
      const side = rng() < 0.5 ? -1 : 1;
      const nx = -d / len * side, nz = 1 / len * side;
      const px = x + nx * 18, pz = z0 + nz * 18;
      const kind = rng() < 0.55 ? 'ruin' : 'house';
      tryAdd(px, pz, snap(Math.atan2(-nx, -nz)), kind, 6.5);
    }
    // houses & ruined buildings along road B
    for (let z = -400; z < 400; z += 40 + rng() * 45) {
      const x0 = this.fB(z), d = this.dfB(z), len = Math.sqrt(1 + d * d);
      const side = rng() < 0.5 ? -1 : 1;
      const nx = 1 / len * side, nz = -d / len * side;
      const px = x0 + nx * 18, pz = z + nz * 18;
      const kind = rng() < 0.55 ? 'ruin' : 'house';
      tryAdd(px, pz, snap(Math.atan2(-nx, -nz)), kind, 6.5);
    }

    // Deep Underground Cave Sites (elevated mountain sites so -12m underground stays dry above WATER!)
    const caveTargets = [
      [78, this.fA(78) - 52, 0],           // Near spawn forest cave (easily discoverable!)
      [-175, -245, 0],                     // Deep Snow mountain cave
      [220, 210, Math.PI],                 // Deep Desert cavern
      [-235, 135, Math.PI / 2],            // West highland cave
      [185, -165, -Math.PI / 2],           // East ridge cave
    ];
    for (const [tx, tz, rawRot] of caveTargets) {
      const rot = snap(rawRot);
      const cos = Math.cos(rot), sin = Math.sin(rot);
      let cx = tx, cz = tz, placed = false;
      for (let tr = 0; tr < 32; tr++) {
        const mx = cx + 13 * sin, mz = cz + 13 * cos; // entrance mouth world pos
        const okBound = Math.abs(cx) < 385 && Math.abs(cz) < 385 && Math.abs(mx) < 395 && Math.abs(mz) < 395;
        const okRoad = this.roadDist(cx, cz) > 28 && this.roadDist(mx, mz) > 22;
        const okSites = this.sites.every(s => Math.hypot(s.x - cx, s.z - cz) > s.r + 30 && Math.hypot(s.x - mx, s.z - mz) > s.r + 20);
        const okCaves = this.caveSites.every(c => Math.hypot(c.x - cx, c.z - cz) > 90);
        if (okBound && okRoad && okSites && okCaves) {
          const { raw } = this._components(cx, cz);
          const surfY = Math.max(16.5, clamp(raw, 16.5, 36));
          this.caveSites.push({ x: cx, z: cz, rot, cos, sin, h: surfY });
          // Keep trees/rocks/grass completely clear of the cave entrance mouth & approach!
          this.clearZones.push({ x: mx, z: mz, r: 16 });
          this.clearZones.push({ x: cx, z: cz, r: 14 });
          placed = true;
          break;
        }
        cx = clamp(tx + (rng() - 0.5) * 90, -370, 370);
        cz = clamp(tz + (rng() - 0.5) * 90, -370, 370);
      }
      if (!placed) continue;
    }
  }

  // Returns true if world point (x,z) lies inside a cave's carved underground entrance cutout
  isCaveMouthHole(x, z) {
    for (let i = 0; i < this.caveSites.length; i++) {
      const cs = this.caveSites[i];
      const rx = x - cs.x, rz = z - cs.z;
      const lx = rx * cs.cos - rz * cs.sin;
      const lz = rx * cs.sin + rz * cs.cos;
      if (Math.abs(lx) < 3.9 && lz > -1.0 && lz < 12.2) return true;
    }
    return false;
  }

  // ----- build meshes -----
  build(scene) {
    const N = this.N, cell = this.cell;
    const H = this.heights;
    for (let j = 0; j <= N; j++) {
      for (let i = 0; i <= N; i++) {
        H[j * (N + 1) + i] = this.height(-HALF + i * cell, -HALF + j * cell);
      }
    }
    const count = (N + 1) * (N + 1);
    const pos = new Float32Array(count * 3), col = new Float32Array(count * 3), uv = new Float32Array(count * 2);
    const cGrassA = new THREE.Color(0x3f6b22), cGrassB = new THREE.Color(0x5c7f2c), cDry = new THREE.Color(0x7d7a3a);
    const cDirt = new THREE.Color(0x6b5236), cRock = new THREE.Color(0x77736b), cSand = new THREE.Color(0xc2b280);
    const cMud = new THREE.Color(0x4d4433), cSnow = new THREE.Color(0xeef4fa), cIceRock = new THREE.Color(0x8ea3b5);
    const cDesA = new THREE.Color(0xdcc17e), cDesB = new THREE.Color(0xc89f58), cDesRock = new THREE.Color(0xb27345);
    const tmp = new THREE.Color(), tmpDes = new THREE.Color();
    for (let j = 0; j <= N; j++) {
      for (let i = 0; i <= N; i++) {
        const k = j * (N + 1) + i;
        const x = -HALF + i * cell, z = -HALF + j * cell, h = H[k];
        pos[k * 3] = x; pos[k * 3 + 1] = h; pos[k * 3 + 2] = z;
        uv[k * 2] = x / 3; uv[k * 2 + 1] = z / 3;
        const hx = H[j * (N + 1) + Math.min(i + 1, N)] - H[j * (N + 1) + Math.max(i - 1, 0)];
        const hz = H[Math.min(j + 1, N) * (N + 1) + i] - H[Math.max(j - 1, 0) * (N + 1) + i];
        const slope = Math.sqrt(hx * hx + hz * hz) / (2 * cell);
        const nv = this.n2(x * 0.03, z * 0.03) * 0.5 + 0.5;
        const dry = smoothstep(0.3, 0.8, this.n3(x * 0.008 + 50, z * 0.008));
        const { snow, desert } = this.biomeWeights(x, z);

        // Forest base
        tmp.copy(cGrassA).lerp(cGrassB, nv).lerp(cDry, dry * 0.45);
        // Desert blend
        if (desert > 0.01) {
          tmpDes.copy(cDesA).lerp(cDesB, nv);
          tmp.lerp(tmpDes, desert);
        }
        // Snow blend
        if (snow > 0.01) {
          tmp.lerp(cSnow, snow * 0.96);
        }

        const rd = this.roadDist(x, z);
        tmp.lerp(cDirt, (1 - smoothstep(5, 8, rd)) * (1 - snow * 0.5));
        tmp.lerp(cDirt, smoothstep(0.55, 0.9, this.n1(x * 0.05, z * 0.05)) * 0.45 * (1 - snow * 0.7) * (1 - desert * 0.6));
        for (const s of this.sites) {
          const d = Math.hypot(x - s.x, z - s.z);
          if (d < s.r + 4) tmp.lerp(cDirt, (1 - smoothstep(s.r - 2, s.r + 4, d)) * 0.65);
        }
        const rockCol = snow > 0.5 ? cIceRock : desert > 0.5 ? cDesRock : cRock;
        tmp.lerp(rockCol, smoothstep(0.5, 0.85, slope));
        tmp.lerp(rockCol, smoothstep(38, 50, h) * 0.75);
        // Tint rocky hillside around cave entrances into natural cliff stone
        for (const cs of this.caveSites) {
          const cd = Math.hypot(x - cs.x, z - cs.z);
          if (cd < 32) tmp.lerp(rockCol, (1 - smoothstep(12, 32, cd)) * 0.65);
        }
        tmp.lerp(cSnow, smoothstep(58, 70, h));
        tmp.lerp(cSand, (1 - smoothstep(WATER + 0.8, WATER + 2.0, h)) * (1 - snow * 0.5));
        tmp.lerp(cMud, 1 - smoothstep(WATER - 2, WATER, h));
        col[k * 3] = tmp.r; col[k * 3 + 1] = tmp.g; col[k * 3 + 2] = tmp.b;
      }
    }
    const idxArr = [];
    for (let j = 0; j < N; j++) {
      for (let i = 0; i < N; i++) {
        // Physically carve out terrain quads over each deep underground cave entrance mouth!
        const qx = -HALF + (i + 0.5) * cell;
        const qz = -HALF + (j + 0.5) * cell;
        if (this.isCaveMouthHole(qx, qz)) continue;
        const a = j * (N + 1) + i, b = a + 1, c = a + (N + 1), d = c + 1;
        idxArr.push(a, c, b, b, c, d);
      }
    }
    const idx = new Uint32Array(idxArr);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    geo.setIndex(new THREE.BufferAttribute(idx, 1));
    geo.computeVertexNormals();
    geo.computeBoundingSphere();

    const detail = makeDetailTexture();
    const mat = new THREE.MeshStandardMaterial({ vertexColors: true, map: detail, roughness: 0.96, metalness: 0 });
    this.mesh = new THREE.Mesh(geo, mat);
    this.mesh.receiveShadow = true;
    scene.add(this.mesh);

    // water
    this.waterNormal = makeWaterNormal();
    this.waterNormal.repeat.set(120, 120);
    const wmat = new THREE.MeshStandardMaterial({
      color: 0x1b4c5c, transparent: true, opacity: 0.85, roughness: 0.08, metalness: 0.2,
      normalMap: this.waterNormal, normalScale: new THREE.Vector2(0.5, 0.5),
    });
    const wgeo = new THREE.PlaneGeometry(WORLD * 1.6, WORLD * 1.6);
    wgeo.rotateX(-Math.PI / 2);
    this.water = new THREE.Mesh(wgeo, wmat);
    this.water.position.y = WATER;
    this.water.receiveShadow = true;
    scene.add(this.water);

    this._buildRoads(scene);
  }

  _buildRoads(scene) {
    const tex = makeRoadTexture();
    const mat = new THREE.MeshStandardMaterial({
      map: tex, roughness: 0.9, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4,
    });
    this.roadPoints = [];
    const W = 4.6;
    const build = (axis, lift) => {
      const pts = [];
      for (let t = -HALF; t <= HALF; t += 2) {
        let x, z, tx, tz;
        if (axis === 'A') { x = t; z = this.fA(t); tx = 1; tz = this.dfA(t); }
        else { z = t; x = this.fB(t); tz = 1; tx = this.dfB(t); }
        const l = Math.hypot(tx, tz); tx /= l; tz /= l;
        pts.push({ x, z, tx, tz });
      }
      const pos = [], uv = [], idx = [];
      let dist = 0;
      for (let k = 0; k < pts.length; k++) {
        const p = pts[k];
        if (k > 0) dist += Math.hypot(p.x - pts[k - 1].x, p.z - pts[k - 1].z);
        const nx = -p.tz, nz = p.tx;
        for (let s = 0; s < 3; s++) {
          const off = (s - 1) * W;
          const x = p.x + nx * off, z = p.z + nz * off;
          pos.push(x, this.getHeight(x, z) + lift, z);
          uv.push(s / 2, dist / 10);
        }
        if (k > 0) {
          const b = (k - 1) * 3, c = k * 3;
          for (let s = 0; s < 2; s++) {
            idx.push(b + s, b + s + 1, c + s);
            idx.push(b + s + 1, c + s + 1, c + s);
          }
        }
        if (k % 6 === 0 && Math.abs(p.x) < LIMIT - 20 && Math.abs(p.z) < LIMIT - 20) {
          this.roadPoints.push({ x: p.x, z: p.z, yaw: Math.atan2(p.tx, p.tz), nx, nz });
        }
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
      g.setIndex(idx);
      g.computeVertexNormals();
      // make sure winding faces up
      const ny = g.attributes.normal.getY(0);
      if (ny < 0) {
        const ia = g.index.array;
        for (let i = 0; i < ia.length; i += 3) { const t = ia[i + 1]; ia[i + 1] = ia[i + 2]; ia[i + 2] = t; }
        g.computeVertexNormals();
      }
      const m = new THREE.Mesh(g, mat);
      m.receiveShadow = true;
      scene.add(m);
    };
    build('A', 0.12);
    build('B', 0.14);
  }

  update(dt) {
    if (this.waterNormal) { this.waterNormal.offset.x += dt * 0.004; this.waterNormal.offset.y += dt * 0.0025; }
  }

  // exact height of the rendered triangle mesh
  getHeight(x, z) {
    const N = this.N;
    const fx = clamp((x + HALF) / this.cell, 0, N - 0.0001);
    const fz = clamp((z + HALF) / this.cell, 0, N - 0.0001);
    const i = Math.floor(fx), j = Math.floor(fz);
    const u = fx - i, v = fz - j;
    const H = this.heights, w = N + 1;
    const ha = H[j * w + i], hb = H[j * w + i + 1], hc = H[(j + 1) * w + i], hd = H[(j + 1) * w + i + 1];
    if (u + v <= 1) return ha + (hb - ha) * u + (hc - ha) * v;
    return hd + (hc - hd) * (1 - u) + (hb - hd) * (1 - v);
  }
  slope(x, z) {
    const e = 1.5;
    const dx = this.getHeight(x + e, z) - this.getHeight(x - e, z);
    const dz = this.getHeight(x, z + e) - this.getHeight(x, z - e);
    return Math.sqrt(dx * dx + dz * dz) / (2 * e);
  }
  isClear(x, z, margin = 0) {
    for (const c of this.clearZones) {
      const dx = x - c.x, dz = z - c.z, r = c.r + margin;
      if (dx * dx + dz * dz < r * r) return false;
    }
    return true;
  }
}

function makeDetailTexture() {
  const S = 256;
  const cv = document.createElement('canvas'); cv.width = cv.height = S;
  const ctx = cv.getContext('2d');
  const img = ctx.createImageData(S, S);
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      const n = hash2(x, y, 5);
      const blot = (Math.sin(x * 0.11) + Math.sin(y * 0.13) + Math.sin((x + y) * 0.07)) * 6;
      const v = clamp(215 + (n - 0.5) * 70 + blot, 0, 255);
      const k = (y * S + x) * 4;
      img.data[k] = v; img.data[k + 1] = v; img.data[k + 2] = v; img.data[k + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(cv);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

function makeWaterNormal() {
  const S = 128;
  const cv = document.createElement('canvas'); cv.width = cv.height = S;
  const ctx = cv.getContext('2d');
  const img = ctx.createImageData(S, S);
  const waves = [];
  const r = mulberry32(99);
  for (let i = 0; i < 10; i++) waves.push([Math.floor(r() * 6) - 3 || 1, Math.floor(r() * 6) - 3 || 2, r() * 6.28, 0.4 + r()]);
  const h = (u, v) => {
    let s = 0;
    for (const [a, b, p, amp] of waves) s += Math.sin(6.2832 * (a * u + b * v) + p) * amp / Math.hypot(a, b);
    return s;
  };
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      const u = x / S, v = y / S, e = 1 / S;
      const dx = (h(u + e, v) - h(u - e, v)) * 2;
      const dy = (h(u, v + e) - h(u, v - e)) * 2;
      const l = Math.hypot(dx, dy, 1);
      const k = (y * S + x) * 4;
      img.data[k] = (-dx / l * 0.5 + 0.5) * 255;
      img.data[k + 1] = (-dy / l * 0.5 + 0.5) * 255;
      img.data[k + 2] = (1 / l * 0.5 + 0.5) * 255;
      img.data[k + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(cv);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

function makeRoadTexture() {
  const W = 128, Hh = 512;
  const cv = document.createElement('canvas'); cv.width = W; cv.height = Hh;
  const ctx = cv.getContext('2d');
  ctx.fillStyle = '#3a3a3c'; ctx.fillRect(0, 0, W, Hh);
  for (let i = 0; i < 6000; i++) {
    const g = 40 + Math.random() * 40;
    ctx.fillStyle = `rgb(${g},${g},${g + 2})`;
    ctx.fillRect(Math.random() * W, Math.random() * Hh, 1.5, 1.5);
  }
  // cracks & patches
  ctx.strokeStyle = 'rgba(20,20,20,0.6)'; ctx.lineWidth = 1;
  for (let i = 0; i < 14; i++) {
    ctx.beginPath(); let x = Math.random() * W, y = Math.random() * Hh; ctx.moveTo(x, y);
    for (let k = 0; k < 6; k++) { x += (Math.random() - 0.5) * 20; y += Math.random() * 18; ctx.lineTo(x, y); }
    ctx.stroke();
  }
  ctx.fillStyle = 'rgba(30,30,30,0.5)';
  for (let i = 0; i < 4; i++) ctx.fillRect(Math.random() * W * 0.8, Math.random() * Hh, 15 + Math.random() * 25, 20 + Math.random() * 40);
  // edge lines
  ctx.fillStyle = 'rgba(225,225,215,0.85)';
  ctx.fillRect(5, 0, 4, Hh); ctx.fillRect(W - 9, 0, 4, Hh);
  // dashed centre
  ctx.fillStyle = 'rgba(230,190,60,0.9)';
  for (let y = 0; y < Hh; y += 128) ctx.fillRect(W / 2 - 2, y, 4, 64);
  // dirt at edges
  const grd = ctx.createLinearGradient(0, 0, W, 0);
  grd.addColorStop(0, 'rgba(90,70,45,0.6)'); grd.addColorStop(0.06, 'rgba(90,70,45,0)');
  grd.addColorStop(0.94, 'rgba(90,70,45,0)'); grd.addColorStop(1, 'rgba(90,70,45,0.6)');
  ctx.fillStyle = grd; ctx.fillRect(0, 0, W, Hh);
  const tex = new THREE.CanvasTexture(cv);
  tex.wrapS = THREE.ClampToEdgeWrapping; tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}
