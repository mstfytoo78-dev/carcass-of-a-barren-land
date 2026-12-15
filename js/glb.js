import * as THREE from 'three';

// Ultra-lightweight, zero-dependency GLB v2 binary loader for Three.js r160+
// Parses multi-mesh GLB v2 assets (POSITION, NORMAL, TEXCOORD_0, indices) and embedded PBR
// textures (diffuse / ORM / normalMap) with shared GPU geometry & texture caching across 1P/3P/Lobby.

const COMP_ARRAYS = {
  5120: Int8Array,
  5121: Uint8Array,
  5122: Int16Array,
  5123: Uint16Array,
  5125: Uint32Array,
  5126: Float32Array,
};

const TYPE_COUNTS = {
  SCALAR: 1,
  VEC2: 2,
  VEC3: 3,
  VEC4: 4,
  MAT4: 16,
};

function readAccessor(gltf, binBytes, accIdx) {
  const acc = gltf.accessors[accIdx];
  const bv = gltf.bufferViews[acc.bufferView];
  const Ctor = COMP_ARRAYS[acc.componentType];
  const numComp = TYPE_COUNTS[acc.type] || 1;
  const count = acc.count;
  const bpe = Ctor.BYTES_PER_ELEMENT;
  const baseOff = (bv.byteOffset || 0) + (acc.byteOffset || 0);
  const stride = bv.byteStride || 0;

  if (!stride || stride === numComp * bpe) {
    const slice = binBytes.buffer.slice(binBytes.byteOffset + baseOff, binBytes.byteOffset + baseOff + count * numComp * bpe);
    return { array: new Ctor(slice), itemSize: numComp };
  }
  const out = new Ctor(count * numComp);
  const dv = new DataView(binBytes.buffer, binBytes.byteOffset, binBytes.byteLength);
  for (let i = 0; i < count; i++) {
    const elemOff = baseOff + i * stride;
    for (let c = 0; c < numComp; c++) {
      const o = elemOff + c * bpe;
      if (acc.componentType === 5126) out[i * numComp + c] = dv.getFloat32(o, true);
      else if (acc.componentType === 5123) out[i * numComp + c] = dv.getUint16(o, true);
      else if (acc.componentType === 5125) out[i * numComp + c] = dv.getUint32(o, true);
      else if (acc.componentType === 5121) out[i * numComp + c] = dv.getUint8(o);
    }
  }
  return { array: out, itemSize: numComp };
}

function decodeImageTexture(gltf, binBytes, texIdx, isSRGB) {
  if (texIdx === undefined || texIdx === null) return null;
  const texDef = gltf.textures && gltf.textures[texIdx];
  const imgIdx = texDef && texDef.source !== undefined ? texDef.source : texIdx;
  const imgDef = gltf.images && gltf.images[imgIdx];
  if (!imgDef || imgDef.bufferView === undefined) return null;
  if (typeof Image === 'undefined' || typeof Blob === 'undefined' || typeof URL === 'undefined' || !URL.createObjectURL) {
    return null;
  }
  const bv = gltf.bufferViews[imgDef.bufferView];
  const start = bv.byteOffset || 0;
  const bytes = binBytes.subarray(start, start + bv.byteLength);
  const blob = new Blob([bytes], { type: imgDef.mimeType || 'image/jpeg' });
  const url = URL.createObjectURL(blob);

  const tex = new THREE.Texture();
  tex.flipY = false; // glTF 2.0 specification uses top-left UV origin
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  if (isSRGB) tex.colorSpace = THREE.SRGBColorSpace;

  const img = new Image();
  img.onload = () => {
    tex.image = img;
    tex.needsUpdate = true;
    try { URL.revokeObjectURL(url); } catch {}
  };
  img.onerror = () => { try { URL.revokeObjectURL(url); } catch {} };
  img.src = url;
  return tex;
}

