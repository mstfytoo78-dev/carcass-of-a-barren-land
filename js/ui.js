import { ITEMS, RECIPES } from './items.js';

const $ = (id) => document.getElementById(id);

export class UI {
  constructor(G) {
    this.G = G;
    this.craftOpen = false;
    this.pauseOpen = false;
    this.hitT = 0;
    this.toasts = [];
    this.mapCv = $('minimap');
    this.mapCtx = this.mapCv ? this.mapCv.getContext('2d') : null;
    this._bindButtons();
    this._bindTouchControls();
    this._bindKeyboardMouse();
  }

  setLoading(pct, text) {
    $('load-fill').style.width = `${Math.round(pct * 100)}%`;
    $('load-text').textContent = text;
  }
  hideLoading() { $('loading').classList.add('hidden'); }
  showMenu(hasSave) {
    $('menu').classList.remove('hidden');
    $('btn-continue').classList.toggle('hidden', !hasSave);
  }
  hideMenu() { $('menu').classList.add('hidden'); $('hud').classList.remove('hidden'); }

  showDeath(source, days, kills) {
    $('death').classList.remove('hidden');
    $('death-reason').textContent = source ? `سبب الوفاة: ${source}` : 'لقيت حتفك في عالم الزومبي';
    $('death-stats').textContent = `الأيام: ${days}  •  القتلى: ${kills}`;
    if (document.pointerLockElement) document.exitPointerLock();
  }
  hideDeath() { $('death').classList.add('hidden'); }

  setDriveUI(driving) {
    $('veh-hud').classList.toggle('hidden', !driving);
    $('crosshair').classList.toggle('hidden', driving);
    $('touch-foot').classList.toggle('hidden', driving);
    $('touch-drive').classList.toggle('hidden', !driving);
    $('hotbar').classList.toggle('hidden', driving);
  }

  toast(msg) {
    const el = document.createElement('div');
    el.className = 'toast';
    el.textContent = msg;
    $('toasts').appendChild(el);
    setTimeout(() => el.classList.add('out'), 2400);
    setTimeout(() => el.remove(), 2900);
  }

  gainToast(id, n) {
    const def = ITEMS[id];
    if (!def) return;
    this.toast(`+${n} ${def.icon} ${def.name}`);
  }

  onKill(zName, head) {
    this.toast(head ? `💀 إصابة رأس! ${zName}` : `☠️ قضيت على ${zName}`);
  }

  hitMarker(head) {
    const hm = $('hitmarker');
    hm.classList.remove('hidden', 'head');
    if (head) hm.classList.add('head');
    this.hitT = 0.16;
  }

  updateHotbar() {
    if (!this.G.weapons) return;
    const bar = $('hotbar');
    const list = this.G.inv.hotbar();
    const cur = this.G.weapons.current;
    bar.innerHTML = '';
    list.forEach((id, i) => {
      const def = ITEMS[id];
      const slot = document.createElement('button');
      slot.className = 'slot' + (id === cur ? ' active' : '');
      const cnt = def.type === 'place' ? this.G.inv.count(id) : '';
      slot.innerHTML = `<span class="slot-k">${i + 1}</span><span class="slot-i">${def.icon}</span><span class="slot-n">${def.name}</span>${cnt ? `<span class="slot-c">${cnt}</span>` : ''}`;
      slot.addEventListener('pointerdown', (e) => {
        e.stopPropagation();
        this.G.weapons.equip(id);
      });
      bar.appendChild(slot);
    });
    this.updateAmmo();
  }

  updateAmmo() {
    if (!this.G.weapons) return;
    const box = $('ammo-box');
    const w = this.G.weapons;
    const d = w.def;
    if (d.type === 'gun') {
      const loaded = this.G.inv.mag[w.current] || 0;
      const res = this.G.inv.count(d.ammo);
      box.textContent = w.reloadT > 0 ? 'جاري التلقيم...' : `${d.icon} ${loaded} / ${res}`;
      box.classList.remove('hidden');
    } else if (d.type === 'bow') {
      box.textContent = `${d.icon} ${this.G.inv.count(d.ammo)} سهم`;
      box.classList.remove('hidden');
    } else {
      box.classList.add('hidden');
    }
  }

