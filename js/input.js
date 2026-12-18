// Unified Keyboard + Xbox & PlayStation Gamepad Input Manager with Live Customizable Remapping
import { clamp } from './utils.js';

export const DEFAULT_KEYBINDS = {
  moveForward: 'KeyW',
  moveBack:    'KeyS',
  moveLeft:    'KeyA',
  moveRight:   'KeyD',
  sprint:      'ShiftLeft',
  jump:        'Space',
  crouch:      'KeyC',
  prone:       'KeyZ',
  reload:      'KeyR',
  interact:    'KeyE',
  viewMode:    'KeyV',
  flashlight:  'KeyF',
  craft:       'Tab',
  pause:       'Escape',
  prevWeapon:  'KeyQ',
  nextWeapon:  'KeyX',
  vehGas:      'KeyW',
  vehRev:      'KeyS',
  vehLeft:     'KeyA',
  vehRight:    'KeyD',
  vehBrake:    'Space',
  vehLights:   'KeyL',
  vehExit:     'KeyE',
};

// Standard W3C Gamepad button indices (shared by Xbox Series/One/360 & PlayStation DualSense/DualShock!)
export const DEFAULT_PADBINDS = {
  fire:        7,  // RT / R2
  scope:       6,  // LT / L2
  jump:        0,  // A / ✕
  crouch:      1,  // B / ○
  reload:      2,  // X / □
  interact:    3,  // Y / △
  sprint:      10, // L3 / LS
  prone:       11, // R3 / RS
  prevWeapon:  4,  // LB / L1
  nextWeapon:  5,  // RB / R1
  viewMode:    12, // D-Pad Up
  flashlight:  13, // D-Pad Down
  craft:       8,  // View / Share
  pause:       9,  // Menu / Options
  vehGas:      7,  // RT / R2
  vehRev:      6,  // LT / L2
  vehBrake:    1,  // B / ○
  vehLights:   13, // D-Pad Down
  vehExit:     3,  // Y / △
};

export const INPUT_ACTIONS = [
  { id: 'moveForward', label: 'التحرك للأمام',       key: true,  pad: false },
  { id: 'moveBack',    label: 'التحرك للخلف',        key: true,  pad: false },
  { id: 'moveLeft',    label: 'التحرك لليسار',       key: true,  pad: false },
  { id: 'moveRight',   label: 'التحرك لليمين',       key: true,  pad: false },
  { id: 'fire',        label: 'إطلاق النار / الضرب', key: false, pad: true  },
  { id: 'scope',       label: 'التصويب / المنظار',   key: false, pad: true  },
  { id: 'sprint',      label: 'الركض السريع',        key: true,  pad: true  },
  { id: 'jump',        label: 'القفز',               key: true,  pad: true  },
  { id: 'crouch',      label: 'الانحناء',            key: true,  pad: true  },
  { id: 'prone',       label: 'الانبطاح',            key: true,  pad: true  },
  { id: 'reload',      label: 'التلقيم / التدوير',   key: true,  pad: true  },
  { id: 'interact',    label: 'تفاعل / ركوب',        key: true,  pad: true  },
  { id: 'viewMode',    label: 'تبديل المنظور (1/3)', key: true,  pad: true  },
  { id: 'flashlight',  label: 'مصباح الصدر 🔦',      key: true,  pad: true  },
  { id: 'prevWeapon',  label: 'السلاح السابق',       key: true,  pad: true  },
  { id: 'nextWeapon',  label: 'السلاح التالي',       key: true,  pad: true  },
  { id: 'craft',       label: 'الحقيبة والصناعة',    key: true,  pad: true  },
  { id: 'pause',       label: 'إيقاف مؤقت',          key: true,  pad: true  },
  { id: 'vehGas',      label: 'السيارة: بنزين',      key: true,  pad: true  },
  { id: 'vehRev',      label: 'السيارة: رجوع',       key: true,  pad: true  },
  { id: 'vehLeft',     label: 'السيارة: يسار',       key: true,  pad: false },
  { id: 'vehRight',    label: 'السيارة: يمين',       key: true,  pad: false },
  { id: 'vehBrake',    label: 'السيارة: فرامل يد',   key: true,  pad: true  },
  { id: 'vehLights',   label: 'السيارة: الأضواء',    key: true,  pad: true  },
  { id: 'vehExit',     label: 'السيارة: نزول',       key: true,  pad: true  },
];

