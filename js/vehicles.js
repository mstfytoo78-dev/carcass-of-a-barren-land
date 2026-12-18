import * as THREE from 'three';
import { part, mergeGeometries, clamp, lerp, resolveCollisions, mulberry32 } from './utils.js';
import { WATER, LIMIT } from './terrain.js';
import { getOutfit } from './lobby.js';

const SPECS = {
  pickup: { name: 'شاحنة بيك أب', maxSpeed: 25.0, accel: 10.5, brake: 24, turn: 2.15, hp: 260, fuelBurn: 0.45, color: 0x8c2c24, climb: 1.15, suspTravel: 0.36, seatCount: 2 },
  jeep:   { name: 'جيب عسكري',   maxSpeed: 25.0, accel: 11.4, brake: 26, turn: 2.45, hp: 320, fuelBurn: 0.50, color: 0x4b572a, climb: 1.28, suspTravel: 0.42, seatCount: 6 },
  sedan:  { name: 'سيارة سيدان', maxSpeed: 25.0, accel: 10.8, brake: 24, turn: 2.25, hp: 200, fuelBurn: 0.38, color: 0x3b5875, climb: 0.96, suspTravel: 0.28, seatCount: 4 },
  humvee: { name: 'همر عسكرية مدرعة', maxSpeed: 24.5, accel: 11.2, brake: 26, turn: 2.35, hp: 380, fuelBurn: 0.52, color: 0x3f4a2c, climb: 1.32, suspTravel: 0.44, hasTurret: true, seatCount: 5 },
};

export const VEHICLE_SEATS = {
  pickup: [
    { role: 'driver',    icon: '🛞', side:  1, winKey: 'fl', seat: [ 0.44, 0.72, -0.05], eye: [ 0.44, 1.56,  0.02] },
    { role: 'passenger', icon: '👤', side: -1, winKey: 'fr', seat: [-0.44, 0.72, -0.05], eye: [-0.44, 1.56,  0.02], leanEye: [-1.18, 1.72,  0.10], leanSeat: [-0.94, 1.14,  0.10] },
  ],
  sedan: [
    { role: 'driver',    icon: '🛞', side:  1, winKey: 'fl', seat: [ 0.44, 0.68,  0.08], eye: [ 0.44, 1.38,  0.12] },
    { role: 'passenger', icon: '👤', side: -1, winKey: 'fr', seat: [-0.44, 0.68,  0.08], eye: [-0.44, 1.38,  0.12], leanEye: [-1.14, 1.56,  0.22], leanSeat: [-0.90, 1.02,  0.22] },
    { role: 'passenger', icon: '👤', side:  1, winKey: 'rl', seat: [ 0.42, 0.68, -0.68], eye: [ 0.42, 1.38, -0.64], leanEye: [ 1.14, 1.56, -0.56], leanSeat: [ 0.90, 1.02, -0.56] },
    { role: 'passenger', icon: '👤', side: -1, winKey: 'rr', seat: [-0.42, 0.68, -0.68], eye: [-0.42, 1.38, -0.64], leanEye: [-1.14, 1.56, -0.56], leanSeat: [-0.90, 1.02, -0.56] },
  ],
  jeep: [
    { role: 'driver',    icon: '🛞', side:  1, winKey: 'fl', seat: [ 0.44, 0.74, -0.10], eye: [ 0.44, 1.62, -0.05] },
    { role: 'passenger', icon: '👤', side: -1, winKey: 'fr', seat: [-0.44, 0.74, -0.10], eye: [-0.44, 1.62, -0.05], leanEye: [-1.18, 1.76, -0.02], leanSeat: [-0.92, 1.16, -0.02] },
    { role: 'passenger', icon: '👤', side:  1, winKey: 'rl', seat: [ 0.44, 0.74, -0.82], eye: [ 0.44, 1.62, -0.78], leanEye: [ 1.18, 1.76, -0.78], leanSeat: [ 0.92, 1.16, -0.78] },
    { role: 'passenger', icon: '👤', side: -1, winKey: 'rr', seat: [-0.44, 0.74, -0.82], eye: [-0.44, 1.62, -0.78], leanEye: [-1.18, 1.76, -0.78], leanSeat: [-0.92, 1.16, -0.78] },
    { role: 'passenger', icon: '👤', side:  1, winKey: 'rl', seat: [ 0.44, 0.74, -1.48], eye: [ 0.44, 1.62, -1.44], leanEye: [ 1.18, 1.76, -1.44], leanSeat: [ 0.92, 1.16, -1.44] },
    { role: 'passenger', icon: '👤', side: -1, winKey: 'rr', seat: [-0.44, 0.74, -1.48], eye: [-0.44, 1.62, -1.44], leanEye: [-1.18, 1.76, -1.44], leanSeat: [-0.92, 1.16, -1.44] },
  ],
  humvee: [
    { role: 'driver',    icon: '🛞', side:  1, winKey: 'fl', seat: [ 0.44, 0.74, -0.10], eye: [ 0.44, 1.62, -0.04] },
    { role: 'passenger', icon: '👤', side: -1, winKey: 'fr', seat: [-0.44, 0.74, -0.10], eye: [-0.44, 1.62, -0.04], leanEye: [-1.18, 1.76, -0.02], leanSeat: [-0.92, 1.16, -0.02] },
    { role: 'passenger', icon: '👤', side:  1, winKey: 'rl', seat: [ 0.44, 0.74, -0.86], eye: [ 0.44, 1.62, -0.82], leanEye: [ 1.18, 1.76, -0.82], leanSeat: [ 0.92, 1.16, -0.82] },
    { role: 'passenger', icon: '👤', side: -1, winKey: 'rr', seat: [-0.44, 0.74, -0.86], eye: [-0.44, 1.62, -0.82], leanEye: [-1.18, 1.76, -0.82], leanSeat: [-0.92, 1.16, -0.82] },
    { role: 'turret',    icon: '🔫', side:  0, winKey: null, seat: [ 0.00, 1.38, -0.44], eye: [ 0.00, 2.58, -0.22] },
  ],
};

const box = (w, h, d, c, o = {}) => part(new THREE.BoxGeometry(w, h, d), c, o);

let _dashTex = null;
function getDashboardTexture() {
  if (_dashTex) return _dashTex;
  const cv = document.createElement('canvas');
  cv.width = 256; cv.height = 128;
  const ctx = cv.getContext('2d');
  // Dark matte cluster housing
  ctx.fillStyle = '#0d1218';
  ctx.fillRect(0, 0, 256, 128);
  ctx.strokeStyle = '#2c3a47';
  ctx.lineWidth = 4;
  ctx.strokeRect(3, 3, 250, 122);

  const drawDial = (cx, cy, r, ticks, redFrom, label) => {
    ctx.fillStyle = '#080c10';
    ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#4f6478'; ctx.lineWidth = 2.5; ctx.stroke();
    for (let i = 0; i <= ticks; i++) {
      const a = Math.PI * 0.78 + (i / ticks) * Math.PI * 1.44;
      const isMajor = i % 2 === 0;
      const r0 = r - (isMajor ? 10 : 6);
      ctx.strokeStyle = i >= redFrom ? '#ff4444' : isMajor ? '#eef6ff' : '#8095a8';
      ctx.lineWidth = isMajor ? 2 : 1.2;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(a) * r0, cy + Math.sin(a) * r0);
      ctx.lineTo(cx + Math.cos(a) * (r - 2), cy + Math.sin(a) * (r - 2));
      ctx.stroke();
    }
    ctx.fillStyle = '#8ecae6';
    ctx.font = 'bold 11px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(label, cx, cy + r * 0.56);
  };
  // Note: Canvas is mapped onto a plane facing -Z (rotated Y=PI), so left side of canvas (+U) is driver's left!
  drawDial(72, 66, 46, 12, 10, 'KM/H');
  drawDial(162, 68, 36, 8, 6, 'RPM');
  drawDial(224, 72, 22, 4, 5, 'FUEL');

  _dashTex = new THREE.CanvasTexture(cv);
  _dashTex.needsUpdate = true;
  return _dashTex;
}