  toggleCraft(force) {
    const next = force !== undefined ? force : !this.craftOpen;
    if (this.G.player.hp <= 0) return;
    this.craftOpen = next;
    $('craft-modal').classList.toggle('hidden', !next);
    if (next) {
      this.G.weapons.triggerDown = false;
      if (document.pointerLockElement) document.exitPointerLock();
      this.renderCraft();
    }
  }

  togglePause(force) {
    const next = force !== undefined ? force : !this.pauseOpen;
    this.pauseOpen = next;
    $('pause-modal').classList.toggle('hidden', !next);
    if (next) {
      this.G.weapons.triggerDown = false;
      if (document.pointerLockElement) document.exitPointerLock();
    }
  }

  renderCraft() {
    const inv = this.G.inv;
    // Inventory & consumables tab
    const invBox = $('inv-list');
    invBox.innerHTML = '';
    const entries = Object.entries(inv.items).filter(([id]) => id !== 'hands');
    if (!entries.length) {
      invBox.innerHTML = '<div class="empty">حقيبتك فارغة — اقطع الأشجار واجمع الموارد والصناديق!</div>';
    }
    for (const [id, n] of entries) {
      const def = ITEMS[id];
      if (!def) continue;
      const row = document.createElement('div');
      row.className = 'inv-row';
      let action = '';
      if (def.type === 'food' || def.type === 'med') action = `<button class="btn-sm use-btn" data-id="${id}">استخدام</button>`;
      else if (['melee', 'gun', 'bow', 'place'].includes(def.type)) action = `<button class="btn-sm eq-btn" data-id="${id}">تجهيز</button>`;
      row.innerHTML = `<span class="ir-name">${def.icon} ${def.name} <b>×${n}</b></span>${action}`;
      invBox.appendChild(row);
    }
    invBox.querySelectorAll('.use-btn').forEach(b => b.onclick = () => {
      this.G.player.consume(b.dataset.id);
      this.renderCraft();
    });
    invBox.querySelectorAll('.eq-btn').forEach(b => b.onclick = () => {
      this.G.weapons.equip(b.dataset.id);
      this.toggleCraft(false);
    });

    // Crafting recipes
    const recBox = $('craft-list');
    recBox.innerHTML = '';
    for (const r of RECIPES) {
      const def = ITEMS[r.id];
      const ok = inv.canCraft(r);
      const card = document.createElement('div');
      card.className = 'rec-card' + (ok ? ' ready' : '');
      const needs = Object.entries(r.need).map(([nid, nn]) => {
        const nd = ITEMS[nid];
        const have = inv.count(nid);
        return `<span class="${have >= nn ? 'ok' : 'no'}">${nd.icon}${have}/${nn}</span>`;
      }).join(' ');
      card.innerHTML = `
        <div class="rc-top"><span>${def.icon} <b>${def.name}</b>${r.out > 1 ? ` ×${r.out}` : ''}</span><span class="rc-cat">${r.cat}</span></div>
        <div class="rc-need">${needs}</div>
        <button class="btn-sm craft-btn" ${ok ? '' : 'disabled'}>صناعة</button>`;
      card.querySelector('.craft-btn').onclick = () => {
        if (inv.craft(r)) {
          this.G.audio.craft();
          this.toast(`صنعت ${def.icon} ${def.name}`);
          this.updateHotbar();
          this.renderCraft();
        }
      };
      recBox.appendChild(card);
    }
  }

