import * as THREE from 'three';
import { smoothstep, clamp, canvasTexture, isCelestialOccluded3D } from './utils.js';

// 5-tier Shadow Presets (إيقاف -> أخف ظل -> متوسط -> عالي -> أقوى ظل)
// Uses tight player-centered frustums + 1024..2048 PCFSoft shadow maps so shadows are NEVER blocky/pixelated!
// Spread widened so each tier reads as a clearly distinct step on a phone screen (was a subtle
// gradient that made the setting feel like it wasn't doing anything): low is now visibly crude
// (smaller map, heavy blur) and ultra visibly crisp (bigger map, tight frustum, near-zero blur).
export const SHADOW_LEVELS = {
  off:    { key: 'off',    enabled: false, size: 512,  range: 28, radius: 1.0, strength: 0.0,  dirMul: 1.00, ambMul: 1.00, type: THREE.PCFSoftShadowMap },
  low:    { key: 'low',    enabled: true,  size: 512,  range: 30, radius: 4.2, strength: 0.22, dirMul: 0.86, ambMul: 1.34, type: THREE.PCFSoftShadowMap },
  medium: { key: 'medium', enabled: true,  size: 1024, range: 36, radius: 2.3, strength: 0.55, dirMul: 1.08, ambMul: 0.96, type: THREE.PCFSoftShadowMap },
  high:   { key: 'high',   enabled: true,  size: 2048, range: 38, radius: 1.2, strength: 0.84, dirMul: 1.30, ambMul: 0.68, type: THREE.PCFSoftShadowMap },
  ultra:  { key: 'ultra',  enabled: true,  size: 3072, range: 26, radius: 0.6, strength: 1.00, dirMul: 1.52, ambMul: 0.46, type: THREE.PCFSoftShadowMap },
};

export function normalizeShadowLevel(v) {
  if (v === false || v === 0 || v === '0' || v === 'off') return 'off';
  if (v === true || v === 1 || v === '1') return 'medium';
  return SHADOW_LEVELS[v] ? v : 'medium';
}

// time: 0 = midnight, 0.25 = sunrise, 0.5 = noon, 0.75 = sunset
const C = (h) => new THREE.Color(h);
const PAL = {
  dayZ: C(0x2f6fc9), dayH: C(0xa9cff0),
  setZ: C(0x2b3a6b), setH: C(0xf0884a),
  nightZ: C(0x02040b), nightH: C(0x0a1324),
  bloodZ: C(0x0a0103), bloodH: C(0x3a0808),
};