let _glassMat = null;
function getGlassMaterial() {
  if (!_glassMat) {
    _glassMat = new THREE.MeshStandardMaterial({
      color: 0x8db6cc,
      roughness: 0.12,
      metalness: 0.25,
      transparent: true,
      opacity: 0.28,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
  }
  return _glassMat;
}

function buildVehicleMesh(type, colorOverride) {
  const sp = SPECS[type];
  const col = colorOverride || sp.color;
  const dark = 0x202327, trim = 0x2f3338, bumper = 0x282b2e, seatC = 0x3b322b, dashC = 0x1a1d21;
  const P = [];
  const G = []; // transparent glass panes

  const driverX = 0.44; // Left-hand drive (+X is driver's left when facing +Z)
  let eyeLocal, dashY, dashZ, wheelY, wheelZ, seatY, seatZ;

  if (type === 'pickup') {
    // Lower undercarriage & hollow cabin floorboard
    P.push(box(1.94, 0.16, 4.55, dark, { y: 0.46 }));
    // Front engine hood (solid ONLY in front of firewall z = 0.96..2.32)
    P.push(box(1.98, 0.56, 1.38, col, { y: 0.82, z: 1.65, vary: 0.06 }));
    P.push(box(1.88, 0.08, 1.24, col, { y: 1.12, z: 1.62 })); // raised hood dome
    P.push(box(1.42, 0.34, 0.08, dark, { y: 0.84, z: 2.35 })); // front radiator grille
    for (let gi = -2; gi <= 2; gi++) P.push(box(1.32, 0.03, 0.1, 0x555b60, { y: 0.72 + (gi + 2) * 0.06, z: 2.36 }));
    // Cabin lower doors (hollow between x = -0.88 and +0.88!)
    P.push(box(0.11, 0.62, 1.56, col, { x: -0.94, y: 0.84, z: 0.18, vary: 0.06 }));
    P.push(box(0.11, 0.62, 1.56, col, { x: 0.94, y: 0.84, z: 0.18, vary: 0.06 }));
    // Door interior armrests & handles
    P.push(box(0.06, 0.09, 0.65, trim, { x: -0.86, y: 0.94, z: 0.18 }));
    P.push(box(0.06, 0.09, 0.65, trim, { x: 0.86, y: 0.94, z: 0.18 }));
    // Rear cabin bulkhead (below rear glass)
    P.push(box(1.96, 0.66, 0.12, col, { y: 0.86, z: -0.58 }));
    // Slim A-pillars & B-pillars + Roof panel (leaving hollow open interior & window bays!)
    P.push(box(0.1, 0.76, 0.1, col, { x: -0.9, y: 1.48, z: 0.86, rx: -0.26 }));
    P.push(box(0.1, 0.76, 0.1, col, { x: 0.9, y: 1.48, z: 0.86, rx: -0.26 }));
    P.push(box(0.11, 0.72, 0.12, col, { x: -0.9, y: 1.5, z: -0.56 }));
    P.push(box(0.11, 0.72, 0.12, col, { x: 0.9, y: 1.5, z: -0.56 }));
    P.push(box(1.92, 0.1, 1.46, col, { y: 1.86, z: 0.08, vary: 0.05 })); // roof
    // Side wing mirrors & rearview mirror
    P.push(box(0.24, 0.13, 0.08, dark, { x: -1.08, y: 1.18, z: 0.82 }));
    P.push(box(0.24, 0.13, 0.08, dark, { x: 1.08, y: 1.18, z: 0.82 }));
    P.push(box(0.24, 0.07, 0.05, dark, { x: 0, y: 1.72, z: 0.66 }));
    // Hollow pickup cargo bed
    P.push(box(1.96, 0.14, 1.76, dark, { y: 0.62, z: -1.48 }));
    P.push(box(0.14, 0.62, 1.76, col, { x: -0.92, y: 0.96, z: -1.48, vary: 0.06 }));
    P.push(box(0.14, 0.62, 1.76, col, { x: 0.92, y: 0.96, z: -1.48, vary: 0.06 }));
    P.push(box(1.98, 0.62, 0.14, col, { y: 0.96, z: -2.32, vary: 0.06 }));
    // Bumpers & fender flares
    P.push(box(2.08, 0.24, 0.26, bumper, { y: 0.52, z: 2.4 }));
    P.push(box(2.08, 0.24, 0.24, bumper, { y: 0.52, z: -2.42 }));
    // Transparent glass panes (windshield, rear window, left & right door windows)
    G.push({ w: 1.72, h: 0.7, x: 0, y: 1.48, z: 0.86, rx: -0.26 });
    G.push({ w: 1.7, h: 0.62, x: 0, y: 1.5, z: -0.56 });
    G.push({ w: 1.24, h: 0.6, x: -0.92, y: 1.48, z: 0.12, ry: Math.PI / 2, winKey: 'fr' });
    G.push({ w: 1.24, h: 0.6, x: 0.92, y: 1.48, z: 0.12, ry: Math.PI / 2, winKey: 'fl' });

    seatY = 0.68; seatZ = -0.05;
    dashY = 1.08; dashZ = 0.88;
    wheelY = 1.15; wheelZ = 0.62;
    eyeLocal = new THREE.Vector3(driverX, 1.56, 0.02);
  } else if (type === 'jeep') {
    // Undercarriage + hollow cabin tub
    P.push(box(1.9, 0.16, 4.05, dark, { y: 0.5 }));
    // Front hood (z = 0.84..2.06)
    P.push(box(1.88, 0.58, 1.24, col, { y: 0.88, z: 1.45, vary: 0.06 }));
    P.push(box(1.38, 0.36, 0.08, dark, { y: 0.88, z: 2.08 })); // jeep vertical-slot grille
    for (let gi = -3; gi <= 3; gi++) P.push(box(0.06, 0.3, 0.1, col, { x: gi * 0.18, y: 0.88, z: 2.09 }));
    // Open-top hollow body sides + rear tub
    P.push(box(0.12, 0.58, 2.86, col, { x: -0.91, y: 0.86, z: -0.6, vary: 0.06 }));
    P.push(box(0.12, 0.58, 2.86, col, { x: 0.91, y: 0.86, z: -0.6, vary: 0.06 }));
    P.push(box(1.92, 0.58, 0.14, col, { y: 0.86, z: -1.98, vary: 0.06 }));
    // Windshield frame (hollow!) + rollbar cage
    P.push(box(0.1, 0.72, 0.1, col, { x: -0.88, y: 1.5, z: 0.78, rx: -0.18 }));
    P.push(box(0.1, 0.72, 0.1, col, { x: 0.88, y: 1.5, z: 0.78, rx: -0.18 }));
    P.push(box(1.86, 0.1, 0.1, col, { y: 1.84, z: 0.72 }));
    for (const [rx, rz] of [[-0.86, -1.6], [0.86, -1.6], [-0.86, -0.32], [0.86, -0.32]]) {
      P.push(part(new THREE.CylinderGeometry(0.048, 0.048, 0.92, 6), dark, { x: rx, y: 1.56, z: rz }));
    }
    P.push(box(1.78, 0.07, 0.07, dark, { y: 2.0, z: -1.6 }));
    P.push(box(1.78, 0.07, 0.07, dark, { y: 2.0, z: -0.32 }));
    P.push(box(0.07, 0.07, 2.38, dark, { x: -0.86, y: 1.98, z: -0.45 }));
    P.push(box(0.07, 0.07, 2.38, dark, { x: 0.86, y: 1.98, z: -0.45 }));
    // Spare wheel + mirrors + bumpers
    P.push(part(new THREE.CylinderGeometry(0.38, 0.38, 0.24, 12), 0x1a1a1a, { y: 1.15, z: -2.14, rx: Math.PI / 2 }));
    P.push(box(2.04, 0.26, 0.28, bumper, { y: 0.58, z: 2.12 }));
    P.push(box(0.22, 0.12, 0.07, dark, { x: -1.04, y: 1.24, z: 0.76 }));
    P.push(box(0.22, 0.12, 0.07, dark, { x: 1.04, y: 1.24, z: 0.76 }));
    G.push({ w: 1.66, h: 0.62, x: 0, y: 1.5, z: 0.78, rx: -0.18 });

    seatY = 0.72; seatZ = -0.12;
    dashY = 1.12; dashZ = 0.78;
    wheelY = 1.18; wheelZ = 0.52;
    eyeLocal = new THREE.Vector3(driverX, 1.62, -0.05);
  } else {
    // Sedan — sleek hollow 4-door cabin
    P.push(box(1.88, 0.14, 4.35, dark, { y: 0.42 }));
    // Front hood (z = 0.9..2.22)
    P.push(box(1.9, 0.48, 1.34, col, { y: 0.72, z: 1.56, vary: 0.06 }));
    P.push(box(1.36, 0.26, 0.08, dark, { y: 0.72, z: 2.24 }));
    // Rear trunk (z = -2.22..-1.05)
    P.push(box(1.9, 0.52, 1.18, col, { y: 0.74, z: -1.64, vary: 0.06 }));
    // Lower side doors (hollow cabin between z = -1.05..0.92!)
    P.push(box(0.1, 0.54, 1.98, col, { x: -0.9, y: 0.75, z: -0.06, vary: 0.06 }));
    P.push(box(0.1, 0.54, 1.98, col, { x: 0.9, y: 0.75, z: -0.06, vary: 0.06 }));
    // A, B, C pillars & roof
    P.push(box(0.09, 0.66, 0.09, col, { x: -0.84, y: 1.3, z: 0.76, rx: -0.42 }));
    P.push(box(0.09, 0.66, 0.09, col, { x: 0.84, y: 1.3, z: 0.76, rx: -0.42 }));
    P.push(box(0.09, 0.6, 0.09, col, { x: -0.84, y: 1.32, z: -0.15 }));
    P.push(box(0.09, 0.6, 0.09, col, { x: 0.84, y: 1.32, z: -0.15 }));
    P.push(box(0.09, 0.66, 0.09, col, { x: -0.84, y: 1.3, z: -0.98, rx: 0.38 }));
    P.push(box(0.09, 0.66, 0.09, col, { x: 0.84, y: 1.3, z: -0.98, rx: 0.38 }));
    P.push(box(1.74, 0.09, 1.46, col, { y: 1.62, z: -0.12, vary: 0.05 }));
    P.push(box(0.2, 0.11, 0.07, dark, { x: -1.02, y: 1.06, z: 0.7 }));
    P.push(box(0.2, 0.11, 0.07, dark, { x: 1.02, y: 1.06, z: 0.7 }));
    P.push(box(0.22, 0.06, 0.04, dark, { x: 0, y: 1.5, z: 0.54 }));
    // Rear bench seat
    P.push(box(1.5, 0.22, 0.45, seatC, { y: 0.62, z: -0.78 }));
    P.push(box(1.5, 0.48, 0.14, seatC, { y: 0.94, z: -0.96, rx: -0.15 }));
    P.push(box(1.96, 0.2, 0.22, bumper, { y: 0.46, z: 2.26 }));
    P.push(box(1.96, 0.2, 0.22, bumper, { y: 0.46, z: -2.26 }));
    G.push({ w: 1.58, h: 0.62, x: 0, y: 1.3, z: 0.76, rx: -0.42 });
    G.push({ w: 1.58, h: 0.62, x: 0, y: 1.3, z: -0.98, rx: 0.38 });
    // 4 individual door windows (front-right, front-left, rear-right, rear-left) so Attack Mode rolls down ONLY the active door's glass!
    G.push({ w: 0.78, h: 0.54, x: -0.86, y: 1.3, z:  0.28, ry: Math.PI / 2, winKey: 'fr' });
    G.push({ w: 0.78, h: 0.54, x:  0.86, y: 1.3, z:  0.28, ry: Math.PI / 2, winKey: 'fl' });
    G.push({ w: 0.74, h: 0.54, x: -0.86, y: 1.3, z: -0.56, ry: Math.PI / 2, winKey: 'rr' });
    G.push({ w: 0.74, h: 0.54, x:  0.86, y: 1.3, z: -0.56, ry: Math.PI / 2, winKey: 'rl' });

    seatY = 0.62; seatZ = -0.06;
    dashY = 0.98; dashZ = 0.82;
    wheelY = 1.05; wheelZ = 0.56;
    eyeLocal = new THREE.Vector3(driverX, 1.4, -0.02);
  }

  // Detailed Interior: 2 Front Bucket Seats with Backrests & Headrests + Dashboard + Center Console + Gear Stick
  for (const sx of [-driverX, driverX]) {
    P.push(box(0.54, 0.16, 0.5, seatC, { x: sx, y: seatY, z: seatZ + 0.08 }));
    P.push(box(0.52, 0.58, 0.13, seatC, { x: sx, y: seatY + 0.34, z: seatZ - 0.16, rx: -0.14 }));
    P.push(box(0.28, 0.18, 0.11, trim, { x: sx, y: seatY + 0.68, z: seatZ - 0.2 }));
  }
  // Full Dashboard + Gauge Hood + Center Console + Gear Shifter
  P.push(box(1.74, 0.32, 0.34, dashC, { y: dashY, z: dashZ }));
  P.push(box(0.56, 0.16, 0.24, 0x13161a, { x: driverX, y: dashY + 0.14, z: dashZ - 0.04 })); // instrument binnacle
  P.push(box(0.28, 0.26, 0.88, trim, { x: 0, y: seatY + 0.04, z: dashZ - 0.52 })); // center tunnel
  P.push(part(new THREE.CylinderGeometry(0.018, 0.022, 0.26, 6), 0x777b80, { x: 0, y: seatY + 0.26, z: dashZ - 0.38, rx: 0.18 }));
  P.push(part(new THREE.SphereGeometry(0.036, 8, 8), dark, { x: 0, y: seatY + 0.39, z: dashZ - 0.35 }));
  // Steering column shaft
  P.push(part(new THREE.CylinderGeometry(0.038, 0.045, 0.3, 8), dark, { x: driverX, y: wheelY - 0.04, z: wheelZ + 0.13, rx: Math.PI / 2 - 0.34 }));

  const bodyMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.52, metalness: 0.28 });
  const root = new THREE.Group();
  const body = new THREE.Mesh(mergeGeometries(P), bodyMat);
  body.castShadow = true;
  body.receiveShadow = true;
  root.add(body);

  // Add semi-transparent glass panes so cabin interior is clearly visible & door windows can vanish during Attack Mode!
  const gMat = getGlassMaterial();
  const sideWindows = {};
  for (const gp of G) {
    const gm = new THREE.Mesh(new THREE.PlaneGeometry(gp.w, gp.h), gMat);
    gm.position.set(gp.x, gp.y, gp.z);
    if (gp.rx) gm.rotation.x = gp.rx;
    if (gp.ry) gm.rotation.y = gp.ry;
    root.add(gm);
    if (gp.winKey) sideWindows[gp.winKey] = gm;
  }

  // Live Dashboard Instrument Cluster (Backlit Texture + 3 Animated 3D Needles!)
  const clusterW = 0.44, clusterH = 0.18;
  const clusterPlane = new THREE.Mesh(
    new THREE.PlaneGeometry(clusterW, clusterH),
    new THREE.MeshBasicMaterial({ map: getDashboardTexture() })
  );
  // Facing -Z (toward driver eyes)
  clusterPlane.position.set(driverX, dashY + 0.12, dashZ - 0.172);
  clusterPlane.rotation.y = Math.PI;
  clusterPlane.rotation.x = -0.18;
  root.add(clusterPlane);

  const needleMat = new THREE.MeshBasicMaterial({ color: 0xff3b30 });
  const makeNeedle = (xOff, yOff, len) => {
    const piv = new THREE.Group();
    piv.position.set(xOff, yOff, 0.008);
    const bar = new THREE.Mesh(new THREE.BoxGeometry(0.007, len, 0.005), needleMat);
    bar.position.y = len * 0.44;
    const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.01, 0.01, 0.008, 8), new THREE.MeshBasicMaterial({ color: 0xeeeeee }));
    cap.rotation.x = Math.PI / 2;
    piv.add(bar, cap);
    clusterPlane.add(piv);
    return piv;
  };
  // Positions in clusterPlane local space (plane width 0.44, height 0.18, x=-0.22..+0.22 left-to-right on canvas!)
  const speedNeedle = makeNeedle(-0.096, -0.002, 0.056);
  const rpmNeedle = makeNeedle(0.058, -0.004, 0.044);
  const fuelNeedle = makeNeedle(0.165, -0.008, 0.028);

  // Animated Steering Wheel + Driver's 2 Hands gripping the wheel!
  const wheelMount = new THREE.Group();
  wheelMount.position.set(driverX, wheelY, wheelZ);
  wheelMount.rotation.x = -0.36; // tilted back toward driver
  root.add(wheelMount);

  const steeringWheel = new THREE.Group();
  wheelMount.add(steeringWheel);

  const rimMat = new THREE.MeshStandardMaterial({ color: 0x1d2024, roughness: 0.72, metalness: 0.18 });
  const rim = new THREE.Mesh(new THREE.TorusGeometry(0.18, 0.021, 8, 22), rimMat);
  const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.058, 0.062, 0.04, 12), rimMat);
  hub.rotation.x = Math.PI / 2;
  const spokeL = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.028, 0.022), rimMat); spokeL.position.x = 0.095;
  const spokeR = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.028, 0.022), rimMat); spokeR.position.x = -0.095;
  const spokeB = new THREE.Mesh(new THREE.BoxGeometry(0.028, 0.15, 0.022), rimMat); spokeB.position.y = -0.095;
  // Bright top-center racing marker on wheel rim so turning is unmistakable!
  const topMark = new THREE.Mesh(new THREE.BoxGeometry(0.032, 0.032, 0.048), new THREE.MeshBasicMaterial({ color: 0xe84a27 }));
  topMark.position.set(0, 0.18, 0);
  steeringWheel.add(rim, hub, spokeL, spokeR, spokeB, topMark);

  // Driver's Left & Right 3D Hands locked onto the steering wheel (rotate with wheel!)
  const skinMat = new THREE.MeshStandardMaterial({ color: 0xd2a37e, roughness: 0.75 });
  const sleeveMat = new THREE.MeshStandardMaterial({ color: 0x3b4f3a, roughness: 0.85 });
  const makeHand = (side) => {
    const g = new THREE.Group();
    // side = +1 (driver's LEFT hand on +X rim), -1 (driver's RIGHT hand on -X rim)
    g.position.set(side * 0.175, 0.025, -0.012);
    const palm = new THREE.Mesh(new THREE.BoxGeometry(0.056, 0.075, 0.068), skinMat);
    const thumb = new THREE.Mesh(new THREE.BoxGeometry(0.032, 0.024, 0.045), skinMat);
    thumb.position.set(-side * 0.028, 0.03, -0.018);
    g.add(palm, thumb);
    return g;
  };
  const handL = makeHand(1);
  const handR = makeHand(-1);
  const driverHands = new THREE.Group();
  driverHands.add(handL, handR);
  driverHands.visible = false;
  steeringWheel.add(driverHands);

  // Animated Left & Right Driver Forearms (connect shoulders -> hands as the wheel rotates!)
  const makeArm = () => {
    const g = new THREE.Group();
    const sleeve = new THREE.Mesh(new THREE.BoxGeometry(0.088, 0.088, 0.34), sleeveMat);
    sleeve.position.z = 0.17;
    const wrist = new THREE.Mesh(new THREE.BoxGeometry(0.066, 0.066, 0.14), skinMat);
    wrist.position.z = 0.39;
    g.add(sleeve, wrist);
    g.visible = false;
    root.add(g);
    return g;
  };
  const armL = makeArm();
  const armR = makeArm();
  const shoulderL = new THREE.Vector3(driverX + 0.21, seatY + 0.44, seatZ + 0.04);
  const shoulderR = new THREE.Vector3(driverX - 0.21, seatY + 0.44, seatZ + 0.04);

  // Seated Driver Torso & Head (visible in 3rd-person view, hidden in 1st-person driver camera!)
  const hairMat = new THREE.MeshStandardMaterial({ color: 0x26201a, roughness: 0.9 });
  const driverBody = new THREE.Group();
  const dTorso = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.5, 0.22), sleeveMat);
  dTorso.position.set(driverX, seatY + 0.34, seatZ - 0.02);
  const dHead = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.25, 0.24), skinMat);
  dHead.position.set(driverX, seatY + 0.72, seatZ - 0.02);
  const dHair = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.1, 0.26), hairMat);
  dHair.position.set(driverX, seatY + 0.84, seatZ - 0.03);
  driverBody.add(dTorso, dHead, dHair);
  driverBody.visible = false;
  root.add(driverBody);

  // Headlights & Taillights
  const hlMat = new THREE.MeshBasicMaterial({ color: 0xffffdd });
  const tlMat = new THREE.MeshBasicMaterial({ color: 0xcc2222 });
  const zFront = type === 'jeep' ? 2.08 : type === 'pickup' ? 2.36 : 2.24;
  const zBack = type === 'jeep' ? -2.04 : type === 'pickup' ? -2.38 : -2.24;
  const hlL = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.16, 0.08), hlMat);
  hlL.position.set(-0.68, 0.85, zFront);
  const hlR = hlL.clone(); hlR.position.x = 0.68;
  const tlL = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.16, 0.08), tlMat);
  tlL.position.set(-0.7, 0.84, zBack);
  const tlR = tlL.clone(); tlR.position.x = 0.7;
  root.add(hlL, hlR, tlL, tlR);

  // Headlight & near-hood anchor sockets (lit via shared LightPool -> +60% brightness with ZERO shader bloat!)
  const headlightOrigin = new THREE.Object3D();
  headlightOrigin.position.set(0, 1.08, zFront + 0.12);
  const headlightTarget = new THREE.Object3D();
  headlightTarget.position.set(0, -1.1, zFront + 24);
  const nearGlowOrigin = new THREE.Object3D();
  nearGlowOrigin.position.set(0, 1.0, zFront + 1.4);
  root.add(headlightOrigin, headlightTarget, nearGlowOrigin);
  const beam = { intensity: 0 };
  const nearGlow = { intensity: 0 };

  // 4 Detailed Wheels
  const wheelGeo = mergeGeometries([
    part(new THREE.CylinderGeometry(0.4, 0.4, 0.3, 14), 0x1b1b1c, { rz: Math.PI / 2 }),
    part(new THREE.CylinderGeometry(0.24, 0.24, 0.32, 8), 0x8f9396, { rz: Math.PI / 2 }),
    part(new THREE.CylinderGeometry(0.09, 0.09, 0.34, 6), 0x2c3034, { rz: Math.PI / 2 }),
  ]);
  const wMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8, metalness: 0.22 });
  const wheelCoords = type === 'jeep'
    ? [[-0.98, 0.42, 1.35], [0.98, 0.42, 1.35], [-0.98, 0.42, -1.35], [0.98, 0.42, -1.35]]
    : [[-0.98, 0.4, 1.48], [0.98, 0.4, 1.48], [-0.98, 0.4, -1.45], [0.98, 0.4, -1.45]];
  const wheels = [];
  for (let i = 0; i < 4; i++) {
    const pivot = new THREE.Group();
    pivot.position.set(...wheelCoords[i]);
    const wm = new THREE.Mesh(wheelGeo, wMat);
    wm.castShadow = true;
    pivot.add(wm);
    root.add(pivot);
    wheels.push({ pivot, mesh: wm, front: i < 2, lx: wheelCoords[i][0], lz: wheelCoords[i][2], baseY: wheelCoords[i][1] });
  }

  // Visible 3D Fuel Filler Cap Port on rear-left fender for Gas Station Hose Refueling!
  const fuelCapLocal = type === 'sedan'
    ? new THREE.Vector3(-0.96, 0.78, -1.36)
    : new THREE.Vector3(-0.98, 0.90, -1.24);
  const fuelFlap = new THREE.Mesh(
    new THREE.BoxGeometry(0.06, 0.24, 0.26),
    new THREE.MeshStandardMaterial({ color: 0x1e242b, roughness: 0.55, metalness: 0.45 })
  );
  fuelFlap.position.copy(fuelCapLocal);
  const fuelCapKnob = new THREE.Mesh(
    new THREE.CylinderGeometry(0.065, 0.065, 0.05, 10),
    new THREE.MeshStandardMaterial({ color: 0xf59e0b, roughness: 0.35, metalness: 0.55 })
  );
  fuelCapKnob.rotation.z = Math.PI / 2;
  fuelCapKnob.position.set(fuelCapLocal.x - 0.025, fuelCapLocal.y, fuelCapLocal.z);
  root.add(fuelFlap, fuelCapKnob);

  const driverSeatLocal = new THREE.Vector3(driverX, seatY, seatZ);
  const passengerSeatLocal = new THREE.Vector3(-driverX, seatY, seatZ);
  const passengerEyeLocal = new THREE.Vector3(-driverX, eyeLocal.y, eyeLocal.z);
  const passengerLeanEyeLocal = new THREE.Vector3(-1.18, eyeLocal.y + 0.08, eyeLocal.z + 0.06);
  const passengerLeanSeatLocal = new THREE.Vector3(-0.96, seatY + 0.14, seatZ + 0.06);

  return {
    root, wheels, beam, nearGlow, headlightOrigin, headlightTarget, nearGlowOrigin, hlMat, eyeLocal,
    driverSeatLocal, passengerSeatLocal, passengerEyeLocal, passengerLeanEyeLocal, passengerLeanSeatLocal,
    fuelCapLocal, sideWindows,
    steeringWheel, driverHands, handL, handR, armL, armR, shoulderL, shoulderR, driverBody,
    skinMat, sleeveMat, hairMat,
    speedNeedle, rpmNeedle, fuelNeedle,
  };
}