export function parseGLB(arrayBuffer) {
  const dv = new DataView(arrayBuffer);
  const magic = dv.getUint32(0, true);
  const version = dv.getUint32(4, true);
  if (magic !== 0x46546c67 || version !== 2) {
    throw new Error(`Invalid GLB header (magic=${magic.toString(16)}, ver=${version})`);
  }

  let offset = 12;
  let gltf = null;
  let binBytes = null;
  const totalLen = dv.getUint32(8, true);
  while (offset < totalLen) {
    const chunkLen = dv.getUint32(offset, true);
    const chunkType = dv.getUint32(offset + 4, true);
    const dataStart = offset + 8;
    if (chunkType === 0x4e4f534a) {
      const jsonSlice = new Uint8Array(arrayBuffer, dataStart, chunkLen);
      gltf = JSON.parse(new TextDecoder('utf-8').decode(jsonSlice));
    } else if (chunkType === 0x004e4942) {
      binBytes = new Uint8Array(arrayBuffer, dataStart, chunkLen);
    }
    offset = dataStart + chunkLen;
  }
  if (!gltf || !binBytes) throw new Error('GLB missing JSON or BIN chunk');

  const materials = (gltf.materials || [{}]).map((mDef) => {
    const pbr = mDef.pbrMetallicRoughness || {};
    const bcf = pbr.baseColorFactor || [1, 1, 1, 1];
    const map = pbr.baseColorTexture ? decodeImageTexture(gltf, binBytes, pbr.baseColorTexture.index, true) : null;
    const orm = pbr.metallicRoughnessTexture ? decodeImageTexture(gltf, binBytes, pbr.metallicRoughnessTexture.index, false) : null;
    const normalMap = mDef.normalTexture ? decodeImageTexture(gltf, binBytes, mDef.normalTexture.index, false) : null;

    const color = new THREE.Color(bcf[0], bcf[1], bcf[2]);
    let roughness = pbr.roughnessFactor !== undefined ? pbr.roughnessFactor : 0.72;
    let metalness = pbr.metallicFactor !== undefined ? pbr.metallicFactor : 0.2;

    // Enhance untextured FBX-exported firearm materials (e.g. M4A1, AKM, Sniper & PKM) so dark gunmetal,
    // satin wood, scope glass & brass/copper ammo links catch crisp sunlit highlights instead of flat black!
    if (!map && !orm && !pbr.baseColorTexture) {
      const mName = String(mDef.name || '').toLowerCase();
      const r = bcf[0], g = bcf[1], b = bcf[2];
      const chroma = Math.max(r, g, b) - Math.min(r, g, b);
      const lum = r * 0.3 + g * 0.59 + b * 0.11;
      if (mName.includes('glass')) {
        color.setRGB(0.14, 0.34, 0.52);
        roughness = 0.12;
        metalness = 0.85;
      } else if (mName.includes('copper') || mName.includes('brass')) {
        roughness = 0.32;
        metalness = 0.78;
        color.setRGB(Math.min(1, r * 2.2 + 0.16), Math.min(1, g * 2.1 + 0.12), Math.min(1, b * 1.4 + 0.04));
      } else if (mName.includes('wood') || (r > b + 0.03 && r > g + 0.01)) {
        // Warm varnished wood furniture (AKM & PKM buttstock/handguard)
        roughness = Math.min(roughness, 0.56);
        metalness = Math.max(metalness, 0.06);
        color.setRGB(Math.min(1, r * 2.0 + 0.08), Math.min(1, g * 2.2 + 0.06), Math.min(1, b * 1.6 + 0.02));
      } else if (mName.includes('green') || (g > r + 0.01 && g > b + 0.01)) {
        // Olive drab / tactical green chassis or PKM ammo box
        roughness = Math.min(roughness, 0.52);
        metalness = Math.max(metalness, 0.22);
        color.setRGB(Math.min(1, r * 2.1 + 0.05), Math.min(1, g * 2.1 + 0.08), Math.min(1, b * 1.8 + 0.04));
      } else if (chroma < 0.025 && lum < 0.28) {
        roughness = Math.min(roughness, 0.42);
        metalness = Math.max(metalness, 0.48);
        color.setRGB(Math.min(1, r * 2.0 + 0.055), Math.min(1, g * 2.0 + 0.058), Math.min(1, b * 2.0 + 0.064));
      } else {
        roughness = Math.min(roughness, 0.50);
        metalness = Math.max(metalness, 0.28);
      }
    }

    const mat = new THREE.MeshStandardMaterial({
      color,
      roughness,
      metalness,
      side: mDef.doubleSided ? THREE.DoubleSide : THREE.FrontSide,
    });
    if (map) mat.map = map;
    if (orm) {
      mat.roughnessMap = orm;
      mat.metalnessMap = orm;
      mat.aoMap = orm;
      mat.aoMapIntensity = 0.65;
    }
    if (normalMap) {
      mat.normalMap = normalMap;
      mat.normalScale.set(0.85, 0.85);
    }
    return mat;
  });

  // Pre-build BufferGeometry primitives once per mesh index (shared cleanly if instanced across nodes)
  const builtMeshes = (gltf.meshes || []).map((mDef) => {
    const prims = [];
    for (const prim of mDef.primitives || []) {
      const geo = new THREE.BufferGeometry();
      const attrs = prim.attributes || {};
      if (attrs.POSITION !== undefined) {
        const a = readAccessor(gltf, binBytes, attrs.POSITION);
        geo.setAttribute('position', new THREE.BufferAttribute(a.array, a.itemSize));
      }
      if (attrs.NORMAL !== undefined) {
        const a = readAccessor(gltf, binBytes, attrs.NORMAL);
        geo.setAttribute('normal', new THREE.BufferAttribute(a.array, a.itemSize));
      }
      if (attrs.TEXCOORD_0 !== undefined) {
        const a = readAccessor(gltf, binBytes, attrs.TEXCOORD_0);
        geo.setAttribute('uv', new THREE.BufferAttribute(a.array, a.itemSize));
        geo.setAttribute('uv1', new THREE.BufferAttribute(a.array, a.itemSize));
      }
      if (prim.indices !== undefined) {
        const a = readAccessor(gltf, binBytes, prim.indices);
        geo.setIndex(new THREE.BufferAttribute(a.array, 1));
      }
      if (!geo.attributes.normal) geo.computeVertexNormals();
      geo.computeBoundingBox();
      geo.computeBoundingSphere();
      const mat = materials[prim.material !== undefined ? prim.material : 0] || materials[0];
      prims.push({ geo, mat });
    }
    return prims;
  });

  const root = new THREE.Group();
  root.name = 'glb_root';
  const hasSkins = Array.isArray(gltf.skins) && gltf.skins.length > 0;
  const nodes = gltf.nodes || [];
  const scenes = gltf.scenes || [];

  // Rigid glTF 2.0 models (Sniper, PKM, Colt, Hatchet) use true hierarchical node matrices/TRS.
  // Skinned FBX-exported models (M4A1, AKM) use bind-pose vertex space per glTF 2.0 spec when unskinned.
  if (!hasSkins && nodes.length > 0 && scenes.length > 0) {
    const sceneDef = scenes[gltf.scene || 0] || scenes[0];
    const tmpMat = new THREE.Matrix4();
    const buildNode = (ni) => {
      const nDef = nodes[ni];
      if (!nDef) return null;
      const grp = new THREE.Group();
      if (nDef.name) grp.name = nDef.name;
      if (Array.isArray(nDef.matrix) && nDef.matrix.length === 16) {
        tmpMat.fromArray(nDef.matrix);
        tmpMat.decompose(grp.position, grp.quaternion, grp.scale);
      } else {
        if (nDef.translation) grp.position.set(nDef.translation[0], nDef.translation[1], nDef.translation[2]);
        if (nDef.rotation) grp.quaternion.set(nDef.rotation[0], nDef.rotation[1], nDef.rotation[2], nDef.rotation[3]);
        if (nDef.scale) grp.scale.set(nDef.scale[0], nDef.scale[1], nDef.scale[2]);
      }
      if (nDef.mesh !== undefined && builtMeshes[nDef.mesh]) {
        for (const { geo, mat } of builtMeshes[nDef.mesh]) {
          const mesh = new THREE.Mesh(geo, mat);
          mesh.castShadow = true;
          mesh.receiveShadow = true;
          grp.add(mesh);
        }
      }
      if (Array.isArray(nDef.children)) {
        for (const ch of nDef.children) {
          const childObj = buildNode(ch);
          if (childObj) grp.add(childObj);
        }
      }
      return grp;
    };
    for (const rootIdx of sceneDef.nodes || []) {
      const obj = buildNode(rootIdx);
      if (obj) root.add(obj);
    }
  } else {
    for (const prims of builtMeshes) {
      for (const { geo, mat } of prims) {
        const mesh = new THREE.Mesh(geo, mat);
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        root.add(mesh);
      }
    }
  }
  return root;
}