const XBOX_NAMES = [
  'A', 'B', 'X', 'Y', 'LB', 'RB', 'LT', 'RT',
  'View', 'Menu', 'LS', 'RS', 'D▲', 'D▼', 'D◀', 'D▶', 'Xbox',
];

const PS_NAMES = [
  '✕', '○', '□', '△', 'L1', 'R1', 'L2', 'R2',
  'Create', 'Options', 'L3', 'R3', 'D▲', 'D▼', 'D◀', 'D▶', 'PS',
];

export function formatKeyCode(code) {
  if (!code) return '—';
  if (code.startsWith('Key')) return code.slice(3);
  if (code.startsWith('Digit')) return code.slice(5);
  const map = {
    Space: 'Space', ShiftLeft: 'L-Shift', ShiftRight: 'R-Shift',
    ControlLeft: 'L-Ctrl', ControlRight: 'R-Ctrl', AltLeft: 'L-Alt',
    Tab: 'Tab', Escape: 'Esc', Enter: 'Enter', Backspace: 'Bksp',
    ArrowUp: '▲', ArrowDown: '▼', ArrowLeft: '◀', ArrowRight: '▶',
  };
  return map[code] || code;
}

export function detectPadBrand(idStr = '') {
  const s = String(idStr || '').toLowerCase();
  if (s.includes('playstation') || s.includes('dualshock') || s.includes('dualsense') || s.includes('sony') || s.includes('054c')) {
    return 'ps';
  }
  return 'xbox';
}

export function formatPadButton(idx, style = 'xbox') {
  if (idx === null || idx === undefined || idx < 0) return '—';
  const arr = style === 'ps' ? PS_NAMES : XBOX_NAMES;
  return arr[idx] || `Btn ${idx}`;
}

export class InputManager {
  constructor(G) {
    this.G = G;
    this.padConnected = false;
    this.padName = '';
    this.detectedBrand = 'xbox';
    this.padMove = { x: 0, y: 0 };
    this.padDrive = { throttle: 0, steer: 0, brake: false };
    this.padSprintHeld = false;
    this._padFireHeld = false;
    this._padScopeHeld = false;
    this._prevBtns = new Array(20).fill(false);
    this._listen = null; // { kind: 'key'|'pad', actionId, onCapture }

    if (typeof window !== 'undefined' && window.addEventListener) {
      window.addEventListener('gamepadconnected', (e) => this._onPadEvent(e, true));
      window.addEventListener('gamepaddisconnected', (e) => this._onPadEvent(e, false));
    }
  }

  get keybinds() {
    return (this.G.settings && this.G.settings.keybinds) || DEFAULT_KEYBINDS;
  }

  get padbinds() {
    return (this.G.settings && this.G.settings.padbinds) || DEFAULT_PADBINDS;
  }

  get padStyle() {
    const pref = this.G.settings && this.G.settings.padStyle;
    if (pref === 'xbox' || pref === 'ps') return pref;
    return this.detectedBrand;
  }

  _onPadEvent(e, connected) {
    const gp = e && e.gamepad;
    if (connected && gp) {
      this.padConnected = true;
      this.padName = gp.id || 'Controller';
      this.detectedBrand = detectPadBrand(gp.id);
      const brandLabel = this.detectedBrand === 'ps' ? 'PlayStation' : 'Xbox';
      if (this.G.ui && this.G.ui.toast) this.G.ui.toast(`🎮 تم توصيل يد تحكم ${brandLabel}`);
    } else {
      const active = this._getActiveGamepad();
      this.padConnected = !!active;
      this.padName = active ? (active.id || 'Controller') : '';
    }
    if (this.G.ui && this.G.ui.renderControlsSettings) this.G.ui.renderControlsSettings();
  }