export class Vehicles {
  constructor(G) {
    this.G = G;
    this.scene = G.scene;
    this.terrain = G.terrain;
    this.grid = G.grid;
    this.list = [];
    this._tmpA = new THREE.Vector3();
    this._tmpB = new THREE.Vector3();
  }

  build(seed, save) {
    if (save && save.length) {
      for (const s of save) this.spawn(s.type, s.x, s.z, s.yaw, s.fuel, s.hp, s.color, s.turretMag);
      return;
    }
    const rng = mulberry32(seed + 4242);
    const t = this.terrain;
    const sp = this.G.spawnPoint;
    // 1. Always spawn a starter pickup near the road close to spawn (~28m away)
    let bestRp = null, bestD = Infinity;
    for (const rp of t.roadPoints) {
      const d = Math.hypot(rp.x - sp.x, rp.z - sp.z);
      if (d > 22 && d < 55 && d < bestD && t.getHeight(rp.x, rp.z) > WATER + 1) {
        bestD = d; bestRp = rp;
      }
    }
    if (bestRp) this.spawn('pickup', bestRp.x + bestRp.nx * 2.2, bestRp.z + bestRp.nz * 2.2, bestRp.yaw, 85);

    // 2. Spawn military humvee near the military camp, sedan near gas station
    for (const site of t.sites) {
      if (site.type === 'camp') this.spawn('humvee', site.x + 2, site.z + 23, Math.PI, 100);
      else if (site.type === 'station') this.spawn('sedan', site.x + 4, site.z + 11, site.rot, 100, undefined, 0x9c8635);
    }

    // 3. Scatter 4 more vehicles across road points
    const types = ['humvee', 'jeep', 'sedan', 'pickup'];
    const colors = [0x3c5f80, 0x4b572a, 0x7c3333, 0x5d6452];
    const rps = t.roadPoints;
    for (let i = 0; i < types.length && rps.length > 0; i++) {
      for (let tries = 0; tries < 25; tries++) {
        const rp = rps[Math.floor(rng() * rps.length)];
        if (t.getHeight(rp.x, rp.z) < WATER + 1.2) continue;
        if (this.list.some(v => Math.hypot(v.pos.x - rp.x, v.pos.z - rp.z) < 90)) continue;
        this.spawn(types[i], rp.x + rp.nx * 2.4, rp.z + rp.nz * 2.4, rp.yaw, 45 + Math.floor(rng() * 50), undefined, colors[i]);
        break;
      }
    }
  }