const _glbCache = new Map();

export function loadGLB(url) {
  if (_glbCache.has(url)) return _glbCache.get(url);
  if (typeof fetch !== 'function') return Promise.resolve(null);
  const p = fetch(url)
    .then((r) => {
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      return r.arrayBuffer();
    })
    .then((buf) => parseGLB(buf))
    .catch((err) => {
      console.warn('GLB load fallback:', url, err && err.message ? err.message : err);
      return null;
    });
  _glbCache.set(url, p);
  return p;
}

// Exact millimeter-measured alignments for all 6 real 3D GLB weapon models:
// Every model is aligned so its barrel / cutting blade faces forward (-Z), UP is +Y,
// and its rear pistol grip & front handguard sit dead-center inside the player's hands in 1P, 3P & Lobby!
export const WEAPON_GLB_CONFIG = {
  axe: {
    url: './assets/camping-hatchet.glb',
    name: 'camping_hatchet_3d',
    rotY: Math.PI,
    scale: 0.365,
    pos: [0, 0.085, -0.028],
  },
  pistol: {
    url: './assets/colt-handgun.glb',
    name: 'colt_handgun_3d',
    rotY: Math.PI / 2,
    scale: 0.92,
    pos: [0, -0.065, -0.049],
  },
  m4: {
    url: './assets/m4a1.glb',
    name: 'm4a1_rifle_3d',
    rotY: Math.PI / 2,
    scale: 0.0074,
    pos: [0, 0.010, -0.106],
  },
  rifle: {
    url: './assets/akm.glb',
    name: 'akm_rifle_3d',
    rotY: Math.PI / 2,
    scale: 0.00425,
    pos: [0, -0.009, -0.119],
  },
  sniper: {
    url: './assets/sniper.glb',
    name: 'sniper_rifle_3d',
    rotY: Math.PI / 2,
    scale: 0.145,
    pos: [0, -0.015, 0.045],
  },
  m60: {
    url: './assets/pkm.glb',
    name: 'pkm_lmg_3d',
    rotY: Math.PI,
    scale: 0.92,
    pos: [0, 0.042, -0.175],
  },
  machete: {
    url: './assets/cleaver.glb',
    name: 'cleaver_3d',
    // This model's own authored axes don't line up with a simple yaw like the other weapons
    // (its blade was exported thin along local Z with its length running diagonally across X/Y),
    // so all three axes were solved by PCA on the real mesh vertices to bring blade-tip-up/
    // handle-down/edge-thin-sideways in line with the +Y up, -Z forward convention.
    rotX: -2.246594833087647,
    rotY: 1.5707866713483598,
    rotZ: 0,
    scale: 0.08,
    pos: [0, 0.083, 0.025],
  },
};

