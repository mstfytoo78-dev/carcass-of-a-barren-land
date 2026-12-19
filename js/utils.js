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
  if (g !== geo) geo.dispose();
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
    g.dispose();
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
// collider: {kind:'circle', x, z, r} | {kind:'box', x, z, hx, hz} | {kind:'obb', x, z, hx, hz, cos, sin}
// optional: solid (default true), top (walkable top Y), minY (bottom Y), ref (owner object)
export class ColliderGrid {
  constructor(cell = 8) { this.cell = cell; this.map = new Map(); this.stamp = 0; }
  _key(ix, iz) { return (ix + 4096) * 8192 + (iz + 4096); }
  _bounds(c) {
    if (c.kind === 'circle') return [c.x - c.r, c.z - c.r, c.x + c.r, c.z + c.r];
    if (c.kind === 'obb') {
      const ac = Math.abs(c.cos), as = Math.abs(c.sin);
      const ex = c.hx * ac + c.hz * as;
      const ez = c.hx * as + c.hz * ac;
      return [c.x - ex, c.z - ez, c.x + ex, c.z + ez];
    }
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

// 2D point-in-collider check (supports circle, box, and rotated OBB with optional foot padding)
export function pointInCollider(x, z, c, pad = 0) {
  if (c.kind === 'circle') {
    const dx = x - c.x, dz = z - c.z, rr = c.r + pad;
    return dx * dx + dz * dz <= rr * rr;
  }
  if (c.kind === 'obb') {
    const dx = x - c.x, dz = z - c.z;
    const lx = dx * c.cos - dz * c.sin;
    const lz = dx * c.sin + dz * c.cos;
    return Math.abs(lx) <= c.hx + pad && Math.abs(lz) <= c.hz + pad;
  }
  return x >= c.x - c.hx - pad && x <= c.x + c.hx + pad && z >= c.z - c.hz - pad && z <= c.z + c.hz + pad;
}

const _q = [];
// Push a circle (pos.x,pos.z,r) out of solid colliders. Supports true 3D stance-aware height clearance
// via footY + headH (stand 1.72m / crouch 1.08m / prone 0.44m) and stepUp (0.38m) so players can
// walk/crouch/crawl realistically under staircases, roofs & overhangs and step smoothly onto stairs/vehicles!
// Runs 2 passes so 90° wall corners NEVER allow squeezing through an adjacent solid wall!
export function resolveCollisions(grid, pos, r, ignore = null, filter = null, footY = null, headH = 1.72, stepUp = 0.38) {
  let hit = null, best = 0;
  for (let pass = 0; pass < 2; pass++) {
    const list = grid.query(pos.x, pos.z, r + 3.5, _q);
    let moved = false;
    for (let i = 0; i < list.length; i++) {
      const c = list[i];
      if (!c.solid || c.disabled || c.ceilingOnly || c === ignore || (ignore && c.ref && c.ref === ignore)) continue;
      if (filter && !filter(c)) continue;
      if (footY !== null) {
        if (c.top !== undefined && footY >= c.top - stepUp) continue;
        if (c.minY !== undefined && footY + headH <= c.minY) continue;
      }
      if (c.kind === 'circle') {
        const dx = pos.x - c.x, dz = pos.z - c.z;
        const min = r + c.r, d2 = dx * dx + dz * dz;
        if (d2 < min * min) {
          const d = Math.sqrt(d2) || 0.0001;
          const pen = min - d;
          pos.x += (dx / d) * pen; pos.z += (dz / d) * pen;
          moved = true;
          if (pen > best) { best = pen; hit = c; }
        }
      } else if (c.kind === 'obb') {
        // Transform pos into OBB local space (basis: right=(cos,-sin), fwd=(sin,cos))
        const rx = pos.x - c.x, rz = pos.z - c.z;
        const lx = rx * c.cos - rz * c.sin;
        const lz = rx * c.sin + rz * c.cos;
        const cx = clamp(lx, -c.hx, c.hx);
        const cz = clamp(lz, -c.hz, c.hz);
        const dx = lx - cx, dz = lz - cz;
        const d2 = dx * dx + dz * dz;
        if (d2 < r * r) {
          let plx = 0, plz = 0, pen = 0;
          if (d2 > 1e-8) {
            const d = Math.sqrt(d2);
            pen = r - d;
            plx = (dx / d) * pen;
            plz = (dz / d) * pen;
          } else {
            const px = c.hx - Math.abs(lx) + r;
            const pz = c.hz - Math.abs(lz) + r;
            if (px < pz) { plx = Math.sign(lx || 1) * px; pen = px; }
            else { plz = Math.sign(lz || 1) * pz; pen = pz; }
          }
          pos.x += plx * c.cos + plz * c.sin;
          pos.z += -plx * c.sin + plz * c.cos;
          moved = true;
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
            moved = true;
            if (pen > best) { best = pen; hit = c; }
          } else {
            const px = c.hx - Math.abs(pos.x - c.x) + r;
            const pz = c.hz - Math.abs(pos.z - c.z) + r;
            if (px < pz) pos.x += Math.sign(pos.x - c.x || 1) * px;
            else pos.z += Math.sign(pos.z - c.z || 1) * pz;
            moved = true;
            best = Math.max(px, pz); hit = c;
          }
        }
      }
    }
    if (!moved) break;
  }
  return hit;
}

const _ceilQ = [];
// Returns lowest solid ceiling / roof / upper-floor / staircase underside Y above footY at (x,z), or Infinity if open sky.
// minClear prevents stairs/steps right in front of the player's shins from being mistaken for an overhead ceiling!
export function ceilingHeightAt(grid, x, z, footY, pad = 0.24, minClear = 0.22) {
  let lowest = Infinity;
  const cols = grid.query(x, z, 2.6, _ceilQ);
  for (let i = 0; i < cols.length; i++) {
    const c = cols[i];
    if (c.disabled || (!c.solid && !c.isCeiling)) continue;
    const reqClear = c.isStairStep ? Math.max(minClear, 0.78) : minClear;
    if (c.minY === undefined || c.minY <= footY + reqClear) continue;
    if (c.minY < lowest && pointInCollider(x, z, c, pad)) {
      lowest = c.minY;
    }
  }
  return lowest;
}

// 2D ray vs collider (xz plane). Supports circle, AABB box, and rotated OBB. Returns t or Infinity.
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
  let rox, roz, rdx, rdz, minx, maxx, minz, maxz;
  if (c.kind === 'obb') {
    const rx = ox - c.x, rz = oz - c.z;
    rox = rx * c.cos - rz * c.sin;
    roz = rx * c.sin + rz * c.cos;
    rdx = dx * c.cos - dz * c.sin;
    rdz = dx * c.sin + dz * c.cos;
    minx = -c.hx; maxx = c.hx; minz = -c.hz; maxz = c.hz;
  } else {
    rox = ox; roz = oz; rdx = dx; rdz = dz;
    minx = c.x - c.hx; maxx = c.x + c.hx; minz = c.z - c.hz; maxz = c.z + c.hz;
  }
  let tmin = -Infinity, tmax = Infinity;
  if (Math.abs(rdx) < 1e-9) {
    if (rox < minx || rox > maxx) return Infinity;
  } else {
    let t1 = (minx - rox) / rdx, t2 = (maxx - rox) / rdx;
    if (t1 > t2) { const t = t1; t1 = t2; t2 = t; }
    tmin = Math.max(tmin, t1); tmax = Math.min(tmax, t2);
    if (tmin > tmax) return Infinity;
  }
  if (Math.abs(rdz) < 1e-9) {
    if (roz < minz || roz > maxz) return Infinity;
  } else {
    let t1 = (minz - roz) / rdz, t2 = (maxz - roz) / rdz;
    if (t1 > t2) { const t = t1; t1 = t2; t2 = t; }
    tmin = Math.max(tmin, t1); tmax = Math.min(tmax, t2);
    if (tmin > tmax) return Infinity;
  }
  if (tmax < 0) return Infinity;
  return Math.max(tmin, 0);
}

