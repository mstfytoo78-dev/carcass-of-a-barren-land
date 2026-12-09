import * as THREE from 'three';

// Ultra-lightweight, zero-dependency GLB v2 binary loader for Three.js r160+
// Parses meshes (POSITION, NORMAL, TEXCOORD_0, indices) and embedded PBR textures
// (baseColor / ORM metallicRoughness / normalMap) with shared GPU geometry & texture caching.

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

    const mat = new THREE.MeshStandardMaterial({
      color: new THREE.Color(bcf[0], bcf[1], bcf[2]),
      roughness: pbr.roughnessFactor !== undefined ? pbr.roughnessFactor : 0.72,
      metalness: pbr.metallicFactor !== undefined ? pbr.metallicFactor : 0.2,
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

  const root = new THREE.Group();
  root.name = 'glb_root';
  const meshes = gltf.meshes || [];
  for (let mi = 0; mi < meshes.length; mi++) {
    const mDef = meshes[mi];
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
      const mesh = new THREE.Mesh(geo, mat);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      root.add(mesh);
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

export const HATCHET_GLB_URL = './assets/camping-hatchet.glb';
let _hatchetTemplate = null;
let _hatchetPromise = null;

export function preloadHatchet() {
  if (_hatchetPromise) return _hatchetPromise;
  _hatchetPromise = loadGLB(HATCHET_GLB_URL).then((root) => {
    if (root) _hatchetTemplate = root;
    return root;
  });
  return _hatchetPromise;
}

// Clones the cached 3D Camping Hatchet model aligned so:
// - Cutting edge faces forward (-Z)
// - Curved ergonomic grip sits centered directly inside the player's fingers (y = -0.08, z = 0)
// - Total length ~0.69m (fits naturally in both 1st-person and 3rd-person combat/chopping poses!)
export function cloneAlignedHatchet(template) {
  const src = template || _hatchetTemplate;
  if (!src) return null;
  const wrap = new THREE.Group();
  wrap.name = 'camping_hatchet_3d';
  const clone = src.clone(true);
  // Share cached geometry & materials across 1P & 3P instances -> zero extra VRAM!
  clone.rotation.y = Math.PI;
  clone.scale.setScalar(0.365);
  clone.position.set(0, 0.085, -0.028);
  clone.traverse((n) => {
    if (n.isMesh) {
      n.castShadow = true;
      n.receiveShadow = true;
    }
  });
  wrap.add(clone);
  return wrap;
}

export function setHatchetTemplateForTest(root) {
  _hatchetTemplate = root;
}