const _weaponTemplates = {};
const _weaponPromises = {};

export function preloadWeaponGLB(id) {
  const cfg = WEAPON_GLB_CONFIG[id];
  if (!cfg) return Promise.resolve(null);
  if (_weaponPromises[id]) return _weaponPromises[id];
  _weaponPromises[id] = loadGLB(cfg.url).then((root) => {
    if (root) _weaponTemplates[id] = root;
    return root;
  });
  return _weaponPromises[id];
}

export function preloadAllWeaponGLBs() {
  return Promise.all(Object.keys(WEAPON_GLB_CONFIG).map((id) => preloadWeaponGLB(id)));
}

export function cloneAlignedWeaponGLB(id, template) {
  const cfg = WEAPON_GLB_CONFIG[id];
  if (!cfg) return null;
  const src = template || _weaponTemplates[id];
  if (!src) return null;
  const wrap = new THREE.Group();
  wrap.name = cfg.name;
  const clone = src.clone(true);
  clone.rotation.set(cfg.rotX || 0, cfg.rotY || 0, cfg.rotZ || 0);
  clone.scale.setScalar(cfg.scale);
  clone.position.set(cfg.pos[0], cfg.pos[1], cfg.pos[2]);
  clone.traverse((n) => {
    if (n.isMesh) {
      n.castShadow = true;
      n.receiveShadow = true;
      n.userData.sharedGLB = true;
    }
  });
  wrap.add(clone);
  return wrap;
}

export function isWeaponGLBLoaded(id) {
  return !!_weaponTemplates[id];
}

export function setWeaponGLBTemplateForTest(id, root) {
  _weaponTemplates[id] = root;
}

// Backwards-compatible Hatchet exports
export const HATCHET_GLB_URL = WEAPON_GLB_CONFIG.axe.url;
export const preloadHatchet = () => preloadWeaponGLB('axe');
export const cloneAlignedHatchet = (tpl) => cloneAlignedWeaponGLB('axe', tpl);
export const setHatchetTemplateForTest = (root) => setWeaponGLBTemplateForTest('axe', root);
