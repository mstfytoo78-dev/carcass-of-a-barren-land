// Online Co-Op, Friends, Mic Voice & Text Chat Engine for «جيفة القحل» (v1.7.7 — تجريبي/BETA)
// Restored on top of the proven client-side gameplay sync from earlier releases, but now talking to a
// single dedicated WebSocket relay server (see server/index.js) instead of public MQTT brokers, ntfy.sh
// and WebRTC P2P. This keeps everything that already worked well (friends, invites, chat, remote 3D
// teammates, structure/zombie/loot/vehicle sync) while replacing only the fragile transport layer.
//
// v1.7.8 adds a second, zero-internet transport: same-Wi-Fi / same-Hotspot LAN co-op over native UDP
// (see android MainActivity.java + LanVoiceEngine.java — DISCOVERY_PORT 45911 auto-beacons peers,
// DATA_PORT 45912 carries the exact same JSON packets `_handlePacket` already understands). `lanPeers`
// holds live peers discovered on the local network; every send helper below tries a direct LAN UDP
// send first (when we know the target's current local IP) and only falls back to the relay otherwise,
// so friends/invites/chat/full world sync all keep working with zero internet on the same router.

import * as THREE from 'three';
import { DEFAULT_PLAYER_NAME, buildSpecOpsOperatorRig } from './lobby.js';
import { createThirdPersonWeaponHolder } from './player.js';
import { isWeaponGLBLoaded } from './glb.js';
import { lerp, clamp, solveArmIK, pointInCollider } from './utils.js';
import { tr } from './i18n.js';

const FRIENDS_KEY = 'zs_friends_v1';

// After deploying server/ to a host like Render (see server/README.md), paste your service's
// wss:// URL below. Until then the relay simply stays disconnected and online play stays unavailable
// (friends/invites/chat/sync all require it — everything else in the game works offline as before).
const RELAY_SERVER_URL = 'wss://carcass-of-a-barren-land.mstfytoo78.workers.dev';

const RELAY_RECONNECT_BASE_MS = 1200;
const RELAY_RECONNECT_MAX_MS = 15000;
const GHOST_TIMEOUT_WORLD_MS = 45000;
const GHOST_TIMEOUT_LOBBY_MS = 120000;

// ---------- Player Name Validation (unchanged contract — ui.js & lobby.js call these directly) ----------

export function normalizePlayerName(name) {
  return String(name || '').trim().replace(/\s+/g, ' ').toLowerCase();
}

export function suggestUniqueNames(baseName, takenSet) {
  const clean = String(baseName || 'لاعب').trim().replace(/\s+/g, '_').slice(0, 14) || 'Player';
  const out = [];
  for (let i = 0; i < 16 && out.length < 3; i++) {
    const num = Math.floor(10 + Math.random() * 989);
    const cand = `${clean}_${num}`.slice(0, 20);
    if (!takenSet.has(normalizePlayerName(cand)) && !out.includes(cand)) out.push(cand);
  }
  return out;
}

export function validateUniquePlayerName(rawName, myId, knownPeers = [], opts = {}) {
  const trimmed = String(rawName || '').trim().replace(/\s+/g, ' ');
  if (trimmed.length < 2) {
    return { ok: false, reason: 'too_short', message: '⚠️ يجب أن يتكون اسم اللاعب من حرفين على الأقل.' };
  }
  if (trimmed.length > 20) {
    return { ok: false, reason: 'too_long', message: '⚠️ اسم اللاعب طويل جداً (الحد الأقصى 20 حرفاً).' };
  }
  const norm = normalizePlayerName(trimmed);
  if (opts.requireCustom && (norm === normalizePlayerName(DEFAULT_PLAYER_NAME) || norm === 'player' || norm === 'اسم لاعب')) {
    return {
      ok: false,
      reason: 'default_name',
      message: '⚠️ يرجى تغيير الاسم الافتراضي واختيار اسم خاص بك.',
      suggestions: suggestUniqueNames('ناجي', new Set([norm])),
    };
  }
  const myClean = String(myId || '').trim().toLowerCase();
  const taken = new Set();
  let conflictOwner = null;
  for (const p of knownPeers) {
    if (!p || !p.name) continue;
    const pid = String(p.id || '').trim().toLowerCase();
    const pNorm = normalizePlayerName(p.name);
    if (!pNorm) continue;
    if (pid && pid !== myClean) {
      taken.add(pNorm);
      if (pNorm === norm && !conflictOwner) conflictOwner = p;
    }
  }
  if (conflictOwner) {
    const suggestions = suggestUniqueNames(trimmed, taken);
    return {
      ok: false,
      reason: 'duplicate',
      ownerId: conflictOwner.id,
      suggestions,
      message: `⚠️ الاسم «${trimmed}» مستخدم بالفعل! جرّب (${suggestions.slice(0, 2).join(' أو ')}).`,
    };
  }
  return { ok: true, name: trimmed };
}

// ---------- Share / Join Link (jeefatalqahl://join?id=...) ----------

export function buildShareJoinLink(me, roomInfo = null, localIp = '') {
  const params = new URLSearchParams();
  params.set('id', me.id);
  params.set('name', me.name);
  if (roomInfo && roomInfo.roomCode) {
    params.set('room', roomInfo.roomCode);
    if (roomInfo.worldSeed) params.set('seed', String(roomInfo.worldSeed));
    if (roomInfo.worldName) params.set('world', roomInfo.worldName);
  }
  if (localIp) params.set('lan', localIp);
  return `jeefatalqahl://join?${params.toString()}`;
}

export function parseShareJoinLink(rawLink) {
  const raw = String(rawLink || '').trim();
  if (!raw) return null;
  let qs = '';
  const schemeIdx = raw.indexOf('://');
  if (schemeIdx >= 0) {
    const afterScheme = raw.slice(schemeIdx + 3);
    const qIdx = afterScheme.indexOf('?');
    qs = qIdx >= 0 ? afterScheme.slice(qIdx + 1) : '';
  } else {
    const qIdx = raw.indexOf('?');
    qs = qIdx >= 0 ? raw.slice(qIdx + 1) : raw;
  }
  if (!qs) return null;
  let params;
  try { params = new URLSearchParams(qs); } catch { return null; }
  const id = (params.get('id') || '').trim();
  if (!id) return null;
  return {
    id,
    name: (params.get('name') || 'صديق').trim().slice(0, 22),
    roomCode: (params.get('room') || '').trim(),
    worldSeed: Number(params.get('seed')) || 0,
    worldName: (params.get('world') || '').trim(),
    lanIp: (params.get('lan') || '').trim(),
  };
}

// ---------- Floating Nametag Sprite & Remote Avatar Rig ----------

function makeNameTagSprite(name, avatar) {
  let tex = null; let ctx = null; let canvas = null;
  try {
    if (typeof document !== 'undefined' && document.createElement) {
      canvas = document.createElement('canvas');
      canvas.width = 256; canvas.height = 72;
      ctx = canvas.getContext('2d');
      tex = new THREE.CanvasTexture(canvas);
    }
  } catch {}
  const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false });
  const sprite = new THREE.Sprite(mat);
  sprite.scale.set(1.65, 0.46, 1);
  sprite.position.set(0, 2.15, 0);
  const redraw = (n, av, hp = 100, speaking = false) => {
    if (!ctx || !canvas || !tex) return;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = speaking ? 'rgba(22, 163, 74, 0.88)' : 'rgba(10, 15, 22, 0.78)';
    ctx.strokeStyle = speaking ? '#4ade80' : 'rgba(96, 165, 250, 0.75)';
    ctx.lineWidth = 3;
    if (ctx.roundRect && ctx.beginPath && ctx.fill && ctx.stroke) {
      ctx.beginPath(); ctx.roundRect(8, 8, 240, 56, 14); ctx.fill(); ctx.stroke();
    } else {
      ctx.fillRect(8, 8, 240, 56); if (ctx.strokeRect) ctx.strokeRect(8, 8, 240, 56);
    }
    ctx.fillStyle = '#ffffff'; ctx.font = 'bold 23px sans-serif';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    const label = `${speaking ? '🎤 ' : ''}${av || '🪖'} ${String(n || 'لاعب').slice(0, 14)}`;
    ctx.fillText(label, 128, 30);
    const pct = Math.max(0, Math.min(1, (hp || 100) / 100));
    ctx.fillStyle = 'rgba(255,255,255,0.2)'; ctx.fillRect(36, 49, 184, 8);
    ctx.fillStyle = pct > 0.45 ? '#22c55e' : pct > 0.2 ? '#f59e0b' : '#ef4444';
    ctx.fillRect(36, 49, Math.round(184 * pct), 8);
    tex.needsUpdate = true;
  };
  redraw(name, avatar, 100, false);
  return { sprite, redraw };
}

function makeReviveCrossSprite() {
  let tex = null; let ctx = null; let canvas = null;
  try {
    if (typeof document !== 'undefined' && document.createElement) {
      canvas = document.createElement('canvas');
      canvas.width = 160; canvas.height = 192;
      ctx = canvas.getContext('2d');
      tex = new THREE.CanvasTexture(canvas);
    }
  } catch {}
  const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false });
  const sprite = new THREE.Sprite(mat);
  sprite.scale.set(0.82, 0.98, 1);
  sprite.position.set(0, 1.48, 0);
  sprite.renderOrder = 26;
  sprite.visible = false;
  const redraw = (downHp = 100) => {
    if (!ctx || !canvas || !tex) return;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    // Bright high-contrast crimson/white medical emblem with bold green-outlined + cross!
    ctx.beginPath();
    ctx.arc(80, 74, 56, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(220, 38, 38, 0.94)';
    ctx.fill();
    ctx.lineWidth = 7;
    ctx.strokeStyle = '#ffffff';
    ctx.stroke();

    // Crisp Medical Plus (+) symbol
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(67, 38, 26, 72);
    ctx.fillRect(44, 61, 72, 26);

    // Live bleed-out progress bar below the + badge
    const pct = Math.max(0, Math.min(1, (Number(downHp) || 0) / 100));
    ctx.fillStyle = 'rgba(10, 15, 22, 0.86)';
    ctx.fillRect(16, 146, 128, 26);
    ctx.strokeStyle = 'rgba(252, 165, 165, 0.9)';
    ctx.lineWidth = 3;
    ctx.strokeRect(16, 146, 128, 26);
    ctx.fillStyle = pct > 0.45 ? '#22c55e' : pct > 0.22 ? '#f59e0b' : '#ef4444';
    ctx.fillRect(21, 151, Math.round(118 * pct), 16);
    tex.needsUpdate = true;
  };
  redraw(100);
  return { sprite, redraw };
}

function buildRemoteAvatarRig(outfitId, name, avatar) {
  const op = buildSpecOpsOperatorRig(outfitId || 'ranger', true);
  const tag = makeNameTagSprite(name, avatar);
  const reviveCross = makeReviveCrossSprite();
  op.root.add(tag.sprite, reviveCross.sprite);
  op.tag = tag;
  op.reviveCross = reviveCross;
  return op;
}

// ---------- Lightweight WebSocket Relay Client ----------
// Replaces the old MQTT-over-WSS / ntfy.sh HTTP / WebRTC P2P / LAN UDP transport "hydra" with ONE
// simple, reliable connection to our own dedicated relay server (server/index.js). Auto-reconnects
// with backoff, re-identifies & rejoins the room on reconnect, and queues a few outgoing packets
// while briefly disconnected so nothing is silently dropped.

class RelayClient {
  constructor({ onPacket, onStateChange } = {}) {
    this.onPacket = onPacket || (() => {});
    this.onStateChange = onStateChange || (() => {});
    this.ws = null;
    this.connected = false;
    this.helloed = false;
    this._identity = null;
    this._room = null;
    this._reconnectAttempt = 0;
    this._reconnectTimer = null;
    this._closedByUs = false;
    this._queue = [];
  }

  get isOnline() { return this.connected && this.helloed; }

  configure(identity) {
    this._identity = identity;
    if (this.isOnline) this._sendRaw({ op: 'hello', ...identity });
  }

  connect() {
    if (this.ws) return;
    if (!RELAY_SERVER_URL || RELAY_SERVER_URL.includes('REPLACE_WITH_')) return;
    if (typeof WebSocket !== 'function') return;
    this._closedByUs = false;
    try {
      this.ws = new WebSocket(RELAY_SERVER_URL);
    } catch {
      this.ws = null;
      this._scheduleReconnect();
      return;
    }
    this.ws.onopen = () => {
      this.connected = true;
      this._reconnectAttempt = 0;
      if (this._identity) this._sendRaw({ op: 'hello', ...this._identity });
    };
    this.ws.onmessage = (ev) => {
      let msg = null;
      try { msg = JSON.parse(ev.data); } catch { return; }
      if (!msg || typeof msg !== 'object') return;
      if (msg.op === 'hello_ack') {
        this.helloed = true;
        if (this._room) this._sendRaw({ op: 'join_room', room: this._room });
        this._flushQueue();
        this.onStateChange(true);
      } else if (msg.op === 'pkt' && msg.pkt) {
        this.onPacket(msg.pkt);
      }
    };
    this.ws.onclose = () => {
      const wasOnline = this.isOnline;
      this.connected = false;
      this.helloed = false;
      this.ws = null;
      if (wasOnline) this.onStateChange(false);
      if (!this._closedByUs) this._scheduleReconnect();
    };
    this.ws.onerror = () => { try { this.ws && this.ws.close(); } catch {} };
  }

  _scheduleReconnect() {
    if (this._reconnectTimer || this._closedByUs) return;
    const delay = Math.min(RELAY_RECONNECT_MAX_MS, RELAY_RECONNECT_BASE_MS * Math.pow(1.6, this._reconnectAttempt));
    this._reconnectAttempt++;
    this._reconnectTimer = setTimeout(() => {
      this._reconnectTimer = null;
      this.connect();
    }, delay);
  }

  disconnect() {
    this._closedByUs = true;
    this._room = null;
    if (this._reconnectTimer) { clearTimeout(this._reconnectTimer); this._reconnectTimer = null; }
    if (this.ws) { try { this.ws.close(); } catch {} this.ws = null; }
    this.connected = false;
    this.helloed = false;
  }

  joinRoom(room) {
    this._room = room;
    if (this.isOnline) this._sendRaw({ op: 'join_room', room });
  }

  leaveRoom() {
    this._room = null;
    if (this.isOnline) this._sendRaw({ op: 'leave_room' });
  }

  sendTo(targetId, pkt) {
    this._send({ op: 'send', to: targetId, pkt });
  }

  sendRoom(pkt) {
    this._send({ op: 'send', to: 'room', pkt });
  }

  _send(envelope) {
    if (!this.isOnline) {
      if (this._queue.length < 60) this._queue.push(envelope);
      return;
    }
    this._sendRaw(envelope);
  }

  _flushQueue() {
    const q = this._queue; this._queue = [];
    for (const env of q) this._sendRaw(env);
  }

  _sendRaw(obj) {
    if (!this.ws || this.ws.readyState !== 1) return;
    try { this.ws.send(JSON.stringify(obj)); } catch {}
  }
}

// ---------- Multiplayer Manager ----------

export class MultiplayerManager {
  constructor(G) {
    this.G = G;
    this.friends = [];
    this.friendRequests = [];
    this.lanPeers = new Map(); // ip -> { id, name, avatar, outfit, level, inWorld, worldName, worldSeed, roomCode, isHost, ip, lastSeen }
    this.remotePlayers = new Map();
    this.chatMessages = [];
    this.unreadChat = 0;
    this.chatOpen = false;

    this.roomCode = null;
    this.roomMode = 'offline'; // 'offline' | 'online' | 'lan'
    this.isHost = true;
    this.hostId = null;
    this.hostLanIp = ''; // unused, kept only so ported logic that reads it doesn't need special-casing
    this.pingMs = 0;

    this.pendingInvite = null;
    this.micActive = false;
    this.micLevel = 0;
    this.speakerEnabled = true;
    this.speakingPeers = new Map();

    this.netInfo = { online: true, wifi: false, cellular: false, hotspot: false, localIp: '' };
    this._seenMsgIds = new Set();

    this._stateTxAcc = 0;
    this._zSyncAcc = 0;
    this._pingAcc = 0;
    this._netInfoAcc = 0;
    this._lobbyPingAcc = 0;
    this._worldStartRetryAcc = 0;
    this._lanBeaconAcc = 0;
    this._lanNotifyT = null;
    this._joinedAcked = false;
    this._joiningWorld = false;
    this._hostWorldInfo = null;
    this._pendingWorldSync = null;

    // Reusable scratch vectors for remote 2-Bone Arm IK & vehicle seat positioning (zero per-frame GC!)
    this._ikTargetL = new THREE.Vector3();
    this._ikPalmL = new THREE.Vector3();
    this._ikPoleL = new THREE.Vector3(-0.85, -0.45, 0.30);
    this._tmpSeatPos = new THREE.Vector3();

    // Single dedicated relay transport (replaces the old MQTT/ntfy.sh/WebRTC/LAN hydra)
    this._relay = new RelayClient({
      onPacket: (pkt) => this._handlePacket(pkt, 'online'),
      onStateChange: (isUp) => {
        if (isUp && this.roomCode && this.G && this.G.started) this._sendMyStateNow(true);
        this._notifyUI();
      },
    });

    this._loadFriends();
    this._bindNativeCallbacks();
    this._bindLifecycleEvents();
    this._refreshNetworkInfo();
    this._consumePendingDeepLink();
    this._connectRelay();
    this._initLan();
  }

  // ---------- Zero-Internet Same-Wi-Fi / Same-Hotspot LAN Transport ----------

  _initLan() {
    const br = typeof window !== 'undefined' && window.AndroidBridge;
    if (!br || typeof br.lanStart !== 'function') return;
    try {
      const me = this._myProfile();
      if (typeof br.setLocalPlayerId === 'function') br.setLocalPlayerId(me.id);
      br.lanStart(this._buildLanBeaconJson());
    } catch {}
  }

  _buildLanBeaconJson() {
    const me = this._myProfile();
    const inWorld = !!(this.G && this.G.started && this.G.activeWorld);
    try {
      return JSON.stringify({
        id: me.id,
        name: me.name,
        avatar: me.avatar,
        outfit: me.outfit,
        level: me.level,
        inWorld,
        worldName: inWorld ? (this.G.activeWorld.name || '') : '',
        worldSeed: inWorld ? (this.G.seed || 0) : 0,
        roomCode: this.roomCode || '',
        isHost: this.isHost,
        ts: Date.now(),
      });
    } catch { return '{}'; }
  }

  _updateLanBeacon() {
    const br = typeof window !== 'undefined' && window.AndroidBridge;
    if (!br || typeof br.lanUpdateBeacon !== 'function') return;
    try { br.lanUpdateBeacon(this._buildLanBeaconJson()); } catch {}
  }

  // Direct, best-effort unicast send to one known IP over the native UDP data channel.
  _sendLan(ip, pkt) {
    const br = typeof window !== 'undefined' && window.AndroidBridge;
    if (!br || typeof br.lanSend !== 'function' || !ip) return false;
    try {
      const json = JSON.stringify(pkt);
      if (json.length > 15000) return false; // keep well under the native 16KB UDP receive buffer
      br.lanSend(ip, json);
      return true;
    } catch { return false; }
  }