const _camQ = [];
// Exact 3D slab raycast for 3rd-person camera collision against ALL walls, roofs, floors, stairs, canopies & props!
// Ray origin (ox,oy,oz), normalized direction (dx,dy,dz), length maxDist. Returns nearest hit distance in [0..maxDist].
export function raycastCamera3D(grid, ox, oy, oz, dx, dy, dz, maxDist) {
  let best = maxDist;
  const mx = ox + dx * (maxDist * 0.5), mz = oz + dz * (maxDist * 0.5);
  const cols = grid.query(mx, mz, maxDist * 0.5 + 3.0, _camQ);
  for (let i = 0; i < cols.length; i++) {
    const c = cols[i];
    if (c.disabled || (!c.solid && !c.isCeiling)) continue;
    const minY = c.minY !== undefined ? c.minY : -200;
    const maxY = c.top !== undefined ? c.top : 200;

    // Intersect vertical Y slab first
    let tyMin = -Infinity, tyMax = Infinity;
    if (Math.abs(dy) < 1e-7) {
      if (oy < minY || oy > maxY) continue;
    } else {
      let t1 = (minY - oy) / dy, t2 = (maxY - oy) / dy;
      if (t1 > t2) { const tmp = t1; t1 = t2; t2 = tmp; }
      tyMin = t1; tyMax = t2;
      if (tyMax < 0 || tyMin > best) continue;
    }

    if (c.kind === 'circle') {
      const fx = ox - c.x, fz = oz - c.z;
      const a = dx * dx + dz * dz;
      let txzMin = -Infinity, txzMax = Infinity;
      if (a < 1e-8) {
        if (fx * fx + fz * fz > c.r * c.r) continue;
      } else {
        const b = 2 * (fx * dx + fz * dz);
        const cc = fx * fx + fz * fz - c.r * c.r;
        const disc = b * b - 4 * a * cc;
        if (disc < 0) continue;
        const sq = Math.sqrt(disc);
        txzMin = (-b - sq) / (2 * a);
        txzMax = (-b + sq) / (2 * a);
      }
      const tEnter = Math.max(tyMin, txzMin);
      const tExit = Math.min(tyMax, txzMax);
      if (tExit >= 0 && tEnter <= tExit && tEnter < best && tExit > 0.08) {
        best = Math.max(0, tEnter);
      }
      continue;
    }

    let rox, roz, rdx, rdz, minx, maxx, minz, maxz;
    if (c.kind === 'obb') {
      const rx = ox - c.x, rz = oz - c.z;
      rox = rx * c.cos - rz * c.sin;
      roz = rx * c.sin + rz * c.cos;
      rdx = dx * c.cos - dz * c.sin;
      rdz = dx * c.sin + dz * c.cos;
      minx = -c.hx; maxx = c.hx; minz = -c.hz; maxz = c.hz;
    } else {
      rox = ox; roz = oz; rdx = dx; rdz = dz;
      minx = c.x - c.hx; maxx = c.x + c.hx; minz = c.z - c.hz; maxz = c.z + c.hz;
    }

    let tmin = tyMin, tmax = tyMax;
    if (Math.abs(rdx) < 1e-8) {
      if (rox < minx || rox > maxx) continue;
    } else {
      let t1 = (minx - rox) / rdx, t2 = (maxx - rox) / rdx;
      if (t1 > t2) { const tmp = t1; t1 = t2; t2 = tmp; }
      tmin = Math.max(tmin, t1); tmax = Math.min(tmax, t2);
      if (tmin > tmax) continue;
    }
    if (Math.abs(rdz) < 1e-8) {
      if (roz < minz || roz > maxz) continue;
    } else {
      let t1 = (minz - roz) / rdz, t2 = (maxz - roz) / rdz;
      if (t1 > t2) { const tmp = t1; t1 = t2; t2 = tmp; }
      tmin = Math.max(tmin, t1); tmax = Math.min(tmax, t2);
      if (tmin > tmax) continue;
    }
    if (tmax >= 0.08 && tmin < best) {
      best = Math.max(0, tmin);
    }
  }
  return best;
}