  _getActiveGamepad() {
    try {
      if (typeof navigator === 'undefined' || typeof navigator.getGamepads !== 'function') return null;
      const pads = navigator.getGamepads();
      if (!pads) return null;
      for (let i = 0; i < pads.length; i++) {
        if (pads[i] && pads[i].connected) return pads[i];
      }
    } catch {}
    return null;
  }

  isKeyDown(actionId) {
    const k = this.G.player && this.G.player.keys;
    if (!k) return false;
    const code = this.keybinds[actionId] || DEFAULT_KEYBINDS[actionId];
    if (code && k[code]) return true;
    // Always keep Arrow keys as handy fallback for movement/driving and ShiftRight for sprint
    if (actionId === 'moveForward' || actionId === 'vehGas') return !!k['ArrowUp'];
    if (actionId === 'moveBack' || actionId === 'vehRev') return !!k['ArrowDown'];
    if (actionId === 'moveLeft' || actionId === 'vehLeft') return !!k['ArrowLeft'];
    if (actionId === 'moveRight' || actionId === 'vehRight') return !!k['ArrowRight'];
    if (actionId === 'sprint' && code === 'ShiftLeft') return !!k['ShiftRight'];
    return false;
  }

  actionForKey(code, inVehicle = false) {
    const kb = this.keybinds;
    const list = inVehicle
      ? ['pause', 'vehExit', 'vehLights', 'viewMode', 'craft', 'reload']
      : ['pause', 'craft', 'jump', 'crouch', 'prone', 'reload', 'interact', 'viewMode', 'flashlight', 'prevWeapon', 'nextWeapon'];
    for (const id of list) {
      if ((kb[id] || DEFAULT_KEYBINDS[id]) === code) return id;
    }
    // Helpful secondary aliases if unbound
    if (code === 'KeyB' || code === 'KeyI') return 'craft';
    return null;
  }

  startListen(kind, actionId, onCapture) {
    this._listen = { kind, actionId, onCapture, startedAt: performance.now() };
  }

  cancelListen() {
    this._listen = null;
  }

  handleKeyCapture(code) {
    if (!this._listen || this._listen.kind !== 'key') return false;
    const { actionId, onCapture } = this._listen;
    this._listen = null;
    if (code === 'Escape' && actionId !== 'pause') {
      if (onCapture) onCapture(null);
      return true;
    }
    if (!this.G.settings.keybinds) this.G.settings.keybinds = { ...DEFAULT_KEYBINDS };
    this.G.settings.keybinds[actionId] = code;
    this.G.saveSettings();
    if (onCapture) onCapture(code);
    return true;
  }

  resetDefaults() {
    this.G.settings.keybinds = { ...DEFAULT_KEYBINDS };
    this.G.settings.padbinds = { ...DEFAULT_PADBINDS };
    this.G.settings.padSens = 1.0;
    this.G.settings.padDeadzone = 0.15;
    this.G.settings.padStyle = 'auto';
    this.G.saveSettings();
  }

  _cycleWeapon(dir) {
    const G = this.G;
    if (!G.weapons || !G.inv || !G.player || (G.player.vehicle && G.player.vehSeat !== 'passenger')) return;
    const bar = G.inv.hotbar();
    if (bar.length < 2) return;
    const cur = Math.max(0, bar.indexOf(G.weapons.current));
    const next = (cur + dir + bar.length) % bar.length;
    G.weapons.equip(bar[next]);
  }