  _bindButtons() {
    $('btn-new').onclick = () => this.G.startNew();
    $('btn-continue').onclick = () => this.G.startContinue();
    $('btn-respawn').onclick = () => this.G.respawn();
    $('btn-craft-close').onclick = () => this.toggleCraft(false);
    $('btn-resume').onclick = () => this.togglePause(false);
    $('btn-save').onclick = () => { this.G.save(); this.toast('💾 تم حفظ اللعبة'); };
    $('btn-reset').onclick = () => {
      localStorage.removeItem('zs_save_v1');
      location.reload();
    };
    $('sel-quality').value = this.G.settings.quality;
    $('sel-quality').onchange = (e) => {
      this.G.settings.quality = e.target.value;
      localStorage.setItem('zs_settings', JSON.stringify(this.G.settings));
      this.toast('سيتم تطبيق الجودة عند بدء اللعبة');
    };
    $('chk-touch').checked = this.G.settings.touch;
    $('chk-touch').onchange = (e) => {
      this.G.settings.touch = e.target.checked;
      localStorage.setItem('zs_settings', JSON.stringify(this.G.settings));
      $('touch-layer').classList.toggle('hidden', !e.target.checked);
    };
    $('touch-layer').classList.toggle('hidden', !this.G.settings.touch);

    // Top quick buttons
    $('btn-open-craft').onclick = () => { if (this.G.started) this.toggleCraft(); };
    $('btn-open-pause').onclick = () => { if (this.G.started) this.togglePause(); };
    $('btn-flash').onclick = () => { if (this.G.weapons) this.G.weapons.toggleFlashlight(); };
  }

  _bindKeyboardMouse() {
    const G = this.G;
    window.addEventListener('keydown', (e) => {
      if (!G.started || !G.player) return;
      G.player.keys[e.code] = true;
      if (e.code === 'Tab' || e.code === 'KeyB' || e.code === 'KeyI') { e.preventDefault(); this.toggleCraft(); }
      else if (e.code === 'Escape') {
        if (this.craftOpen) this.toggleCraft(false);
        else this.togglePause();
      }
      else if (this.craftOpen || this.pauseOpen) return;
      else if (e.code === 'Space') G.player.jump();
      else if (e.code === 'KeyE') G.player.interact();
      else if (e.code === 'KeyR') G.weapons.startReload();
      else if (e.code === 'KeyF') {
        if (G.player.vehicle) G.vehicles.toggleLights(G.player.vehicle);
        else G.weapons.toggleFlashlight();
      }
      else if (e.code === 'KeyL' && G.player.vehicle) G.vehicles.toggleLights(G.player.vehicle);
      else if (e.code === 'KeyG' && G.player.interactTarget && G.player.interactTarget.kind === 'vehicle') {
        if (!G.vehicles.refuel(G.player.interactTarget)) G.vehicles.repair(G.player.interactTarget);
      }
      else if (e.code.startsWith('Digit')) {
        const idx = parseInt(e.code.slice(5), 10) - 1;
        const bar = G.inv.hotbar();
        if (bar[idx]) G.weapons.equip(bar[idx]);
      }
    });
    window.addEventListener('keyup', (e) => { if (G.player) G.player.keys[e.code] = false; });

    const canvas = G.renderer.domElement;
    canvas.addEventListener('mousedown', (e) => {
      if (!G.started || !G.weapons || this.craftOpen || this.pauseOpen || G.settings.touch) return;
      G.audio.init();
      if (document.pointerLockElement !== canvas) { canvas.requestPointerLock?.(); return; }
      if (e.button === 0) { G.weapons.triggerDown = true; G.weapons.fireOnce(); }
    });
    window.addEventListener('mouseup', () => { if (G.weapons) G.weapons.triggerDown = false; });
    window.addEventListener('mousemove', (e) => {
      if (G.player && document.pointerLockElement === canvas && !this.craftOpen && !this.pauseOpen) {
        G.player.look(e.movementX, e.movementY);
      }
    });
    window.addEventListener('wheel', (e) => {
      if (!G.started || !G.player || this.craftOpen || this.pauseOpen || G.player.vehicle) return;
      const bar = G.inv.hotbar();
      if (bar.length < 2) return;
      const cur = Math.max(0, bar.indexOf(G.weapons.current));
      const next = (cur + (e.deltaY > 0 ? 1 : -1) + bar.length) % bar.length;
      G.weapons.equip(bar[next]);
    }, { passive: true });
  }