const _rayQ = [];
// Exact 3D slab raycast for bullets/projectiles against ALL solid walls, roofs, ceilings, floors, pillars, rocks & cave rock!
export function raycastSolid3D(grid, ox, oy, oz, dx, dy, dz, maxDist, ignoreRef = null) {
  let best = maxDist;
  const qDist = Math.min(maxDist, 140);
  const mx = ox + dx * (qDist * 0.5), mz = oz + dz * (qDist * 0.5);
  const cols = grid.query(mx, mz, qDist * 0.5 + 3.5, _rayQ);
  for (let i = 0; i < cols.length; i++) {
    const c = cols[i];
    if (!c.solid || c.disabled) continue;
    if (ignoreRef && c.ref === ignoreRef) continue;
    const minY = c.minY !== undefined ? c.minY : -200;
    const maxY = c.top !== undefined ? c.top : 200;

    let tyMin = -Infinity, tyMax = Infinity;
    if (Math.abs(dy) < 1e-7) {
      if (oy < minY || oy > maxY) continue;
    } else {
      let t1 = (minY - oy) / dy, t2 = (maxY - oy) / dy;
      if (t1 > t2) { const tmp = t1; t1 = t2; t2 = tmp; }
      tyMin = t1; tyMax = t2;
      if (tyMax < 0.25 || tyMin > best) continue;
    }

    if (c.kind === 'circle') {
      const fx = ox - c.x, fz = oz - c.z;
      const a = dx * dx + dz * dz;
      let txzMin = -Infinity, txzMax = Infinity;
      if (a < 1e-8) {
        if (fx * fx + fz * fz > c.r * c.r) continue;
      } else {
        const b = 2 * (fx * dx + fz * dz);
        const cc = fx * fx + fz * fz - c.r * c.r;
        const disc = b * b - 4 * a * cc;
        if (disc < 0) continue;
        const sq = Math.sqrt(disc);
        txzMin = (-b - sq) / (2 * a);
        txzMax = (-b + sq) / (2 * a);
      }
      const tEnter = Math.max(tyMin, txzMin);
      const tExit = Math.min(tyMax, txzMax);
      if (tExit >= 0.25 && tEnter <= tExit && tEnter < best) {
        const hitT = tEnter > 0.25 ? tEnter : tExit;
        if (hitT > 0.25 && hitT < best) best = hitT;
      }
      continue;
    }

    let rox, roz, rdx, rdz, minx, maxx, minz, maxz;
    if (c.kind === 'obb') {
      const rx = ox - c.x, rz = oz - c.z;
      rox = rx * c.cos - rz * c.sin;
      roz = rx * c.sin + rz * c.cos;
      rdx = dx * c.cos - dz * c.sin;
      rdz = dx * c.sin + dz * c.cos;
      minx = -c.hx; maxx = c.hx; minz = -c.hz; maxz = c.hz;
    } else {
      rox = ox; roz = oz; rdx = dx; rdz = dz;
      minx = c.x - c.hx; maxx = c.x + c.hx; minz = c.z - c.hz; maxz = c.z + c.hz;
    }

    let tmin = tyMin, tmax = tyMax;
    if (Math.abs(rdx) < 1e-8) {
      if (rox < minx || rox > maxx) continue;
    } else {
      let t1 = (minx - rox) / rdx, t2 = (maxx - rox) / rdx;
      if (t1 > t2) { const tmp = t1; t1 = t2; t2 = tmp; }
      tmin = Math.max(tmin, t1); tmax = Math.min(tmax, t2);
      if (tmin > tmax) continue;
    }
    if (Math.abs(rdz) < 1e-8) {
      if (roz < minz || roz > maxz) continue;
    } else {
      let t1 = (minz - roz) / rdz, t2 = (maxz - roz) / rdz;
      if (t1 > t2) { const tmp = t1; t1 = t2; t2 = tmp; }
      tmin = Math.max(tmin, t1); tmax = Math.min(tmax, t2);
      if (tmin > tmax) continue;
    }
    if (tmax >= 0.25 && tmin < best) {
      const hitT = tmin > 0.25 ? tmin : tmax;
      if (hitT > 0.25 && hitT < best) best = hitT;
    }
  }
  return best;
}