  _triggerAction(actionId) {
    const G = this.G;
    if (!G.started || !G.player) return;
    const ui = G.ui;
    if (actionId === 'pause') {
      if (ui.editorMode) ui.closeEditor(false);
      else if (ui.settingsOpen) ui.closeSettings();
      else if (ui.craftOpen) ui.toggleCraft(false);
      else ui.togglePause();
      return;
    }
    if (actionId === 'craft') {
      if (!ui.pauseOpen && !ui.settingsOpen && !ui.editorMode) ui.toggleCraft();
      return;
    }
    if (ui.craftOpen || ui.pauseOpen || ui.settingsOpen || ui.editorMode) return;

    const p = G.player;
    if (p.vehicle) {
      if (actionId === 'vehExit' || actionId === 'interact') p.exitVehicle();
      else if (actionId === 'vehLights' || actionId === 'flashlight') G.vehicles.toggleLights(p.vehicle);
      else if (actionId === 'viewMode') p.toggleViewMode();
      else if (actionId === 'reload') {
        if (p.vehSeat === 'turret') p.reloadHumveeTurret();
        else if (p.vehSeat === 'passenger' && p.vehLeanOut && G.weapons) G.weapons.startReload();
      }
      return;
    }

    if (actionId === 'jump') p.jump();
    else if (actionId === 'crouch') p.toggleCrouch();
    else if (actionId === 'prone') p.toggleProne();
    else if (actionId === 'reload') G.weapons.startReload();
    else if (actionId === 'interact') p.interact();
    else if (actionId === 'viewMode') p.toggleViewMode();
    else if (actionId === 'flashlight') G.weapons.toggleFlashlight();
    else if (actionId === 'prevWeapon') this._cycleWeapon(-1);
    else if (actionId === 'nextWeapon') this._cycleWeapon(1);
    else if (actionId === 'sprint') p.toggleSprint();
  }