  _lanBroadcast(ips, pkt) {
    const br = typeof window !== 'undefined' && window.AndroidBridge;
    if (!br || typeof br.lanBroadcast !== 'function' || !ips || !ips.length) return false;
    try {
      const json = JSON.stringify(pkt);
      if (json.length > 15000) return false;
      br.lanBroadcast(ips.join(','), json);
      return true;
    } catch { return false; }
  }

  // Finds a currently-reachable LAN IP for a given player id (fresh remote-player sighting, else a fresh beacon).
  _lanIpForId(id) {
    if (!id) return '';
    const now = Date.now();
    const rp = this.remotePlayers.get(id);
    if (rp && rp.lanIp && rp.lanRx && now - rp.lanRx < 7000) return rp.lanIp;
    for (const p of this.lanPeers.values()) {
      if (p.id === id && now - p.lastSeen < 7000) return p.ip;
    }
    return '';
  }

  _pruneLanPeers() {
    const now = Date.now();
    for (const [ip, p] of [...this.lanPeers.entries()]) {
      if (now - p.lastSeen > 12000) this.lanPeers.delete(ip);
    }
  }

  _throttledNotifyLan() {
    if (this._lanNotifyT) return;
    this._lanNotifyT = setTimeout(() => { this._lanNotifyT = null; this._notifyUI(); }, 400);
  }

  // Called by native (window.__onLanPeer) whenever a Wi-Fi/Hotspot beacon from another device arrives.
  _onLanPeer(ip, json) {
    if (!ip || !json) return;
    let b = null;
    try { b = JSON.parse(json); } catch { return; }
    if (!b || !b.id) return;
    const me = this._myProfile();
    if (b.id === me.id) return;
    this.lanPeers.set(ip, {
      id: b.id,
      name: b.name || 'لاعب',
      avatar: b.avatar || '🪖',
      outfit: b.outfit || 'ranger',
      level: b.level || 1,
      inWorld: !!b.inWorld,
      worldName: b.worldName || '',
      worldSeed: b.worldSeed || 0,
      roomCode: b.roomCode || '',
      isHost: !!b.isHost,
      ip,
      lastSeen: Date.now(),
    });
    this._pruneLanPeers();
    this._throttledNotifyLan();
  }

  // Called by native (window.__onLanPacket) for every JSON control packet received on the LAN data port.
  _onLanPacket(ip, json) {
    if (!ip || !json) return;
    let pkt = null;
    try { pkt = JSON.parse(json); } catch { return; }
    if (!pkt || !pkt.type) return;
    const me = this._myProfile();

    // Manual "connect by IP": a lightweight hello/ack so two devices find each other instantly even if
    // normal UDP broadcast discovery doesn't reach across them (some hotspots/APs restrict it).
    if (pkt.type === 'lan_hello' || pkt.type === 'lan_hello_ack') {
      if (pkt.fromId && pkt.fromId !== me.id) {
        this.lanPeers.set(ip, {
          id: pkt.fromId,
          name: pkt.name || 'لاعب',
          avatar: pkt.avatar || '🪖',
          outfit: pkt.outfit || 'ranger',
          level: pkt.level || 1,
          inWorld: false,
          worldName: '',
          worldSeed: 0,
          roomCode: '',
          isHost: false,
          ip,
          lastSeen: Date.now(),
        });
        if (pkt.type === 'lan_hello') {
          this._sendLan(ip, {
            type: 'lan_hello_ack', fromId: me.id, name: me.name, avatar: me.avatar,
            outfit: me.outfit, level: me.level, ts: Date.now(),
          });
        }
        this._pruneLanPeers();
        this._notifyUI();
      }
      return;
    }

    this._handlePacket(pkt, 'lan');
    const senderId = pkt.fromId || pkt.senderId;
    if (senderId) {
      const rp = this.remotePlayers.get(senderId);
      if (rp) { rp.lanIp = ip; rp.lanRx = Date.now(); }
    }
  }

  // Manual fallback for the "📶 اتصال محلي" box — directly hellos an IP instead of waiting for auto-discovery.
  connectLanByIp(ip) {
    const clean = String(ip || '').trim();
    if (!clean) return { ok: false, message: '⚠️ أدخل عنوان IP الخاص بصديقك (مثال: 192.168.1.5)' };
    if (!/^\d{1,3}(\.\d{1,3}){3}$/.test(clean)) {
      return { ok: false, message: '⚠️ عنوان IP غير صالح — تأكد من كتابته بشكل صحيح (مثال: 192.168.1.5)' };
    }
    const br = typeof window !== 'undefined' && window.AndroidBridge;
    if (!br || typeof br.lanSend !== 'function') {
      return { ok: false, message: 'ℹ️ وضع الواي فاي المحلي (LAN) متاح فقط داخل تطبيق أندرويد.' };
    }
    const me = this._myProfile();
    this._sendLan(clean, {
      type: 'lan_hello', fromId: me.id, name: me.name, avatar: me.avatar,
      outfit: me.outfit, level: me.level, ts: Date.now(),
    });
    return { ok: true, message: `📡 تم إرسال طلب اتصال إلى ${clean} — انتظر لحظة ليظهر صديقك في القائمة` };
  }

  _connectRelay() {
    const me = this._myProfile();
    this._relay.configure({ id: me.id, name: me.name, avatar: me.avatar, outfit: me.outfit, level: me.level });
    this._relay.connect();
  }

  _consumePendingDeepLink() {
    try {
      const br = typeof window !== 'undefined' && window.AndroidBridge;
      if (br && typeof br.consumePendingJoinLink === 'function') {
        const pending = br.consumePendingJoinLink();
        if (pending) setTimeout(() => this.handleIncomingJoinLink(pending), 400);
      }
    } catch {}
  }

  _bindLifecycleEvents() {
    if (typeof document !== 'undefined' && document.addEventListener) {
      document.addEventListener('visibilitychange', () => {
        if (!document.hidden) {
          this._refreshNetworkInfo();
          if (!this._relay.connected) this._relay.connect();
        }
      });
    }
    if (typeof window !== 'undefined' && window.addEventListener) {
      window.addEventListener('online', () => {
        this._refreshNetworkInfo();
        if (!this._relay.connected) this._relay.connect();
      });
    }
  }

  get myId() {
    return this._myProfile().id;
  }

  isCoopGuest() {
    return !!(this.roomCode && !this.isHost);
  }