const _sunQ = [];
// Exact 3D occlusion raycast from camera (ox,oy,oz) toward Sun/Moon direction (dx,dy,dz).
// Returns TRUE if a solid roof, ceiling, wall, building, tree, free-build piece, or mountain
// blocks the direct line of sight to the Sun/Moon — and FALSE when looking through open sky,
// a doorway, a window opening, or a broken/collapsed roof gap!
export function isCelestialOccluded3D(grid, terrain, ox, oy, oz, dx, dy, dz, ignoreRef = null) {
  if (grid) {
    const maxDist = 46.0;
    const mx = ox + dx * (maxDist * 0.5), mz = oz + dz * (maxDist * 0.5);
    const cols = grid.query(mx, mz, maxDist * 0.5 + 3.0, _sunQ);
    for (let i = 0; i < cols.length; i++) {
      const c = cols[i];
      if (c.disabled || (!c.solid && !c.isCeiling)) continue;
      if (ignoreRef && c.ref === ignoreRef) continue;
      if (c.ref && (c.ref.kind === 'zombie' || c.ref.kind === 'player' || c.ref.kind === 'crate')) continue;

      const minY = c.minY !== undefined ? c.minY : -200;
      const maxY = c.top !== undefined ? c.top : 200;

      let tyMin = -Infinity, tyMax = Infinity;
      if (Math.abs(dy) < 1e-7) {
        if (oy < minY || oy > maxY) continue;
      } else {
        let t1 = (minY - oy) / dy, t2 = (maxY - oy) / dy;
        if (t1 > t2) { const tmp = t1; t1 = t2; t2 = tmp; }
        tyMin = t1; tyMax = t2;
        if (tyMax < 0.05 || tyMin > maxDist) continue;
      }

      if (c.kind === 'circle') {
        const fx = ox - c.x, fz = oz - c.z;
        const a = dx * dx + dz * dz;
        let txzMin = -Infinity, txzMax = Infinity;
        if (a < 1e-8) {
          if (fx * fx + fz * fz > c.r * c.r) continue;
        } else {
          const b = 2 * (fx * dx + fz * dz);
          const cc = fx * fx + fz * fz - c.r * c.r;
          const disc = b * b - 4 * a * cc;
          if (disc < 0) continue;
          const sq = Math.sqrt(disc);
          txzMin = (-b - sq) / (2 * a);
          txzMax = (-b + sq) / (2 * a);
        }
        const tEnter = Math.max(tyMin, txzMin);
        const tExit = Math.min(tyMax, txzMax);
        if (tExit >= 0.05 && tEnter <= tExit && tEnter < maxDist) return true;
        continue;
      }

      let rox, roz, rdx, rdz, minx, maxx, minz, maxz;
      if (c.kind === 'obb') {
        const rx = ox - c.x, rz = oz - c.z;
        rox = rx * c.cos - rz * c.sin;
        roz = rx * c.sin + rz * c.cos;
        rdx = dx * c.cos - dz * c.sin;
        rdz = dx * c.sin + dz * c.cos;
        minx = -c.hx; maxx = c.hx; minz = -c.hz; maxz = c.hz;
      } else {
        rox = ox; roz = oz; rdx = dx; rdz = dz;
        minx = c.x - c.hx; maxx = c.x + c.hx; minz = c.z - c.hz; maxz = c.z + c.hz;
      }

      let tmin = tyMin, tmax = tyMax;
      if (Math.abs(rdx) < 1e-8) {
        if (rox < minx || rox > maxx) continue;
      } else {
        let t1 = (minx - rox) / rdx, t2 = (maxx - rox) / rdx;
        if (t1 > t2) { const tmp = t1; t1 = t2; t2 = tmp; }
        tmin = Math.max(tmin, t1); tmax = Math.min(tmax, t2);
        if (tmin > tmax) continue;
      }
      if (Math.abs(rdz) < 1e-8) {
        if (roz < minz || roz > maxz) continue;
      } else {
        let t1 = (minz - roz) / rdz, t2 = (maxz - roz) / rdz;
        if (t1 > t2) { const tmp = t1; t1 = t2; t2 = tmp; }
        tmin = Math.max(tmin, t1); tmax = Math.min(tmax, t2);
        if (tmin > tmax) continue;
      }
      if (tmax >= 0.05 && tmin < maxDist) return true;
    }
  }

  // Terrain hill & mountain ridge occlusion check
  if (terrain && typeof terrain.getHeight === 'function') {
    const steps = [8, 16, 28, 46, 72, 110];
    for (let i = 0; i < steps.length; i++) {
      const t = steps[i];
      const ry = oy + dy * t;
      const th = terrain.getHeight(ox + dx * t, oz + dz * t);
      if (ry < th + 0.15) return true;
    }
  }
  return false;
}