  _bindTouchControls() {
    const G = this.G;
    // Left thumbstick
    const zone = $('joy-zone');
    const knob = $('joy-knob');
    let joyId = null, cx = 0, cy = 0;
    const maxR = 46;
    const setJoy = (x, y) => {
      if (!G.player) return;
      const dx = x - cx, dy = y - cy;
      const d = Math.hypot(dx, dy);
      const cl = Math.min(d, maxR);
      const nx = d > 1 ? (dx / d) * (cl / maxR) : 0;
      const ny = d > 1 ? (dy / d) * (cl / maxR) : 0;
      knob.style.transform = `translate(${nx * maxR}px, ${ny * maxR}px)`;
      G.player.joy.x = nx;
      G.player.joy.y = -ny;
    };
    zone.addEventListener('pointerdown', (e) => {
      if (!G.started || !G.player) return;
      e.preventDefault(); e.stopPropagation();
      G.audio.init();
      joyId = e.pointerId;
      zone.setPointerCapture(joyId);
      const r = zone.getBoundingClientRect();
      cx = r.left + r.width / 2; cy = r.top + r.height / 2;
      setJoy(e.clientX, e.clientY);
    });
    zone.addEventListener('pointermove', (e) => {
      if (e.pointerId !== joyId) return;
      e.preventDefault();
      setJoy(e.clientX, e.clientY);
    });
    const endJoy = (e) => {
      if (e.pointerId !== joyId) return;
      joyId = null;
      knob.style.transform = 'translate(0px, 0px)';
      if (G.player) { G.player.joy.x = 0; G.player.joy.y = 0; }
    };
    zone.addEventListener('pointerup', endJoy);
    zone.addEventListener('pointercancel', endJoy);

    // Right look pad (swipe anywhere on screen outside controls to look around)
    const lookPad = $('look-pad');
    let lookId = null, lx = 0, ly = 0;
    lookPad.addEventListener('pointerdown', (e) => {
      if (!G.started || !G.player || lookId !== null) return;
      G.audio.init();
      lookId = e.pointerId;
      lookPad.setPointerCapture(lookId);
      lx = e.clientX; ly = e.clientY;
    });
    lookPad.addEventListener('pointermove', (e) => {
      if (e.pointerId !== lookId || !G.player) return;
      const dx = e.clientX - lx, dy = e.clientY - ly;
      lx = e.clientX; ly = e.clientY;
      G.player.look(dx * 1.85, dy * 1.85);
    });
    const endLook = (e) => { if (e.pointerId === lookId) lookId = null; };
    lookPad.addEventListener('pointerup', endLook);
    lookPad.addEventListener('pointercancel', endLook);

    // Hold helper for touch buttons with pointer capture
    const hold = (el, onDown, onUp) => {
      let pid = null;
      el.addEventListener('pointerdown', (e) => {
        if (!G.started || !G.player) return;
        e.preventDefault(); e.stopPropagation();
        G.audio.init();
        pid = e.pointerId;
        try { el.setPointerCapture(pid); } catch {}
        el.classList.add('pressed');
        onDown();
      });
      const end = (e) => {
        if (pid !== null && e.pointerId !== pid) return;
        pid = null;
        e.stopPropagation();
        el.classList.remove('pressed');
        if (onUp && G.player) onUp();
      };
      el.addEventListener('pointerup', end);
      el.addEventListener('pointercancel', end);
    };

    hold($('t-fire'), () => { G.weapons.triggerDown = true; G.weapons.fireOnce(); }, () => { G.weapons.triggerDown = false; });
    hold($('t-jump'), () => G.player.jump());
    hold($('t-reload'), () => G.weapons.startReload());
    hold($('t-interact'), () => G.player.interact());
    hold($('t-service'), () => {
      const t = G.player.interactTarget;
      if (t && t.kind === 'vehicle') {
        if (!G.vehicles.refuel(t)) G.vehicles.repair(t);
      }
    });

    // Vehicle touch controls
    hold($('td-gas'), () => { G.player.touchDrive.throttle = 1; }, () => { G.player.touchDrive.throttle = 0; });
    hold($('td-rev'), () => { G.player.touchDrive.throttle = -1; }, () => { G.player.touchDrive.throttle = 0; });
    hold($('td-left'), () => { G.player.touchDrive.steer = 1; }, () => { G.player.touchDrive.steer = 0; });
    hold($('td-right'), () => { G.player.touchDrive.steer = -1; }, () => { G.player.touchDrive.steer = 0; });
    hold($('td-brake'), () => { G.player.touchDrive.brake = true; }, () => { G.player.touchDrive.brake = false; });
    hold($('td-lights'), () => { if (G.player.vehicle) G.vehicles.toggleLights(G.player.vehicle); });
    hold($('td-exit'), () => G.player.exitVehicle());
  }