  _loadFriends() {
    try {
      const raw = localStorage.getItem(FRIENDS_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) this.friends = parsed.filter(f => f && f.id);
      }
    } catch {}
  }

  _saveFriends() {
    try { localStorage.setItem(FRIENDS_KEY, JSON.stringify(this.friends.slice(0, 100))); } catch {}
    if (this.G && this.G.account && typeof this.G.account.scheduleSync === 'function') {
      this.G.account.scheduleSync();
    }
  }

  _myProfile() {
    const p = (this.G && this.G.profile) || {};
    const lv = (this.G && this.G.ach && this.G.ach.getLevelInfo) ? this.G.ach.getLevelInfo().level : 1;
    return {
      id: String(p.id || 'JQ-100001'),
      name: String(p.name || DEFAULT_PLAYER_NAME),
      avatar: String(p.avatar || '🪖'),
      outfit: String(p.outfit || 'ranger'),
      level: lv,
      linked: !!(this.G && this.G.account && this.G.account.isLinked()),
    };
  }

  getAllKnownPeers() {
    const map = new Map();
    if (this.G && this.G.rankings && this.G.rankings.peers) {
      for (const p of this.G.rankings.peers.values()) {
        map.set(p.id, { id: p.id, name: p.name, avatar: p.avatar, level: p.level || 1, lastSeenSec: p.lastSeenSec || 0, source: 'online' });
      }
    }
    for (const f of this.friends) {
      if (!map.has(f.id)) map.set(f.id, { ...f });
    }
    return [...map.values()];
  }

  validateName(rawName, requireCustom = false) {
    const me = this._myProfile();
    return validateUniquePlayerName(rawName, me.id, this.getAllKnownPeers(), { requireCustom });
  }

  // Online play (تجريبي/BETA) requires a Linked Account (Google / Discord / GitHub) + a unique custom name.
  checkOnlineEligibility() {
    const linked = !!(this.G && this.G.account && this.G.account.isLinked());
    if (!linked) {
      return {
        ok: false,
        reason: 'not_linked',
        message: '🔒 اللعب أونلاين (تجريبي) متاح فقط للحسابات المربوطة (Google / Discord / GitHub) مع اسم لاعب فريد.',
      };
    }
    const nameCheck = this.validateName(this._myProfile().name, true);
    if (!nameCheck.ok) return nameCheck;
    return { ok: true };
  }

  _bindNativeCallbacks() {
    if (typeof window === 'undefined') return;
    window.__onLocalVoiceChunk = (b64, level) => this._handleLocalVoiceChunk(b64, level);
    window.__onPeerSpeaking = (senderId) => { if (senderId) this._markSpeaking(senderId); };
    window.__onVoiceMicState = (active, err) => {
      this.micActive = !!active;
      if (err && this.G.ui) this.G.ui.toast(`🎤 ${err}`);
      this._notifyUI();
    };
    window.__onDeepLinkJoin = (url) => this.handleIncomingJoinLink(url);
    window.__onLanPeer = (ip, json) => this._onLanPeer(ip, json);
    window.__onLanPacket = (ip, json) => this._onLanPacket(ip, json);
  }

  _refreshNetworkInfo() {
    try {
      const br = typeof window !== 'undefined' && window.AndroidBridge;
      if (br && typeof br.getNetworkInfo === 'function') {
        const parsed = JSON.parse(br.getNetworkInfo() || '{}');
        if (parsed && typeof parsed === 'object') {
          this.netInfo = {
            online: !!parsed.online,
            wifi: !!parsed.wifi,
            cellular: !!parsed.cellular,
            hotspot: !!parsed.hotspot,
            localIp: String(parsed.localIp || ''),
          };
          return;
        }
      }
      if (typeof navigator !== 'undefined' && 'onLine' in navigator) {
        this.netInfo.online = !!navigator.onLine;
      }
    } catch {}
  }

  // ---------- Copy ID, Share Link, Add Friend by Link & Add Friend by ID/Username ----------

  getShareLink() {
    const me = this._myProfile();
    const roomInfo = this.roomCode
      ? {
          roomCode: this.roomCode,
          worldSeed: (this.G && this.G.started && this.G.seed) || 0,
          worldName: (this.G && this.G.activeWorld && this.G.activeWorld.name) || '',
        }
      : null;
    return buildShareJoinLink(me, roomInfo, this.netInfo.localIp || '');
  }

  copyText(text, successMsg = '📋 تم النسخ!') {
    const br = typeof window !== 'undefined' && window.AndroidBridge;
    let ok = false;
    try {
      if (br && typeof br.copyToClipboard === 'function') ok = !!br.copyToClipboard(text);
    } catch {}
    if (!ok && typeof navigator !== 'undefined' && navigator.clipboard && navigator.clipboard.writeText) {
      try { navigator.clipboard.writeText(text); ok = true; } catch {}
    }
    if (!ok && typeof document !== 'undefined' && document.createElement) {
      try {
        const ta = document.createElement('textarea');
        ta.value = text;
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        document.execCommand('copy');
        ta.remove();
        ok = true;
      } catch {}
    }
    if (this.G.ui) this.G.ui.toast(successMsg);
    return ok;
  }

  copyMyId() {
    const me = this._myProfile();
    return this.copyText(me.id, `📋 تم نسخ معرّفك: ${me.id}`);
  }

  copyMyNameAndId() {
    const me = this._myProfile();
    return this.copyText(`${me.name} | ID: ${me.id}`, `📋 تم نسخ الاسم والمعرّف (${me.id})`);
  }

  copyJoinLink() {
    const link = this.getShareLink();
    return this.copyText(link, '🔗 تم نسخ رابط الانضمام! أرسله لأصدقائك');
  }

  shareInvite() {
    const me = this._myProfile();
    const link = this.getShareLink();
    const text = `⚔️ تعال العب معي «Zombie Dayjur»!\n👤 اسمي: ${me.name}\n🆔 المعرّف: ${me.id}${this.roomCode ? `\n🏠 رمز الغرفة: ${this.roomCode}` : ''}\n🔗 رابط الانضمام المباشر:\n${link}`;
    const br = typeof window !== 'undefined' && window.AndroidBridge;
    if (br && typeof br.shareText === 'function') {
      try {
        br.shareText('دعوة للعب Zombie Dayjur', text);
        return true;
      } catch {}
    }
    if (typeof navigator !== 'undefined' && navigator.share) {
      try {
        navigator.share({ title: 'Zombie Dayjur', text });
        return true;
      } catch {}
    }
    return this.copyText(text, '📤 تم نسخ رسالة الدعوة والرابط — الصقها لصديقك!');
  }

  _upsertFriend(rec) {
    if (!rec || !rec.id) return false;
    const me = this._myProfile();
    if (String(rec.id).trim().toLowerCase() === me.id.toLowerCase()) return false;
    const idx = this.friends.findIndex(f => String(f.id).toLowerCase() === String(rec.id).toLowerCase());
    const entry = {
      id: String(rec.id).trim().slice(0, 24),
      name: String(rec.name || 'صديق').trim().slice(0, 22),
      avatar: String(rec.avatar || '🪖').slice(0, 4),
      outfit: String(rec.outfit || 'ranger'),
      level: Math.max(1, Number(rec.level) || 1),
      addedAt: idx >= 0 ? this.friends[idx].addedAt : Date.now(),
      source: rec.source || (idx >= 0 ? this.friends[idx].source : 'online'),
    };
    if (idx >= 0) this.friends[idx] = entry;
    else this.friends.unshift(entry);
    this._saveFriends();
    this._notifyUI();
    return true;
  }

  removeFriend(friendId) {
    this.friends = this.friends.filter(f => f.id !== friendId);
    this._saveFriends();
    this._notifyUI();
  }

  // Add Friend #1: Via Join Link (إضافة صديق عن طريق رابط انضمام)
  async addFriendFromLink(rawLink) {
    const parsed = parseShareJoinLink(rawLink);
    if (!parsed) {
      return { ok: false, message: '⚠️ رابط الانضمام غير صالح! يجب أن يبدأ بـ jeefatalqahl://join?id=...' };
    }
    const me = this._myProfile();
    if (parsed.id.toLowerCase() === me.id.toLowerCase()) {
      return { ok: false, message: '⚠️ هذا هو رابطك الشخصي! أرسله لصديقك.' };
    }
    const elig = this.checkOnlineEligibility();
    if (!elig.ok) return elig;

    this._upsertFriend({ id: parsed.id, name: parsed.name, source: 'link' });

    this._sendInboxPacket(parsed.id, {
      type: 'friend_req',
      fromId: me.id,
      fromName: me.name,
      fromAvatar: me.avatar,
      fromOutfit: me.outfit,
      fromLevel: me.level,
      ts: Date.now(),
    });

    if (parsed.roomCode) {
      this._presentIncomingInvite({
        fromId: parsed.id,
        fromName: parsed.name,
        fromAvatar: '🪖',
        roomCode: parsed.roomCode,
        inWorld: !!parsed.worldSeed,
        worldName: parsed.worldName || `عالم ${parsed.name}`,
        worldSeed: parsed.worldSeed || 123456,
        transport: 'online',
        ts: Date.now(),
      });
    }
    return { ok: true, friend: parsed, message: `✅ تمت إضافة «${parsed.name}» (${parsed.id}) عبر رابط الانضمام!` };
  }

  handleIncomingJoinLink(url) {
    if (!url) return;
    this.addFriendFromLink(url).then((res) => {
      if (res && res.message && this.G.ui) this.G.ui.toast(res.message);
    });
  }

  // Add Friend #2: Via Player ID or Username (إضافة صديق عن طريق المعرّف ID أو اسم المعرّف)
  async addFriendByIdOrName(rawQuery) {
    const q = String(rawQuery || '').trim();
    if (q.length < 2) {
      return { ok: false, message: '⚠️ أدخل معرّف الصديق (مثل JQ-123456) أو اسم المعرّف.' };
    }
    const me = this._myProfile();
    const qLower = q.toLowerCase();
    const qNorm = normalizePlayerName(q);

    const elig = this.checkOnlineEligibility();
    if (!elig.ok) return elig;

    if (qLower === me.id.toLowerCase() || qNorm === normalizePlayerName(me.name)) {
      return { ok: false, message: '⚠️ لا يمكنك إضافة نفسك كصديق!' };
    }

    let match = null;
    if (this.G.rankings && this.G.rankings.peers) {
      for (const p of this.G.rankings.peers.values()) {
        if (String(p.id).toLowerCase() === qLower || normalizePlayerName(p.name) === qNorm) {
          match = p;
          break;
        }
      }
    }

    const normalizedIdQuery = /^\d{5,7}$/.test(q) ? `JQ-${q}` : q;
    const looksLikeId = /^jq-[a-z0-9]{4,}$/i.test(normalizedIdQuery);
    if (!match && !looksLikeId) {
      return {
        ok: false,
        message: `⚠️ لم يُعثر على لاعب باسم «${q}» حالياً. تأكد من كتابة الاسم بدقة أو استخدم معرّف الـ ID الخاص به (مثل JQ-123456).`,
      };
    }

    const targetId = match ? match.id : normalizedIdQuery.toUpperCase();
    const targetName = match ? match.name : normalizedIdQuery.toUpperCase();
    this._upsertFriend({
      id: targetId,
      name: targetName,
      avatar: (match && match.avatar) || '🪖',
      level: (match && match.level) || 1,
      source: 'id',
    });

    await this._sendInboxPacket(targetId, {
      type: 'friend_req',
      fromId: me.id,
      fromName: me.name,
      fromAvatar: me.avatar,
      fromOutfit: me.outfit,
      fromLevel: me.level,
      ts: Date.now(),
    });

    return { ok: true, message: `✅ تمت إضافة «${targetName}» (${targetId}) وإرسال طلب الصداقة!` };
  }

  acceptFriendRequest(reqId) {
    const req = this.friendRequests.find(r => r.id === reqId);
    if (!req) return;
    this.friendRequests = this.friendRequests.filter(r => r.id !== reqId);
    this._upsertFriend({ id: req.id, name: req.name, avatar: req.avatar, outfit: req.outfit, level: req.level, source: 'online' });
    const me = this._myProfile();
    this._sendInboxPacket(req.id, {
      type: 'friend_acc', fromId: me.id, fromName: me.name, fromAvatar: me.avatar, fromOutfit: me.outfit, fromLevel: me.level, ts: Date.now(),
    });
    if (this.G.ui) this.G.ui.toast(`🤝 أصبح «${req.name}» الآن في قائمة أصدقائك!`);
    this._notifyUI();
  }

  declineFriendRequest(reqId) {
    this.friendRequests = this.friendRequests.filter(r => r.id !== reqId);
    this._notifyUI();
  }

  // ---------- Room Hosting, Sending Invites & Accepting Invites into Friend's World ----------

  ensureHostRoom(mode = 'online') {
    if (this.roomCode) return this.roomCode;
    const me = this._myProfile();
    const room = this.G.coop ? this.G.coop.createRoom(this.G.activeWorld) : { roomCode: 'SQ-' + Math.random().toString(36).slice(2, 7).toUpperCase() };
    this.roomCode = room.roomCode;
    this.isHost = true;
    this.hostId = me.id;
    this.roomMode = mode;
    this._relay.joinRoom(this.roomCode);
    this._updateLanBeacon();
    this._notifyUI();
    return this.roomCode;
  }

  hasActiveCoopTeammates() {
    return this.remotePlayers.size > 0;
  }

  leaveRoom(silent = false) {
    if (!this.roomCode) return;
    const me = this._myProfile();
    this._broadcastRoomPacket({ type: 'leave', fromId: me.id, name: me.name, ts: Date.now() });
    if (this.G.coop) {
      this.G.coop.persistSharedWorldOnLeave(me.id);
      this.G.coop.clearRemoteMembers();
    }
    this._clearRemotePlayers();
    this._relay.leaveRoom();
    this.roomCode = null;
    this._pendingWorldSync = null;
    this._joiningWorld = false;
    this.roomMode = 'offline';
    this.isHost = true;
    this.hostId = me.id;
    this.pingMs = 0;
    this._syncVoiceTargets();
    this._updateLanBeacon();
    if (this.G.lobby && this.G.lobby.syncSquadMembers) this.G.lobby.syncSquadMembers([]);
    if (this.G.ui) {
      if (this.G.ui.renderSquadKillBar) this.G.ui.renderSquadKillBar();
      if (!silent) this.G.ui.toast('🚪 غادرت الغرفة الجماعية');
    }
    this._notifyUI();
  }

  async sendGameInvite(target, forceLan = false) {
    if (!target || !target.id) return { ok: false, message: '⚠️ صديق غير صالح' };

    const lanIp = target.lanIp || this._lanIpForId(target.id);
    const useLan = !!(forceLan || lanIp);

    if (!useLan) {
      const elig = this.checkOnlineEligibility();
      if (!elig.ok) return elig;
    }
    if (useLan && !lanIp) {
      return { ok: false, message: `⚠️ «${target.name || target.id}» غير متصل على نفس الواي فاي حالياً` };
    }

    const code = this.ensureHostRoom(useLan ? 'lan' : 'online');
    const me = this._myProfile();
    const inWorld = !!(this.G && this.G.started && this.G.activeWorld);
    const pkt = {
      type: 'invite',
      msgId: `${me.id}_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
      fromId: me.id,
      fromName: me.name,
      fromAvatar: me.avatar,
      fromOutfit: me.outfit,
      roomCode: code,
      inWorld,
      worldName: inWorld ? (this.G.activeWorld.name || `عالم ${me.name}`) : 'اللوبي الجماعي',
      worldSeed: inWorld ? (this.G.seed || 123456) : 0,
      worldDay: (inWorld && this.G.sky) ? this.G.sky.day : 1,
      worldTime: (inWorld && this.G.sky) ? this.G.sky.time : 0.3,
      hostPos: (inWorld && this.G.player)
        ? { x: Math.round(this.G.player.pos.x * 10) / 10, y: Math.round(this.G.player.pos.y * 10) / 10, z: Math.round(this.G.player.pos.z * 10) / 10 }
        : null,
      transport: useLan ? 'lan' : 'online',
      ts: Date.now(),
    };

    const sent = useLan ? this._sendLan(lanIp, pkt) : await this._sendInboxPacket(target.id, pkt);

    if (!sent) {
      return {
        ok: false,
        message: useLan
          ? `⚠️ فشل إرسال الدعوة إلى «${target.name || target.id}» عبر الواي فاي المحلي`
          : `⚠️ فشل إرسال الدعوة إلى «${target.name || target.id}»: تحقق من اتصال الإنترنت لديك وحاول مرة أخرى`,
      };
    }

    this._addSystemChat(`📩 تم إرسال دعوة انضمام إلى «${target.name || target.id}»`);
    this._notifyUI();
    return {
      ok: true,
      message: useLan
        ? `📩 تم إرسال دعوة عبر الواي فاي المحلي إلى «${target.name}»! بانتظار قبوله...`
        : `📩 تم إرسال دعوة أونلاين إلى «${target.name}»! بانتظار قبوله...`,
    };
  }

  _presentIncomingInvite(inv) {
    if (!inv || !inv.fromId || !inv.roomCode) return;
    const me = this._myProfile();
    if (String(inv.fromId).trim().toLowerCase() === String(me.id).trim().toLowerCase()) return;
    this.pendingInvite = inv;
    if (this.G.audio && this.G.audio.pickup) this.G.audio.pickup();
    if (this.G.ui) {
      if (this.G.ui.showInviteBanner) this.G.ui.showInviteBanner(inv);
      if (this.G.ui.toast) this.G.ui.toast(`📩 وصلتك دعوة لعب من «${inv.fromName || 'صديق'}»! اضغط قبول في الأعلى`);
    }
    this._notifyUI();
  }

  async acceptInvite(invite = this.pendingInvite) {
    const inv = invite || this.pendingInvite;
    if (!inv) return false;
    this.pendingInvite = null;
    if (this.G.ui && this.G.ui.hideInviteBanner) this.G.ui.hideInviteBanner();

    const isLan = inv.transport === 'lan';
    if (!isLan) {
      const elig = this.checkOnlineEligibility();
      if (!elig.ok) {
        if (this.G.ui) this.G.ui.toast(elig.message);
        return false;
      }
    }
    const hostIp = isLan ? (inv.lanIp || this._lanIpForId(inv.fromId)) : '';
    if (isLan && !hostIp) {
      if (this.G.ui) this.G.ui.toast('⚠️ تعذّر الوصول إلى صديقك على نفس الشبكة — تأكد أنكما متصلان بنفس الواي فاي');
      return false;
    }

    const me = this._myProfile();
    this.roomCode = inv.roomCode;
    this.isHost = false;
    this.hostId = inv.fromId;
    this.roomMode = isLan ? 'lan' : 'online';
    this._joinedAcked = false;
    this._pendingWorldSync = null;
    this._relay.joinRoom(this.roomCode);
    this._updateLanBeacon();

    const hostRp = this._ensureRemotePlayer(inv.fromId, {
      name: inv.fromName, avatar: inv.fromAvatar || '🪖', outfit: inv.fromOutfit || 'ranger',
      transport: isLan ? 'lan' : 'online', isHost: true,
    });
    if (hostRp && isLan && hostIp) { hostRp.lanIp = hostIp; hostRp.lanRx = Date.now(); }
    if (hostRp && inv.hostPos && Number.isFinite(inv.hostPos.x) && Number.isFinite(inv.hostPos.z)) {
      hostRp.pos.set(inv.hostPos.x, inv.hostPos.y || 0, inv.hostPos.z);
      hostRp.targetPos.copy(hostRp.pos);
      hostRp.hasPos = true;
    }
    this._upsertFriend({
      id: inv.fromId, name: inv.fromName, avatar: inv.fromAvatar || '🪖',
      outfit: inv.fromOutfit || 'ranger', source: isLan ? 'lan' : 'online',
    });

    const joinPkt = {
      type: 'join',
      msgId: `${me.id}_j_${Date.now()}`,
      fromId: me.id,
      name: me.name,
      avatar: me.avatar,
      outfit: me.outfit,
      level: me.level,
      roomCode: this.roomCode,
      ts: Date.now(),
    };
    this._syncLobbySquad();
    this._broadcastRoomPacket(joinPkt, false);
    this._sendInboxPacket(inv.fromId, joinPkt);
    setTimeout(() => {
      if (this.roomCode === inv.roomCode && !this._joinedAcked) {
        this._broadcastRoomPacket({ ...joinPkt, msgId: `${me.id}_jr1_${Date.now()}`, ts: Date.now() }, false);
        this._sendInboxPacket(inv.fromId, { ...joinPkt, msgId: `${me.id}_ji1_${Date.now()}`, ts: Date.now() });
      }
    }, 1800);
    setTimeout(() => {
      if (this.roomCode === inv.roomCode && !this._joinedAcked) {
        this._broadcastRoomPacket({ ...joinPkt, msgId: `${me.id}_jr2_${Date.now()}`, ts: Date.now() }, false);
        this._sendInboxPacket(inv.fromId, { ...joinPkt, msgId: `${me.id}_ji2_${Date.now()}`, ts: Date.now() });
      }
    }, 4200);

    this._syncVoiceTargets();
    this._addSystemChat(`✅ انضممت مع «${inv.fromName}» (${isLan ? '📶 واي فاي محلي' : '🌐 أونلاين'})`);
    this._notifyUI();

    if (inv.inWorld && inv.worldSeed && this.G && typeof this.G.joinCoopWorld === 'function' && !this._joiningWorld) {
      this._joiningWorld = true;
      try { await this.G.joinCoopWorld(inv); } finally { this._joiningWorld = false; }
    } else {
      if (this.G.ui) this.G.ui.toast(`🎮 انضممت إلى فرقة «${inv.fromName}» في اللوبي! سيتم نقلك تلقائياً عند بدء العالم`);
    }
    return true;
  }

  declineInvite() {
    const inv = this.pendingInvite;
    this.pendingInvite = null;
    if (this.G.ui && this.G.ui.hideInviteBanner) this.G.ui.hideInviteBanner();
    if (inv && inv.fromId) {
      const me = this._myProfile();
      this._sendInboxPacket(inv.fromId, { type: 'invite_decline', fromId: me.id, name: me.name, roomCode: inv.roomCode, ts: Date.now() });
    }
  }

  // Called by Host when creating/loading a world OR when a Lobby teammate reconnects/pings!
  notifySquadWorldStart(targetId = null) {
    if (!this.roomCode || !this.isHost || !this.G.activeWorld) return;
    const me = this._myProfile();
    const seed = this.G.seed || (this.G.activeWorld && this.G.activeWorld.seed) || 123456;
    const pkt = {
      type: 'world_start',
      msgId: `${me.id}_ws_${Date.now()}_${Math.floor(Math.random() * 999)}`,
      fromId: me.id,
      fromName: me.name,
      fromAvatar: me.avatar,
      fromOutfit: me.outfit,
      roomCode: this.roomCode,
      inWorld: true,
      worldName: this.G.activeWorld.name || `عالم ${me.name}`,
      worldSeed: seed,
      worldDay: this.G.sky ? this.G.sky.day : (this.G.activeWorld.day || 1),
      worldTime: this.G.sky ? this.G.sky.time : 0.3,
      hostPos: this.G.player ? { x: Math.round(this.G.player.pos.x * 100) / 100, y: Math.round(this.G.player.pos.y * 100) / 100, z: Math.round(this.G.player.pos.z * 100) / 100 } : null,
      transport: this.roomMode === 'lan' ? 'lan' : 'online',
      ts: Date.now(),
    };
    if (targetId) {
      this._sendInboxPacket(targetId, pkt);
      this._broadcastRoomPacket(pkt, false);
    } else {
      this._broadcastRoomPacket(pkt, false);
      for (const rp of this.remotePlayers.values()) {
        this._sendInboxPacket(rp.id, pkt);
      }
    }
  }

  // Called by Guest in Lobby to ask Host whether Host is already inside a world!
  requestHostWorld() {
    if (!this.roomCode || this.isHost) return false;
    const me = this._myProfile();
    const pkt = {
      type: 'world_req',
      msgId: `${me.id}_wrq_${Date.now()}_${Math.floor(Math.random() * 999)}`,
      fromId: me.id,
      name: me.name,
      avatar: me.avatar,
      outfit: me.outfit,
      roomCode: this.roomCode,
      ts: Date.now(),
    };
    this._broadcastRoomPacket(pkt, false);
    if (this.hostId) this._sendInboxPacket(this.hostId, pkt);
    return true;
  }

  _sendMyStateNow(reliable = false) {
    if (!this.roomCode || !this.G.started || !this.G.player) return;
    const me = this._myProfile();
    const p = this.G.player;
    const v = p.vehicle;
    const vi = v && v.netId !== undefined ? v.netId : -1;
    const vs = v ? (Number(p.vehSeatIdx) || 0) : 0;
    const vl = (p.vehSeat === 'passenger' && p.vehLeanOut) ? 1 : 0;
    const stPkt = {
      type: 'state',
      fromId: me.id,
      n: me.name,
      av: me.avatar,
      o: me.outfit,
      x: Math.round(p.pos.x * 100) / 100,
      y: Math.round(p.pos.y * 100) / 100,
      z: Math.round(p.pos.z * 100) / 100,
      ry: Math.round(p.yaw * 100) / 100,
      pt: Math.round((p.pitch || 0) * 100) / 100,
      hp: Math.round(p.hp),
      dn: p.downed ? 1 : 0,
      dhp: Math.round(p.downHp !== undefined ? p.downHp : 100),
      k: (this.G.zombies && this.G.zombies.kills) || 0,
      st: p.stance || 'stand',
      sw: !!p.swimming,
      stm: p.stumbleT > 0 ? 1 : 0,
      rl: p.rolling ? 1 : 0,
      ds: p.deathSceneActive ? (1 + (p._deathSeverStage || 0)) : 0,
      zf: (p.deathSceneActive && p._deathZombieFinisher) ? 1 : 0,
      ff: p.deathSceneActive ? (p._finisherFlags || 0) : 0,
      w: (this.G.weapons && this.G.weapons.current) || 'hands',
      it: (this.G.weapons && this.G.weapons.inspectT > 0) ? Math.round(this.G.weapons.inspectT * 100) / 100 : 0,
      is: (this.G.weapons && this.G.weapons.inspectStyle) ? this.G.weapons.inspectStyle : 0,
      sc: (this.G.weapons && this.G.weapons.scoped) ? 1 : 0,
      vi,
      vs,
      vl,
      day: (this.isHost && this.G.sky) ? this.G.sky.day : 0,
      tm: (this.isHost && this.G.sky) ? Number(this.G.sky.time.toFixed(3)) : 0,
    };
    if (this.isHost && this.G.activeWorld) {
      stPkt.ih = 1;
      stPkt.ws = this.G.seed || (this.G.activeWorld && this.G.activeWorld.seed) || 123456;
      stPkt.wn = this.G.activeWorld.name || '';
    }
    if (vi >= 0 && vs === 0 && v) {
      stPkt.vx = Math.round(v.pos.x * 100) / 100;
      stPkt.vy = Math.round(v.pos.y * 100) / 100;
      stPkt.vz = Math.round(v.pos.z * 100) / 100;
      stPkt.vyw = Math.round((v.yaw || 0) * 1000) / 1000;
      stPkt.vsp = Math.round((v.speed || 0) * 10) / 10;
      stPkt.vst = Math.round((v.steer || 0) * 100) / 100;
      stPkt.vhp = Math.round(v.hp || 100);
      stPkt.vfl = Math.round(v.fuel || 0);
      stPkt.vlt = v.lights ? 1 : 0;
    }
    this._broadcastRoomPacket(stPkt, !reliable);
  }

  broadcastOutfitChange(outfitId) {
    if (!this.roomCode) return;
    const me = this._myProfile();
    this._broadcastRoomPacket({
      type: 'outfit',
      msgId: `of_${me.id}_${Date.now()}`,
      fromId: me.id,
      o: outfitId || me.outfit,
      ts: Date.now(),
    });
  }

  onEnterWorld() {
    // Re-attach all remote player 3D Spec-Ops rigs to the newly created world scene!
    // If any teammate doesn't have a live coordinate yet, place them cleanly beside spawn so they're never underground at (0,0,0)!
    const basePos = this.G.player ? this.G.player.pos : (this.G.spawnPoint || { x: 0, y: 0, z: 0 });
    let idx = 0;
    for (const rp of this.remotePlayers.values()) {
      rp.rig = null;
      if (!rp.hasPos && this.G.terrain) {
        const px = (basePos.x || 0) + (idx + 1) * 2.1;
        const pz = (basePos.z || 0) + 1.8;
        const py = this.G.terrain.getHeight(px, pz);
        rp.pos.set(px, py, pz);
        rp.targetPos.copy(rp.pos);
        rp.hasPos = true;
      }
      this._ensureRemoteRigInScene(rp);
      idx++;
    }
    if (this.isHost && this.roomCode && this.remotePlayers.size > 0) {
      this._worldStartRetryAcc = 0;
      this.notifySquadWorldStart();
      this.broadcastWorldSync();
    }
    // Apply any world_sync snapshot that arrived while our loading screen was still finishing!
    if (this._pendingWorldSync && !this.isHost) {
      const snap = this._pendingWorldSync;
      this._pendingWorldSync = null;
      this._applyWorldSyncPacket(snap);
    }
    // Immediately announce our exact position, outfit & weapon to all teammates + request full world snapshot if Guest!
    if (this.roomCode) {
      this._sendMyStateNow(true);
      this._syncVoiceTargets();
      if (!this.isHost) {
        const me = this._myProfile();
        const readyPkt = {
          type: 'world_ready',
          msgId: `wr_${me.id}_${Date.now()}`,
          fromId: me.id,
          ts: Date.now(),
        };
        this._broadcastRoomPacket(readyPkt, false);
      }
    }
    this._notifyUI();
  }

  onLeaveWorld() {
    this._hostWorldInfo = null;
    for (const rp of this.remotePlayers.values()) {
      rp.rig = null;
      if (this.isHost) rp.inWorld = false;
    }
    if (this.roomCode) {
      const me = this._myProfile();
      this._broadcastRoomPacket({
        type: 'lobby_ping',
        fromId: me.id,
        name: me.name,
        avatar: me.avatar,
        outfit: me.outfit,
        isHost: this.isHost,
        inWorld: false,
        roomCode: this.roomCode,
      }, false);
    }
    this._syncLobbySquad();
    this._notifyUI();
  }

  // ---------- Live Text Chat & Microphone Voice Chat (Lobby + World) ----------

  sendChat(rawText) {
    const text = String(rawText || '').trim().slice(0, 140);
    if (!text) return false;
    const me = this._myProfile();
    const msg = {
      type: 'chat',
      msgId: `c_${me.id}_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
      senderId: me.id,
      fromId: me.id,
      name: me.name,
      avatar: me.avatar,
      text,
      ts: Date.now(),
    };
    this._seenMsgIds.add(msg.msgId);
    this._appendChat(msg);
    if (this.roomCode) {
      this._broadcastRoomPacket(msg, false);
    }
    return true;
  }

  _addSystemChat(text) {
    this._appendChat({
      msgId: `sys_${Date.now()}_${Math.random()}`,
      senderId: 'system',
      name: 'النظام',
      avatar: '📡',
      text,
      system: true,
      ts: Date.now(),
    });
  }

  _appendChat(msg) {
    this.chatMessages.push(msg);
    if (this.chatMessages.length > 60) this.chatMessages.shift();
    if (!this.chatOpen && !msg.system && msg.senderId !== this._myProfile().id) {
      this.unreadChat++;
      if (this.G.ui) this.G.ui.toast(`💬 ${msg.name}: ${msg.text}`);
    }
    if (this.G.ui && this.G.ui.renderChatMessages) this.G.ui.renderChatMessages();
  }

  setChatOpen(open) {
    this.chatOpen = !!open;
    if (this.chatOpen) this.unreadChat = 0;
    if (this.G.ui && this.G.ui.renderChatMessages) this.G.ui.renderChatMessages();
  }

  toggleMic(force) {
    const next = force !== undefined ? !!force : !this.micActive;
    const br = typeof window !== 'undefined' && window.AndroidBridge;
    this._syncVoiceTargets();

    if (br && typeof br.voiceSetMic === 'function') {
      try {
        const res = br.voiceSetMic(next);
        this.micActive = next ? !!res : false;
        if (this.G.ui && next && this.micActive) this.G.ui.toast('🎤 الميكروفون مفتوح — يمكنك التحدث مع أصدقائك الآن');
        else if (this.G.ui && !next) this.G.ui.toast('🔇 تم كتم الميكروفون');
        this._notifyUI();
        return this.micActive;
      } catch {}
    }

    // Desktop / browser fallback
    this.micActive = next;
    if (this.G.ui) {
      this.G.ui.toast(next ? '🎤 تم تفعيل الميكروفون' : '🔇 تم كتم الميكروفون');
    }
    this._notifyUI();
    return this.micActive;
  }

  toggleSpeaker(force) {
    this.speakerEnabled = force !== undefined ? !!force : !this.speakerEnabled;
    const br = typeof window !== 'undefined' && window.AndroidBridge;
    if (br && typeof br.voiceSetSpeaker === 'function') {
      try { br.voiceSetSpeaker(this.speakerEnabled); } catch {}
    }
    if (this.G.ui) {
      this.G.ui.toast(this.speakerEnabled ? '🔊 تم تفعيل سماع صوت الأصدقاء' : '🔇 تم كتم صوت الأصدقاء');
    }
    this._notifyUI();
    return this.speakerEnabled;
  }

  _syncVoiceTargets() {
    const br = typeof window !== 'undefined' && window.AndroidBridge;
    if (!br || typeof br.voiceSetTargets !== 'function') return;
    const hasOnline = !!this.roomCode && this._relay.isOnline;
    const lanIps = [];
    if (this.roomCode) {
      for (const rp of this.remotePlayers.values()) {
        const ip = this._lanIpForId(rp.id);
        if (ip) lanIps.push(ip);
      }
    }
    try { br.voiceSetTargets(lanIps.join(','), hasOnline); } catch {}
  }

  _handleLocalVoiceChunk(b64Mulaw, level) {
    this.micLevel = Number(level) || 0;
    const me = this._myProfile();
    if (this.micLevel >= 1) this._markSpeaking(me.id);
    if (!b64Mulaw || !this.roomCode) return;
    const now = Date.now();
    this._broadcastRoomPacket({
      type: 'voice',
      msgId: `v_${me.id}_${now}_${Math.random().toString(36).slice(2, 5)}`,
      fromId: me.id,
      d: b64Mulaw,
      ts: now,
    }, true);
  }

  _markSpeaking(senderId) {
    if (!senderId) return;
    this.speakingPeers.set(senderId, Date.now() + 650);
  }

  isSpeaking(playerId) {
    const exp = this.speakingPeers.get(playerId) || 0;
    return exp > Date.now();
  }

  // ---------- Structure, Combat, Zombie & Full World Co-Op Sync ----------

  broadcastStructurePlace(type, x, y, z, yaw, mat, uid = '') {
    if (!this.roomCode) return;
    const me = this._myProfile();
    this._broadcastRoomPacket({
      type: 'struct',
      msgId: `st_${me.id}_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
      fromId: me.id,
      uid: uid || '',
      sType: type,
      x: Math.round(x * 100) / 100,
      y: Math.round(y * 100) / 100,
      z: Math.round(z * 100) / 100,
      yaw: Math.round(yaw * 100) / 100,
      mat: mat || 'wood',
      ts: Date.now(),
    });
  }

  broadcastStructureMove(uid, oldX, oldY, oldZ, x, y, z, yaw, sType, mat) {
    if (!this.roomCode) return;
    const me = this._myProfile();
    this._broadcastRoomPacket({
      type: 'struct_mv',
      msgId: `smv_${me.id}_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
      fromId: me.id,
      uid: uid || '',
      ox: Math.round(oldX * 100) / 100,
      oy: Math.round(oldY * 100) / 100,
      oz: Math.round(oldZ * 100) / 100,
      x: Math.round(x * 100) / 100,
      y: Math.round(y * 100) / 100,
      z: Math.round(z * 100) / 100,
      yaw: Math.round(yaw * 100) / 100,
      sType: sType || '',
      mat: mat || 'wood',
      ts: Date.now(),
    });
  }

  broadcastStructureRemove(uid, x, y, z, sType) {
    if (!this.roomCode) return;
    const me = this._myProfile();
    this._broadcastRoomPacket({
      type: 'struct_rm',
      msgId: `srm_${me.id}_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
      fromId: me.id,
      uid: uid || '',
      x: Math.round(x * 100) / 100,
      y: Math.round(y * 100) / 100,
      z: Math.round(z * 100) / 100,
      sType: sType || '',
      ts: Date.now(),
    });
  }

  broadcastFire(weaponId, startVec = null, endVec = null, hit = false) {
    if (!this.roomCode || this.remotePlayers.size === 0) return;
    const me = this._myProfile();
    const pkt = {
      type: 'fire',
      msgId: `f_${me.id}_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
      fromId: me.id,
      w: weaponId || 'hands',
      hit: !!hit,
      ts: Date.now(),
    };
    if (startVec) {
      pkt.sx = Math.round(startVec.x * 100) / 100;
      pkt.sy = Math.round(startVec.y * 100) / 100;
      pkt.sz = Math.round(startVec.z * 100) / 100;
    }
    if (endVec) {
      pkt.ex = Math.round(endVec.x * 100) / 100;
      pkt.ey = Math.round(endVec.y * 100) / 100;
      pkt.ez = Math.round(endVec.z * 100) / 100;
    }
    this._broadcastRoomPacket(pkt, false);
  }

  broadcastZombieSnapshot() {
    if (!this.roomCode || !this.isHost || !this.G.started || !this.G.zombies || this.remotePlayers.size === 0) return;
    const me = this._myProfile();
    const zs = this.G.zombies.getNetSnapshot();
    this._broadcastRoomPacket({
      type: 'zsync',
      fromId: me.id,
      zs,
    }, true);
  }

  sendZombieHit(zid, dmg, head = false, kx = 0, kz = 0, zone = null) {
    if (!this.roomCode || this.isHost || !zid) return;
    const me = this._myProfile();
    this._broadcastRoomPacket({
      type: 'zhit',
      msgId: `zh_${me.id}_${zid}_${Date.now()}_${Math.random().toString(36).slice(2, 4)}`,
      fromId: me.id,
      zid: Number(zid),
      dmg: Math.round((Number(dmg) || 10) * 10) / 10,
      head: !!head,
      kx: Math.round((Number(kx) || 0) * 10) / 10,
      kz: Math.round((Number(kz) || 0) * 10) / 10,
      zone: zone || (head ? 'head' : 'torso'),
      ts: Date.now(),
    }, false);
  }

  broadcastZombieDeath(zid, killerId = '', head = false, vx = 0, vy = 1.6, vz = 0) {
    if (!this.roomCode || !this.isHost || !zid || this.remotePlayers.size === 0) return;
    const me = this._myProfile();
    this._broadcastRoomPacket({
      type: 'zdead',
      msgId: `zd_${zid}_${Date.now()}`,
      fromId: me.id,
      zid: Number(zid),
      kid: killerId || me.id,
      head: !!head,
      vx: Math.round((Number(vx) || 0) * 10) / 10,
      vy: Math.round((Number(vy) || 1.6) * 10) / 10,
      vz: Math.round((Number(vz) || 0) * 10) / 10,
      ts: Date.now(),
    }, false);
  }

  // Sync realistic gore/ragdoll/crawler/dismemberment/cow-impact/death-scene physics across ALL co-op friends!
  broadcastPhysEvent(kind, data = {}) {
    if (!this.roomCode || !kind || this.remotePlayers.size === 0) return;
    const me = this._myProfile();
    this._broadcastRoomPacket({
      type: 'phys',
      msgId: `ph_${me.id}_${kind}_${Date.now()}_${Math.random().toString(36).slice(2, 4)}`,
      fromId: me.id,
      kind,
      data,
      ts: Date.now(),
    }, true);
  }

  broadcastLootSpawn(drop) {
    if (!this.roomCode || !drop) return;
    const me = this._myProfile();
    this._broadcastRoomPacket({
      type: 'loot_spawn',
      msgId: `lsp_${me.id}_${Date.now()}_${Math.floor(Math.random() * 999)}`,
      roomCode: this.roomCode,
      fromId: me.id,
      name: me.name,
      drop: {
        id: drop.id,
        itemId: drop.itemId,
        count: drop.count,
        x: Math.round(drop.x * 100) / 100,
        y: Math.round(drop.y * 100) / 100,
        z: Math.round(drop.z * 100) / 100,
        vx: Math.round((drop.vx || 0) * 100) / 100,
        vy: Math.round((drop.vy || 0) * 100) / 100,
        vz: Math.round((drop.vz || 0) * 100) / 100,
        floorY: drop.floorY !== undefined ? Math.round(drop.floorY * 100) / 100 : undefined,
      },
    }, true);
  }

  broadcastWindowBreak(winId, dx = 0, dy = 0.2, dz = 1) {
    if (!this.roomCode) return;
    const me = this._myProfile();
    this._broadcastRoomPacket({
      type: 'win_break', msgId: `wb_${me.id}_${winId}_${Date.now()}`,
      roomCode: this.roomCode, fromId: me.id, winId,
      dx: Math.round(dx * 100) / 100, dy: Math.round(dy * 100) / 100, dz: Math.round(dz * 100) / 100,
    }, true);
  }
  broadcastFlareAirdrop(ox, oy, oz, dx, dy, dz, dropX, dropZ) {
    if (!this.roomCode) return;
    const me = this._myProfile();
    this._broadcastRoomPacket({
      type: 'flare_airdrop', msgId: `fl_${me.id}_${Date.now()}`,
      roomCode: this.roomCode, fromId: me.id,
      ox: Math.round(ox * 100) / 100, oy: Math.round(oy * 100) / 100, oz: Math.round(oz * 100) / 100,
      dx: Math.round(dx * 100) / 100, dy: Math.round(dy * 100) / 100, dz: Math.round(dz * 100) / 100,
      dropX: Math.round(dropX * 10) / 10, dropZ: Math.round(dropZ * 10) / 10,
    }, true);
  }
  broadcastAirdropOpen() {
    if (!this.roomCode) return;
    const me = this._myProfile();
    this._broadcastRoomPacket({
      type: 'airdrop_open', msgId: `ao_${me.id}_${Date.now()}`,
      roomCode: this.roomCode, fromId: me.id,
    }, true);
  }
  broadcastTraderBuy(dealId, day, remaining) {
    if (!this.roomCode) return;
    const me = this._myProfile();
    this._broadcastRoomPacket({
      type: 'trader_buy', msgId: `tb_${me.id}_${dealId}_${Date.now()}`,
      roomCode: this.roomCode, fromId: me.id, dealId, day, remaining,
    }, true);
  }
  broadcastDowned(isDown, downHp = 100) {
    if (!this.roomCode) return;
    const me = this._myProfile();
    this._broadcastRoomPacket({
      type: 'downed',
      msgId: `dn_${me.id}_${Date.now()}_${Math.floor(Math.random() * 999)}`,
      roomCode: this.roomCode,
      fromId: me.id,
      name: me.name,
      downed: !!isDown,
      downHp: Math.round(Number(downHp) || 0),
    }, true);
  }
  broadcastAnimalSnapshot() {
    if (!this.roomCode || !this.isHost || !this.G.started || !this.G.animals || this.remotePlayers.size === 0) return;
    this._broadcastRoomPacket({ type: 'asnap', fromId: this._myProfile().id, as: this.G.animals.getNetSnapshot() }, true);
  }
  sendAnimalHit(aid, dmg, head) {
    if (!this.roomCode || this.isHost) return;
    const me = this._myProfile();
    this._broadcastRoomPacket({ type: 'ahit', msgId: `ah_${me.id}_${aid}_${Date.now()}`, fromId: me.id, aid, dmg: Math.round((Number(dmg) || 10) * 10) / 10, head: !!head }, false);
  }
  sendAnimalShear(aid) {
    if (!this.roomCode) return;
    const me = this._myProfile();
    this._broadcastRoomPacket({ type: 'ashear', msgId: `as_${me.id}_${aid}_${Date.now()}`, fromId: me.id, aid }, false);
  }
  broadcastAnimalDeath(aid) {
    if (!this.roomCode || !this.isHost || this.remotePlayers.size === 0) return;
    const me = this._myProfile();
    this._broadcastRoomPacket({ type: 'adead', msgId: `ad_${aid}_${Date.now()}`, fromId: me.id, aid }, false);
  }
  broadcastSleep() {
    if (!this.roomCode) return;
    const me = this._myProfile();
    this._broadcastRoomPacket({ type: 'sleep', msgId: `sl_${me.id}_${Date.now()}`, roomCode: this.roomCode, fromId: me.id, name: me.name }, true);
  }
  broadcastReviveProgress(targetId, prog = 0, medId = 'bandage') {
    if (!this.roomCode || !targetId) return;
    const me = this._myProfile();
    this._broadcastRoomPacket({
      type: 'revive_prog',
      fromId: me.id,
      name: me.name,
      targetId,
      prog: Math.round(Number(prog) * 100) / 100,
      medId: medId || 'bandage',
    }, true);
  }
  broadcastRevive(targetId, medId = 'bandage', healHp = 45) {
    if (!this.roomCode || !targetId) return;
    const me = this._myProfile();
    const pkt = {
      type: 'revive',
      msgId: `rv_${me.id}_${Date.now()}_${Math.floor(Math.random() * 999)}`,
      roomCode: this.roomCode,
      fromId: me.id,
      name: me.name,
      targetId,
      medId: medId || 'bandage',
      healHp: Number(healHp) || 45,
    };
    this._broadcastRoomPacket(pkt, false);
    this._sendInboxPacket(targetId, pkt);
  }
  broadcastLootTake(dropId, itemId, count) {
    if (!this.roomCode || !dropId) return;
    const me = this._myProfile();
    this._broadcastRoomPacket({
      type: 'loot_take',
      msgId: `ltk_${me.id}_${Date.now()}_${Math.floor(Math.random() * 999)}`,
      roomCode: this.roomCode,
      fromId: me.id,
      name: me.name,
      dropId,
      itemId,
      count,
    }, true);
  }

  broadcastChestOpen(crateId, drops = []) {
    if (!this.roomCode) return;
    const me = this._myProfile();
    const list = (drops || []).slice(0, 10).map(d => ({
      id: d.id,
      itemId: d.itemId,
      count: d.count,
      x: Math.round(d.x * 100) / 100,
      y: Math.round(d.y * 100) / 100,
      z: Math.round(d.z * 100) / 100,
      vx: Math.round((d.vx || 0) * 100) / 100,
      vy: Math.round((d.vy || 0) * 100) / 100,
      vz: Math.round((d.vz || 0) * 100) / 100,
      floorY: d.floorY !== undefined ? Math.round(d.floorY * 100) / 100 : undefined,
    }));
    this._broadcastRoomPacket({
      type: 'chest_open',
      msgId: `cop_${me.id}_${Date.now()}_${Math.floor(Math.random() * 999)}`,
      roomCode: this.roomCode,
      fromId: me.id,
      name: me.name,
      crateId,
      drops: list,
    }, true);
  }

  broadcastWorldSync() {
    if (!this.roomCode || !this.isHost || !this.G.started) return;
    const me = this._myProfile();
    const pkt = {
      type: 'world_sync',
      msgId: `wsy_${me.id}_${Date.now()}`,
      fromId: me.id,
      structs: (this.G.structures && typeof this.G.structures.toJSON === 'function') ? this.G.structures.toJSON().slice(0, 80) : [],
      vehs: (this.G.vehicles && typeof this.G.vehicles.getNetSnapshot === 'function') ? this.G.vehicles.getNetSnapshot() : [],
      drops: (this.G.props && Array.isArray(this.G.props.drops)) ? this.G.props.drops.slice(-60).map(d => ({
        id: d.id, itemId: d.itemId, count: d.count,
        x: Math.round(d.x * 100) / 100, y: Math.round(d.y * 100) / 100, z: Math.round(d.z * 100) / 100,
        floorY: d.floorY !== undefined ? Math.round(d.floorY * 100) / 100 : undefined,
      })) : [],
      zs: (this.G.zombies && typeof this.G.zombies.getNetSnapshot === 'function') ? this.G.zombies.getNetSnapshot() : [],
      day: this.G.sky ? this.G.sky.day : 1,
      time: this.G.sky ? Number(this.G.sky.time.toFixed(3)) : 0.3,
      brokenWindows: (this.G.events && this.G.events.brokenIds) ? [...this.G.events.brokenIds] : [],
      traderDay: this.G.events ? this.G.events.traderDay : 1,
      traderDiscount: this.G.events ? this.G.events.traderDiscount : 0,
      traderStock: this.G.events ? this.G.events.traderStock : {},
      ts: Date.now(),
    };
    this._broadcastRoomPacket(pkt, false);
  }

  // ---------- Transport Internals (single dedicated relay — see RelayClient above) ----------

  _broadcastRoomPacket(pkt) {
    if (!this.roomCode) return;
    const lanIps = [];
    let allLan = false;
    if (this.remotePlayers.size > 0) {
      allLan = true;
      for (const rp of this.remotePlayers.values()) {
        const ip = this._lanIpForId(rp.id);
        if (ip) lanIps.push(ip); else allLan = false;
      }
    }
    if (lanIps.length) this._lanBroadcast(lanIps, pkt);
    // Skip the relay only once every current teammate is confirmed reachable directly over LAN — this is
    // what lets a fully offline (no-internet) LAN room keep working instead of uselessly queuing packets.
    if (!allLan) this._relay.sendRoom(pkt);
  }

  async _sendInboxPacket(targetId, pkt) {
    if (!targetId) return false;
    const ip = this._lanIpForId(targetId);
    if (ip && this._sendLan(ip, pkt)) return true;
    this._relay.sendTo(targetId, pkt);
    return true;
  }

  _isOnlineSignalReady() {
    return this._relay.isOnline;
  }

  // With a persistent relay connection there's no HTTP inbox to poll — this just nudges a reconnect
  // if we're currently offline, kept so ui.js's manual "refresh" actions keep working untouched.
  pollInboxNow() {
    if (!this._relay.connected) this._relay.connect();
    this._notifyUI();
  }

  // Called after linking/switching/signing-out of an account so online invites immediately bind to the new Player ID!
  refreshIdentity() {
    const me = this._myProfile();
    this._relay.configure({ id: me.id, name: me.name, avatar: me.avatar, outfit: me.outfit, level: me.level });
    if (!this._relay.connected) this._relay.connect();
    this._notifyUI();
  }

  // ---------- Incoming Packets ----------

  _handlePacket(pkt, via = 'online') {
    if (!pkt || !pkt.type) return;
    const me = this._myProfile();
    const senderId = pkt.fromId || pkt.senderId || '';
    if (senderId && senderId === me.id) return;

    if (pkt.msgId) {
      if (this._seenMsgIds.has(pkt.msgId)) return;
      this._seenMsgIds.add(pkt.msgId);
      if (this._seenMsgIds.size > 400) {
        const first = this._seenMsgIds.values().next().value;
        this._seenMsgIds.delete(first);
      }
    }

    switch (pkt.type) {
      case 'friend_req': {
        if (!senderId) return;
        const already = this.friends.some(f => f.id === senderId);
        if (already) return;
        if (!this.friendRequests.some(r => r.id === senderId)) {
          this.friendRequests.unshift({
            id: senderId, name: pkt.fromName || 'لاعب', avatar: pkt.fromAvatar || '🪖',
            outfit: pkt.fromOutfit || 'ranger', level: pkt.fromLevel || 1, ts: Date.now(),
          });
          if (this.G.ui) this.G.ui.toast(`👥 طلب صداقة جديد من «${pkt.fromName || senderId}»! افتح قائمة الأصدقاء`);
          this._notifyUI();
        }
        break;
      }
      case 'friend_acc': {
        if (!senderId) return;
        this._upsertFriend({ id: senderId, name: pkt.fromName, avatar: pkt.fromAvatar, outfit: pkt.fromOutfit, level: pkt.fromLevel });
        if (this.G.ui) this.G.ui.toast(`🤝 قبل «${pkt.fromName}» طلب الصداقة!`);
        break;
      }
      case 'invite': {
        this._presentIncomingInvite({ ...pkt, transport: pkt.transport || (via === 'lan' ? 'lan' : 'online') });
        if (senderId) {
          this._sendInboxPacket(senderId, {
            type: 'invite_ack',
            msgId: `iack_${me.id}_${pkt.msgId || Date.now()}`,
            fromId: me.id,
            name: me.name,
            roomCode: pkt.roomCode || '',
            ts: Date.now(),
          });
        }
        break;
      }
      case 'invite_ack': {
        if (this.G.ui && this.G.ui.toast) {
          this.G.ui.toast(`✅ وصلت دعوتك إلى «${pkt.name || senderId}»!`);
        }
        break;
      }
      case 'join': {
        if (!this.roomCode || (pkt.roomCode && pkt.roomCode !== this.roomCode)) return;
        const joiner = this._ensureRemotePlayer(senderId, { name: pkt.name, avatar: pkt.avatar, outfit: pkt.outfit, transport: via });
        if (joiner && !joiner.hasPos && this.G.started && this.G.player) {
          joiner.pos.set(this.G.player.pos.x + 2.2, this.G.player.pos.y, this.G.player.pos.z + 2.2);
          joiner.targetPos.copy(joiner.pos);
          joiner.hasPos = true;
          if (joiner.rig) joiner.rig.root.position.copy(joiner.pos);
        }
        this._syncVoiceTargets();
        this._addSystemChat(`🟢 انضم «${pkt.name}» إلى التجربة!`);
        if (this.G.ui) this.G.ui.toast(`🟢 انضم «${pkt.name}» إلى عالمك!`);
        const inW = !!(this.G && this.G.started && this.G.activeWorld);
        const roster = [];
        for (const r of this.remotePlayers.values()) {
          if (r.id !== senderId) roster.push({ id: r.id, name: r.name, avatar: r.avatar, outfit: r.outfit });
        }
        const ack = {
          type: 'join_ack',
          msgId: `ja_${me.id}_${Date.now()}`,
          fromId: me.id,
          name: me.name,
          avatar: me.avatar,
          outfit: me.outfit,
          weapon: (this.G.weapons && this.G.weapons.current) || 'hands',
          isHost: this.isHost,
          roomCode: this.roomCode,
          inWorld: inW,
          worldName: inW ? (this.G.activeWorld.name || `عالم ${me.name}`) : '',
          worldSeed: inW ? (this.G.seed || 123456) : 0,
          worldDay: (inW && this.G.sky) ? this.G.sky.day : 1,
          worldTime: (inW && this.G.sky) ? this.G.sky.time : 0.3,
          pos: (inW && this.G.player)
            ? { x: Math.round(this.G.player.pos.x * 100) / 100, y: Math.round(this.G.player.pos.y * 100) / 100, z: Math.round(this.G.player.pos.z * 100) / 100 }
            : null,
          members: roster.slice(0, 5),
          ts: Date.now(),
        };
        this._broadcastRoomPacket(ack, false);
        this._sendInboxPacket(senderId, ack);
        this._syncLobbySquad();
        this._sendMyStateNow(true);
        if (this.isHost && this.G.started) {
          this.notifySquadWorldStart();
          this.broadcastWorldSync();
        }
        this._notifyUI();
        break;
      }
      case 'join_ack': {
        if (this.roomCode && pkt.roomCode && pkt.roomCode !== this.roomCode) break;
        this._joinedAcked = true;
        const rp = this._ensureRemotePlayer(senderId, { name: pkt.name, avatar: pkt.avatar, outfit: pkt.outfit, transport: via, isHost: !!pkt.isHost });
        if (rp && pkt.pos && Number.isFinite(pkt.pos.x) && Number.isFinite(pkt.pos.z)) {
          rp.pos.set(pkt.pos.x, pkt.pos.y || 0, pkt.pos.z);
          rp.targetPos.copy(rp.pos);
          rp.hasPos = true;
          if (rp.rig) rp.rig.root.position.copy(rp.pos);
        }
        if (rp && pkt.weapon) rp.weapon = pkt.weapon;
        if (Array.isArray(pkt.members)) {
          for (const m of pkt.members) {
            if (m && m.id && m.id !== me.id) {
              this._ensureRemotePlayer(m.id, { name: m.name, avatar: m.avatar, outfit: m.outfit, transport: via });
            }
          }
        }
        this._syncLobbySquad();
        this._syncVoiceTargets();
        this._notifyUI();
        if (!this.isHost && pkt.isHost && pkt.inWorld && pkt.worldSeed && this.G && !this.G.started && !this._joiningWorld && typeof this.G.joinCoopWorld === 'function') {
          this._joiningWorld = true;
          Promise.resolve(this.G.joinCoopWorld({
            fromId: senderId, fromName: pkt.name, fromAvatar: pkt.avatar, fromOutfit: pkt.outfit,
            roomCode: this.roomCode, inWorld: true, worldName: pkt.worldName, worldSeed: pkt.worldSeed,
            worldDay: pkt.worldDay, worldTime: pkt.worldTime, hostPos: pkt.pos,
          })).finally(() => { this._joiningWorld = false; });
        }
        break;
      }
      case 'lobby_ping': {
        if (!this.roomCode || (pkt.roomCode && pkt.roomCode !== this.roomCode)) break;
        this._joinedAcked = true;
        const rp = this._ensureRemotePlayer(senderId, { name: pkt.name, avatar: pkt.avatar, outfit: pkt.outfit, transport: via, isHost: !!pkt.isHost });
        if (rp) rp.inWorld = !!pkt.inWorld;
        // Host already inside a world -> immediately pull any Lobby teammate straight into the world!
        if (this.isHost && this.G && this.G.started && this.G.activeWorld && !pkt.inWorld) {
          this.notifySquadWorldStart(senderId);
        }
        // Guest receiving Host's ping indicating Host is already in a world -> auto-enter!
        if (!this.isHost && pkt.isHost && pkt.inWorld && pkt.worldSeed && this.G && !this.G.started && !this._joiningWorld && typeof this.G.joinCoopWorld === 'function') {
          this._joiningWorld = true;
          Promise.resolve(this.G.joinCoopWorld({
            fromId: senderId, fromName: pkt.name, fromAvatar: pkt.avatar, fromOutfit: pkt.outfit,
            roomCode: this.roomCode, inWorld: true, worldName: pkt.worldName, worldSeed: pkt.worldSeed,
            worldDay: pkt.worldDay, worldTime: pkt.worldTime, hostPos: pkt.pos || null,
          })).finally(() => { this._joiningWorld = false; });
        }
        break;
      }
      case 'world_req': {
        if (!this.roomCode || (pkt.roomCode && pkt.roomCode !== this.roomCode)) break;
        const rp = this._ensureRemotePlayer(senderId, { name: pkt.name, avatar: pkt.avatar, outfit: pkt.outfit, transport: via });
        if (rp) rp.inWorld = false;
        if (this.isHost && this.G && this.G.started && this.G.activeWorld) {
          this.notifySquadWorldStart(senderId);
          this.broadcastWorldSync();
        }
        break;
      }
      case 'world_ready': {
        const rp = this.remotePlayers.get(senderId);
        if (rp) rp.inWorld = true;
        if (this.isHost && this.G.started) {
          this._sendMyStateNow(true);
          this.broadcastWorldSync();
        }
        break;
      }
      case 'world_sync': {
        if (!this.isHost) {
          if (this.G.started) this._applyWorldSyncPacket(pkt);
          else this._pendingWorldSync = pkt;
        }
        break;
      }
      case 'outfit': {
        const rp = this.remotePlayers.get(senderId);
        if (rp && pkt.o && rp.outfit !== pkt.o) {
          rp.outfit = pkt.o;
          if (rp.rig && typeof rp.rig.applyOutfit === 'function') {
            rp.rig.applyOutfit(pkt.o);
            rp.rig.outfitId = pkt.o;
          }
          if (this.G.coop) {
            const m = this.G.coop.members.find(x => x.id === senderId);
            if (m) m.outfit = pkt.o;
          }
          this._syncLobbySquad();
        }
        break;
      }
      case 'world_start': {
        if (!this.roomCode || (pkt.roomCode && pkt.roomCode !== this.roomCode) || this.isHost) return;
        this._hostWorldInfo = { ...pkt };
        if (this._joiningWorld) return;
        if (this.G && this.G.started && this.G.seed === Number(pkt.worldSeed)) return;
        if (this.G && typeof this.G.joinCoopWorld === 'function') {
          this._joiningWorld = true;
          Promise.resolve(this.G.joinCoopWorld({ ...pkt }))
            .finally(() => { this._joiningWorld = false; });
        }
        break;
      }
      case 'leave': {
        if (this.G.vehicles && typeof this.G.vehicles.clearRemoteDriver === 'function') {
          this.G.vehicles.clearRemoteDriver(senderId);
        }
        this._removeRemotePlayer(senderId);
        this._syncVoiceTargets();
        this._addSystemChat(`🚪 غادر «${pkt.name || senderId}» الغرفة`);
        this._notifyUI();
        break;
      }
      case 'state': {
        const prevRp = this.remotePlayers.get(senderId);
        const prevOutfit = prevRp ? prevRp.outfit : '';
        const prevVehIdx = prevRp ? prevRp.vehIdx : -1;
        const prevVehSeat = prevRp ? prevRp.vehSeat : 0;
        const rp = this._ensureRemotePlayer(senderId, { name: pkt.n, avatar: pkt.av, outfit: pkt.o, transport: via, isHost: !!pkt.ih });
        if (!rp) return;
        this._joinedAcked = true;
        rp.lastSeen = Date.now();
        rp.inWorld = true;
        if (pkt.o && rp.rig && typeof rp.rig.applyOutfit === 'function' && rp.rig.outfitId !== pkt.o) {
          rp.rig.applyOutfit(pkt.o);
          rp.rig.outfitId = pkt.o;
        }
        if (pkt.o && prevOutfit && prevOutfit !== pkt.o) {
          this._syncLobbySquad();
        }
        rp.targetPos.set(Number(pkt.x) || 0, Number(pkt.y) || 0, Number(pkt.z) || 0);
        if (!rp.hasPos) {
          rp.pos.copy(rp.targetPos);
          rp.hasPos = true;
          if (rp.rig) rp.rig.root.position.copy(rp.pos);
        }
        rp.targetYaw = Number(pkt.ry) || 0;
        rp.pitch = Number(pkt.pt) || 0;
        rp.hp = Number(pkt.hp ?? 100);
        if (pkt.dn !== undefined) rp.downed = !!pkt.dn;
        if (pkt.dhp !== undefined) rp.downHp = Number(pkt.dhp);
        rp.kills = Number(pkt.k || 0);
        rp.stance = pkt.st || 'stand';
        rp.swimming = !!pkt.sw;
        rp.stumbling = !!pkt.stm;
        rp.rolling = !!pkt.rl;
        rp.deathStage = Number(pkt.ds) || 0;
        if (rp.deathStage === 0) {
          rp.deathZombieFinisher = false;
          rp.finisherFlags = 0;
          rp.deathAnimT = 0;
        } else {
          rp.downed = false;
          if (pkt.zf !== undefined) rp.deathZombieFinisher = !!pkt.zf;
          if (pkt.ff !== undefined) rp.finisherFlags = (rp.finisherFlags || 0) | (Number(pkt.ff) || 0);
        }
        rp.weapon = pkt.w || 'hands';
        if (pkt.it !== undefined) rp.inspectT = Number(pkt.it) || 0;
        if (pkt.is !== undefined) rp.inspectStyle = Number(pkt.is) || 0;
        if (pkt.sc !== undefined) rp.scoped = !!pkt.sc;
        rp.vehIdx = pkt.vi !== undefined ? Number(pkt.vi) : -1;
        rp.vehSeat = Number(pkt.vs) || 0;
        const prevLean = !!rp.vehLean;
        rp.vehLean = !!pkt.vl;
        if (prevLean !== rp.vehLean && this.G.vehicles && this.G.vehicles.syncSideWindows) {
          this.G.vehicles.syncSideWindows();
        }

        // Fail-safe automatic entry: if Guest is still in Lobby and receives Host's live in-world state packet, enter Host's world immediately!
        if (!this.isHost && !this.G.started && !this._joiningWorld && (senderId === this.hostId || pkt.ih) && typeof this.G.joinCoopWorld === 'function') {
          if (pkt.ws) {
            const autoInv = {
              fromId: senderId,
              fromName: pkt.n || rp.name || 'صديق',
              fromAvatar: pkt.av || rp.avatar || '🪖',
              fromOutfit: pkt.o || rp.outfit || 'ranger',
              roomCode: this.roomCode,
              inWorld: true,
              worldName: pkt.wn || `عالم ${pkt.n || rp.name || 'صديق'}`,
              worldSeed: Number(pkt.ws),
              worldDay: Number(pkt.day) || 1,
              worldTime: Number.isFinite(pkt.tm) ? Number(pkt.tm) : 0.3,
              hostPos: { x: Number(pkt.x) || 0, y: Number(pkt.y) || 0, z: Number(pkt.z) || 0 },
            };
            this._hostWorldInfo = autoInv;
            this._joiningWorld = true;
            Promise.resolve(this.G.joinCoopWorld(autoInv)).finally(() => { this._joiningWorld = false; });
          } else {
            this.requestHostWorld();
          }
        }

        if (this.G.started && this.G.vehicles) {
          if (rp.vehIdx >= 0 && rp.vehSeat === 0 && pkt.vx !== undefined) {
            if (typeof this.G.vehicles.applyRemoteVehicleState === 'function') {
              this.G.vehicles.applyRemoteVehicleState(rp.vehIdx, senderId, pkt);
            }
          } else if (prevVehIdx >= 0 && prevVehSeat === 0) {
            if (typeof this.G.vehicles.clearRemoteDriver === 'function') {
              this.G.vehicles.clearRemoteDriver(senderId);
            }
          }
        }

        if (this.G.coop) {
          const m = this.G.coop.members.find(x => x.id === senderId);
          if (m && m.kills !== rp.kills) {
            m.kills = rp.kills;
            if (this.G.ui && this.G.ui.renderSquadKillBar) this.G.ui.renderSquadKillBar();
          }
        }
        if (!this.isHost && senderId === this.hostId && this.G.sky) {
          if (pkt.day) this.G.sky.day = Number(pkt.day) || this.G.sky.day;
          if (pkt.tm && Number.isFinite(pkt.tm) && Math.abs(this.G.sky.time - pkt.tm) > 0.04) {
            this.G.sky.time = Number(pkt.tm);
          }
        }
        break;
      }
      case 'fire': {
        if (!this.G.started) break;
        const rp = this.remotePlayers.get(senderId);
        if (rp) {
          rp.fireAnimT = 0.24;
          if (pkt.w) rp.weapon = pkt.w;
        }
        const ox = Number.isFinite(pkt.sx) ? pkt.sx : (rp ? rp.pos.x : 0);
        const oy = Number.isFinite(pkt.sy) ? pkt.sy : (rp ? rp.pos.y + 1.4 : 0);
        const oz = Number.isFinite(pkt.sz) ? pkt.sz : (rp ? rp.pos.z : 0);
        const dist = this.G.player
          ? Math.hypot(ox - this.G.player.pos.x, oz - this.G.player.pos.z)
          : 15;
        const isGunOrBow = ['pistol', 'shotgun', 'rifle', 'm4', 'm60', 'sniper', 'bow'].includes(pkt.w);
        if (this.G.audio) {
          if (isGunOrBow && typeof this.G.audio.shot3D === 'function') {
            this.G.audio.shot3D(pkt.w, dist, ox, oy, oz);
          } else if (!isGunOrBow && typeof this.G.audio.swing3D === 'function') {
            this.G.audio.swing3D(dist, ox, oy, oz);
          }
        }
        if (this.G.particles && Number.isFinite(pkt.sx) && Number.isFinite(pkt.ex)) {
          const sVec = new THREE.Vector3(ox, oy, oz);
          const eVec = new THREE.Vector3(pkt.ex, pkt.ey || oy, pkt.ez);
          this.G.particles.tracer(sVec, eVec);
          if (pkt.w !== 'bow') {
            this.G.particles.burst(ox, oy, oz, 0xffd266, 4, 2.2, 1.5, 0.14, 0.14);
          }
        }
        if (this.isHost && this.G.zombies && isGunOrBow && typeof this.G.zombies.alertNoise === 'function') {
          this.G.zombies.alertNoise(ox, oz, pkt.w === 'sniper' ? 90 : pkt.w === 'bow' ? 12 : 60);
        }
        break;
      }
      case 'zsync': {
        if (!this.isHost && this.G.started && this.G.zombies && Array.isArray(pkt.zs)) {
          this.G.zombies.applyNetSnapshot(pkt.zs);
        }
        break;
      }
      case 'zhit': {
        if (this.isHost && this.G.started && this.G.zombies && pkt.zid) {
          this.G.zombies.applyRemoteHit(pkt.zid, pkt.dmg, pkt.head, pkt.kx, pkt.kz, senderId, pkt.zone);
        }
        break;
      }
      case 'zdead': {
        if (!this.isHost && this.G.started && this.G.zombies && pkt.zid) {
          this.G.zombies.applyRemoteDeath(pkt.zid, pkt.kid, pkt.head, pkt.vx, pkt.vy, pkt.vz);
        }
        break;
      }
      case 'phys': {
        if (!this.G.started || !pkt.kind) break;
        const d = pkt.data || {};
        if (pkt.kind.startsWith('z_') && this.G.zombies && this.G.zombies.applyPhysEvent) {
          this.G.zombies.applyPhysEvent(pkt.kind, d);
        } else if (pkt.kind === 'a_impact' && this.G.animals && this.G.animals.applyRemoteImpact) {
          this.G.animals.applyRemoteImpact(d.aid, d.dmg, d.vx, d.vy, d.vz);
        } else if (pkt.kind === 'p_death' || pkt.kind === 'p_sever' || pkt.kind === 'p_finisher') {
          const rp = this.remotePlayers.get(senderId);
          if (rp) {
            const hasXYZ = Number.isFinite(d.x) && Number.isFinite(d.y) && Number.isFinite(d.z);
            const px = Number.isFinite(d.x) ? Number(d.x) : rp.pos.x;
            const py = Number.isFinite(d.y) ? Number(d.y) : rp.pos.y;
            const pz = Number.isFinite(d.z) ? Number(d.z) : rp.pos.z;
            if (hasXYZ) {
              rp.targetPos.set(px, py, pz);
              if (!rp.hasPos || Math.hypot(rp.pos.x - px, rp.pos.z - pz) < 6.0) {
                rp.pos.set(px, py, pz);
                rp.hasPos = true;
              }
            }
            if (Number.isFinite(d.yaw)) {
              rp.targetYaw = Number(d.yaw);
              rp.yaw = Number(d.yaw);
            }
            if (pkt.kind === 'p_death') {
              rp.deathStage = Math.max(rp.deathStage || 0, 1);
              rp.deathZombieFinisher = !!d.zf;
              rp.finisherFlags = 0;
              rp.deathAnimT = 0;
              rp.downed = false;
              if (this.G.particles) {
                if (this.G.particles.bloodSpray) this.G.particles.bloodSpray(px, py + 0.85, pz, 0, 1.4, 0, 20, 5.0, true);
                if (this.G.particles.bloodPool) this.G.particles.bloodPool(px, py, pz, 1.25, true);
              }
              if (this.G.audio && this.G.audio.boneCrunch) this.G.audio.boneCrunch(0.85, px, py + 0.4, pz, 1.25);
            } else if (pkt.kind === 'p_finisher') {
              const bit = Number(d.bit) || 0;
              rp.deathZombieFinisher = true;
              rp.downed = false;
              rp.finisherFlags = (rp.finisherFlags || 0) | bit | (Number(d.flags) || 0);
              rp.deathStage = Math.max(rp.deathStage || 1, bit === 1 ? 2 : 3);
              rp.finisherCols = {
                jacket: Number(d.jacket) || 0x3b4d3b,
                skin: Number(d.skin) || 0xd8a67f,
                pants: Number(d.pants) || 0x2c332d,
                vest: Number(d.vest) || 0x2b342b,
              };
              if (this.G.particles) {
                if (bit === 4) {
                  if (this.G.particles.bloodSpray) this.G.particles.bloodSpray(px, py + 0.36, pz + 0.3, 0, 3.4, 0.3, 28, 6.6, true);
                  if (this.G.particles.bloodPool) this.G.particles.bloodPool(px, py, pz, 1.95, true);
                } else {
                  const side = bit === 1 ? 1 : -1;
                  if (this.G.particles.bloodSpray) this.G.particles.bloodSpray(px + side * 0.25, py + 0.30, pz, side * 1.6, 2.1, 0.2, 22, 5.6, true);
                  if (this.G.particles.spawnLimb) {
                    const col = bit === 2 ? rp.finisherCols.pants : rp.finisherCols.jacket;
                    this.G.particles.spawnLimb(px + side * 0.24, py + 0.36, pz, side * 2.2, 3.6, side * 1.1, col, bit === 2 ? [0.15, 0.32, 0.22] : [0.13, 0.34, 0.13]);
                  }
                  if (this.G.particles.bloodPool) this.G.particles.bloodPool(px, py, pz, bit === 8 ? 2.2 : 1.7, true);
                }
              }
              if (this.G.audio) {
                if ((bit === 1 || bit === 2 || bit === 4) && this.G.audio.boneCrunch) this.G.audio.boneCrunch(0.95, px, py + 0.4, pz, 1.5);
                if ((bit === 1 || bit === 4 || bit === 8) && this.G.audio.fleshTear) this.G.audio.fleshTear(0.95, px, py + 0.4, pz);
                if ((bit === 2 || bit === 8) && this.G.audio.fleshBlood) this.G.audio.fleshBlood(0.88, px, py + 0.4, pz, 1.4);
              }
            } else {
              const stg = Number(d.stage) || 1;
              const bitForStg = stg === 1 ? 1 : 8;
              rp.deathStage = Math.max(rp.deathStage || 1, 1 + stg);
              if (!(rp.finisherFlags & bitForStg)) {
                const col = Number(d.col) || 0x3b4d3b;
                const side = stg === 1 ? 1 : -1;
                if (this.G.particles) {
                  if (this.G.particles.bloodSpray) this.G.particles.bloodSpray(px + side * 0.28, py + 0.28, pz, side * 1.6, 2.0, 0.3, 20, 5.6, true);
                  if (this.G.particles.spawnLimb) this.G.particles.spawnLimb(px + side * 0.28, py + 0.34, pz, side * 2.5, 4.2, side * 1.2, col, [0.14, 0.50, 0.14]);
                  if (this.G.particles.bloodPool) this.G.particles.bloodPool(px, py, pz, stg === 1 ? 1.55 : 1.95, true);
                }
                if (this.G.audio && this.G.audio.fleshTear) this.G.audio.fleshTear(0.85, px, py + 0.4, pz);
              }
            }
          }
        } else if (pkt.kind === 'blood_pool') {
          if (this.G.particles && typeof this.G.particles.bloodPool === 'function') {
            this.G.particles.bloodPool(Number(d.x) || 0, Number(d.y) || 0, Number(d.z) || 0, Number(d.r) || 0.72, !!d.d, true);
          }
        } else if (pkt.kind === 'p_roll' || pkt.kind === 'p_roll_hit') {
          const rp = this.remotePlayers.get(senderId);
          if (rp) {
            const px = Number.isFinite(d.x) ? Number(d.x) : rp.pos.x;
            const py = Number.isFinite(d.y) ? Number(d.y) : rp.pos.y;
            const pz = Number.isFinite(d.z) ? Number(d.z) : rp.pos.z;
            if (pkt.kind === 'p_roll') {
              rp.rolling = !!d.on;
              if (rp.rolling && this.G.particles && this.G.particles.dust) {
                this.G.particles.dust(px, py + 0.15, pz);
              }
            } else {
              if (this.G.audio && this.G.audio.boneCrunch) {
                this.G.audio.boneCrunch(0.88, px, py + 0.45, pz, 1.25);
              }
              if (this.G.particles) {
                if (this.G.particles.dust) this.G.particles.dust(px, py + 0.2, pz);
                if (this.G.particles.bloodSpray) this.G.particles.bloodSpray(px, py + 0.5, pz, 0, 1.2, 0, 12, 4.2, true);
              }
            }
          }
        }
        break;
      }
      case 'chat': {
        this._appendChat({
          msgId: pkt.msgId,
          senderId,
          name: pkt.name || 'صديق',
          avatar: pkt.avatar || '🪖',
          text: String(pkt.text || '').slice(0, 140),
          ts: pkt.ts || Date.now(),
        });
        if (this.G.audio && this.G.audio.pickup) this.G.audio.pickup();
        break;
      }
      case 'voice': {
        if (pkt.d && this.speakerEnabled) {
          const br = typeof window !== 'undefined' && window.AndroidBridge;
          if (br && typeof br.voicePlayChunk === 'function') {
            try { br.voicePlayChunk(senderId, pkt.d); } catch {}
          }
          this._markSpeaking(senderId);
        }
        break;
      }
      case 'struct': {
        if (this.G.started && this.G.structures && typeof this.G.structures.spawnRemotePiece === 'function') {
          this.G.structures.spawnRemotePiece(pkt.sType, pkt.x, pkt.y, pkt.z, pkt.yaw, pkt.mat, false, pkt.uid);
        }
        break;
      }
      case 'struct_mv': {
        if (this.G.started && this.G.structures && typeof this.G.structures.moveRemotePiece === 'function') {
          this.G.structures.moveRemotePiece(pkt.uid, pkt.ox, pkt.oy, pkt.oz, pkt.x, pkt.y, pkt.z, pkt.yaw, pkt.sType, pkt.mat);
        }
        break;
      }
      case 'struct_rm': {
        if (this.G.started && this.G.structures && typeof this.G.structures.removeRemotePiece === 'function') {
          this.G.structures.removeRemotePiece(pkt.uid, pkt.x, pkt.y, pkt.z, pkt.sType);
        }
        break;
      }
      case 'ping': {
        this._broadcastRoomPacket({ type: 'pong', fromId: me.id, t: pkt.t, ts: Date.now() }, true);
        break;
      }
      case 'pong': {
        if (pkt.t) {
          const rtt = Math.max(1, Math.min(999, Math.round(Date.now() - Number(pkt.t))));
          this.pingMs = this.pingMs ? Math.round(this.pingMs * 0.6 + rtt * 0.4) : rtt;
        }
        break;
      }
      case 'loot_spawn': {
        const d = pkt.drop;
        if (d && d.id && d.itemId && this.G.props && this.G.props.spawnDrop) {
          this.G.props.spawnDrop(d.itemId, d.count || 1, Number(d.x) || 0, Number(d.y) || 0, Number(d.z) || 0, {
            id: d.id,
            vx: Number(d.vx) || 0,
            vy: Number(d.vy) || 3.4,
            vz: Number(d.vz) || 0,
            floorY: d.floorY !== undefined ? Number(d.floorY) : undefined,
          });
        }
        break;
      }
      case 'win_break': {
        if (this.G.events && this.G.events.shatterWindow && pkt.winId !== undefined) {
          const hDir = (pkt.dx !== undefined) ? new THREE.Vector3(Number(pkt.dx) || 0, Number(pkt.dy) || 0.2, Number(pkt.dz) || 1) : null;
          this.G.events.shatterWindow(Number(pkt.winId), false, hDir);
        }
        break;
      }
      case 'flare_airdrop': {
        if (this.G.events && this.G.events.launchFlare) {
          const orig = new THREE.Vector3(Number(pkt.ox) || 0, Number(pkt.oy) || 2, Number(pkt.oz) || 0);
          const dir = new THREE.Vector3(Number(pkt.dx) || 0, Number(pkt.dy) || 0.8, Number(pkt.dz) || 0);
          if (this.G.audio && this.G.audio.flareLaunch) this.G.audio.flareLaunch();
          this.G.events.launchFlare(orig, dir, false, Number(pkt.dropX), Number(pkt.dropZ));
        }
        break;
      }
      case 'airdrop_open': {
        if (this.G.events && this.G.events.openAirdrop) {
          this.G.events.openAirdrop(false);
        }
        break;
      }
      case 'trader_buy': {
        if (this.G.events && pkt.dealId) {
          if (pkt.day && Number(pkt.day) !== this.G.events.traderDay && this.G.events.applyTraderSync) {
            this.G.events.applyTraderSync(Number(pkt.day), null, null);
          }
          this.G.events.traderStock[pkt.dealId] = Math.max(0, Number(pkt.remaining) || 0);
          const modal = document.getElementById('trader-modal');
          if (modal && !modal.classList.contains('hidden') && this.G.ui && this.G.ui.renderTraderShop) {
            this.G.ui.renderTraderShop();
          }
        }
        break;
      }
      case 'downed': {
        const rp = this.remotePlayers.get(senderId);
        if (rp) {
          rp.downed = !!pkt.downed;
          rp.downHp = pkt.downHp !== undefined ? Number(pkt.downHp) : (pkt.downed ? 100 : 100);
          if (rp.downed) rp.stance = 'prone';
        }
        if (pkt.downed && this.G.ui && pkt.name) {
          const lang = (this.G.settings && this.G.settings.lang) || 'ar';
          const lbl = tr('peer_downed_toast', lang) || '➕ صديقك سقط مصاباً! اذهب لمعالجته بالدواء:';
          this.G.ui.toast(`${lbl} ${pkt.name}`);
        }
        break;
      }
      case 'asnap': {
        if (!this.isHost && this.G.started && this.G.animals && Array.isArray(pkt.as)) this.G.animals.applyNetSnapshot(pkt.as);
        break;
      }
      case 'ahit': {
        if (this.isHost && this.G.started && this.G.animals) this.G.animals.applyRemoteHit(Number(pkt.aid), pkt.dmg, pkt.head);
        break;
      }
      case 'ashear': {
        if (this.G.started && this.G.animals) this.G.animals.applyRemoteShear(Number(pkt.aid));
        break;
      }
      case 'adead': {
        if (!this.isHost && this.G.started && this.G.animals) this.G.animals.applyRemoteDeath(Number(pkt.aid));
        break;
      }
      case 'sleep': {
        const sky = this.G.sky;
        if (sky && this.G.player) {
          if (!this.isCoopGuest() && sky.isNight && !sky.bloodMoon) sky.skipToMorning();
          if (this.G.ui) this.G.ui.toast(`🛏️ ${pkt.name || 'صديقك'} نام وتخطّى الليل`);
        }
        break;
      }
      case 'revive_prog': {
        if (pkt.targetId === me.id && this.G.player && this.G.player.downed) {
          const prog = Number(pkt.prog);
          if (prog < 0) {
            this.G.player.beingRevivedProg = 0;
            this.G.player.beingRevivedBy = '';
            this.G.player.beingRevivedT = 0;
          } else {
            this.G.player.beingRevivedProg = clamp(prog, 0, 1);
            this.G.player.beingRevivedBy = pkt.name || '';
            this.G.player.beingRevivedT = 1.25;
          }
        }
        break;
      }
      case 'revive': {
        if (pkt.targetId === me.id && this.G.player && this.G.player.revive) {
          this.G.player.revive(pkt.name || '', Number(pkt.healHp) || 45, pkt.medId || 'bandage');
        } else if (pkt.targetId) {
          const targetRp = this.remotePlayers.get(pkt.targetId);
          if (targetRp) {
            targetRp.downed = false;
            targetRp.downHp = 100;
            targetRp.hp = Number(pkt.healHp) || 45;
          }
        }
        break;
      }
      case 'loot_take': {
        if (pkt.dropId && this.G.props && this.G.props.takeDrop) {
          const rm = this.G.props.takeDrop(pkt.dropId);
          if (rm && this.G.ui && pkt.name) {
            this.G.ui.toast(`🎒 ${pkt.name} ${tr('toast_peer_pickup', (this.G.settings && this.G.settings.lang) || 'ar')}`);
          }
        }
        break;
      }
      case 'chest_open': {
        if (this.G.props) {
          if (pkt.crateId !== undefined && this.G.props.openCrateSynced) {
            this.G.props.openCrateSynced(pkt.crateId);
          }
          if (Array.isArray(pkt.drops) && this.G.props.spawnDrop) {
            for (const d of pkt.drops) {
              if (!d || !d.id || !d.itemId) continue;
              this.G.props.spawnDrop(d.itemId, d.count || 1, Number(d.x) || 0, Number(d.y) || 0, Number(d.z) || 0, {
                id: d.id,
                vx: Number(d.vx) || 0,
                vy: Number(d.vy) || 4.5,
                vz: Number(d.vz) || 0,
                floorY: d.floorY !== undefined ? Number(d.floorY) : undefined,
              });
            }
          }
          if (this.G.ui && pkt.name) this.G.ui.toast(`📦 ${pkt.name} ${tr('toast_peer_chest', (this.G.settings && this.G.settings.lang) || 'ar')}`);
        }
        break;
      }
    }
  }

  _applyWorldSyncPacket(pkt) {
    if (!pkt || !this.G || !this.G.started) return;
    if (this.G.structures && Array.isArray(pkt.structs) && typeof this.G.structures.applyNetSnapshot === 'function') {
      this.G.structures.applyNetSnapshot(pkt.structs);
    }
    if (this.G.vehicles && Array.isArray(pkt.vehs) && typeof this.G.vehicles.applyNetSnapshot === 'function') {
      this.G.vehicles.applyNetSnapshot(pkt.vehs);
    }
    if (this.G.zombies && Array.isArray(pkt.zs) && typeof this.G.zombies.applyNetSnapshot === 'function') {
      this.G.zombies.applyNetSnapshot(pkt.zs);
    }
    if (this.G.props && Array.isArray(pkt.drops) && typeof this.G.props.spawnDrop === 'function') {
      for (const d of pkt.drops) {
        if (!d || !d.id || !d.itemId) continue;
        this.G.props.spawnDrop(d.itemId, d.count || 1, Number(d.x) || 0, Number(d.y) || 0, Number(d.z) || 0, {
          id: d.id, vx: 0, vy: 0, vz: 0,
          floorY: d.floorY !== undefined ? Number(d.floorY) : undefined,
        });
      }
    }
    if (this.G.sky) {
      if (pkt.day) this.G.sky.day = Number(pkt.day) || this.G.sky.day;
      if (Number.isFinite(pkt.time)) this.G.sky.time = Number(pkt.time);
    }
    if (this.G.events) {
      if (Array.isArray(pkt.brokenWindows) && this.G.events.applyBrokenWindowsSync) {
        this.G.events.applyBrokenWindowsSync(pkt.brokenWindows);
      }
      if (pkt.traderStock && this.G.events.applyTraderSync) {
        this.G.events.applyTraderSync(pkt.traderDay, pkt.traderStock, pkt.traderDiscount);
      }
    }
  }

  // ---------- 3D Remote Players Management ----------

  _ensureRemotePlayer(id, info = {}) {
    if (!id || id === this._myProfile().id) return null;
    let rp = this.remotePlayers.get(id);
    if (!rp) {
      rp = {
        id,
        name: info.name || 'صديق',
        avatar: info.avatar || '🪖',
        outfit: info.outfit || 'ranger',
        hp: 100,
        downed: false,
        downHp: 100,
        kills: 0,
        weapon: 'axe',
        stance: 'stand',
        swimming: false,
        inWorld: false,
        pos: new THREE.Vector3(0, 0, 0),
        targetPos: new THREE.Vector3(0, 0, 0),
        hasPos: false,
        yaw: 0,
        targetYaw: 0,
        pitch: 0,
        vehIdx: -1,
        vehSeat: 0,
        vehLean: false,
        fireAnimT: 0,
        animT: 0,
        transport: info.transport || 'online',
        lastSeen: Date.now(),
        _lastTagDrawMs: 0,
        _lastRevCrossDrawMs: 0,
        _lastDownHp: -1,
        rig: null,
      };
      this.remotePlayers.set(id, rp);
      if (this.G.coop) {
        this.G.coop.addMember({ id, name: rp.name, avatar: rp.avatar, outfit: rp.outfit, kills: 0, isHost: !!info.isHost });
      }
      this._syncLobbySquad();
      if (this.G.ui && this.G.ui.renderSquadKillBar) this.G.ui.renderSquadKillBar();
    } else {
      const outfitChanged = !!(info.outfit && info.outfit !== rp.outfit);
      if (info.name) rp.name = info.name;
      if (info.avatar) rp.avatar = info.avatar;
      if (info.outfit) rp.outfit = info.outfit;
      if (info.transport) rp.transport = info.transport;
      rp.lastSeen = Date.now();
      if (outfitChanged) {
        if (rp.rig && typeof rp.rig.applyOutfit === 'function') {
          rp.rig.applyOutfit(rp.outfit);
          rp.rig.outfitId = rp.outfit;
        }
        this._syncLobbySquad();
      }
    }
    if (this.G && this.G.started) this._ensureRemoteRigInScene(rp);
    return rp;
  }

  _ensureRemoteRigInScene(rp) {
    if (!rp || rp.rig || !this.G || !this.G.scene || !this.G.started) return;
    rp.rig = buildRemoteAvatarRig(rp.outfit, rp.name, rp.avatar);
    rp.rig.root.position.copy(rp.pos);
    this.G.scene.add(rp.rig.root);
    if (this.G.engine && this.G.engine.applyToObject) {
      this.G.engine.applyToObject(rp.rig.root);
    }
  }

  _supportFloorAt(x, z, refY) {
    const cInfo = (this.G && this.G.caves) ? this.G.caves.floorInfoAt(x, z, refY) : null;
    let h = cInfo ? cInfo.floorY : (this.G && this.G.terrain ? this.G.terrain.getHeight(x, z) : refY);
    const grid = this.G && this.G.grid;
    if (!grid) return h;
    const cols = grid.query(x, z, 2.0);
    const maxSurf = refY + 0.65;
    for (let i = 0; i < cols.length; i++) {
      const c = cols[i];
      if (!c || c.disabled || c.top === undefined || c.top > maxSurf) continue;
      if (cInfo && c.top > cInfo.ceilY + 0.5) continue;
      if (c.minY !== undefined && refY < c.minY - 0.65) continue;
      const pad = c.solid ? 0.22 : 0.05;
      if (pointInCollider(x, z, c, pad) && c.top > h) h = c.top;
    }
    return h;
  }

  _removeRemotePlayer(id) {
    const rp = this.remotePlayers.get(id);
    if (rp && rp.rig && this.G && this.G.scene) {
      this.G.scene.remove(rp.rig.root);
    }
    if (this.G.vehicles && typeof this.G.vehicles.clearRemoteDriver === 'function') {
      this.G.vehicles.clearRemoteDriver(id);
    }
    this.remotePlayers.delete(id);
    if (this.G.coop) this.G.coop.removeMember(id);
    this._syncLobbySquad();
    if (this.G.ui && this.G.ui.renderSquadKillBar) this.G.ui.renderSquadKillBar();
  }

  _clearRemotePlayers() {
    for (const rp of this.remotePlayers.values()) {
      if (this.G.vehicles && typeof this.G.vehicles.clearRemoteDriver === 'function') {
        this.G.vehicles.clearRemoteDriver(rp.id);
      }
      if (rp.rig && this.G && this.G.scene) this.G.scene.remove(rp.rig.root);
    }
    this.remotePlayers.clear();
  }

  _syncLobbySquad() {
    if (!this.G || !this.G.lobby || typeof this.G.lobby.syncSquadMembers !== 'function') return;
    const remotes = [...this.remotePlayers.values()].map(rp => ({
      id: rp.id, name: rp.name, avatar: rp.avatar, outfit: rp.outfit,
    }));
    this.G.lobby.syncSquadMembers(remotes);
  }

  // ---------- Per-Frame Loop (Runs in BOTH Lobby & Gameplay!) ----------

  update(dt) {
    if (!dt || dt <= 0) return;
    const now = Date.now();

    // Refresh network status & relay connection every 5s, prune disconnected ghost teammates
    this._netInfoAcc += dt;
    if (this._netInfoAcc >= 5.0) {
      this._netInfoAcc = 0;
      this._refreshNetworkInfo();
      if (!this._relay.connected) this._relay.connect();
      if (this.roomCode && this.remotePlayers.size > 0) {
        const timeoutMs = this.G && this.G.started ? GHOST_TIMEOUT_WORLD_MS : GHOST_TIMEOUT_LOBBY_MS;
        for (const [rid, rp] of [...this.remotePlayers.entries()]) {
          if (rp.lastSeen && now - rp.lastSeen > timeoutMs) {
            const rName = rp.name || rid;
            this._removeRemotePlayer(rid);
            this._syncVoiceTargets();
            this._addSystemChat(`📡 انقطع اتصال «${rName}»`);
            if (this.G.ui && this.G.ui.toast) this.G.ui.toast(`📡 انقطع اتصال «${rName}»`);
            this._notifyUI();
          }
        }
      }
    }

    // Keep our LAN beacon (name/avatar/world/room) fresh for nearby devices & prune stale sightings
    this._lanBeaconAcc += dt;
    if (this._lanBeaconAcc >= 3.0) {
      this._lanBeaconAcc = 0;
      this._updateLanBeacon();
      const hadPeers = this.lanPeers.size;
      this._pruneLanPeers();
      if (hadPeers !== this.lanPeers.size) this._notifyUI();
    }

    if (this.roomCode) {
      // Keep Lobby squad presence & outfit alive every 2.2s while waiting in Lobby (also lets Host detect & pull us into world immediately!)
      if (!this.G.started) {
        this._lobbyPingAcc += dt;
        if (this._lobbyPingAcc >= 2.2) {
          this._lobbyPingAcc = 0;
          const me = this._myProfile();
          this._broadcastRoomPacket({
            type: 'lobby_ping',
            fromId: me.id,
            name: me.name,
            avatar: me.avatar,
            outfit: me.outfit,
            isHost: this.isHost,
            inWorld: false,
            roomCode: this.roomCode,
          }, true);
        }
      }

      // Send local player state (~15 Hz) through the relay
      this._stateTxAcc += dt;
      if (this.G.started && this.G.player && this._stateTxAcc >= 0.068) {
        this._stateTxAcc = 0;
        this._sendMyStateNow(false);
      }

      // Host periodic auto-pull retry for any Lobby teammates who haven't entered our world yet!
      if (this.isHost && this.G.started && this.G.activeWorld && this.remotePlayers.size > 0) {
        this._worldStartRetryAcc = (this._worldStartRetryAcc || 0) + dt;
        if (this._worldStartRetryAcc >= 2.5) {
          this._worldStartRetryAcc = 0;
          for (const rp of this.remotePlayers.values()) {
            if (!rp.inWorld) {
              this.notifySquadWorldStart(rp.id);
            }
          }
        }
      }

      // Host authoritative zombie snapshot sync (~4.5 Hz)
      if (this.isHost && this.G.started && this.remotePlayers.size > 0) {
        this._zSyncAcc += dt;
        if (this._zSyncAcc >= 0.22) {
          this._zSyncAcc = 0;
          this.broadcastZombieSnapshot();
        }
        this._aSyncAcc = (this._aSyncAcc || 0) + dt;
        if (this._aSyncAcc >= 0.5) {
          this._aSyncAcc = 0;
          this.broadcastAnimalSnapshot();
        }
      }

      // Measure real live Ping RTT every 2.8s
      this._pingAcc += dt;
      if (this._pingAcc >= 2.8 && this.remotePlayers.size > 0) {
        this._pingAcc = 0;
        this._broadcastRoomPacket({ type: 'ping', fromId: this._myProfile().id, t: now }, true);
      }
    }

    // Smooth 60 FPS animation, vehicle seating, lean-out aiming, weapon IK & interpolation for all 3D Remote Teammates!
    if (this.G.started && this.remotePlayers.size > 0) {
      const k = Math.min(1, dt * 14);
      for (const rp of this.remotePlayers.values()) {
        if (!rp.rig) this._ensureRemoteRigInScene(rp);
        if (!rp.rig) continue;

        if (rp.fireAnimT > 0) rp.fireAnimT = Math.max(0, rp.fireAnimT - dt);
        const rec = rp.fireAnimT > 0 ? Math.sin((rp.fireAnimT / 0.24) * Math.PI) * 0.45 : 0;

        const prevX = rp.pos.x, prevZ = rp.pos.z;
        rp.pos.lerp(rp.targetPos, k);
        let dYaw = rp.targetYaw - rp.yaw;
        while (dYaw > Math.PI) dYaw -= Math.PI * 2;
        while (dYaw < -Math.PI) dYaw += Math.PI * 2;
        rp.yaw += dYaw * k;

        const wid = rp.weapon || 'hands';
        const isTwoHand = ['shotgun', 'rifle', 'm4', 'm60', 'sniper'].includes(wid);

        // Sync held 3D weapon mesh via shared createThirdPersonWeaponHolder + automatic GLB upgrade!
        const glbNow = isWeaponGLBLoaded(wid);
        const needRebuild = wid !== rp.rig.weaponId || (rp.rig.weaponMesh && glbNow && !(rp.rig.weaponMesh.userData && rp.rig.weaponMesh.userData.glbReady));
        if (needRebuild) {
          rp.rig.weaponId = wid;
          if (rp.rig.weaponMesh) rp.rig.weaponSocket.remove(rp.rig.weaponMesh);
          if (wid && wid !== 'hands') {
            try {
              const holder = createThirdPersonWeaponHolder(wid);
              rp.rig.weaponMesh = holder;
              rp.rig.weaponSocket.add(holder);
              if (this.G.engine && this.G.engine.applyToObject) this.G.engine.applyToObject(holder);
            } catch {
              rp.rig.weaponMesh = null;
            }
          } else {
            rp.rig.weaponMesh = null;
          }
        }

        // Check if remote teammate is riding/driving/manning turret on a vehicle!
        const veh = (rp.vehIdx >= 0 && this.G.vehicles && this.G.vehicles.list) ? this.G.vehicles.list[rp.vehIdx] : null;
        const inVehicle = !!veh;
        const rSeatDef = (inVehicle && veh.seats && veh.seats[rp.vehSeat]) || null;
        const isRemoteTurret = inVehicle && ((rSeatDef && rSeatDef.role === 'turret') || (veh.hasTurret && rp.vehSeat === 4));
        const isLeaningOut = inVehicle && !isRemoteTurret && rp.vehSeat > 0 && !!rp.vehLean;
        const isSeatedInside = inVehicle && !isLeaningOut;

        if (rp.rig.weaponMesh) {
          rp.rig.weaponMesh.visible = !isSeatedInside && !rp.downed && !(rp.deathStage > 0);
        }

        const speed = Math.hypot(rp.pos.x - prevX, rp.pos.z - prevZ) / Math.max(dt, 0.008);
        const moving = !inVehicle && speed > 0.18;
        if (moving || (!inVehicle && rp.swimming)) {
          rp.animT += dt * (rp.swimming ? 6.5 : (rp.stance === 'prone' || rp.downed) ? 5.2 : Math.min(11, 4.2 + speed * 1.35));
        }
        const sw = Math.sin(rp.animT);
        const aimP = clamp(rp.pitch || 0, -0.78, 0.78);
        const breathe = Math.sin(now * 0.003);

        let bodyY = 0, bodyZ = 0, bodyRX = 0, bodyRZ = 0, torsoRX = -0.04, torsoRY = 0, headRX = aimP * 0.5;
        let legLRX = 0, legRRX = 0, legLRZ = 0, legRRZ = 0, shinLRX = -0.10, shinRRX = -0.10;
        let armRRX = 0.45, armRRY = 0.14, armRRZ = 0, foreRRX = 0.55;
        let armLRX = 0.45, armLRY = -0.18, armLRZ = 0, foreLRX = 0.55;
        let useLeftIK = false;

        if (inVehicle) {
          veh.root.updateMatrixWorld(false);
          const seatLocal = isLeaningOut
            ? ((rSeatDef && rSeatDef.leanSeatLocal) || veh.passengerLeanSeatLocal || new THREE.Vector3(-0.96, 0.92, 0.06))
            : ((rSeatDef && rSeatDef.seatLocal) || (rp.vehSeat === 0
              ? (veh.driverSeatLocal || new THREE.Vector3(0.44, 0.72, -0.05))
              : (veh.passengerSeatLocal || new THREE.Vector3(-0.44, 0.72, -0.05))));
          this._tmpSeatPos.copy(seatLocal).applyMatrix4(veh.root.matrixWorld);
          rp.rig.root.position.copy(this._tmpSeatPos);
          rp.pos.copy(this._tmpSeatPos);

          if (isRemoteTurret) {
            rp.rig.root.rotation.set(0, rp.yaw, 0);
            if (veh.turretGrp) veh.turretGrp.rotation.y = (rp.yaw - veh.yaw - Math.PI);
            if (veh.turretPitchGrp) veh.turretPitchGrp.rotation.x = -aimP;
            bodyY = -0.68;
            torsoRX = -0.14;
            headRX = aimP * 0.5;
            legLRX = 0.15; legRRX = -0.12;
            shinLRX = -0.22; shinRRX = -0.18;
            armRRX = 1.22 + aimP * 0.4 + rec * 0.18; armRRY = 0.16; foreRRX = 0.42;
            armLRX = 1.22 + aimP * 0.4 + rec * 0.18; armLRY = -0.16; foreLRX = 0.42;
          } else if (isLeaningOut) {
            rp.rig.root.rotation.set(0, rp.yaw, 0);
            bodyY = -0.80;
            bodyRZ = 0;
            torsoRX = -0.08 + aimP * 0.16;
            legLRX = 1.22; legRRX = 1.22;
            shinLRX = -1.35; shinRRX = -1.35;
            if (wid === 'pistol' || wid === 'flare_gun') {
              armRRX = 1.62 + aimP + rec * 0.38; armRRY = 0.14; armRRZ = 0.04; foreRRX = 0.24;
              armLRX = 0.32; armLRY = -0.18; armLRZ = -0.16; foreLRX = 0.55;
            } else if (isTwoHand) {
              armRRX = 1.22 + aimP + rec * 0.30; armRRY = 0.24; armRRZ = 0.10; foreRRX = 0.52;
              useLeftIK = true;
            } else {
              armRRX = 0.95 + aimP * 0.5 + rec * 0.6; armRRY = 0.12; armRRZ = 0.12; foreRRX = 0.56;
              armLRX = 0.35; armLRY = -0.20; armLRZ = -0.16; foreLRX = 0.56;
            }
          } else {
            if (rp.outfit && rp.rig.outfitId !== rp.outfit && typeof rp.rig.applyOutfit === 'function') {
              rp.rig.applyOutfit(rp.outfit);
              rp.rig.outfitId = rp.outfit;
            }
            if (!this._flipYQuat) this._flipYQuat = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI);
            rp.rig.root.quaternion.copy(veh.root.quaternion).multiply(this._flipYQuat);
            bodyY = -0.80;
            torsoRX = -0.06;
            headRX = 0;
            legLRX = 1.48; legRRX = 1.48;
            shinLRX = -1.42; shinRRX = -1.42;
            if (rp.vehSeat === 0) {
              const stTilt = clamp((veh.steer || 0) * 0.35, -0.35, 0.35);
              armRRX = 1.12 + stTilt * 0.25; armRRY = 0.22; armRRZ = -0.06; foreRRX = 0.44;
              armLRX = 1.12 - stTilt * 0.25; armLRY = -0.22; armLRZ = 0.06; foreLRX = 0.44;
            } else {
              armRRX = 0.58; armRRY = 0.16; foreRRX = 0.72;
              armLRX = 0.58; armLRY = -0.16; foreLRX = 0.72;
            }
          }
        } else {
          rp.rig.root.position.copy(rp.pos);
          rp.rig.root.rotation.set(0, rp.yaw, 0);

          // Lazy bloody shoulder, neck & leg stumps for Co-Op multi-zombie finisher sync
          if (!rp.rig._stumpsInit && rp.rig.torso) {
            rp.rig._stumpsInit = true;
            const sMat = new THREE.MeshStandardMaterial({ color: 0x990b0b, roughness: 0.30 });
            const sr = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.14, 0.14), sMat);
            sr.position.set(0.27, 0.46, 0); sr.visible = false;
            const sl = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.14, 0.14), sMat);
            sl.position.set(-0.27, 0.46, 0); sl.visible = false;
            const sh = new THREE.Mesh(new THREE.CylinderGeometry(0.095, 0.11, 0.12, 8), sMat);
            sh.position.set(0, 0.61, 0); sh.visible = false;
            rp.rig.torso.add(sr, sl, sh);
            rp.rig.stumpArmR = sr;
            rp.rig.stumpArmL = sl;
            rp.rig.stumpHead = sh;
            if (rp.rig.body) {
              const sll = new THREE.Mesh(new THREE.BoxGeometry(0.155, 0.14, 0.165), sMat);
              sll.position.set(-0.135, 0.44, 0); sll.visible = false;
              const slr = new THREE.Mesh(new THREE.BoxGeometry(0.155, 0.14, 0.165), sMat);
              slr.position.set(0.135, 0.78, 0); slr.visible = false;
              rp.rig.body.add(sll, slr);
              rp.rig.stumpLegL = sll;
              rp.rig.stumpLegR = slr;
            }
          }
          const dStage = rp.deathStage || 0;
          const fFlags = dStage > 0 ? (rp.finisherFlags || 0) : 0;
          const cutArmR = dStage > 0 && ((fFlags & 1) || (fFlags === 0 && dStage >= 2));
          const cutLegs = dStage > 0 && !!(fFlags & 2);
          const cutHead = dStage > 0 && !!(fFlags & 4);
          const cutArmL = dStage > 0 && ((fFlags & 8) || (fFlags === 0 && dStage >= 3));
          if (rp.rig.armR) rp.rig.armR.visible = !cutArmR;
          if (rp.rig.stumpArmR) rp.rig.stumpArmR.visible = cutArmR;
          if (rp.rig.armL) rp.rig.armL.visible = !cutArmL;
          if (rp.rig.stumpArmL) rp.rig.stumpArmL.visible = cutArmL;
          if (rp.rig.head) rp.rig.head.visible = !cutHead;
          if (rp.rig.stumpHead) rp.rig.stumpHead.visible = cutHead;
          if (rp.rig.shinL) rp.rig.shinL.visible = !cutLegs;
          if (rp.rig.legR) rp.rig.legR.visible = !cutLegs;
          if (rp.rig.stumpLegL) rp.rig.stumpLegL.visible = cutLegs;
          if (rp.rig.stumpLegR) rp.rig.stumpLegR.visible = cutLegs;

          if (dStage > 0) {
            rp.deathAnimT = (rp.deathAnimT || 0) + dt;
            const dtM = rp.deathAnimT;
            const agony = dStage >= 2 ? (dtM < 3.2 ? Math.max(0.14, 1 - dtM / 3.4) : 0.04) : (dtM < 1.3 ? Math.max(0, 1 - dtM / 1.3) * 0.3 : 0);
            if (rp.rig.weaponMesh) rp.rig.weaponMesh.visible = false;
            const terrH = (this.G.terrain && this.G.terrain.getHeight) ? this.G.terrain.getHeight(rp.pos.x, rp.pos.z) : rp.pos.y;
            const surfY = this._supportFloorAt(rp.pos.x, rp.pos.z, Math.max(rp.pos.y, rp.targetPos.y));
            const onBuildingFloor = surfY > terrH + 0.06;
            const renderY = onBuildingFloor ? Math.max(rp.pos.y, surfY) : Math.max(rp.pos.y, terrH);
            // Align dead teammate flush onto building floor (flat up-normal) OR mountain/cliff slope normal (ZERO floor drop or clipping!)
            if (this.G.terrain && this.G.terrain.normalAt) {
              if (!this._rpN) {
                this._rpN = new THREE.Vector3(0, 1, 0);
                this._rpX = new THREE.Vector3(1, 0, 0);
                this._rpZ = new THREE.Vector3(0, 0, 1);
                this._rpMat = new THREE.Matrix4();
              }
              if (!onBuildingFloor && renderY <= terrH + 0.28) this.G.terrain.normalAt(rp.pos.x, rp.pos.z, this._rpN, 0.7);
              else this._rpN.set(0, 1, 0);
              if (!rp._deathN) rp._deathN = new THREE.Vector3(0, 1, 0);
              rp._deathN.lerp(this._rpN, Math.min(1, dt * 12)).normalize();
              this._rpZ.set(Math.sin(rp.yaw), 0, Math.cos(rp.yaw));
              this._rpX.crossVectors(rp._deathN, this._rpZ);
              if (this._rpX.lengthSq() < 1e-4) this._rpX.set(1, 0, 0);
              else this._rpX.normalize();
              this._rpZ.crossVectors(this._rpX, rp._deathN).normalize();
              this._rpMat.makeBasis(this._rpX, rp._deathN, this._rpZ);
              rp.rig.root.quaternion.setFromRotationMatrix(this._rpMat);
              rp.rig.root.position.set(
                rp.pos.x + rp._deathN.x * 0.05,
                renderY + rp._deathN.y * 0.05,
                rp.pos.z + rp._deathN.z * 0.05
              );
            } else {
              rp.rig.root.position.set(rp.pos.x, renderY + 0.05, rp.pos.z);
            }
            // v1.8.1: rp.rig.body origin is at feet (y=0); with bodyRX=1.50, bodyY=+0.18 & bodyZ=-0.86 keeps the entire
            // dead/finisher body centered ON TOP of the floor/roof slab (NEVER sinking -0.70m underneath into lower floors!)
            bodyY = 0.18;
            bodyZ = -0.86;
            bodyRX = 1.50;
            bodyRZ = Math.sin(dtM * 9.5) * 0.14 * agony;
            torsoRX = -0.10 + Math.sin(dtM * 11.0) * 0.12 * agony;
            torsoRY = Math.sin(dtM * 7.5) * 0.18 * agony;
            headRX = -0.22 + Math.sin(dtM * 14.0) * 0.26 * agony;
            legLRX = 0.20 + Math.sin(dtM * 12.0) * 0.42 * agony;
            legRRX = 0.22 - Math.sin(dtM * 12.0 + 1.1) * 0.42 * agony;
            shinLRX = -0.38 - Math.abs(Math.sin(dtM * 12.0)) * 0.40 * agony;
            shinRRX = -0.44 - Math.abs(Math.cos(dtM * 12.0)) * 0.40 * agony;
            armRRX = 1.15 + Math.sin(dtM * 13.0) * 0.60 * agony; armRRY = 0.28; armRRZ = 0.42; foreRRX = 0.52;
            armLRX = 1.05 - Math.sin(dtM * 13.0) * 0.60 * agony; armLRY = -0.32; armLRZ = -0.48; foreLRX = 0.48;
          } else if (rp.swimming) {
            bodyRX = -1.18;
            bodyY = 0.58;
            headRX = 0.95;
            legLRX = sw * 0.48;
            legRRX = -sw * 0.48;
            shinLRX = -0.25 - Math.max(0, -sw) * 0.35;
            shinRRX = -0.25 - Math.max(0, sw) * 0.35;
            armRRX = moving ? 1.95 + sw * 0.95 : 0.65 + sw * 0.28;
            armLRX = moving ? 1.95 - sw * 0.95 : 0.65 - sw * 0.28;
            foreRRX = 0.38;
            foreLRX = 0.38;
          } else if (rp.stance === 'prone' || rp.downed) {
            // Smooth zero-clipping Prone & Downed Crawling centered directly beneath rp.pos and ON TOP of any building floor!
            const surfY = this._supportFloorAt(rp.pos.x, rp.pos.z, Math.max(rp.pos.y, rp.targetPos.y));
            if (surfY > rp.pos.y) rp.rig.root.position.y = surfY;
            const isDown = !!rp.downed;
            bodyRX = -1.44;
            bodyY = isDown ? (0.15 + breathe * 0.012) : 0.16;
            bodyZ = 0.72;
            torsoRX = isDown ? (0.20 + breathe * 0.03) : 0.22;
            headRX = isDown ? 1.06 : 1.16;
            if (moving) {
              const c = sw;
              const cPos = Math.max(0, c);
              const cNeg = Math.max(0, -c);
              bodyRZ = c * 0.09;
              torsoRY = -c * 0.14;
              legLRZ = -0.14 - cNeg * 0.28;
              legRRZ =  0.14 + cPos * 0.28;
              legLRX = cNeg * 0.46;
              legRRX = cPos * 0.46;
              shinLRX = -0.14 - cNeg * 0.62;
              shinRRX = -0.14 - cPos * 0.62;
              armLRX = 2.38 + c * 0.42; armLRY = -0.16; armLRZ = -0.34 - cPos * 0.14; foreLRX = 0.92 - c * 0.34;
              armRRX = 2.38 - c * 0.42; armRRY =  0.16; armRRZ =  0.34 + cNeg * 0.14; foreRRX = 0.92 + c * 0.34;
            } else if (isDown) {
              bodyRZ = 0.06 + breathe * 0.025;
              torsoRY = -0.06;
              legLRZ = -0.12; legRRZ = 0.12;
              legLRX = 0.10; legRRX = 0.14;
              shinLRX = -0.26; shinRRX = -0.32;
              armLRX = 2.28; armLRY = -0.22; armLRZ = -0.38; foreLRX = 1.05;
              armRRX = 1.92; armRRY =  0.44; armRRZ =  0.22; foreRRX = 1.28;
            } else {
              legLRZ = -0.12; legRRZ = 0.12;
              shinLRX = -0.14; shinRRX = -0.14;
              armRRX = 2.38 + aimP * 0.40 - rec * 0.25; armRRY = 0.22; armRRZ = 0.22; foreRRX = 0.62;
              armLRX = 2.46 + aimP * 0.40; armLRY = -0.46; armLRZ = -0.18; foreLRX = 0.58;
              if (isTwoHand || wid === 'pistol') useLeftIK = true;
            }
          } else if (rp.stance === 'crouch') {
            bodyY = -0.30;
            torsoRX = -0.32;
            torsoRY = (isTwoHand || wid === 'pistol') ? 0.18 : 0;
            headRX = 0.30 + aimP * 0.5;
            legLRX = 0.85 + (moving ? sw * 0.42 : 0);
            legRRX = 0.85 - (moving ? sw * 0.42 : 0);
            shinLRX = -1.28;
            shinRRX = -1.28;
          } else if (moving) {
            bodyY = Math.abs(Math.cos(rp.animT)) * 0.035;
            torsoRX = -0.09;
            torsoRY = isTwoHand ? 0.14 : sw * 0.06;
            legLRX = sw * 0.62;
            legRRX = -sw * 0.62;
            shinLRX = Math.min(0, -Math.max(0, -sw) * 0.72 - 0.08);
            shinRRX = Math.min(0, -Math.max(0, sw) * 0.72 - 0.08);
          } else {
            torsoRY = (isTwoHand || wid === 'pistol' || wid === 'bow') ? 0.22 : 0.12;
          }

          if (dStage === 0 && rp.rolling) {
            rp.rollTumble = (rp.rollTumble || 0) + dt * 7.4;
            bodyY = -0.50;
            bodyRX = -rp.rollTumble;
            bodyRZ = Math.sin(rp.rollTumble * 0.55) * 0.24;
            torsoRX = -0.38;
            headRX = -0.45;
            legLRX = 1.15; shinLRX = -1.65;
            legRRX = 1.05; shinRRX = -1.55;
            armLRX = 1.45; foreLRX = 1.25;
            armRRX = 1.45; foreRRX = 1.25;
          } else if (dStage === 0 && rp.stumbling) {
            bodyY -= 0.22;
            bodyRX -= 0.24;
            bodyRZ += Math.sin(now * 0.018) * 0.18;
            torsoRX -= 0.32;
          }

          let sockRX = -Math.PI / 2, sockRY = 0, sockRZ = 0;
          if (dStage === 0 && !rp.downed && !rp.swimming && !rp.rolling && rp.stance !== 'prone') {
            const crouchComp = rp.stance === 'crouch' ? 0.32 : 0;
            const remoteSniperAiming = wid === 'sniper' && (!!rp.scoped || rec > 0.05 || rp.stance === 'crouch');
            const remoteSniperShoulder = wid === 'sniper' && !remoteSniperAiming;
            if (wid === 'pistol' || wid === 'flare_gun') {
              // 1-Handed Raised Tactical Pistol Hold (chest / head-line level, left arm relaxed!)
              armRRX = 1.62 + aimP + crouchComp + rec * 0.38; armRRY = 0.14; armRRZ = 0.05; foreRRX = 0.24;
              sockRX = -Math.PI / 2 - 0.12;
              armLRX = (moving ? -sw * 0.36 : 0) + 0.18 + crouchComp * 0.3; armLRY = -0.14; armLRZ = -0.08; foreLRX = 0.36;
              useLeftIK = false;
            } else if (remoteSniperShoulder) {
              // 1-Handed Sniper Right-Shoulder Carry Pointing LEFT with wide helmet clearance!
              armRRX = 1.46 + crouchComp * 0.35; armRRY = -0.18; armRRZ = 0.16; foreRRX = 1.18;
              sockRX = -1.12; sockRY = 1.16; sockRZ = -0.22;
              armLRX = (moving ? -sw * 0.42 : 0) + 0.12; armLRY = -0.10; armLRZ = -0.06; foreLRX = 0.28;
              useLeftIK = false;
            } else if (isTwoHand) {
              const heavyDrop = wid === 'm60' ? -0.22 : 0;
              armRRX = 1.14 + aimP + crouchComp + heavyDrop + rec * 0.34; armRRY = 0.24; armRRZ = 0.12; foreRRX = 0.56;
              armLRX = 1.24 + aimP + crouchComp + heavyDrop + rec * 0.28; armLRY = -0.64; armLRZ = -0.08; foreLRX = 0.52;
              sockRY = -0.10;
              useLeftIK = true;
            } else if (wid === 'bow') {
              armLRX = 1.50 + aimP + crouchComp; armLRY = -0.16; foreLRX = 0.10;
              armRRX = 1.38 + aimP + crouchComp; armRRY = 0.42; foreRRX = 1.18 - rec * 0.7;
            } else if (wid === 'spear' || wid === 'fishing_rod') {
              armRRX = 1.02 + crouchComp + rec * 0.9; armRRY = 0.16; armRRZ = 0.08; foreRRX = 0.52 - rec * 0.35;
              useLeftIK = true;
            } else if (wid !== 'hands') {
              armRRX = 0.82 + crouchComp + rec * 1.4; armRRY = 0.12 - rec * 0.25; armRRZ = 0.12; foreRRX = 0.64 - rec * 0.45;
              armLRX = (moving ? -sw * 0.35 : 0) + 0.42 + crouchComp * 0.4; armLRY = -0.22; foreLRX = 0.46;
            } else if (moving) {
              armRRX = -sw * 0.55 + 0.15; foreRRX = 0.42;
              armLRX = sw * 0.55 + 0.15; foreLRX = 0.42;
            }

            // Live Co-Op Synced 10-Second Idle Weapon Inspection Animation on Remote Friends!
            if (rp.inspectT > 0 && !moving) {
              rp.inspectT += dt;
              if (rp.inspectT >= 3.2) {
                rp.inspectT = 0;
              } else {
                const u = clamp(rp.inspectT / 3.2, 0, 1);
                const env = Math.sin(u * Math.PI);
                const style = rp.inspectStyle || 0;
                if (remoteSniperShoulder) {
                  const tilt = Math.sin(u * Math.PI * 2);
                  armRRX -= 0.18 * env; foreRRX -= 0.14 * env;
                  sockRX += 0.20 * env; sockRY -= 0.28 * env + tilt * 0.16 * env;
                  headRX -= 0.10 * env;
                } else if (wid === 'pistol' || wid === 'flare_gun') {
                  const flip = Math.sin(u * Math.PI * 2);
                  armRRX += 0.16 * env; armRRY += 0.28 * env; foreRRX += 0.36 * env;
                  sockRY += 0.45 * env + flip * 0.34 * env; sockRZ += flip * 0.52 * env;
                  headRX += 0.20 * env;
                } else if (style === 1) {
                  const tap = Math.pow(Math.max(0, Math.sin(u * Math.PI * 3)), 4);
                  armRRX += 0.34 * env; foreRRX += 0.42 * env;
                  sockRX += 0.35 * env; sockRY += 0.44 * env; sockRZ += 0.38 * env;
                  headRX += 0.26 * env - tap * 0.04;
                } else {
                  const flip = Math.sin(u * Math.PI * 2);
                  armRRX += 0.26 * env; armRRY += 0.28 * env; foreRRX += 0.34 * env;
                  sockRY += 0.62 * env + flip * 0.36 * env; sockRZ += -0.42 * flip * env;
                  headRX += 0.22 * env;
                }
              }
            } else if (moving && rp.inspectT > 0) {
              rp.inspectT = 0;
            }
          }
          if (rp.rig.weaponSocket) {
            rp.rig.weaponSocket.rotation.x = lerp(rp.rig.weaponSocket.rotation.x, sockRX, k);
            rp.rig.weaponSocket.rotation.y = lerp(rp.rig.weaponSocket.rotation.y, sockRY, k);
            rp.rig.weaponSocket.rotation.z = lerp(rp.rig.weaponSocket.rotation.z, sockRZ, k);
          }
        }

        rp.rig.body.position.y = lerp(rp.rig.body.position.y, bodyY, k);
        rp.rig.body.position.z = lerp(rp.rig.body.position.z, bodyZ, k);
        rp.rig.body.rotation.x = lerp(rp.rig.body.rotation.x, bodyRX, k);
        rp.rig.body.rotation.z = lerp(rp.rig.body.rotation.z, bodyRZ, k);
        if (rp.rig.torso) {
          rp.rig.torso.rotation.x = lerp(rp.rig.torso.rotation.x, torsoRX, k);
          rp.rig.torso.rotation.y = lerp(rp.rig.torso.rotation.y, torsoRY, k);
        }
        if (rp.rig.head) {
          rp.rig.head.rotation.x = lerp(rp.rig.head.rotation.x, headRX, k);
          rp.rig.head.rotation.y = lerp(rp.rig.head.rotation.y, -torsoRY * 0.75, k);
        }
        rp.rig.legL.rotation.x = lerp(rp.rig.legL.rotation.x, legLRX, k);
        rp.rig.legR.rotation.x = lerp(rp.rig.legR.rotation.x, legRRX, k);
        rp.rig.legL.rotation.z = lerp(rp.rig.legL.rotation.z, legLRZ, k);
        rp.rig.legR.rotation.z = lerp(rp.rig.legR.rotation.z, legRRZ, k);
        if (rp.rig.shinL) rp.rig.shinL.rotation.x = lerp(rp.rig.shinL.rotation.x, shinLRX, k);
        if (rp.rig.shinR) rp.rig.shinR.rotation.x = lerp(rp.rig.shinR.rotation.x, shinRRX, k);
        rp.rig.armR.rotation.x = lerp(rp.rig.armR.rotation.x, armRRX, k);
        rp.rig.armR.rotation.y = lerp(rp.rig.armR.rotation.y, armRRY, k);
        rp.rig.armR.rotation.z = lerp(rp.rig.armR.rotation.z, armRRZ, k);
        if (rp.rig.foreR) rp.rig.foreR.rotation.x = lerp(rp.rig.foreR.rotation.x, foreRRX, k);

        // Exact 2-Bone Arm IK for Left Support Hand locked directly onto weapon handguard / pistol grip!
        const supSock = rp.rig.weaponMesh && rp.rig.weaponMesh.userData && rp.rig.weaponMesh.userData.supportSocket;
        if (useLeftIK && !rp.downed && supSock && rp.rig.torso && rp.rig.foreL && rp.rig.weaponMesh.visible) {
          rp.rig.root.updateMatrixWorld(true);
          supSock.getWorldPosition(this._ikTargetL);
          rp.rig.torso.worldToLocal(this._ikTargetL);
          const pref = rp.rig.weaponMesh.userData.supportPalmRef;
          pref.getWorldPosition(this._ikPalmL);
          rp.rig.torso.worldToLocal(this._ikPalmL).sub(this._ikTargetL).normalize();
          solveArmIK(rp.rig.armL, rp.rig.foreL, this._ikTargetL, this._ikPoleL, this._ikPalmL, 0.26, 0.265);
        } else {
          rp.rig.armL.rotation.x = lerp(rp.rig.armL.rotation.x, armLRX, k);
          rp.rig.armL.rotation.y = lerp(rp.rig.armL.rotation.y, armLRY, k);
          rp.rig.armL.rotation.z = lerp(rp.rig.armL.rotation.z, armLRZ, k);
          if (rp.rig.foreL) rp.rig.foreL.rotation.set(lerp(rp.rig.foreL.rotation.x, foreLRX, k), 0, 0);
        }

        // Floating 3D Medical Cross (+) & Live Bleed-Out Bar above downed teammates!
        if (rp.rig.reviveCross && rp.rig.reviveCross.sprite) {
          const showCross = !!rp.downed && !(rp.deathStage > 0);
          rp.rig.reviveCross.sprite.visible = showCross;
          if (showCross) {
            const pulse = 1 + Math.sin(now * 0.0065) * 0.09;
            rp.rig.reviveCross.sprite.position.set(0, 1.38 + Math.sin(now * 0.0045) * 0.08, 0);
            rp.rig.reviveCross.sprite.scale.set(0.82 * pulse, 0.98 * pulse, 1);
            const curDhp = Math.round(rp.downHp !== undefined ? rp.downHp : 100);
            if (rp._lastDownHp !== curDhp && now - (rp._lastRevCrossDrawMs || 0) >= 320) {
              rp._lastDownHp = curDhp;
              rp._lastRevCrossDrawMs = now;
              rp.rig.reviveCross.redraw(curDhp);
            }
          }
          if (rp.rig.tag && rp.rig.tag.sprite) {
            rp.rig.tag.sprite.position.y = showCross ? 2.15 : 2.15;
          }
        }

        // Refresh floating nametag HP & speaking ring (throttled to max once per 350ms to prevent texture-upload stutter!)
        const speaking = this.isSpeaking(rp.id);
        if ((rp._lastHp !== rp.hp || rp._lastSpk !== speaking) && now - (rp._lastTagDrawMs || 0) >= 350) {
          rp._lastHp = rp.hp;
          rp._lastSpk = speaking;
          rp._lastTagDrawMs = now;
          rp.rig.tag.redraw(rp.name, rp.avatar, rp.hp, speaking);
        }
      }
    }
  }

  getStatusSummary() {
    const squadCount = 1 + this.remotePlayers.size;
    const mode = this.roomCode
      ? (this.roomMode === 'lan' ? 'lan' : 'online')
      : (this.netInfo.online ? 'ready_online' : 'ready_lan');
    return {
      roomCode: this.roomCode,
      mode,
      squadCount,
      maxPlayers: 6,
      pingMs: this.pingMs,
      lanPeersCount: this.lanPeers.size,
      friendsCount: this.friends.length,
      requestsCount: this.friendRequests.length,
      micActive: this.micActive,
      speakerEnabled: this.speakerEnabled,
      online: this.netInfo.online,
      localIp: this.netInfo.localIp,
    };
  }

  _notifyUI() {
    if (this.G && this.G.ui && typeof this.G.ui.syncMultiplayerUI === 'function') {
      this.G.ui.syncMultiplayerUI();
    }
  }
}