const _losQ = [];
// Strict wall-tight Line-of-Sight check between A(ax,ay,az) and B(bx,by,bz).
// Blocks interactions & enemy attacks through solid walls/buildings/ceilings/closed doors/caves/freebuild/rocks/wrecks!
export function hasLineOfSight(grid, ax, az, bx, bz, ay = null, by = null, ignoreRef = null, includeVehicles = false) {
  const dx = bx - ax, dz = bz - az;
  const dist = Math.hypot(dx, dz);
  if (dist < 0.08) return true;
  const ux = dx / dist, uz = dz / dist;
  const mx = (ax + bx) * 0.5, mz = (az + bz) * 0.5;
  const cols = grid.query(mx, mz, dist * 0.5 + 2.5, _losQ);
  for (let i = 0; i < cols.length; i++) {
    const c = cols[i];
    if (!c.solid || c.disabled || !c.ref) continue;
    if (ignoreRef && c.ref === ignoreRef) continue;
    const k = c.ref.kind;
    const isWall = k === 'building' || k === 'ceiling' || k === 'wall' || k === 'door'
      || k === 'cave' || k === 'rock' || k === 'wreck'
      || (k === 'structure' && (c.ref.type === 'wall' || c.ref.type === 'freebuild'))
      || (includeVehicles && k === 'vehicle');
    if (!isWall) continue;
    const t = rayCollider2D(ax, az, ux, uz, c);
    if (t >= 0 && t <= dist) {
      if (ay !== null && by !== null) {
        const frac = clamp(t / dist, 0, 1);
        const rayY = ay + (by - ay) * frac;
        if (c.top !== undefined && rayY > c.top + 0.15) continue;
        if (c.minY !== undefined && rayY < c.minY - 0.1) continue;
      }
      return false;
    }
  }
  return true;
}

