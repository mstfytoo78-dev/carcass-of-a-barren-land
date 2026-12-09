import * as THREE from 'three';
import { mulberry32, hash2, smoothstep } from './utils.js';
import { WATER } from './terrain.js';

const CHUNK = 24;

function bladeClump() {
  // 3 tapered blades crossing each other; position.y in [0,1]
  const pos = [], idx = [];
  const prof = [[0, 0.07], [0.35, 0.06], [0.7, 0.035], [1, 0]];
  for (let b = 0; b < 3; b++) {
    const a = (b / 3) * Math.PI + b * 0.3;
    const ca = Math.cos(a), sa = Math.sin(a);
    const ox = Math.cos(a * 2.3) * 0.08, oz = Math.sin(a * 1.7) * 0.08;
    const lean = 0.12 + b * 0.05;
    const base = pos.length / 3;
    const hs = 0.8 + b * 0.12;
    for (const [y, w] of prof) {
      const yy = y * hs;
      const lx = ox + sa * lean * y * y, lz = oz - ca * lean * y * y;
      if (w > 0) {
        pos.push(lx - ca * w, yy, lz - sa * w, lx + ca * w, yy, lz + sa * w);
      } else {
        pos.push(lx, yy, lz);
      }
    }
    // indices: pairs (0,1)(2,3)(4,5) then tip 6
    idx.push(base, base + 1, base + 2, base + 1, base + 3, base + 2);
    idx.push(base + 2, base + 3, base + 4, base + 3, base + 5, base + 4);
    idx.push(base + 4, base + 5, base + 6);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeBoundingSphere();
  return g;
}

export class Grass {
  constructor(scene, terrain, sky, quality) {
    this.scene = scene; this.terrain = terrain; this.sky = sky;
    this.R = quality.grassR;
    this.perChunk = quality.grassN;
    this.geo = bladeClump();
    this.uniforms = {
      uTime: { value: 0 },
      uPlayer: { value: new THREE.Vector3() },
      uLightColor: { value: new THREE.Color() },
      uAmbient: { value: new THREE.Color() },
      uLightDir: { value: new THREE.Vector3(0, 1, 0) },
      uFogColor: { value: new THREE.Color() },
      uFogNear: { value: 50 },
      uFogFar: { value: 300 },
      uFade: { value: (this.R + 0.3) * CHUNK },
    };
    this.mat = new THREE.ShaderMaterial({
      uniforms: this.uniforms,
      side: THREE.DoubleSide,
      vertexShader: /* glsl */`
        uniform float uTime, uFade; uniform vec3 uPlayer;
        varying float vH; varying vec3 vCol; varying float vDepth; varying float vFade;
        void main(){
          vec4 wp = modelMatrix * instanceMatrix * vec4(position, 1.0);
          float h = position.y;
          float w = sin(uTime*1.7 + wp.x*0.13 + wp.z*0.09)*0.55 + sin(uTime*2.9 + wp.x*0.37 - wp.z*0.21)*0.25;
          float hh = h*h;
          wp.x += w*hh*0.22; wp.z += w*hh*0.12;
          vec2 dp = wp.xz - uPlayer.xz; float d = length(dp);
          float push = (1.0 - smoothstep(0.0, 1.3, d)) * hh;
          wp.xz += (dp/(d+0.001)) * push * 0.55; wp.y -= push*0.35;
          float dc = length(wp.xz - cameraPosition.xz);
          vFade = 1.0 - smoothstep(uFade*0.7, uFade, dc);
          wp.y -= (1.0 - vFade) * 0.8;
          vH = h;
          #ifdef USE_INSTANCING_COLOR
            vCol = instanceColor;
          #else
            vCol = vec3(0.3,0.5,0.15);
          #endif
          vec4 mv = viewMatrix * wp;
          vDepth = -mv.z;
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: /* glsl */`
        uniform vec3 uLightColor, uAmbient, uFogColor, uLightDir; uniform float uFogNear, uFogFar;
        varying float vH; varying vec3 vCol; varying float vDepth; varying float vFade;
        void main(){
          vec3 base = vCol * mix(0.32, 1.12, vH);
          float diff = 0.45 + 0.55*max(uLightDir.y, 0.0);
          vec3 col = base * (uAmbient*0.3183 + uLightColor*diff*0.3183);
          col += vCol * uLightColor * 0.05 * vH * vH;
          float f = smoothstep(uFogNear, uFogFar, vDepth);
          col = mix(col, uFogColor, f);
          gl_FragColor = vec4(col, 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    });
    this.chunks = new Map();
    this.pool = [];
    this.chunkBudget = 2;
    this.center = { x: 1e9, z: 1e9 };
    this.cA = new THREE.Color(0x3d6a1f); this.cB = new THREE.Color(0x6f8f30); this.cDry = new THREE.Color(0xa59a52);
    this._m = new THREE.Matrix4();
    this._q = new THREE.Quaternion();
    this._s = new THREE.Vector3();
    this._p = new THREE.Vector3();
    this._up = new THREE.Vector3(0, 1, 0);
    this._col = new THREE.Color();
  }

  // Dispose unused pooled InstancedMeshes to relieve GPU/JS RAM!
  trimPool() {
    let freed = 0;
    while (this.pool.length > 2) {
      const mesh = this.pool.pop();
      this.scene.remove(mesh);
      if (mesh.dispose) mesh.dispose();
      freed++;
    }
    return freed;
  }

  _fill(mesh, cx, cz) {
    const t = this.terrain;
    const rng = mulberry32((cx * 7919) ^ (cz * 104729) ^ 0x5bd1e995);
    const m = this._m, q = this._q, s = this._s, p = this._p, up = this._up, col = this._col;
    const x0 = cx * CHUNK, z0 = cz * CHUNK;
    let n = 0;
    const tries = this.perChunk * 1.6;
    for (let k = 0; k < tries && n < this.perChunk; k++) {
      const x = x0 + rng() * CHUNK, z = z0 + rng() * CHUNK;
      const { snow, desert } = t.biomeWeights(x, z);
      if (snow > 0.55) continue;
      if (desert > 0.55 && rng() < 0.82) continue;
      const patch = t.n2(x * 0.04, z * 0.04);
      if (patch < -0.35 && rng() < 0.8) continue;
      const h = t.getHeight(x, z);
      if (h < WATER + 0.9 || h > 52) continue;
      if (t.roadDist(x, z) < 6) continue;
      if (!t.isClear(x, z, -1)) continue;
      if (t.slope(x, z) > 0.75) continue;
      q.setFromAxisAngle(up, rng() * Math.PI * 2);
      const tall = (0.45 + rng() * 0.45 + Math.max(0, patch) * 0.6) * (desert > 0.5 ? 0.65 : 1);
      const wd = 0.8 + rng() * 0.5;
      s.set(wd, tall, wd);
      p.set(x - (x0 + CHUNK / 2), h - 0.05, z - (z0 + CHUNK / 2));
      m.compose(p, q, s);
      mesh.setMatrixAt(n, m);
      const dry = smoothstep(0.3, 0.8, t.n3(x * 0.008 + 50, z * 0.008));
      col.copy(this.cA).lerp(this.cB, rng()).lerp(this.cDry, Math.min(1, dry * 0.5 + desert * 0.85 + (rng() < 0.06 ? 0.5 : 0)));
      mesh.setColorAt(n, col);
      n++;
    }
    mesh.userData.full = n;
    mesh.count = n;
    mesh.position.set(x0 + CHUNK / 2, 0, z0 + CHUNK / 2);
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    mesh.boundingSphere = null;
    mesh.updateMatrixWorld(true);
    if (n > 0) mesh.computeBoundingSphere();
  }

  applyGraphics(grassR, grassDensityScale = 1) {
    this.R = grassR;
    this.densityScale = grassDensityScale;
    this.uniforms.uFade.value = (this.R + 0.3) * CHUNK;
    this.center = { x: 1e9, z: 1e9 };
  }

  update(dt, playerPos, camPos) {
    const u = this.uniforms;
    u.uTime.value += dt;
    u.uPlayer.value.copy(playerPos);
    u.uLightColor.value.copy(this.sky.lightColor);
    u.uAmbient.value.copy(this.sky.ambient);
    u.uLightDir.value.copy(this.sky.lightDir);
    const fog = this.scene.fog;
    u.uFogColor.value.copy(fog.color); u.uFogNear.value = fog.near; u.uFogFar.value = fog.far;

    const ccx = Math.floor(camPos.x / CHUNK), ccz = Math.floor(camPos.z / CHUNK);
    const needRebuild = ccx !== this.center.x || ccz !== this.center.z;
    if (!needRebuild && (!this._pending || this._pending.length === 0)) return;

    const R = this.R;
    const dens = this.densityScale !== undefined ? this.densityScale : 1;
    if (needRebuild) {
      this.center = { x: ccx, z: ccz };
      const need = new Set();
      for (let dz = -R; dz <= R; dz++) for (let dx = -R; dx <= R; dx++) {
        if (dx * dx + dz * dz > (R + 0.5) * (R + 0.5)) continue;
        need.add(`${ccx + dx},${ccz + dz}`);
      }
      for (const [k, mesh] of this.chunks) {
        if (!need.has(k)) { this.chunks.delete(k); mesh.visible = false; this.pool.push(mesh); }
      }
      this._pending = [];
      for (const k of need) {
        const [cx, cz] = k.split(',').map(Number);
        const mesh = this.chunks.get(k);
        if (!mesh) {
          this._pending.push([k, cx, cz, (cx - ccx) ** 2 + (cz - ccz) ** 2]);
        } else {
          const d = Math.max(Math.abs(cx - ccx), Math.abs(cz - ccz));
          mesh.count = Math.floor(mesh.userData.full * dens * (d <= 1 ? 1 : d === 2 ? 0.55 : 0.3));
          mesh.visible = mesh.count > 0;
        }
      }
      this._pending.sort((a, b) => a[3] - b[3]); // closest chunks first
    }

    // Build at most chunkBudget (1 in Ultra-Smooth/RAM Saver, 2 in Standard) chunks per frame!
    let budget = this.chunkBudget || 2;
    while (this._pending && this._pending.length > 0 && budget > 0) {
      const [k, cx, cz] = this._pending.shift();
      if (this.chunks.has(k)) continue;
      let mesh = this.pool.pop();
      if (!mesh) {
        mesh = new THREE.InstancedMesh(this.geo, this.mat, this.perChunk);
        mesh.setColorAt(0, new THREE.Color());
        this.scene.add(mesh);
      }
      this._fill(mesh, cx, cz);
      const d = Math.max(Math.abs(cx - ccx), Math.abs(cz - ccz));
      mesh.count = Math.floor(mesh.userData.full * dens * (d <= 1 ? 1 : d === 2 ? 0.55 : 0.3));
      mesh.visible = mesh.count > 0;
      this.chunks.set(k, mesh);
      budget--;
    }
  }
}