  _drawMinimap() {
    const ctx = this.mapCtx;
    if (!ctx) return;
    const G = this.G;
    const W = this.mapCv.width, H = this.mapCv.height, R = W / 2;
    const scale = 0.42; // px per meter (~130m radar radius)
    const px = G.player.pos.x, pz = G.player.pos.z;
    const yaw = G.player.vehicle ? G.player.vehicle.yaw + Math.PI : G.player.yaw;

    ctx.clearRect(0, 0, W, H);
    ctx.save();
    ctx.beginPath(); ctx.arc(R, R, R - 2, 0, Math.PI * 2); ctx.clip();
    ctx.fillStyle = G.sky.bloodMoon ? 'rgba(35,8,10,0.82)' : 'rgba(12,18,22,0.8)';
    ctx.fillRect(0, 0, W, H);

    // radar rings
    ctx.strokeStyle = 'rgba(255,255,255,0.08)';
    ctx.lineWidth = 1;
    for (const r of [R * 0.35, R * 0.7]) { ctx.beginPath(); ctx.arc(R, R, r, 0, Math.PI * 2); ctx.stroke(); }

    const toMap = (x, z) => {
      const dx = (x - px) * scale, dz = (z - pz) * scale;
      const c = Math.cos(-yaw), s = Math.sin(-yaw);
      return [R + dx * c - dz * s, R + dx * s + dz * c];
    };

    // roads
    ctx.fillStyle = 'rgba(170,165,150,0.5)';
    for (let i = 0; i < G.terrain.roadPoints.length; i += 2) {
      const rp = G.terrain.roadPoints[i];
      if (Math.abs(rp.x - px) > 150 || Math.abs(rp.z - pz) > 150) continue;
      const [mx, my] = toMap(rp.x, rp.z);
      ctx.fillRect(mx - 1.5, my - 1.5, 3, 3);
    }

    // buildings
    for (const s of G.terrain.sites) {
      if (Math.abs(s.x - px) > 150 || Math.abs(s.z - pz) > 150) continue;
      const [mx, my] = toMap(s.x, s.z);
      ctx.fillStyle = s.type === 'camp' ? '#88cc44' : s.type === 'station' ? '#e05050' : '#b8b0a0';
      const sz = s.type === 'camp' ? 8 : 5;
      ctx.fillRect(mx - sz / 2, my - sz / 2, sz, sz);
    }

    // vehicles (cyan squares)
    ctx.fillStyle = '#38e8ff';
    for (const v of G.vehicles.list) {
      const [mx, my] = toMap(v.pos.x, v.pos.z);
      ctx.fillRect(mx - 3, my - 3, 6, 6);
    }

    // campfires (orange)
    ctx.fillStyle = '#ff9922';
    for (const st of G.structures.list) {
      if (st.type !== 'campfire') continue;
      const [mx, my] = toMap(st.x, st.z);
      ctx.beginPath(); ctx.arc(mx, my, 3.5, 0, Math.PI * 2); ctx.fill();
    }

    // zombies (red dots, bigger for brutes/screamers)
    for (const z of G.zombies.list) {
      if (!z.alive) continue;
      if (Math.abs(z.pos.x - px) > 110 || Math.abs(z.pos.z - pz) > 110) continue;
      const [mx, my] = toMap(z.pos.x, z.pos.z);
      ctx.fillStyle = z.type === 'brute' ? '#ffaa00' : z.type === 'spitter' ? '#44ff44' : '#ff3333';
      ctx.beginPath(); ctx.arc(mx, my, z.type === 'brute' ? 3.5 : 2.3, 0, Math.PI * 2); ctx.fill();
    }

    // player arrow at center
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.moveTo(R, R - 6); ctx.lineTo(R - 4.5, R + 5); ctx.lineTo(R + 4.5, R + 5); ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  update(dt) {
    const G = this.G;
    const p = G.player;
    $('bar-hp').style.width = `${p.hp}%`;
    $('bar-food').style.width = `${p.food}%`;
    $('bar-water').style.width = `${p.water}%`;
    $('bar-stam').style.width = `${p.stamina}%`;

    const icon = G.sky.bloodMoon ? '🩸' : G.sky.isNight ? '🌙' : '☀️';
    $('day-clock').textContent = `${icon} اليوم ${G.sky.day}  •  ${G.sky.clockString()}`;
    $('kill-count').textContent = `☠️ ${G.zombies.kills}`;
    $('blood-alert').classList.toggle('hidden', !G.sky.bloodMoon);

    // damage vignette
    $('vignette').style.opacity = String(Math.max(p.hurtFlash, p.hp < 25 ? 0.35 : 0));

    // hitmarker decay
    if (this.hitT > 0) {
      this.hitT -= dt;
      if (this.hitT <= 0) $('hitmarker').classList.add('hidden');
    }

    // vehicle HUD
    if (p.vehicle) {
      const v = p.vehicle;
      $('veh-name').textContent = v.name;
      $('veh-speed').textContent = `${Math.round(Math.abs(v.speed) * 3.6)} كم/س`;
      $('veh-fuel').style.width = `${v.fuel}%`;
      $('veh-hp').style.width = `${(v.hp / v.maxHp) * 100}%`;
    }

    // interaction prompt + touch interact visibility
    const t = p.interactTarget;
    const prompt = $('prompt');
    const tInt = $('t-interact');
    const tSrv = $('t-service');
    if (t && !p.vehicle) {
      let label = '';
      if (t.kind === 'crate') label = '📦 فتح الصندوق';
      else if (t.kind === 'bush') label = '🫐 قطف التوت والألياف';
      else if (t.kind === 'bag') label = '🎒 جمع الغنائم';
      else if (t.kind === 'vehicle') label = `🚗 قيادة ${t.name} (وقود ${Math.round(t.fuel)}%)`;
      prompt.textContent = label + (G.settings.touch ? '' : ' [E]');
      prompt.classList.remove('hidden');
      tInt.classList.remove('hidden');
      const canService = t.kind === 'vehicle' && (G.inv.has('fuel') || G.inv.has('repair_kit'));
      tSrv.classList.toggle('hidden', !canService);
    } else {
      prompt.classList.add('hidden');
      tInt.classList.add('hidden');
      tSrv.classList.add('hidden');
    }

    this.updateAmmo();
    this._mapTick = (this._mapTick || 0) + dt;
    if (this._mapTick > 0.1) { this._mapTick = 0; this._drawMinimap(); }
  }
}