const _sight3DQ = [];
// Exact 3D slab + terrain ridge Line-of-Sight check for Smart Defenses (Auto-Turrets, Landmines, etc.).
// Blocks through ALL solid walls, roofs, floors, ceilings, closed doors, player freebuild pieces,
// buildings, rocks, caves, wrecks, vehicles & terrain hills — while allowing clear shots through open doorways & windows!
export function hasClearSight3D(grid, terrain, ax, ay, az, bx, by, bz, ignoreRef = null, includeVehicles = true) {
  const rx = bx - ax, ry = by - ay, rz = bz - az;
  const dist3D = Math.hypot(rx, ry, rz);
  if (dist3D < 0.08) return true;
  const dx = rx / dist3D, dy = ry / dist3D, dz = rz / dist3D;
  const minHit = 0.05;
  const maxHit = dist3D - 0.12;

  if (grid && maxHit > minHit) {
    const mx = (ax + bx) * 0.5, mz = (az + bz) * 0.5;
    const horizDist = Math.hypot(rx, rz);
    const cols = grid.query(mx, mz, horizDist * 0.5 + 3.0, _sight3DQ);
    for (let i = 0; i < cols.length; i++) {
      const c = cols[i];
      if (!c.solid || c.disabled) continue;
      if (ignoreRef && c.ref === ignoreRef) continue;
      if (c.ref) {
        const k = c.ref.kind;
        if (k === 'zombie' || k === 'player' || k === 'crate') continue;
        if (!includeVehicles && k === 'vehicle') continue;
        if (k === 'structure' && (c.ref.type === 'landmine' || c.ref.type === 'spikes' || c.ref.type === 'torch_post' || c.ref.type === 'campfire')) continue;
      }

      const minY = c.minY !== undefined ? c.minY : -200;
      const maxY = c.top !== undefined ? c.top : 200;

      let tyMin = -Infinity, tyMax = Infinity;
      if (Math.abs(dy) < 1e-7) {
        if (ay < minY || ay > maxY) continue;
      } else {
        let t1 = (minY - ay) / dy, t2 = (maxY - ay) / dy;
        if (t1 > t2) { const tmp = t1; t1 = t2; t2 = tmp; }
        tyMin = t1; tyMax = t2;
        if (tyMax < minHit || tyMin > maxHit) continue;
      }

      if (c.kind === 'circle') {
        const fx = ax - c.x, fz = az - c.z;
        const a = dx * dx + dz * dz;
        let txzMin = -Infinity, txzMax = Infinity;
        if (a < 1e-8) {
          if (fx * fx + fz * fz > c.r * c.r) continue;
        } else {
          const b = 2 * (fx * dx + fz * dz);
          const cc = fx * fx + fz * fz - c.r * c.r;
          const disc = b * b - 4 * a * cc;
          if (disc < 0) continue;
          const sq = Math.sqrt(disc);
          txzMin = (-b - sq) / (2 * a);
          txzMax = (-b + sq) / (2 * a);
        }
        const tEnter = Math.max(tyMin, txzMin);
        const tExit = Math.min(tyMax, txzMax);
        if (tExit >= minHit && tEnter <= tExit && tEnter < maxHit) return false;
        continue;
      }

      let rox, roz, rdx, rdz, minx, maxx, minz, maxz;
      if (c.kind === 'obb') {
        const ox = ax - c.x, oz = az - c.z;
        rox = ox * c.cos - oz * c.sin;
        roz = ox * c.sin + oz * c.cos;
        rdx = dx * c.cos - dz * c.sin;
        rdz = dx * c.sin + dz * c.cos;
        minx = -c.hx; maxx = c.hx; minz = -c.hz; maxz = c.hz;
      } else {
        rox = ax; roz = az; rdx = dx; rdz = dz;
        minx = c.x - c.hx; maxx = c.x + c.hx; minz = c.z - c.hz; maxz = c.z + c.hz;
      }

      let tmin = tyMin, tmax = tyMax;
      if (Math.abs(rdx) < 1e-8) {
        if (rox < minx || rox > maxx) continue;
      } else {
        let t1 = (minx - rox) / rdx, t2 = (maxx - rox) / rdx;
        if (t1 > t2) { const tmp = t1; t1 = t2; t2 = tmp; }
        tmin = Math.max(tmin, t1); tmax = Math.min(tmax, t2);
        if (tmin > tmax) continue;
      }
      if (Math.abs(rdz) < 1e-8) {
        if (roz < minz || roz > maxz) continue;
      } else {
        let t1 = (minz - roz) / rdz, t2 = (maxz - roz) / rdz;
        if (t1 > t2) { const tmp = t1; t1 = t2; t2 = tmp; }
        tmin = Math.max(tmin, t1); tmax = Math.min(tmax, t2);
        if (tmin > tmax) continue;
      }
      if (tmax >= minHit && tmin < maxHit) return false;
    }
  }

  // Terrain hill / ridge occlusion check so turrets NEVER fire through terrain slopes!
  if (terrain && typeof terrain.getHeight === 'function' && dist3D > 1.8) {
    const steps = Math.min(18, Math.max(2, Math.floor(dist3D / 1.4)));
    for (let s = 1; s < steps; s++) {
      const f = s / steps;
      const sx = ax + rx * f;
      const sy = ay + ry * f;
      const sz = az + rz * f;
      if (sy < terrain.getHeight(sx, sz) + 0.08) return false;
    }
  }
  return true;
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

// Detailed sculpted Spec-Ops tactical fingerless glove hand with 4 curled fingers, visible skin fingertips & opposing thumb.
// Centered around grip cavity (0, -0.265, 0) in forearm local space (arm along -Y, curled fingertips wrap toward +Z).
export function buildTacticalHand(skinMat, gloveMat, metalMat, thumbSide = 1) {
  const hand = new THREE.Group();
  hand.position.set(0, -0.265, 0);

  // Wrist cuff & back-of-hand armored tactical glove
  const wrist = new THREE.Mesh(new THREE.BoxGeometry(0.104, 0.042, 0.088), gloveMat);
  wrist.position.set(0, 0.042, -0.008);
  const palm = new THREE.Mesh(new THREE.BoxGeometry(0.094, 0.068, 0.036), gloveMat);
  palm.position.set(0, 0.002, -0.026);
  const knuckles = new THREE.Mesh(new THREE.BoxGeometry(0.092, 0.022, 0.022), metalMat);
  knuckles.position.set(0, -0.024, -0.040);
  hand.add(wrist, palm, knuckles);

  // 4 distinct curled fingers (gloved base + visible skin fingertips wrapping firmly around weapon grip!)
  const fxList = [-0.033, -0.011, 0.011, 0.033];
  for (let i = 0; i < 4; i++) {
    const fx = fxList[i];
    const lenBoost = (i === 1 || i === 2) ? 0.005 : 0;
    const base = new THREE.Mesh(new THREE.BoxGeometry(0.018, 0.024, 0.038 + lenBoost), gloveMat);
    base.position.set(fx, -0.034, -0.006);
    base.rotation.x = 0.25;
    const tip = new THREE.Mesh(new THREE.BoxGeometry(0.017, 0.034 + lenBoost, 0.020), skinMat);
    tip.position.set(fx, -0.018, 0.024 + lenBoost * 0.4);
    tip.rotation.x = -0.32;
    hand.add(base, tip);
  }

  // Opposing thumb (gloved base + skin thumbtip locking the grip from the side/top!)
  const tBase = new THREE.Mesh(new THREE.BoxGeometry(0.024, 0.026, 0.036), gloveMat);
  tBase.position.set(thumbSide * 0.046, 0.016, -0.004);
  tBase.rotation.y = -thumbSide * 0.35;
  const tTip = new THREE.Mesh(new THREE.BoxGeometry(0.022, 0.022, 0.032), skinMat);
  tTip.position.set(thumbSide * 0.032, 0.018, 0.024);
  tTip.rotation.y = -thumbSide * 0.72;
  hand.add(tBase, tTip);

  return hand;
}

const _ikV = new THREE.Vector3();
const _ikU = new THREE.Vector3();
const _ikB = new THREE.Vector3();
const _ikE = new THREE.Vector3();
const _ikDir1 = new THREE.Vector3();
const _ikDir2 = new THREE.Vector3();
const _ikX = new THREE.Vector3();
const _ikY = new THREE.Vector3();
const _ikZ = new THREE.Vector3();
const _ikM = new THREE.Matrix4();
const _ikQ1 = new THREE.Quaternion();
const _ikQ2 = new THREE.Quaternion();

// Exact 2-bone analytical arm IK solver in parent (torso) local space.
// Places forearm grip center (0, -L2, 0) onto targetPos with 0mm error and aligns hand's +Z curled fingertips toward handPalmDir!
export function solveArmIK(shoulder, forearm, targetPos, poleHint, handPalmDir, L1 = 0.26, L2 = 0.265) {
  const S = shoulder.position;
  _ikV.subVectors(targetPos, S);
  const rawD = _ikV.length();
  if (rawD < 1e-4) return;
  _ikU.copy(_ikV).divideScalar(rawD);

  const minD = Math.abs(L1 - L2) + 0.025;
  const maxD = L1 + L2 - 0.004;
  const d = clamp(rawD, minD, maxD);

  const a = (L1 * L1 - L2 * L2 + d * d) / (2 * d);
  const h = Math.sqrt(Math.max(0, L1 * L1 - a * a));

  _ikB.copy(poleHint).addScaledVector(_ikU, -poleHint.dot(_ikU));
  if (_ikB.lengthSq() < 1e-5) {
    _ikB.set(0, -1, 0).cross(_ikU);
    if (_ikB.lengthSq() < 1e-5) _ikB.set(1, 0, 0);
  }
  _ikB.normalize();

  _ikE.copy(S).addScaledVector(_ikU, a).addScaledVector(_ikB, h);

  // 1. Upper arm (shoulder): local -Y points S -> E
  _ikDir1.subVectors(_ikE, S).normalize();
  _ikY.copy(_ikDir1).negate();
  _ikZ.copy(_ikB).negate().addScaledVector(_ikY, _ikB.dot(_ikY));
  if (_ikZ.lengthSq() < 1e-5) _ikZ.set(0, 0, 1);
  _ikZ.normalize();
  _ikX.crossVectors(_ikY, _ikZ).normalize();
  _ikZ.crossVectors(_ikX, _ikY).normalize();
  _ikM.makeBasis(_ikX, _ikY, _ikZ);
  _ikQ1.setFromRotationMatrix(_ikM);
  shoulder.quaternion.copy(_ikQ1);

  // 2. Forearm: local -Y points E -> T, local +Z (curled fingertips) faces handPalmDir
  _ikDir2.subVectors(targetPos, _ikE);
  if (_ikDir2.lengthSq() < 1e-6) _ikDir2.copy(_ikDir1);
  else _ikDir2.normalize();
  _ikY.copy(_ikDir2).negate();
  _ikZ.copy(handPalmDir).addScaledVector(_ikY, -handPalmDir.dot(_ikY));
  if (_ikZ.lengthSq() < 1e-5) {
    _ikZ.copy(_ikB).addScaledVector(_ikY, -_ikB.dot(_ikY));
    if (_ikZ.lengthSq() < 1e-5) _ikZ.set(0, 0, 1);
  }
  _ikZ.normalize();
  _ikX.crossVectors(_ikY, _ikZ).normalize();
  _ikZ.crossVectors(_ikX, _ikY).normalize();
  _ikM.makeBasis(_ikX, _ikY, _ikZ);
  _ikQ2.setFromRotationMatrix(_ikM);

  forearm.quaternion.copy(_ikQ1).invert().multiply(_ikQ2);
}