  spawn(type, x, z, yaw = 0, fuel = 80, hp, color, turretMag) {
    const sp = SPECS[type] || SPECS.pickup;
    const built = buildVehicleMesh(type === 'humvee' ? 'jeep' : type, color || sp.color);
    let turretGrp = null;
    let turretPitchGrp = null;
    let turretRecoilGrp = null;
    let turretMuzzle = null;
    let turretFlash = null;
    if (type === 'humvee') {
      turretGrp = new THREE.Group();
      const tMat = new THREE.MeshStandardMaterial({ color: 0x1b2024, roughness: 0.36, metalness: 0.72 });
      const shieldMat = new THREE.MeshStandardMaterial({ color: 0x3b4729, roughness: 0.52, metalness: 0.38 });
      const brassMat = new THREE.MeshStandardMaterial({ color: 0xd4a63a, roughness: 0.32, metalness: 0.78 });
      const ring = new THREE.Mesh(new THREE.CylinderGeometry(0.48, 0.52, 0.14, 14), shieldMat);
      // Split armored gunner shield with clear front aiming aperture
      const shieldL = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.46, 0.06), shieldMat);
      shieldL.position.set(-0.27, 0.34, 0.34);
      const shieldR = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.46, 0.06), shieldMat);
      shieldR.position.set(0.27, 0.34, 0.34);
      const shieldLow = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.22, 0.06), shieldMat);
      shieldLow.position.set(0, 0.22, 0.34);
      // Pintle mount post
      const pintle = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.055, 0.34, 8), tMat);
      pintle.position.set(0, 0.20, 0.12);

      turretPitchGrp = new THREE.Group();
      turretPitchGrp.position.set(0, 0.40, 0.12);

      turretRecoilGrp = new THREE.Group();
      const gunBody = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.17, 0.68), tMat);
      gunBody.position.set(0, 0, 0.14);
      const topCover = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.05, 0.42), new THREE.MeshStandardMaterial({ color: 0x262c32, roughness: 0.4, metalness: 0.65 }));
      topCover.position.set(0, 0.10, 0.12);
      const shroud = new THREE.Mesh(new THREE.CylinderGeometry(0.050, 0.054, 0.34, 10), tMat);
      shroud.rotation.x = Math.PI / 2;
      shroud.position.set(0, 0.01, 0.62);
      const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.034, 0.88, 10), tMat);
      barrel.rotation.x = Math.PI / 2;
      barrel.position.set(0, 0.01, 0.92);
      const muzzleBrake = new THREE.Mesh(new THREE.CylinderGeometry(0.044, 0.036, 0.14, 8), tMat);
      muzzleBrake.rotation.x = Math.PI / 2;
      muzzleBrake.position.set(0, 0.01, 1.38);
      // Twin spade rear firing handles
      const gripL = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.16, 6), tMat);
      gripL.position.set(-0.075, -0.02, -0.24);
      const gripR = gripL.clone(); gripR.position.x = 0.075;
      // 250-round heavy ammo box + golden brass cartridge belt
      const ammoBox = new THREE.Mesh(new THREE.BoxGeometry(0.20, 0.24, 0.32), new THREE.MeshStandardMaterial({ color: 0x4b572a, roughness: 0.58 }));
      ammoBox.position.set(-0.20, -0.06, 0.12);
      const ammoBelt = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.035, 0.14), brassMat);
      ammoBelt.position.set(-0.11, 0.03, 0.12);
      ammoBelt.rotation.z = -0.35;
      // Glowing muzzle flash cone (flashes cleanly on each round fired!)
      turretFlash = new THREE.Mesh(
        new THREE.ConeGeometry(0.16, 0.44, 6),
        new THREE.MeshBasicMaterial({ color: 0xffe066, transparent: true, opacity: 0.92 })
      );
      turretFlash.rotation.x = Math.PI / 2;
      turretFlash.position.set(0, 0.01, 1.62);
      turretFlash.visible = false;

      turretMuzzle = new THREE.Object3D();
      turretMuzzle.position.set(0, 0.01, 1.48);

      turretRecoilGrp.add(gunBody, topCover, shroud, barrel, muzzleBrake, gripL, gripR, ammoBox, ammoBelt, turretFlash, turretMuzzle);
      turretPitchGrp.add(turretRecoilGrp);
      turretGrp.add(ring, shieldL, shieldR, shieldLow, pintle, turretPitchGrp);
      turretGrp.position.set(0, 1.94, -0.22);
      (built.body || built.root).add(turretGrp);
    }
    const y = this.terrain.getHeight(x, z);
    built.root.position.set(x, y, z);
    built.root.rotation.y = yaw;
    this.scene.add(built.root);

    const seatDefs = (VEHICLE_SEATS[type] || VEHICLE_SEATS.pickup).map((sd, idx) => ({
      idx,
      role: sd.role,
      icon: sd.icon,
      side: sd.side !== undefined ? sd.side : (idx % 2 === 1 ? -1 : 1),
      winKey: sd.winKey || null,
      seatLocal: new THREE.Vector3(sd.seat[0], sd.seat[1], sd.seat[2]),
      eyeLocal: new THREE.Vector3(sd.eye[0], sd.eye[1], sd.eye[2]),
      leanEyeLocal: sd.leanEye ? new THREE.Vector3(sd.leanEye[0], sd.leanEye[1], sd.leanEye[2]) : null,
      leanSeatLocal: sd.leanSeat ? new THREE.Vector3(sd.leanSeat[0], sd.leanSeat[1], sd.leanSeat[2]) : null,
    }));

    const v = {
      kind: 'vehicle',
      netId: this.list.length,
      type,
      name: sp.name,
      spec: sp,
      seats: seatDefs,
      color: color || sp.color,
      pos: new THREE.Vector3(x, y, z),
      vel: new THREE.Vector3(),
      yaw,
      speed: 0,
      steer: 0,
      wheelVisual: 0,
      fuel: clamp(fuel, 0, 100),
      hp: hp !== undefined ? hp : sp.hp,
      maxHp: sp.hp,
      lights: false,
      driver: false,
      passengerLocal: false,
      remoteDriverId: '',
      netTargetPos: new THREE.Vector3(x, y, z),
      netTargetYaw: yaw,
      netLastRx: 0,
      grounded: true,
      suspY: 0,
      suspVel: 0,
      bodyPitch: 0,
      bodyRoll: 0,
      noiseCd: 0,
      ...built,
      turretGrp,
      turretPitchGrp,
      turretRecoilGrp,
      turretMuzzle,
      turretFlash,
      turretCd: 0,
      turretMag: Number.isFinite(Number(turretMag)) ? clamp(Number(turretMag), 0, 250) : 250,
      turretMaxMag: 250,
      turretReloadT: 0,
      turretReloadDur: 2.6,
      turretRecoil: 0,
      turretFlashT: 0,
      turretYaw: 0,
      turretPitch: 0,
      hasTurret: !!(sp && sp.hasTurret),
      pitch: 0, roll: 0,
      // v1.2.1: independent 4-corner suspension (FL, FR, RL, RR):
      // cE = body offset from ground, cEV = its velocity, cG/cGV = last ground height / vertical speed
      cE: [0, 0, 0, 0],
      cEV: [0, 0, 0, 0],
      cG: [y, y, y, y],
      cGV: [0, 0, 0, 0],
      getFuelCapWorldPos(out = new THREE.Vector3()) {
        const loc = this.fuelCapLocal || new THREE.Vector3(-0.98, 0.88, -1.25);
        if (this.root) {
          if (Math.hypot(this.root.position.x - this.pos.x, this.root.position.z - this.pos.z) > 0.25) {
            this.root.position.copy(this.pos);
            this.root.rotation.y = this.yaw || 0;
          }
          this.root.updateMatrixWorld(true);
          return out.copy(loc).applyMatrix4(this.root.matrixWorld);
        }
        const c = Math.cos(this.yaw || 0), s = Math.sin(this.yaw || 0);
        return out.set(this.pos.x + loc.x * c + loc.z * s, this.pos.y + loc.y, this.pos.z - loc.x * s + loc.z * c);
      },
    };
    // Exact oriented 3D bounding-box parts matching the real chassis (solid corners/walls + walkable hood/bed/roof, ZERO invisible barrier above!)
    const partsDef = type === 'pickup'
      ? [
          { lx: 0,     lz:  1.68, hx: 1.00, hz: 0.84, h: 1.16 }, // solid front hood (walkable!)
          { lx: 0,     lz:  0.16, hx: 0.99, hz: 0.78, h: 1.92 }, // solid cab & roof (walkable!)
          { lx: 0,     lz: -1.52, hx: 0.96, hz: 0.90, h: 0.72 }, // pickup cargo bed floor (walkable!)
          { lx: -0.94, lz: -1.52, hx: 0.14, hz: 0.94, h: 1.27 }, // bed left side wall (solid!)
          { lx:  0.94, lz: -1.52, hx: 0.14, hz: 0.94, h: 1.27 }, // bed right side wall (solid!)
          { lx: 0,     lz: -2.36, hx: 1.02, hz: 0.15, h: 1.27 }, // bed rear tailgate (solid!)
        ]
      : type === 'jeep'
      ? [
          { lx: 0, lz:  1.50, hx: 0.99, hz: 0.74, h: 1.17 }, // solid jeep hood
          { lx: 0, lz: -0.62, hx: 0.99, hz: 1.44, h: 1.96 }, // solid jeep body & rollcage
        ]
      : [
          { lx: 0, lz:  1.60, hx: 0.97, hz: 0.76, h: 0.97 }, // solid sedan hood
          { lx: 0, lz: -0.10, hx: 0.94, hz: 0.96, h: 1.67 }, // solid sedan cabin roof
          { lx: 0, lz: -1.68, hx: 0.97, hz: 0.68, h: 1.00 }, // solid sedan trunk
        ];
    v.colDefs = partsDef;
    v.cols = partsDef.map(pd => this.grid.add({
      kind: 'obb', x, z, hx: pd.hx, hz: pd.hz, cos: Math.cos(yaw), sin: Math.sin(yaw), top: y + pd.h, ref: v,
    }));
    v.col = v.cols[0];
    this._syncColliders(v);
    this._align(v, 1, 0, 0, true);
    this.list.push(v);
    if (this.G.profile && this.G.profile.outfit) this._applyOutfitTo(v, this.G.profile.outfit);
    if (this.G.engine) this.G.engine.applyToObject(v.root);
    return v;
  }

  _applyOutfitTo(v, outfitId) {
    const o = getOutfit(outfitId);
    if (v.sleeveMat) v.sleeveMat.color.setHex(o.jacket);
    if (v.skinMat) v.skinMat.color.setHex(o.skin);
    if (v.hairMat) v.hairMat.color.setHex(o.hair);
  }

  applyOutfit(outfitId) {
    for (const v of this.list) this._applyOutfitTo(v, outfitId);
  }

  _syncColliders(v) {
    const cos = Math.cos(v.yaw), sin = Math.sin(v.yaw);
    const by = v.pos.y + (v.suspY || 0);
    for (let i = 0; i < v.cols.length; i++) {
      const pd = v.colDefs[i];
      const c = v.cols[i];
      c.x = v.pos.x + pd.lx * cos + pd.lz * sin;
      c.z = v.pos.z - pd.lx * sin + pd.lz * cos;
      c.cos = cos;
      c.sin = sin;
      c.top = by + pd.h;
      this.grid.move(c);
    }
  }

  toggleLights(v) {
    v.lights = !v.lights;
    // +60% brighter headlights (18 -> 29 SpotLight + near-hood PointLight glow!)
    v.beam.intensity = v.lights ? 29 : 0;
    if (v.nearGlow) v.nearGlow.intensity = v.lights ? 5.5 : 0;
    v.hlMat.color.set(v.lights ? 0xffffff : 0x666655);
  }

  refuel(v) {
    if (!this.G.inv.has('fuel')) return false;
    if (v.fuel >= 99) { this.G.ui.toast('الخزان ممتلئ بالفعل'); return false; }
    this.G.inv.remove('fuel', 1);
    v.fuel = Math.min(100, v.fuel + 55);
    this.G.audio.drink();
    if (this.G.ach) this.G.ach.inc('vehService', 1);
    this.G.ui.toast(`تم تعبئة الوقود (${Math.round(v.fuel)}%)`);
    return true;
  }

  repair(v) {
    if (!this.G.inv.has('repair_kit')) return false;
    if (v.hp >= v.maxHp - 1) { this.G.ui.toast('المركبة سليمة'); return false; }
    this.G.inv.remove('repair_kit', 1);
    v.hp = Math.min(v.maxHp, v.hp + v.maxHp * 0.65);
    this.G.audio.craft();
    if (this.G.ach) this.G.ach.inc('vehService', 1);
    this.G.ui.toast(`تم إصلاح المركبة (${Math.round((v.hp / v.maxHp) * 100)}%)`);
    return true;
  }

  // v1.2.1: Realistic 4-corner independent suspension.
  // Each wheel samples its own patch of terrain. Per-corner spring-dampers work in coordinates
  // RELATIVE to the ground (driven by the ground's vertical acceleration), so a bump lifts one
  // corner first, a dip drops that corner, and steady slopes never make the car float.
  _align(v, dt, dynPitch = 0, dynRoll = 0, snap = false) {
    const t = this.terrain;
    const h = Math.min(Math.max(dt || 0.016, 0.001), 0.05);
    const fx = Math.sin(v.yaw), fz = Math.cos(v.yaw);
    const rx = Math.cos(v.yaw), rz = -Math.sin(v.yaw);
    const W = v.wheels;
    const G4 = this._g4 || (this._g4 = [0, 0, 0, 0]);
    const B4 = this._b4 || (this._b4 = [0, 0, 0, 0]);

    for (let i = 0; i < 4; i++) {
      const w = W[i];
      const g = t.getHeight(v.pos.x + rx * w.lx + fx * w.lz, v.pos.z + rz * w.lx + fz * w.lz);
      G4[i] = g;
      if (snap || !v.grounded) {
        if (snap) { v.cE[i] = 0; v.cEV[i] = 0; }
        v.cG[i] = g; v.cGV[i] = 0;
      } else {
        const gv = (g - v.cG[i]) / h;
        const ga = clamp((gv - v.cGV[i]) / h, -90, 90);
        v.cG[i] = g; v.cGV[i] = gv;
        // e'' = -k·e - c·e' - ground''   (expressive real off-road suspension)
        const lim = v.spec.suspTravel || 0.35;
        v.cEV[i] += (-135 * v.cE[i] - 15.5 * v.cEV[i] - ga) * h;
        v.cE[i] += v.cEV[i] * h;
        // suspension travel limits (bump stops)
        if (v.cE[i] > lim) { v.cE[i] = lim; if (v.cEV[i] > 0) v.cEV[i] = 0; }
        if (v.cE[i] < -lim * 0.85) { v.cE[i] = -lim * 0.85; if (v.cEV[i] < 0) v.cEV[i] = 0; }
      }
      B4[i] = g + v.cE[i];
    }

    const L = W[0].lz - W[2].lz;           // wheelbase
    const T = W[1].lx - W[0].lx;           // track width (+x side minus -x side)
    let targetPitch, targetRoll, centerY;
    if (v.grounded) {
      const front = (B4[0] + B4[1]) * 0.5, rear = (B4[2] + B4[3]) * 0.5;
      const plusX = (B4[1] + B4[3]) * 0.5, minusX = (B4[0] + B4[2]) * 0.5;
      const kz = (front - rear) / L, kx = (plusX - minusX) / T;
      const midZ = (W[0].lz + W[2].lz) * 0.5;
      centerY = (B4[0] + B4[1] + B4[2] + B4[3]) * 0.25 - midZ * kz;
      // +rotation.x lowers the nose; +rotation.z raises the +x side
      targetPitch = clamp(-Math.atan(kz), -0.88, 0.88);
      targetRoll = clamp(Math.atan(kx), -0.72, 0.72);
      // Wheels articulate independently to stay planted on their own ground
      const wLim = (v.spec.suspTravel || 0.35) + 0.08;
      for (let i = 0; i < 4; i++) {
        const w = W[i];
        const planeH = centerY + w.lz * kz + w.lx * kx;
        w.pivot.position.y = w.baseY + clamp(G4[i] - planeH, -wLim, wLim);
      }
    } else {
      centerY = v.pos.y;
      targetPitch = clamp(v.pitch - v.vel.y * 0.006, -0.7, 0.7);
      targetRoll = v.roll * 0.97;
      for (const w of W) w.pivot.position.y = lerp(w.pivot.position.y, w.baseY - 0.18, Math.min(1, h * 9));
    }

    const rate = snap ? 1 : Math.min(1, h * 18);
    // Clean terrain-aligned pitch/roll WITHOUT acceleration/braking jolt (keeps 1st-person driver view rock-solid!)
    const gRate = snap ? 1 : Math.min(1, h * 10);
    v.groundPitch = lerp(v.groundPitch || 0, targetPitch, gRate);
    v.groundRoll = lerp(v.groundRoll || 0, targetRoll, gRate);
    v.pitch = lerp(v.pitch, targetPitch + dynPitch, rate);
    v.roll = lerp(v.roll, targetRoll + dynRoll, rate);
    v.root.position.set(v.pos.x, centerY + v.suspY, v.pos.z);
    v.root.rotation.order = 'YXZ';
    v.root.rotation.set(v.pitch, v.yaw, v.roll);
  }

  update(dt) {
    const G = this.G;
    const t = this.terrain;
    const px = G.player ? G.player.pos.x : 0;
    const pz = G.player ? G.player.pos.z : 0;
    const vd = (G.viewDist || (G.quality && G.quality.viewDist) || 140) + 28;
    const vd2 = vd * vd;

    for (const v of this.list) {
      if (v.hasTurret) {
        if (v.turretFlashT > 0) {
          v.turretFlashT = Math.max(0, v.turretFlashT - dt);
          if (v.turretFlash) {
            v.turretFlash.visible = v.turretFlashT > 0;
            v.turretFlash.rotation.z += dt * 45;
          }
        } else if (v.turretFlash && v.turretFlash.visible) {
          v.turretFlash.visible = false;
        }
        if (v.turretRecoil > 0) {
          v.turretRecoil = Math.max(0, v.turretRecoil - dt * 1.4);
          if (v.turretRecoilGrp) v.turretRecoilGrp.position.z = -v.turretRecoil;
        }
      }
      const dxP = v.pos.x - px, dzP = v.pos.z - pz;
      const d2P = dxP * dxP + dzP * dzP;
      v.root.visible = v.driver || v.passengerLocal || !!v.remoteDriverId || d2P < vd2;

      // Smooth Co-Op interpolation when a remote teammate is driving this vehicle!
      if (v.remoteDriverId && !v.driver) {
        if (Date.now() - (v.netLastRx || 0) > 6500) {
          v.remoteDriverId = '';
        } else {
          v._parkedSleep = false;
          const rk = Math.min(1, dt * 14);
          v.pos.x = lerp(v.pos.x, v.netTargetPos.x, rk);
          v.pos.z = lerp(v.pos.z, v.netTargetPos.z, rk);
          v.pos.y = this.terrain.getHeight(v.pos.x, v.pos.z);
          let dyw = v.netTargetYaw - v.yaw;
          while (dyw > Math.PI) dyw -= Math.PI * 2;
          while (dyw < -Math.PI) dyw += Math.PI * 2;
          v.yaw += dyw * rk;
          for (const w of v.wheels) {
            if (w.front) w.pivot.rotation.y = v.steer || 0;
            w.mesh.rotation.x += ((v.speed || 0) / 0.4) * dt;
          }
          v.wheelVisual = lerp(v.wheelVisual, -(v.steer || 0) * 2.65, Math.min(1, dt * 12));
          v.steeringWheel.rotation.z = v.wheelVisual;
          const kmhR = Math.abs(v.speed || 0) * 3.6;
          v.speedNeedle.rotation.z = lerp(v.speedNeedle.rotation.z, 2.2 - clamp(kmhR / 120, 0, 1.04) * 4.4, Math.min(1, dt * 10));
          v.fuelNeedle.rotation.z = 1.2 - clamp(v.fuel / 100, 0, 1) * 2.4;
          v.driverHands.visible = false;
          v.armL.visible = false;
          v.armR.visible = false;
          v.driverBody.visible = false; // Friend's full 3D Spec-Ops rig sits in the driver seat!
          this._align(v, dt, 0, 0);
          this._syncColliders(v);
          continue;
        }
      }

      let throttle = 0, steerIn = 0, handbrake = false;
      if (v.driver) {
        v._parkedSleep = false;
        throttle = G.player.driveInput.throttle;
        steerIn = G.player.driveInput.steer;
        handbrake = G.player.driveInput.brake;
        if (v.fuel <= 0 || v.hp <= 0) throttle = 0;
      } else {
        // Fast-path skip for settled parked vehicles (saves 4x terrain samples & grid updates per parked car!)
        const moving = Math.abs(v.vel.x) > 0.04 || Math.abs(v.vel.z) > 0.04 || !v.grounded
          || Math.abs(v.suspY) > 0.008 || Math.abs(v.suspVel) > 0.04;
        if (!moving && v._parkedSleep) {
          v.speed = 0;
          continue;
        }
      }

      const sp = v.spec;
      const fx = Math.sin(v.yaw), fz = Math.cos(v.yaw);
      const rx = Math.cos(v.yaw), rz = -Math.sin(v.yaw);

      // Compute terrain surface slope gradient & normal force under vehicle
      const e = 1.4;
      const gx = (t.getHeight(v.pos.x + e, v.pos.z) - t.getHeight(v.pos.x - e, v.pos.z)) / (2 * e);
      const gz = (t.getHeight(v.pos.x, v.pos.z + e) - t.getHeight(v.pos.x, v.pos.z - e)) / (2 * e);
      const slopeMag = Math.hypot(gx, gz);
      if (!v.driver && v.grounded && slopeMag <= 0.72
          && Math.abs(v.vel.x) <= 0.04 && Math.abs(v.vel.z) <= 0.04
          && Math.abs(v.suspY) <= 0.008 && Math.abs(v.suspVel) <= 0.04) {
        v.vel.set(0, 0, 0);
        v.speed = 0;
        v.suspY = 0;
        v.suspVel = 0;
        v._parkedSleep = true;
        continue;
      }
      const cosSlope = 1 / Math.sqrt(1 + slopeMag * slopeMag);
      const onRoad = t.roadDist(v.pos.x, v.pos.z) < 6;
      const biome = t.biomeAt(v.pos.x, v.pos.z);
      const inWater = v.pos.y < WATER + 0.25;
      // Top speed reaches 90 km/h (25.0 m/s) smoothly on road and ~83 km/h off-road!
      const maxSpd = sp.maxSpeed * (inWater ? 0.38 : onRoad ? 1.0 : 0.92);

      // Decompose horizontal velocity into forward & lateral components
      let fwd = v.vel.x * fx + v.vel.z * fz;
      let lat = v.vel.x * rx + v.vel.z * rz;

      // Realistic progressive acceleration: smooth acceptable takeoff from 0 -> strong mid-gear surge -> 90 km/h!
      let accelPitch = 0;
      if (v.grounded) {
        const climbGrip = sp.climb || 1.0;
        const cliffFade = slopeMag > 1.25 ? clamp(1 - (slopeMag - 1.25) * 2.2, 0.12, 1.0) : 1.0;
        const traction = clamp(cosSlope * climbGrip * cliffFade, 0.14, 1.2);
        const absF = Math.abs(fwd);
        // Smooth launch curve: ~0.48x at 0 km/h (gentle believable start), ramps to 1.0x by 25 km/h,
        // tapers naturally above 65 km/h up to 90 km/h (plus slope assist so mountain climbing stays strong!)
        const launchRamp = absF < 7.0 ? (0.48 + 0.52 * (absF / 7.0)) : (absF > 18.0 ? clamp(1.0 - (absF - 18.0) / 16.0, 0.48, 1.0) : 1.0);
        const hillBoost = slopeMag > 0.22 && absF < 8.0 ? 1.45 : 1.0;

        if (throttle > 0.05) {
          if (fwd < -0.5) { fwd += sp.brake * Math.min(1, traction) * dt; accelPitch = 0.025; }
          else { fwd += sp.accel * launchRamp * hillBoost * throttle * traction * dt; accelPitch = -0.018 * throttle; }
        } else if (throttle < -0.05) {
          if (fwd > 0.5) { fwd -= sp.brake * Math.min(1, traction) * dt; accelPitch = 0.03; }
          else { fwd += sp.accel * 0.55 * throttle * traction * dt; accelPitch = 0.016; }
        } else {
          // Natural rolling resistance (parked cars engage parking brake on moderate hills)
          const drag = (v.driver ? 2.1 : (slopeMag > 0.72 ? 1.6 : 11.0)) * dt;
          if (Math.abs(fwd) <= drag) fwd = 0;
          else fwd -= Math.sign(fwd) * drag;
        }
        if (handbrake) {
          const b = sp.brake * 1.55 * dt;
          if (Math.abs(fwd) <= b) fwd = 0;
          else fwd -= Math.sign(fwd) * b;
          accelPitch = Math.sign(fwd) * 0.035;
        }

        // Lateral tire grip (drifting on snow/sand/handbrake, strong control on hills)
        const grip = handbrake ? 2.2 : (onRoad ? 9.5 : (biome === 'snow' ? 4.2 : biome === 'desert' ? 5.6 : 6.8));
        lat *= Math.max(0, 1 - grip * dt);
      }

      fwd = clamp(fwd, -maxSpd * 0.45, maxSpd);
      v.vel.x = fx * fwd + rx * lat;
      v.vel.z = fz * fwd + rz * lat;

      // Real downhill gravity projection along the slope (g * sin(theta) * cos(theta))
      // Parked cars on moderate slopes hold still; driving/coasting feels genuine weight on mountains!
      if (v.grounded && slopeMag > 0.06 && (v.driver || slopeMag > 0.72) && !handbrake) {
        const gravScale = (slopeMag > 1.2 ? 22.0 : 13.5) / (1 + slopeMag * slopeMag);
        v.vel.x -= gx * gravScale * dt;
        v.vel.z -= gz * gravScale * dt;
      }

      // Air drag at high speeds
      const hSpd = Math.hypot(v.vel.x, v.vel.z);
      if (hSpd > 1) {
        const air = Math.min(0.35, 0.004 * hSpd) * dt;
        v.vel.x *= (1 - air);
        v.vel.z *= (1 - air);
      }

      // Steering (smooth speed-sensitive turn rate)
      v.steer = lerp(v.steer, steerIn * 0.58, Math.min(1, dt * 8));
      v.speed = v.vel.x * fx + v.vel.z * fz;
      const speedFactor = clamp(Math.abs(v.speed) / 4.2, 0, 1);
      if (v.grounded && Math.abs(v.speed) > 0.16) {
        v.yaw += v.steer * sp.turn * speedFactor * Math.sign(v.speed) * (handbrake ? 1.35 : 1.0) * dt;
      }

      // Fuel burn & loud engine noise alert
      if (v.driver && Math.abs(v.speed) > 0.5 && v.fuel > 0) {
        v.fuel = Math.max(0, v.fuel - sp.fuelBurn * dt * (0.4 + Math.abs(v.speed) / sp.maxSpeed));
        v.noiseCd -= dt;
        if (v.noiseCd <= 0) {
          v.noiseCd = 0.65;
          G.zombies.alertNoise(v.pos.x, v.pos.z, 26 + Math.abs(v.speed) * 0.9);
        }
      }

      // Integrate 3D position + real gravity / hill-crest jumping + 4-corner landing compression!
      const prevX = v.pos.x, prevZ = v.pos.z;
      const prevGroundY = t.getHeight(prevX, prevZ);
      v.pos.x = clamp(v.pos.x + v.vel.x * dt, -LIMIT, LIMIT);
      v.pos.z = clamp(v.pos.z + v.vel.z * dt, -LIMIT, LIMIT);
      const groundY = t.getHeight(v.pos.x, v.pos.z);

      if (v.grounded) {
        // Launch airborne if driving fast off a crest!
        const dropRate = (groundY - prevGroundY) / (dt || 0.016);
        if (dropRate < -4.8 && hSpd > 9) {
          v.grounded = false;
          v.vel.y = Math.max(-2.2, (groundY - prevGroundY) * 0.42 / (dt || 0.016));
          v.pos.y = prevGroundY + v.vel.y * dt;
        } else {
          v.pos.y = groundY;
          v.vel.y = 0;
        }
      } else {
        v.vel.y -= 20.0 * dt;
        v.pos.y += v.vel.y * dt;
        if (v.pos.y <= groundY) {
          const impactY = Math.abs(v.vel.y);
          v.pos.y = groundY;
          v.vel.y = 0;
          v.grounded = true;
          // Suspension landing bounce across body & all 4 independent corners!
          v.suspVel -= Math.min(impactY, 14) * 0.14;
          for (let ci = 0; ci < 4; ci++) v.cEV[ci] -= Math.min(impactY, 12) * 0.25;
          if (impactY > 5.5) {
            G.audio.carHit();
            G.particles.dust(v.pos.x, v.pos.y + 0.25, v.pos.z);
          }
        }
      }

      // Chassis secondary spring-damper suspension
      v.suspVel += (-68 * v.suspY - 10.0 * v.suspVel) * dt;
      v.suspY = clamp(v.suspY + v.suspVel * dt, -0.35, 0.35);

      // Collisions with trees (ram to knock down!), cacti (smash & drop interior loot!), buildings & rocks
      const stepDistV = Math.hypot(v.pos.x - prevX, v.pos.z - prevZ);
      if (v.driver && stepDistV > 0.01 && G.ach) {
        this._driveAcc = (this._driveAcc || 0) + stepDistV;
        if (this._driveAcc >= 20) {
          const addM = Math.floor(this._driveAcc);
          this._driveAcc -= addM;
          G.ach.inc('driveMeters', addM);
        }
      }
      if (stepDistV > 0.005) {
        if (hSpd > 2.8 && G.props && G.props.knockDownByVehicle) {
          const cosY = Math.cos(v.yaw), sinY = Math.sin(v.yaw);
          const halfW = 1.15, halfL = v.type === 'jeep' ? 2.25 : 2.55;
          const near = this.grid.query(v.pos.x, v.pos.z, 3.4);
          for (let ni = 0; ni < near.length; ni++) {
            const nc = near[ni];
            if (!nc.ref || nc.ref.kind !== 'tree' || !nc.ref.alive) continue;
            const tr = nc.ref;
            const dtx = tr.x - v.pos.x, dtz = tr.z - v.pos.z;
            const lx = dtx * cosY - dtz * sinY;
            const lz = dtx * sinY + dtz * cosY;
            const cr = (nc.r || 0.35) + 0.15;
            if (Math.abs(lx) <= halfW + cr && Math.abs(lz) <= halfL + cr) {
              const isCactus = tr.type === 5;
              G.props.knockDownByVehicle(tr, v.pos.x, v.pos.z);
              if (isCactus) {
                v.vel.x *= 0.92; v.vel.z *= 0.92;
                v.suspVel -= 0.08;
                G.audio.cactusSmash();
                if (v.driver) G.ui.toast('🌵 أسقطت الصبار! انزل لجمع ما بداخله');
              } else {
                v.vel.x *= 0.72; v.vel.z *= 0.72;
                v.hp = Math.max(5, v.hp - 2.5);
                v.suspVel -= 0.24;
                G.audio.carHit();
                if (v.driver) G.ui.toast('🌲 أسقطت الشجرة! يمكنك جمع الحطب الساقط');
              }
            }
          }
        }

        const hit = resolveCollisions(this.grid, v.pos, 1.7, v, c => c.ref !== v && (!c.ref || (c.ref.kind !== 'bush' && c.ref.kind !== 'bag' && c.ref.kind !== 'corpse')), v.pos.y, 2.2, 0.35);
        if (hit) {
          const impact = Math.hypot(v.vel.x, v.vel.z);
          if (impact > 6.5) {
            v.hp = Math.max(0, v.hp - (impact - 5.5) * 2.5);
            G.audio.carHit();
            G.particles.stone(v.pos.x, v.pos.y + 0.8, v.pos.z);
            v.suspVel -= 0.4;
          }
          v.vel.x *= -0.32;
          v.vel.z *= -0.32;
        }

        // Ram zombies, cave dwellers, AND cows/sheep with real 3D launch ragdoll physics & blood!
        if (hSpd > 3.2) {
          for (const z of G.zombies.list) {
            if (!z.alive || (z._carHitCd || 0) > 0) continue;
            const d = Math.hypot(z.pos.x - v.pos.x, z.pos.z - v.pos.z);
            if (d < 2.35 && Math.abs(z.pos.y - v.pos.y) < 2.4) {
              z._carHitCd = 0.42;
              if (typeof G.zombies.vehicleImpact === 'function') {
                G.zombies.vehicleImpact(z, v, hSpd, fx, fz);
              } else {
                const dmg = hSpd * 7.2;
                const kx = (z.pos.x - v.pos.x) / (d || 1) + fx * 0.85;
                const kz = (z.pos.z - v.pos.z) / (d || 1) + fz * 0.85;
                G.zombies.damage(z, dmg, false, kx * hSpd * 0.55, kz * hSpd * 0.55);
              }
              if (!z.alive && G.ach) G.ach.inc('vehicleKills', 1);
              v.hp = Math.max(10, v.hp - (hSpd > 8 ? 3 : 1.5));
              v.vel.x *= 0.88; v.vel.z *= 0.88;
              v.suspVel -= 0.18;
              G.audio.carHit();
            }
          }
          if (G.animals && G.animals.list) {
            for (const a of G.animals.list) {
              if (!a.alive || (a.carHitCd || 0) > 0) continue;
              const hitR = a.kind === 'cow' ? 2.55 : 2.20;
              const d = Math.hypot(a.pos.x - v.pos.x, a.pos.z - v.pos.z);
              if (d < hitR && Math.abs(a.pos.y - v.pos.y) < 2.4) {
                if (typeof G.animals.vehicleImpact === 'function') {
                  G.animals.vehicleImpact(a, v, hSpd, fx, fz);
                } else {
                  G.animals.damage(a, hSpd * 6.5, true, fx * hSpd, fz * hSpd);
                }
                const slow = a.kind === 'cow' ? 0.84 : 0.92;
                v.vel.x *= slow; v.vel.z *= slow;
                v.suspVel -= a.kind === 'cow' ? 0.28 : 0.14;
                v.hp = Math.max(10, v.hp - (a.kind === 'cow' ? 2.5 : 1.0));
              }
            }
          }
          if (G.caves && hSpd > 5.0) {
            for (const dw of G.caves.dwellers) {
              if (!dw.alive) continue;
              const d = Math.hypot(dw.pos.x - v.pos.x, dw.pos.z - v.pos.z);
              if (d < 2.25) {
                const dmg = hSpd * 6.8;
                const kx = (dw.pos.x - v.pos.x) / (d || 1) + fx * 0.8;
                const kz = (dw.pos.z - v.pos.z) / (d || 1) + fz * 0.8;
                G.caves.damage(dw, dmg, false, kx * hSpd * 0.5, kz * hSpd * 0.5);
                if (!dw.alive && G.ach) G.ach.inc('vehicleKills', 1);
                v.hp = Math.max(10, v.hp - 2.5);
                v.vel.x *= 0.9; v.vel.z *= 0.9;
                G.audio.carHit();
              }
            }
          }
        } else if (hSpd > 0.6 && G.animals && G.animals.list) {
          // Even at low parking speeds, cows & sheep physically bump away instead of acting like ghosts!
          for (const a of G.animals.list) {
            if (!a.alive || (a.carHitCd || 0) > 0) continue;
            const hitR = a.kind === 'cow' ? 2.4 : 2.05;
            const d = Math.hypot(a.pos.x - v.pos.x, a.pos.z - v.pos.z);
            if (d < hitR && Math.abs(a.pos.y - v.pos.y) < 2.4) {
              const nx = (a.pos.x - v.pos.x) / (d || 1), nz = (a.pos.z - v.pos.z) / (d || 1);
              a.vel.x += (nx + fx * 0.5) * 4.5;
              a.vel.z += (nz + fz * 0.5) * 4.5;
              a.state = 'flee'; a.fleeT = 3.5; a.fx = nx; a.fz = nz;
              a.carHitCd = 0.45;
              if (G.audio && G.audio.cowHit) G.audio.cowHit(0.65, a.pos.x, a.pos.y + 0.8, a.pos.z);
            }
          }
        }

        this._syncColliders(v);

        // Tire dust / snow spray while drifting or driving off-road
        if (v.grounded && (!onRoad || Math.abs(lat) > 2.2) && hSpd > 5.5 && Math.random() < dt * 14) {
          const pCol = biome === 'snow' ? 0xeef6ff : biome === 'desert' ? 0xdcc07c : 0x8c7b62;
          G.particles.burst(v.pos.x - fx * 2, v.pos.y + 0.25, v.pos.z - fz * 2, pCol, 2, 1.8, 2.0, 1.7, 0.55);
        }
      }

      // Dynamic suspension body roll (leans outward in turns) & pitch (squat/dive)
      // In 1st-person driving, eliminate launch squat/pitch & sway so dashboard stays 100% locked to driver eyes!
      const fpDriving = !!(v.driver && G.player && G.player.viewMode === 'fp');
      v.bodyPitch = lerp(v.bodyPitch, fpDriving ? 0 : accelPitch, Math.min(1, dt * (fpDriving ? 18 : 8)));
      const targetBodyRoll = fpDriving ? 0 : clamp(-v.steer * clamp(v.speed / 12, -1, 1) * 0.16, -0.18, 0.18);
      v.bodyRoll = lerp(v.bodyRoll, targetBodyRoll, Math.min(1, dt * (fpDriving ? 18 : 8)));

      // Animate exterior wheels
      for (const w of v.wheels) {
        if (w.front) w.pivot.rotation.y = v.steer;
        w.mesh.rotation.x += (v.speed / 0.4) * dt;
      }

      // Live Dashboard Gauges (Speedometer, RPM, Fuel) — sweeps clockwise from driver POV!
      const kmh = Math.abs(v.speed) * 3.6;
      const spdNorm = clamp(kmh / 120, 0, 1.04);
      const gearFrac = (kmh % 32) / 32;
      const rpmNorm = v.driver && v.fuel > 0 && v.hp > 0
        ? clamp(0.16 + gearFrac * 0.62 + Math.abs(throttle) * 0.22, 0.1, 1.0)
        : 0;
      v.speedNeedle.rotation.z = lerp(v.speedNeedle.rotation.z, 2.2 - spdNorm * 4.4, Math.min(1, dt * 10));
      v.rpmNeedle.rotation.z = lerp(v.rpmNeedle.rotation.z, 2.2 - rpmNorm * 4.4, Math.min(1, dt * 12));
      v.fuelNeedle.rotation.z = 1.2 - clamp(v.fuel / 100, 0, 1) * 2.4;

      // Animated Steering Wheel & Driver's TWO Hands turning left/right smoothly!
      // v.steer < 0 = turn RIGHT -> +rotation.z rotates wheel & hands clockwise to the RIGHT!
      v.wheelVisual = lerp(v.wheelVisual, -v.steer * 2.65, Math.min(1, dt * 12));
      v.steeringWheel.rotation.z = v.wheelVisual;

      const hasDriver = !!v.driver;
      const showFpHands = hasDriver && G.player && G.player.viewMode === 'fp';
      // v1.7.0: Never show generic dummy driverBody — player's actual chosen outfit rig sits in the seat in 3rd-person!
      // In 1st-person cockpit view, sync steering hands & sleeves to the player's chosen outfit colors.
      v.driverBody.visible = false;
      v.driverHands.visible = showFpHands;
      v.armL.visible = showFpHands;
      v.armR.visible = showFpHands;
      if (showFpHands && G.player && G.player.bodyMats) {
        if (v.skinMat) v.skinMat.color.copy(G.player.bodyMats.skin.color);
        if (v.sleeveMat) v.sleeveMat.color.copy(G.player.bodyMats.jacket.color);
      }
      if (showFpHands) {
        v.steeringWheel.parent.updateMatrix();
        v.steeringWheel.updateMatrix();
        const zAxis = this._zAxis || (this._zAxis = new THREE.Vector3(0, 0, 1));
        const aimArm = (arm, shoulder, hand) => {
          this._tmpA.copy(hand.position).applyMatrix4(v.steeringWheel.matrix).applyMatrix4(v.steeringWheel.parent.matrix);
          this._tmpB.subVectors(this._tmpA, shoulder);
          const dist = Math.max(0.15, this._tmpB.length());
          arm.position.copy(shoulder);
          arm.scale.set(1, 1, dist / 0.45);
          arm.quaternion.setFromUnitVectors(zAxis, this._tmpB.divideScalar(dist));
        };
        aimArm(v.armL, v.shoulderL, v.handL);
        aimArm(v.armR, v.shoulderR, v.handR);
      }

      this._align(v, dt, v.bodyPitch, v.bodyRoll);
    }
    this.syncSideWindows();
  }

  // Automatically hides ONLY the door window glass where the local player or a Co-Op teammate is leaning out
  // in Attack Mode, and restores the glass immediately when Attack Mode is turned off or they switch/exit!
  syncSideWindows() {
    const p = this.G && this.G.player;
    const mp = this.G && this.G.mp;
    for (let vi = 0; vi < this.list.length; vi++) {
      const v = this.list[vi];
      if (!v || !v.sideWindows) continue;
      let openSet = null;
      if (p && p.vehicle === v && p.vehSeat === 'passenger' && p.vehLeanOut && p.hp > 0) {
        const sd = v.seats && v.seats[p.vehSeatIdx];
        if (sd && sd.winKey) {
          if (!openSet) openSet = new Set();
          openSet.add(sd.winKey);
        }
      }
      if (mp && mp.remotePlayers) {
        for (const rp of mp.remotePlayers.values()) {
          if (rp && rp.hp > 0 && rp.vehIdx === vi && rp.vehLean) {
            const sd = v.seats && v.seats[Number(rp.vehSeat || 1)];
            if (sd && sd.winKey) {
              if (!openSet) openSet = new Set();
              openSet.add(sd.winKey);
            }
          }
        }
      }
      for (const [k, mesh] of Object.entries(v.sideWindows)) {
        if (mesh) mesh.visible = !(openSet && openSet.has(k));
      }
    }
  }

  applyRemoteVehicleState(idx, senderId, pkt) {
    const v = this.list[idx];
    if (!v || v.driver) return;
    const vx = Number(pkt.vx), vz = Number(pkt.vz);
    if (!Number.isFinite(vx) || !Number.isFinite(vz)) return;
    const vyw = Number(pkt.vyw) || 0;
    const jumpDist = Math.hypot(vx - v.pos.x, vz - v.pos.z);
    v.remoteDriverId = senderId || '';
    v.netTargetPos.set(vx, Number(pkt.vy) || this.terrain.getHeight(vx, vz), vz);
    v.netTargetYaw = vyw;
    v.speed = Number(pkt.vsp) || 0;
    v.steer = Number(pkt.vst) || 0;
    if (pkt.vhp !== undefined) v.hp = clamp(Number(pkt.vhp) || v.hp, 0, v.maxHp);
    if (pkt.vfl !== undefined) v.fuel = clamp(Number(pkt.vfl) || v.fuel, 0, 100);
    if (pkt.vlt !== undefined && !!pkt.vlt !== !!v.lights) this.toggleLights(v);
    v.netLastRx = Date.now();
    v._parkedSleep = false;
    // Snap immediately if far away (e.g. joining a friend who already drove across the map!)
    if (jumpDist > 14) {
      v.pos.copy(v.netTargetPos);
      v.yaw = vyw;
      this._align(v, 0.016, 0, 0, true);
      this._syncColliders(v);
    }
  }

  clearRemoteDriver(senderId) {
    if (!senderId) return;
    for (const v of this.list) {
      if (v.remoteDriverId === senderId) {
        v.remoteDriverId = '';
        v.speed = 0;
        v.vel.set(0, 0, 0);
      }
    }
  }

  getNetSnapshot() {
    return this.list.map((v, i) => ({
      i,
      x: Math.round(v.pos.x * 100) / 100,
      z: Math.round(v.pos.z * 100) / 100,
      yw: Math.round(v.yaw * 100) / 100,
      hp: Math.round(v.hp),
      fl: Math.round(v.fuel),
      lt: v.lights ? 1 : 0,
    }));
  }

  applyNetSnapshot(arr) {
    if (!Array.isArray(arr)) return;
    for (const s of arr) {
      if (!s || typeof s.i !== 'number') continue;
      const v = this.list[s.i];
      if (!v || v.driver) continue;
      if (Number.isFinite(s.x) && Number.isFinite(s.z)) {
        v.pos.set(s.x, this.terrain.getHeight(s.x, s.z), s.z);
        v.netTargetPos.copy(v.pos);
        v.yaw = Number(s.yw) || 0;
        v.netTargetYaw = v.yaw;
        if (s.hp !== undefined) v.hp = clamp(Number(s.hp), 0, v.maxHp);
        if (s.fl !== undefined) v.fuel = clamp(Number(s.fl), 0, 100);
        if (s.lt !== undefined && !!s.lt !== !!v.lights) this.toggleLights(v);
        v._parkedSleep = false;
        this._align(v, 0.016, 0, 0, true);
        this._syncColliders(v);
      }
    }
  }

  toJSON() {
    return this.list.map(v => ({
      type: v.type, x: v.pos.x, z: v.pos.z, yaw: v.yaw,
      fuel: Math.round(v.fuel), hp: Math.round(v.hp), color: v.color,
      ...(v.hasTurret ? { turretMag: v.turretMag } : {}),
    }));
  }
}
