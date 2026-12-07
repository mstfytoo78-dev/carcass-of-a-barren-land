import * as THREE from 'three';

// ---------- math helpers ----------
export const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
export const lerp = (a, b, t) => a + (b - a) * t;
export function smoothstep(a, b, x) {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
}
export function angleLerp(a, b, t) {
  let d = ((b - a + Math.PI) % (Math.PI * 2));
  if (d < 0) d += Math.PI * 2;
  return a + (d - Math.PI) * t;
}

// ---------- seeded RNG ----------
export function mulberry32(a) {
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
export function hash2(x, z, seed = 0) {
  let h = (Math.imul(x | 0, 374761393) + Math.imul(z | 0, 668265263) + Math.imul(seed | 0, 1442695041)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

// ---------- simplex noise 2D ----------
export function createNoise2D(rand) {
  const grad = [[1, 1], [-1, 1], [1, -1], [-1, -1], [1, 0], [-1, 0], [0, 1], [0, -1]];
  const p = new Uint8Array(256);
  for (let i = 0; i < 256; i++) p[i] = i;
  for (let i = 255; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    const t = p[i]; p[i] = p[j]; p[j] = t;
  }
  const perm = new Uint8Array(512);
  for (let i = 0; i < 512; i++) perm[i] = p[i & 255];
  const F2 = 0.5 * (Math.sqrt(3) - 1), G2 = (3 - Math.sqrt(3)) / 6;
  return function (xin, yin) {
    let n0 = 0, n1 = 0, n2 = 0;
    const s = (xin + yin) * F2;
    const i = Math.floor(xin + s), j = Math.floor(yin + s);
    const t = (i + j) * G2;
    const x0 = xin - (i - t), y0 = yin - (j - t);
    let i1, j1;
    if (x0 > y0) { i1 = 1; j1 = 0; } else { i1 = 0; j1 = 1; }
    const x1 = x0 - i1 + G2, y1 = y0 - j1 + G2;
    const x2 = x0 - 1 + 2 * G2, y2 = y0 - 1 + 2 * G2;
    const ii = i & 255, jj = j & 255;
    let t0 = 0.5 - x0 * x0 - y0 * y0;
    if (t0 > 0) { const g = grad[perm[ii + perm[jj]] & 7]; t0 *= t0; n0 = t0 * t0 * (g[0] * x0 + g[1] * y0); }
    let t1 = 0.5 - x1 * x1 - y1 * y1;
    if (t1 > 0) { const g = grad[perm[ii + i1 + perm[jj + j1]] & 7]; t1 *= t1; n1 = t1 * t1 * (g[0] * x1 + g[1] * y1); }
    let t2 = 0.5 - x2 * x2 - y2 * y2;
    if (t2 > 0) { const g = grad[perm[ii + 1 + perm[jj + 1]] & 7]; t2 *= t2; n2 = t2 * t2 * (g[0] * x2 + g[1] * y2); }
    return 70 * (n0 + n1 + n2);
  };
}
export function fbm(noise, x, z, oct = 4, lac = 2, gain = 0.5) {
  let a = 1, f = 1, s = 0, n = 0;
  for (let i = 0; i < oct; i++) { s += noise(x * f, z * f) * a; n += a; a *= gain; f *= lac; }
  return s / n;
}

// ---------- geometry helpers ----------
// Displace vertices by a hash of their (rounded) position so seams stay closed.
export function jitter(geo, amount, seed = 1) {
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
    const kx = Math.round(x * 100), ky = Math.round(y * 100), kz = Math.round(z * 100);
    const h1 = hash2(kx + ky * 7, kz, seed) - 0.5;
    const h2 = hash2(ky, kz + kx * 3, seed + 1) - 0.5;
    const h3 = hash2(kz + 11, kx - ky, seed + 2) - 0.5;
    pos.setXYZ(i, x + h1 * amount, y + h2 * amount, z + h3 * amount);
  }
  pos.needsUpdate = true;
  return geo;
}
// Convert to non-indexed and add a vertex color (with optional per-vertex variation)
export function colorize(geo, color, vary = 0, seed = 3) {
  if (!geo.attributes.normal) geo.computeVertexNormals();
  const g = geo.index ? geo.toNonIndexed() : geo;
  const n = g.attributes.position.count;
  const c = new Float32Array(n * 3);
  const col = new THREE.Color(color);
  for (let i = 0; i < n; i++) {
    const f = 1 + (vary ? (hash2(Math.floor(i / 3), seed, 9) - 0.5) * vary : 0);
    c[i * 3] = col.r * f; c[i * 3 + 1] = col.g * f; c[i * 3 + 2] = col.b * f;
  }
  g.setAttribute('color', new THREE.BufferAttribute(c, 3));
  return g;
}
export function mergeGeometries(geos) {
  let total = 0;
  for (const g of geos) total += g.attributes.position.count;
  const pos = new Float32Array(total * 3), nor = new Float32Array(total * 3), col = new Float32Array(total * 3);
  let o = 0;
  for (const g of geos) {
    const n = g.attributes.position.count;
    pos.set(g.attributes.position.array.subarray(0, n * 3), o * 3);
    nor.set(g.attributes.normal.array.subarray(0, n * 3), o * 3);
    if (g.attributes.color) col.set(g.attributes.color.array.subarray(0, n * 3), o * 3);
    else col.fill(1, o * 3, (o + n) * 3);
    o += n;
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  out.setAttribute('color', new THREE.BufferAttribute(col, 3));
  out.computeBoundingSphere();
  out.computeBoundingBox();
  return out;
}
// Build a colored part quickly: geometry -> transformed -> colorized
export function part(geo, color, { x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1, jit = 0, seed = 1, vary = 0, smooth = false } = {}) {
  if (jit) jitter(geo, jit, seed);
  geo.scale(sx, sy, sz);
  if (rx) geo.rotateX(rx);
  if (ry) geo.rotateY(ry);
  if (rz) geo.rotateZ(rz);
  geo.translate(x, y, z);
  if (smooth || jit) geo.computeVertexNormals();
  return colorize(geo, color, vary, seed);
}

// ---------- spatial collider grid ----------
// collider: {kind:'circle', x, z, r} | {kind:'box', x, z, hx, hz}
// optional: solid (default true), top (floor height), ref (owner object)
export class ColliderGrid {
  constructor(cell = 8) { this.cell = cell; this.map = new Map(); this.stamp = 0; }
  _key(ix, iz) { return (ix + 4096) * 8192 + (iz + 4096); }
  _bounds(c) {
    if (c.kind === 'circle') return [c.x - c.r, c.z - c.r, c.x + c.r, c.z + c.r];
    return [c.x - c.hx, c.z - c.hz, c.x + c.hx, c.z + c.hz];
  }
  add(c) {
    if (c.solid === undefined) c.solid = true;
    const [x0, z0, x1, z1] = this._bounds(c);
    const s = this.cell;
    c._keys = [];
    for (let ix = Math.floor(x0 / s); ix <= Math.floor(x1 / s); ix++) {
      for (let iz = Math.floor(z0 / s); iz <= Math.floor(z1 / s); iz++) {
        const k = this._key(ix, iz);
        let arr = this.map.get(k);
        if (!arr) { arr = []; this.map.set(k, arr); }
        arr.push(c);
        c._keys.push(k);
      }
    }
    return c;
  }
  remove(c) {
    if (!c._keys) return;
    for (const k of c._keys) {
      const arr = this.map.get(k);
      if (!arr) continue;
      const i = arr.indexOf(c);
      if (i >= 0) arr.splice(i, 1);
    }
    c._keys = null;
  }
  move(c) { this.remove(c); this.add(c); }
  query(x, z, r, out = []) {
    out.length = 0;
    const s = this.cell;
    const st = ++this.stamp;
    for (let ix = Math.floor((x - r) / s); ix <= Math.floor((x + r) / s); ix++) {
      for (let iz = Math.floor((z - r) / s); iz <= Math.floor((z + r) / s); iz++) {
        const arr = this.map.get(this._key(ix, iz));
        if (!arr) continue;
        for (const c of arr) {
          if (c._st === st) continue;
          c._st = st;
          out.push(c);
        }
      }
    }
    return out;
  }
}

const _q = [];
// Push a circle (pos.x,pos.z,r) out of solid colliders. Returns strongest collider hit (or null).
export function resolveCollisions(grid, pos, r, ignore = null, filter = null) {
  const list = grid.query(pos.x, pos.z, r + 3, _q);
  let hit = null, best = 0;
  for (let i = 0; i < list.length; i++) {
    const c = list[i];
    if (!c.solid || c.disabled || c === ignore || (ignore && c.ref && c.ref === ignore)) continue;
    if (filter && !filter(c)) continue;
    if (c.kind === 'circle') {
      const dx = pos.x - c.x, dz = pos.z - c.z;
      const min = r + c.r, d2 = dx * dx + dz * dz;
      if (d2 < min * min) {
        const d = Math.sqrt(d2) || 0.0001;
        const pen = min - d;
        pos.x += (dx / d) * pen; pos.z += (dz / d) * pen;
        if (pen > best) { best = pen; hit = c; }
      }
    } else {
      const cx = clamp(pos.x, c.x - c.hx, c.x + c.hx);
      const cz = clamp(pos.z, c.z - c.hz, c.z + c.hz);
      const dx = pos.x - cx, dz = pos.z - cz;
      const d2 = dx * dx + dz * dz;
      if (d2 < r * r) {
        if (d2 > 1e-8) {
          const d = Math.sqrt(d2), pen = r - d;
          pos.x += (dx / d) * pen; pos.z += (dz / d) * pen;
          if (pen > best) { best = pen; hit = c; }
        } else {
          // centre inside box: push along smallest axis
          const px = c.hx - Math.abs(pos.x - c.x) + r;
          const pz = c.hz - Math.abs(pos.z - c.z) + r;
          if (px < pz) pos.x += Math.sign(pos.x - c.x || 1) * px;
          else pos.z += Math.sign(pos.z - c.z || 1) * pz;
          best = Math.max(px, pz); hit = c;
        }
      }
    }
  }
  return hit;
}

// 2D ray vs collider (xz plane). Returns distance along ray or Infinity.
export function rayCollider2D(ox, oz, dx, dz, c) {
  if (c.kind === 'circle') {
    const fx = ox - c.x, fz = oz - c.z;
    const a = dx * dx + dz * dz;
    if (a < 1e-9) return Infinity;
    const b = 2 * (fx * dx + fz * dz);
    const cc = fx * fx + fz * fz - c.r * c.r;
    if (cc < 0) return 0;
    const disc = b * b - 4 * a * cc;
    if (disc < 0) return Infinity;
    const t = (-b - Math.sqrt(disc)) / (2 * a);
    return t >= 0 ? t : Infinity;
  }
  // slab method
  let tmin = -Infinity, tmax = Infinity;
  const mins = [c.x - c.hx, c.z - c.hz], maxs = [c.x + c.hx, c.z + c.hz];
  const o = [ox, oz], d = [dx, dz];
  for (let k = 0; k < 2; k++) {
    if (Math.abs(d[k]) < 1e-9) {
      if (o[k] < mins[k] || o[k] > maxs[k]) return Infinity;
    } else {
      let t1 = (mins[k] - o[k]) / d[k], t2 = (maxs[k] - o[k]) / d[k];
      if (t1 > t2) { const t = t1; t1 = t2; t2 = t; }
      tmin = Math.max(tmin, t1); tmax = Math.min(tmax, t2);
      if (tmin > tmax) return Infinity;
    }
  }
  if (tmax < 0) return Infinity;
  return Math.max(tmin, 0);
}

// Ray vs sphere in 3D. Returns t or Infinity.
export function raySphere(o, d, c, r) {
  const ox = o.x - c.x, oy = o.y - c.y, oz = o.z - c.z;
  const b = ox * d.x + oy * d.y + oz * d.z;
  const cc = ox * ox + oy * oy + oz * oz - r * r;
  const disc = b * b - cc;
  if (disc < 0) return Infinity;
  const t = -b - Math.sqrt(disc);
  return t >= 0 ? t : Infinity;
}

export function canvasTexture(w, h, draw, repeat = true) {
  const cv = document.createElement('canvas');
  cv.width = w; cv.height = h;
  draw(cv.getContext('2d'), w, h);
  const tex = new THREE.CanvasTexture(cv);
  if (repeat) { tex.wrapS = tex.wrapT = THREE.RepeatWrapping; }
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

export const nextFrame = () => new Promise(r => requestAnimationFrame(() => r()));