export class Sky {
  constructor(scene, quality) {
    this.scene = scene;
    this.time = 0.3;
    this.day = 1;
    this.dayLength = 720; // seconds for a full 24h cycle
    this.sunDir = new THREE.Vector3();
    this.moonDir = new THREE.Vector3();
    this.lightDir = new THREE.Vector3(0, 1, 0);
    this.lightColor = new THREE.Color();
    this.ambient = new THREE.Color();
    this.fogColor = new THREE.Color();
    this.isNight = false;
    this.bloodMoon = false;
    this.elapsed = 0;
    this.shadowLevel = 'medium';
    this.shadowStrength = 0.55;
    this.shadowDirMul = 1.08;
    this.shadowAmbMul = 0.96;
    this.shadowRange = 36;
    this.shadowSize = 1024;
    this.hdr = false;
    this.sunGlare = 0;
    this._exposure = 1.08;
    this._flareVis = 0;
    this.flareState = { active: false, kind: 'none', strength: 0, sx: 0.5, sy: 0.5, occluded: false };

    const uniforms = {
      uSunDir: { value: new THREE.Vector3() },
      uMoonDir: { value: new THREE.Vector3() },
      uZenith: { value: new THREE.Color() },
      uHorizon: { value: new THREE.Color() },
      uSunColor: { value: new THREE.Color() },
      uMoonGlow: { value: new THREE.Color() },
      uCloudColor: { value: new THREE.Color() },
      uStars: { value: 0 },
      uTime: { value: 0 },
      uStarRot: { value: 0 },
      uFastSky: { value: 0 },
      uHdr: { value: 0 },
    };
    this.uniforms = uniforms;
    // Pre-allocated scratch objects (ZERO per-frame garbage allocations!)
    this._cWhite = new THREE.Color(1, 1, 1);
    this._cDayTint = new THREE.Color(0xcfe3ff);
    this._cNightGnd = new THREE.Color(0x0a0a10);
    this._cCaveFog = new THREE.Color(0x030406);
    this._cTmp = new THREE.Color();
    this._vTmp = new THREE.Vector3();
    this._camFwd = new THREE.Vector3();
    this._projV = new THREE.Vector3();
    this._snapCenter = new THREE.Vector3();

    const mat = new THREE.ShaderMaterial({
      uniforms, side: THREE.BackSide, depthWrite: false, fog: false,
      vertexShader: /* glsl */`
        varying vec3 vDir;
        void main(){
          vDir = normalize(position);
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0);
        }`,
      fragmentShader: /* glsl */`
        varying vec3 vDir;
        uniform vec3 uSunDir, uMoonDir, uZenith, uHorizon, uSunColor, uMoonGlow, uCloudColor;
        uniform float uStars, uTime, uStarRot, uFastSky, uHdr;
        float hash(vec3 p){ p = fract(p*0.3183099 + 0.1); p *= 17.0; return fract(p.x*p.y*p.z*(p.x+p.y+p.z)); }
        float h2(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7)))*43758.5453); }
        float vnoise(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.0-2.0*f);
          return mix(mix(h2(i),h2(i+vec2(1,0)),f.x), mix(h2(i+vec2(0,1)),h2(i+vec2(1,1)),f.x), f.y); }
        float fbm(vec2 p){
          float s = vnoise(p) * 0.5; p = p*2.03 + vec2(1.7,9.2);
          s += vnoise(p) * 0.25;
          if (uFastSky > 0.5) return s * 1.25;
          p = p*2.03 + vec2(1.7,9.2); s += vnoise(p) * 0.125;
          p = p*2.03 + vec2(1.7,9.2); s += vnoise(p) * 0.0625;
          p = p*2.03 + vec2(1.7,9.2); s += vnoise(p) * 0.03125;
          return s;
        }
        void main(){
          vec3 d = normalize(vDir);
          float h = d.y;
          vec3 col = mix(uHorizon, uZenith, pow(clamp(h,0.0,1.0), 0.45));
          if (h < 0.0) col = mix(uHorizon, uHorizon*0.35, clamp(-h*5.0,0.0,1.0));
          float hdrBoost = 1.0 + uHdr * 0.75;
          float sd = max(dot(d, uSunDir), 0.0);
          col += uSunColor * (pow(sd, 6.0)*0.24 + pow(sd, 55.0)*0.68) * hdrBoost;
          col += uSunColor * smoothstep(0.9990, 0.9996, sd) * (6.2 * hdrBoost);
          float md = max(dot(d, uMoonDir), 0.0);
          col += uMoonGlow * (pow(md, 22.0)*0.38 + pow(md, 280.0)*0.72) * hdrBoost;
          if (uStars > 0.01 && h > 0.0) {
            float c = cos(uStarRot), s = sin(uStarRot);
            vec3 sdir = vec3(c*d.x - s*d.y, s*d.x + c*d.y, d.z);
            vec3 p = sdir * 260.0;
            vec3 cell = floor(p);
            float r = hash(cell);
            if (r > 0.993) {
              vec3 cp = cell + 0.5 + (vec3(hash(cell+1.3), hash(cell+2.7), hash(cell+4.1)) - 0.5) * 0.5;
              float dist = length(p - cp);
              float tw = 0.65 + 0.35*sin(uTime*2.5 + r*400.0);
              vec3 sc = mix(vec3(0.8,0.85,1.0), vec3(1.0,0.9,0.7), hash(cell+7.0));
              col += sc * smoothstep(0.32, 0.0, dist) * uStars * tw * (2.2 + uHdr * 1.1) * smoothstep(0.0, 0.15, h);
            }
          }
          if (h > 0.0) {
            vec2 uv = d.xz / (h + 0.12) * 1.3 + vec2(uTime*0.006, uTime*0.0025);
            float cl = fbm(uv);
            cl = smoothstep(0.48, 0.78, cl) * smoothstep(0.0, 0.2, h);
            vec3 cc = uCloudColor + uSunColor * pow(sd, 4.0) * (0.42 + uHdr * 0.28);
            col = mix(col, cc, cl * 0.85);
          }
          if (uHdr > 0.5) {
            float luma = dot(col, vec3(0.299, 0.587, 0.114));
            col = mix(vec3(luma), col, 1.18);
          }
          gl_FragColor = vec4(col, 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    });
    this.dome = new THREE.Mesh(new THREE.SphereGeometry(950, 24, 14), mat);
    this.dome.renderOrder = -10;
    this.dome.frustumCulled = false;
    scene.add(this.dome);

    // moon with crater texture
    const moonTex = canvasTexture(256, 256, (ctx, w, h) => {
      ctx.fillStyle = '#d8d8d0'; ctx.fillRect(0, 0, w, h);
      for (let i = 0; i < 70; i++) {
        const x = Math.random() * w, y = Math.random() * h, r = 3 + Math.random() * 22;
        ctx.fillStyle = `rgba(${120 + Math.random() * 40},${120 + Math.random() * 40},${115 + Math.random() * 40},${0.25 + Math.random() * 0.4})`;
        ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
      }
    }, false);
    this.moonMat = new THREE.MeshBasicMaterial({ map: moonTex, fog: false, transparent: true });
    this.moon = new THREE.Mesh(new THREE.SphereGeometry(28, 18, 12), this.moonMat);
    this.moon.renderOrder = -9;
    scene.add(this.moon);

    // sun sprite (bright core visible through glow)
    const sunTex = canvasTexture(128, 128, (ctx, w, h) => {
      const g = ctx.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2);
      g.addColorStop(0, 'rgba(255,255,240,1)'); g.addColorStop(0.25, 'rgba(255,240,200,0.9)');
      g.addColorStop(0.5, 'rgba(255,200,120,0.25)'); g.addColorStop(1, 'rgba(255,160,80,0)');
      ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
    }, false);
    this.sun = new THREE.Sprite(new THREE.SpriteMaterial({ map: sunTex, fog: false, depthWrite: false, blending: THREE.AdditiveBlending, transparent: true }));
    this.sun.scale.set(140, 140, 1);
    this.sun.renderOrder = -9;
    scene.add(this.sun);

    // lights
    this.light = new THREE.DirectionalLight(0xffffff, 3);
    this.light.shadow.bias = -0.00038;
    this.light.shadow.normalBias = 0.032;
    scene.add(this.light);
    scene.add(this.light.target);
    this.hemi = new THREE.HemisphereLight(0xbcd8ff, 0x4a4030, 1);
    scene.add(this.hemi);
    scene.fog = new THREE.Fog(0xa9cff0, 60, quality.viewDist);
    this.applyGraphics(quality.shadowLevel || quality.shadows, quality.shadowSize, quality.shadowRange, quality.viewDist, !!quality.hdr);
  }

  setFastMode(fast) {
    if (this.uniforms && this.uniforms.uFastSky) {
      this.uniforms.uFastSky.value = fast ? 1.0 : 0.0;
    }
  }

  applyGraphics(shadowLevelOrBool, shadowSize, shadowRange, viewDist, hdr = false) {
    const lvlKey = normalizeShadowLevel(shadowLevelOrBool);
    const preset = SHADOW_LEVELS[lvlKey] || SHADOW_LEVELS.medium;
    this.shadowLevel = lvlKey;
    this.shadowStrength = preset.strength;
    this.shadowDirMul = preset.dirMul;
    this.shadowAmbMul = preset.ambMul;
    this.hdr = !!hdr;
    if (this.uniforms && this.uniforms.uHdr) {
      this.uniforms.uHdr.value = this.hdr ? 1.0 : 0.0;
    }
    this.viewDist = viewDist;
    this.light.castShadow = preset.enabled;
    const effSize = shadowSize || preset.size;
    const effRange = shadowRange || preset.range;
    this.shadowSize = effSize;
    this.shadowRange = effRange;
    if (preset.enabled) {
      if (this.light.shadow.mapSize.width !== effSize) {
        this.light.shadow.mapSize.set(effSize, effSize);
      }
      // Dispose existing shadow map target so size / filter changes take effect immediately in-game!
      if (this.light.shadow.map) {
        this.light.shadow.map.dispose();
        this.light.shadow.map = null;
      }
      this.light.shadow.radius = preset.radius;
      this.light.shadow.bias = -0.00024;
      this.light.shadow.normalBias = effSize >= 2048 ? 0.014 : 0.020;
      const s = effRange;
      Object.assign(this.light.shadow.camera, { left: -s, right: s, top: s, bottom: -s, near: 1, far: 320 });
      this.light.shadow.camera.updateProjectionMatrix();
    }
  }

  get hours() { return this.time * 24; }
  clockString() {
    const h = Math.floor(this.hours), m = Math.floor((this.hours - h) * 60);
    return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
  }
  skipToMorning() {
    if (this.time >= 0.5) this.day++;
    this.time = 0.27;
  }
  get nightIndex() { return this.time >= 0.5 ? this.day : this.day - 1; }

  update(dt, center, caveDark = 0) {
    this.elapsed += dt;
    this.time += dt / this.dayLength;
    if (this.time >= 1) { this.time -= 1; this.day++; }
    this._caveDark = (this._caveDark || 0) + (clamp(caveDark || 0, 0, 1) - (this._caveDark || 0)) * Math.min(1, dt * 5.5);
    const cd = this._caveDark;
    this.inCave = cd > 0.25;
    const ang = (this.time - 0.25) * Math.PI * 2;
    this.sunDir.set(Math.cos(ang), Math.sin(ang), 0.35).normalize();
    this.moonDir.set(-Math.cos(ang), -Math.sin(ang), -0.25).normalize();
    const sy = this.sunDir.y, my = this.moonDir.y;
    this.isNight = sy < -0.04;
    const ni = this.nightIndex;
    this.bloodMoon = this.isNight && ni > 0 && ni % 5 === 0;

    // sky palette (zero allocations!)
    const z = this.uniforms.uZenith.value, hz = this.uniforms.uHorizon.value;
    if (sy > 0) {
      const t = smoothstep(0, 0.3, sy);
      z.copy(PAL.setZ).lerp(PAL.dayZ, t); hz.copy(PAL.setH).lerp(PAL.dayH, t);
    } else {
      const t = smoothstep(0, -0.22, sy);
      const nz = this.bloodMoon ? PAL.bloodZ : PAL.nightZ, nh = this.bloodMoon ? PAL.bloodH : PAL.nightH;
      z.copy(PAL.setZ).lerp(nz, t); hz.copy(PAL.setH).lerp(nh, t);
    }
    const sunUp = smoothstep(-0.08, 0.15, sy);
    const sunset = 1 - smoothstep(0.0, 0.35, Math.abs(sy));
    this.uniforms.uSunColor.value.setRGB(1.0, 0.75 + 0.2 * (1 - sunset), 0.45 + 0.45 * (1 - sunset)).multiplyScalar(sunUp);
    this.uniforms.uSunDir.value.copy(this.sunDir);
    this.uniforms.uMoonDir.value.copy(this.moonDir);
    const moonUp = smoothstep(-0.05, 0.1, my);
    this.uniforms.uMoonGlow.value.setHex(this.bloodMoon ? 0xff3020 : 0x9fb6e0).multiplyScalar(moonUp);
    this.uniforms.uStars.value = smoothstep(0.05, -0.2, sy);
    this.uniforms.uTime.value = this.elapsed;
    this.uniforms.uStarRot.value = ang * 0.5;
    const cloud = this.uniforms.uCloudColor.value;
    cloud.copy(hz).lerp(this._cWhite, sunUp * 0.7).multiplyScalar(0.5 + sunUp * 0.6);

    this.dome.position.copy(center);
    this.moon.position.copy(center).addScaledVector(this.moonDir, 800);
    this.moon.lookAt(center);
    this.moonMat.color.setHex(this.bloodMoon ? 0xff4a3a : 0xffffff);
    this.moonMat.opacity = clamp(0.25 + moonUp, 0, 1) * (1 - sunUp * 0.6);
    this.sun.position.copy(center).addScaledVector(this.sunDir, 800);
    this.sun.material.opacity = sunUp;

    // Main directional light scales cleanly from Lightest Shadow (low: soft fill) -> Strongest Shadow (ultra: deep crisp contrast!)
    const useSun = sy > my;
    const dir = useSun ? this.sunDir : this.moonDir;
    this.lightDir.copy(dir);
    const dirBoost = (this.shadowDirMul || 1.0) * (this.hdr ? 1.12 : 1.0);
    let intensity;
    const lc = this._cTmp;
    if (useSun) {
      intensity = sunUp * 3.15 * dirBoost;
      lc.setRGB(1, 0.8 + 0.18 * (1 - sunset), 0.6 + 0.35 * (1 - sunset));
    } else {
      intensity = moonUp * (this.bloodMoon ? 0.95 : 0.78) * dirBoost;
      lc.setHex(this.bloodMoon ? 0xff5544 : 0x8fa8e0);
    }
    intensity *= (1 - cd * 0.96);
    this.light.color.copy(lc);
    this.light.intensity = intensity;
    this.lightColor.copy(lc).multiplyScalar(intensity);

    // Snap directional shadow target to texel increments -> zero shimmering/crawling shadow edges!
    const texel = (this.shadowRange * 2) / Math.max(512, this.shadowSize);
    this._snapCenter.set(
      Math.round(center.x / texel) * texel,
      Math.round(center.y / texel) * texel,
      Math.round(center.z / texel) * texel
    );
    this._vTmp.copy(this._snapCenter).addScaledVector(dir, 140);
    this.light.position.copy(this._vTmp);
    this.light.target.position.copy(this._snapCenter);
    this.light.target.updateMatrixWorld();

    const dayAmt = smoothstep(-0.15, 0.25, sy);
    this.hemi.color.copy(z).lerp(this._cDayTint, dayAmt * 0.5);
    this.hemi.groundColor.setHex(0x3d3426).lerp(this._cNightGnd, 1 - dayAmt);
    const ambScale = this.shadowAmbMul || 1.0;
    const baseHemi = (0.55 + dayAmt * 0.92 + (this.isNight ? 0.42 : 0)) * ambScale;
    this.hemi.intensity = baseHemi * (1 - cd * 0.90) + cd * 0.04;
    this.ambient.copy(this.hemi.color).lerp(this.hemi.groundColor, 0.3).multiplyScalar(this.hemi.intensity);

    this.fogColor.copy(hz).lerp(z, 0.15);
    if (cd > 0.01) this.fogColor.lerp(this._cCaveFog, cd * 0.95);
    this.scene.fog.color.copy(this.fogColor);
    const baseNear = 20 + dayAmt * 50;
    const baseFar = this.viewDist * (0.45 + 0.55 * dayAmt);
    this.scene.fog.near = baseNear * (1 - cd) + 2.5 * cd;
    this.scene.fog.far = baseFar * (1 - cd) + 24 * cd;
  }

  // Optical Camera Lens Flare (Medium+) & Sun-Glare Eye Adaptation (High+) with True 3D Roof/Wall/Mountain Occlusion!
  // Blocks circular sun/moon lens flare rings completely when inside a closed house/building,
  // and allows rays through ONLY when looking through open sky, windows, doors, or collapsed roof gaps!
  updateOpticalEffects(dt, camera, renderer, qualityKey = 'medium', hdr = false, caveDark = 0, grid = null, terrain = null, ignoreRef = null) {
    const qRank = qualityKey === 'ultra' ? 3 : qualityKey === 'high' ? 2 : qualityKey === 'medium' ? 1 : 0;
    const cd = clamp(caveDark || this._caveDark || 0, 0, 1);
    const baseExp = hdr ? 1.24 : 1.08;

    let flareKind = this.flareState.kind || 'none';
    let targetStrength = 0;
    let sx = this.flareState.sx, sy = this.flareState.sy;
    let targetGlare = 0;
    let occluded = false;

    if (camera && qRank >= 1 && cd < 0.45) {
      camera.getWorldDirection(this._camFwd);
      const sunUp = smoothstep(-0.02, 0.14, this.sunDir.y);
      const moonUp = smoothstep(0.02, 0.16, this.moonDir.y);
      const useSun = sunUp >= moonUp && sunUp > 0.05;
      const cDir = useSun ? this.sunDir : this.moonDir;
      const cVis = useSun ? sunUp : moonUp;

      if (cVis > 0.05) {
        const dot = this._camFwd.dot(cDir);
        if (dot > 0.42) {
          this._projV.copy(camera.position).addScaledVector(cDir, 500).project(camera);
          if (this._projV.z < 1.0) {
            sx = this._projV.x * 0.5 + 0.5;
            sy = -this._projV.y * 0.5 + 0.5;
            if (sx > -0.25 && sx < 1.25 && sy > -0.25 && sy < 1.25) {
              // 3D occlusion check: solid house roofs, ceilings, walls & mountains block lens flare rings!
              occluded = isCelestialOccluded3D(
                grid, terrain,
                camera.position.x, camera.position.y, camera.position.z,
                cDir.x, cDir.y, cDir.z,
                ignoreRef
              );
              if (!occluded) {
                const angMask = smoothstep(0.55, 0.985, dot);
                targetStrength = clamp(angMask * cVis * (1 - cd * 2.0) * (hdr ? 1.18 : 1.0), 0, 1);
                if (targetStrength > 0.02) {
                  flareKind = useSun ? 'sun' : (this.bloodMoon ? 'blood' : 'moon');
                }
                // High & Ultra: Looking straight at the unobstructed Sun triggers camera iris eye adaptation
                if (useSun && qRank >= 2) {
                  targetGlare = clamp(smoothstep(0.70, 0.985, dot) * cVis * (1 - cd * 2.0), 0, 1);
                }
              }
            }
          }
        }
      }
    }

    // Silky fast fade when moving past a roof edge, window frame, or doorway (instant block if occluded!)
    const visRate = targetStrength < this._flareVis ? 18.0 : 12.0;
    this._flareVis += (targetStrength - this._flareVis) * Math.min(1, (dt || 0.016) * visRate);
    if (occluded && this._flareVis < 0.04) this._flareVis = 0;

    const adaptRate = targetGlare > this.sunGlare ? 4.8 : 3.2;
    this.sunGlare += (targetGlare - this.sunGlare) * Math.min(1, (dt || 0.016) * adaptRate);
    const targetExp = baseExp * (1 - this.sunGlare * 0.52);
    this._exposure += (targetExp - this._exposure) * Math.min(1, (dt || 0.016) * 5.2);
    if (renderer && renderer.toneMappingExposure !== undefined) {
      renderer.toneMappingExposure = this._exposure;
    }

    const effStr = occluded ? 0 : this._flareVis;
    this.flareState.active = effStr > 0.02;
    this.flareState.kind = this.flareState.active ? flareKind : 'none';
    this.flareState.strength = effStr;
    this.flareState.sx = sx;
    this.flareState.sy = sy;
    this.flareState.occluded = occluded;
    return this.flareState;
  }
}