  // Poll Xbox / PlayStation controller every frame (works both in-game AND while remapping in Settings!)
  update(dt) {
    const gp = this._getActiveGamepad();
    if (!gp) {
      if (this.padConnected) {
        this.padConnected = false;
        this.padName = '';
        if (this.G.ui && this.G.ui.renderControlsSettings) this.G.ui.renderControlsSettings();
      }
      this.padMove.x = 0; this.padMove.y = 0;
      this.padDrive.throttle = 0; this.padDrive.steer = 0; this.padDrive.brake = false;
      this.padSprintHeld = false;
      return;
    }

    if (!this.padConnected || this.padName !== (gp.id || 'Controller')) {
      this.padConnected = true;
      this.padName = gp.id || 'Controller';
      this.detectedBrand = detectPadBrand(gp.id);
      if (this.G.ui && this.G.ui.renderControlsSettings) this.G.ui.renderControlsSettings();
    }

    const btns = gp.buttons || [];
    const btnDown = (idx) => {
      if (idx === null || idx === undefined || idx < 0 || idx >= btns.length) return false;
      const b = btns[idx];
      return !!(b && (b.pressed || b.value > 0.35));
    };
    const btnVal = (idx) => {
      if (idx === null || idx === undefined || idx < 0 || idx >= btns.length) return 0;
      const b = btns[idx];
      return b ? (typeof b.value === 'number' ? b.value : (b.pressed ? 1 : 0)) : 0;
    };

    // Live Gamepad Remapping Capture Mode (inside Settings -> Controls tab)
    if (this._listen && this._listen.kind === 'pad') {
      if (performance.now() - this._listen.startedAt > 180) {
        for (let i = 0; i < Math.min(btns.length, 20); i++) {
          const cur = btnDown(i);
          if (cur && !this._prevBtns[i]) {
            const { actionId, onCapture } = this._listen;
            this._listen = null;
            if (!this.G.settings.padbinds) this.G.settings.padbinds = { ...DEFAULT_PADBINDS };
            this.G.settings.padbinds[actionId] = i;
            this.G.saveSettings();
            if (onCapture) onCapture(i);
            break;
          }
        }
      }
      for (let i = 0; i < Math.min(btns.length, 20); i++) this._prevBtns[i] = btnDown(i);
      return;
    }

    const pb = this.padbinds;
    const pressed = (actionId) => {
      const idx = pb[actionId] !== undefined ? pb[actionId] : DEFAULT_PADBINDS[actionId];
      return btnDown(idx) && !this._prevBtns[idx];
    };
    const held = (actionId) => {
      const idx = pb[actionId] !== undefined ? pb[actionId] : DEFAULT_PADBINDS[actionId];
      return btnDown(idx);
    };
    const analog = (actionId) => {
      const idx = pb[actionId] !== undefined ? pb[actionId] : DEFAULT_PADBINDS[actionId];
      return btnVal(idx);
    };

    const G = this.G;
    if (G.started && G.player) {
      if (pressed('pause')) this._triggerAction('pause');
      if (pressed('craft')) this._triggerAction('craft');

      const uiBlocked = !!(G.ui && (G.ui.pauseOpen || G.ui.settingsOpen || G.ui.craftOpen || G.ui.editorMode));
      if (!uiBlocked) {
        const dz = clamp(Number(G.settings.padDeadzone) || 0.15, 0.05, 0.35);
        const applyDZ = (v) => {
          const a = Math.abs(v || 0);
          if (a < dz) return 0;
          return Math.sign(v) * ((a - dz) / (1 - dz));
        };
        const ax = gp.axes || [];
        const lx = applyDZ(ax[0] || 0);
        const ly = applyDZ(ax[1] || 0);
        const rx = applyDZ(ax[2] || 0);
        const ry = applyDZ(ax[3] || 0);

        // Right stick smooth curved look/aim
        if (Math.abs(rx) > 0 || Math.abs(ry) > 0) {
          const padSens = clamp(Number(G.settings.padSens) || 1.0, 0.3, 2.5);
          const curve = (v) => Math.sign(v) * Math.pow(Math.abs(v), 1.65);
          const pxDx = curve(rx) * 980 * padSens * dt;
          const pxDy = curve(ry) * 760 * padSens * dt;
          G.player.look(pxDx, pxDy);
        }

        if (G.player.vehicle) {
          // Vehicle driving with analog RT/LT (R2/L2) + Left Stick steering!
          const gas = analog('vehGas');
          const rev = analog('vehRev');
          let thr = gas - rev;
          if (Math.abs(thr) < 0.05 && Math.abs(ly) > 0.1) thr = -ly;
          this.padDrive.throttle = clamp(thr, -1, 1);
          this.padDrive.steer = clamp(-lx, -1, 1);
          this.padDrive.brake = held('vehBrake');
          this.padMove.x = 0; this.padMove.y = 0;

          if (pressed('vehExit')) this._triggerAction('vehExit');
          if (pressed('vehLights')) this._triggerAction('vehLights');
          if (pressed('viewMode')) this._triggerAction('viewMode');
        } else {
          this.padDrive.throttle = 0; this.padDrive.steer = 0; this.padDrive.brake = false;
          this.padMove.x = lx;
          this.padMove.y = -ly;
          this.padSprintHeld = held('sprint');
          if (pressed('sprint')) G.player.toggleSprint();

          if (pressed('jump')) this._triggerAction('jump');
          if (pressed('crouch')) this._triggerAction('crouch');
          if (pressed('prone')) this._triggerAction('prone');
          if (pressed('reload')) this._triggerAction('reload');
          if (pressed('interact')) this._triggerAction('interact');
          if (pressed('viewMode')) this._triggerAction('viewMode');
          if (pressed('flashlight')) this._triggerAction('flashlight');
          if (pressed('prevWeapon')) this._triggerAction('prevWeapon');
          if (pressed('nextWeapon')) this._triggerAction('nextWeapon');

          // Fire (RT / R2)
          const fireNow = held('fire');
          if (fireNow && !this._padFireHeld && G.weapons) {
            G.weapons.triggerDown = true;
            G.weapons.fireOnce();
          } else if (!fireNow && this._padFireHeld && G.weapons) {
            G.weapons.triggerDown = false;
          }
          this._padFireHeld = fireNow;

          // Aim / Scope (LT / L2)
          const scopeNow = held('scope');
          if (scopeNow !== this._padScopeHeld && G.weapons) {
            G.weapons.toggleScope(scopeNow);
          }
          this._padScopeHeld = scopeNow;
        }
      }
    }

    for (let i = 0; i < Math.min(btns.length, 20); i++) {
      this._prevBtns[i] = btnDown(i);
    }
  }
}
