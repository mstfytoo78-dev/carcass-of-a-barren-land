// Full Dual-Transport Multiplayer Engine for «جيفة القحل» (v1.6.0)
// Supports:
//   1) ONLINE Remote Co-Op (Internet): WebRTC Direct P2P DataChannel (low ping on same ISP/region)
//      + reliable HTTPS Signaling/Relay fallback (requires Linked Account + Unique Username).
//   2) OFFLINE / LAN Local Co-Op (Same Wi-Fi Router or Phone Hotspot — ZERO Internet required!):
//      Native Android UDP Auto-Discovery (45911) + Direct Low-Latency UDP State/Chat/Voice (45912)
//      (works for BOTH Linked Accounts AND Unlinked Guest Accounts!).
//   3) Friends System (Copy ID, Native Share, Add by Join Link, Add by ID/Username),
//      Top-Right Live World Invites (Accept -> Loading Screen -> Friend's World),
//      Live Text Chat & Real-Time Microphone Voice Chat (Lobby + World), & 3D Remote Teammates!

import * as THREE from 'three';
import { getOutfit, DEFAULT_PLAYER_NAME, buildSpecOpsOperatorRig } from './lobby.js';
import { createThirdPersonWeaponHolder } from './player.js';
import { isWeaponGLBLoaded } from './glb.js';
import { lerp, clamp, solveArmIK } from './utils.js';
import { tr } from './i18n.js';

const FRIENDS_KEY = 'zs_friends_v1';
const SIGNAL_BASE = 'https://ntfy.sh';
const INBOX_PREFIX = 'jeefat_al_qahl_inbox_v1_';
const ROOM_PREFIX = 'jeefat_al_qahl_room_v1_';
const NTFY_MAX_BYTES = 3600; // ntfy.sh silently converts bodies >4096B into attachment.json!
const MQTT_BROKERS = [
  'wss://broker.hivemq.com:8884/mqtt',
  'wss://broker.emqx.io:8084/mqtt',
];
const MQTT_INBOX_PREFIX = 'jq/v2/inbox/';
const MQTT_ROOM_PREFIX = 'jq/v2/room/';

// Zero-Dependency Real-Time MQTT 3.1.1 over WSS Client (Sub-100ms latency, ZERO HTTP 429, 64KB+ payloads!)
const _utf8Enc = typeof TextEncoder === 'function' ? new TextEncoder() : null;
const _utf8Dec = typeof TextDecoder === 'function' ? new TextDecoder('utf-8') : null;

function _encUtf8(str) {
  if (_utf8Enc) return _utf8Enc.encode(str);
  const out = [];
  for (let i = 0; i < str.length; i++) {
    let c = str.charCodeAt(i);
    if (c < 0x80) out.push(c);
    else if (c < 0x800) out.push(0xc0 | (c >> 6), 0x80 | (c & 0x3f));
    else out.push(0xe0 | (c >> 12), 0x80 | ((c >> 6) & 0x3f), 0x80 | (c & 0x3f));
  }
  return new Uint8Array(out);
}

function _decUtf8(bytes) {
  if (_utf8Dec) return _utf8Dec.decode(bytes);
  let s = '';
  for (let i = 0; i < bytes.length; i++) s += String.fromCharCode(bytes[i]);
  return s;
}

function _mqttVarInt(n) {
  const out = [];
  do {
    let b = n % 128;
    n = Math.floor(n / 128);
    if (n > 0) b |= 0x80;
    out.push(b);
  } while (n > 0);
  return out;
}

function _mqttStr(s) {
  const b = _encUtf8(String(s || ''));
  const out = new Uint8Array(2 + b.length);
  out[0] = (b.length >> 8) & 0xff;
  out[1] = b.length & 0xff;
  out.set(b, 2);
  return out;
}

function _concatU8(parts) {
  let total = 0;
  for (const p of parts) total += p.length;
  const out = new Uint8Array(total);
  let off = 0;
  for (const p of parts) { out.set(p, off); off += p.length; }
  return out;
}

export class MqttRealtimeTransport {
  constructor(onMessage, onStateChange = null) {
    this.onMessage = onMessage;
    this.onStateChange = onStateChange;
    this.ws = null;
    this.connected = false;
    this.brokerIdx = 0;
    this.topics = new Set();
    this._pid = 1;
    this._rxBuf = new Uint8Array(0);
    this._outQueue = [];
    this._pingTimer = null;
    this._connectTimer = null;
    this._reconnectTimer = null;
    this._lastRxMs = 0;
    this._closedManually = false;
  }

  isConnected() {
    return !!(this.connected && this.ws && this.ws.readyState === 1);
  }

  ensureConnected() {
    if (typeof WebSocket !== 'function') return;
    if (this.ws && (this.ws.readyState === 0 || this.ws.readyState === 1)) return;
    this._closedManually = false;
    this._connectNow();
  }

  reconnectNow() {
    this._clearTimers();
    try { if (this.ws) this.ws.close(); } catch {}
    this.ws = null;
    this.connected = false;
    this._closedManually = false;
    this._connectNow();
  }

  _clearTimers() {
    if (this._pingTimer) { clearInterval(this._pingTimer); this._pingTimer = null; }
    if (this._connectTimer) { clearTimeout(this._connectTimer); this._connectTimer = null; }
    if (this._reconnectTimer) { clearTimeout(this._reconnectTimer); this._reconnectTimer = null; }
  }

  _connectNow() {
    if (typeof WebSocket !== 'function' || this._closedManually) return;
    this._clearTimers();
    const url = MQTT_BROKERS[this.brokerIdx % MQTT_BROKERS.length];
    try {
      const ws = new WebSocket(url, ['mqtt']);
      ws.binaryType = 'arraybuffer';
      this.ws = ws;
      this.connected = false;
      this._rxBuf = new Uint8Array(0);

      this._connectTimer = setTimeout(() => {
        if (!this.connected && this.ws === ws) {
          this.brokerIdx = (this.brokerIdx + 1) % MQTT_BROKERS.length;
          try { ws.close(); } catch {}
        }
      }, 4800);

      ws.onopen = () => {
        if (this.ws !== ws) return;
        const cid = 'jq_' + Math.random().toString(36).slice(2, 10) + '_' + (Date.now() % 10000);
        const body = _concatU8([_mqttStr('MQTT'), new Uint8Array([4, 2, 0, 25]), _mqttStr(cid)]);
        const pkt = _concatU8([new Uint8Array([0x10, ..._mqttVarInt(body.length)]), body]);
        try { ws.send(pkt); } catch {}
      };

      ws.onmessage = (ev) => {
        if (this.ws !== ws) return;
        this._lastRxMs = Date.now();
        const chunk = ev.data instanceof ArrayBuffer ? new Uint8Array(ev.data) : new Uint8Array(0);
        if (!chunk.length) return;
        this._rxBuf = this._rxBuf.length ? _concatU8([this._rxBuf, chunk]) : chunk;
        this._drainRx();
      };

      ws.onerror = () => {
        if (this.ws !== ws) return;
        if (!this.connected) this.brokerIdx = (this.brokerIdx + 1) % MQTT_BROKERS.length;
      };

      ws.onclose = () => {
        if (this.ws !== ws) return;
        const wasConnected = this.connected;
        this.connected = false;
        this.ws = null;
        this._clearTimers();
        if (wasConnected && this.onStateChange) {
          try { this.onStateChange(false); } catch {}
        }
        if (!this._closedManually) {
          this._reconnectTimer = setTimeout(() => this._connectNow(), wasConnected ? 1500 : 2800);
        }
      };
    } catch {
      this.brokerIdx = (this.brokerIdx + 1) % MQTT_BROKERS.length;
      this._reconnectTimer = setTimeout(() => this._connectNow(), 3000);
    }
  }

  _drainRx() {
    while (this._rxBuf.length >= 2) {
      const b0 = this._rxBuf[0];
      let mult = 1, remLen = 0, idx = 1, complete = false;
      while (idx < this._rxBuf.length && idx <= 4) {
        const b = this._rxBuf[idx++];
        remLen += (b & 0x7f) * mult;
        mult *= 128;
        if ((b & 0x80) === 0) { complete = true; break; }
      }
      if (!complete) return;
      const totalLen = idx + remLen;
      if (this._rxBuf.length < totalLen) return;

      const pktType = b0 >> 4;
      const flags = b0 & 0x0f;
      const body = this._rxBuf.subarray(idx, totalLen);
      this._rxBuf = totalLen < this._rxBuf.length ? this._rxBuf.slice(totalLen) : new Uint8Array(0);

      if (pktType === 2) { // CONNACK
        if (this._connectTimer) { clearTimeout(this._connectTimer); this._connectTimer = null; }
        this.connected = true;
        this._lastRxMs = Date.now();
        for (const t of this.topics) this._sendSubscribe(t);
        while (this._outQueue.length > 0 && this.isConnected()) {
          const item = this._outQueue.shift();
          this._sendPublish(item.topic, item.payload);
        }
        this._pingTimer = setInterval(() => {
          if (!this.isConnected()) return;
          if (Date.now() - this._lastRxMs > 45000) {
            this.reconnectNow();
            return;
          }
          try { this.ws.send(new Uint8Array([0xc0, 0x00])); } catch {}
        }, 18000);
        if (this.onStateChange) {
          try { this.onStateChange(true); } catch {}
        }
      } else if (pktType === 3) { // PUBLISH
        if (body.length >= 2) {
          const tLen = (body[0] << 8) | body[1];
          const qos = (flags >> 1) & 3;
          const pOff = 2 + tLen + (qos > 0 ? 2 : 0);
          if (pOff <= body.length) {
            const topic = _decUtf8(body.subarray(2, 2 + tLen));
            const payload = _decUtf8(body.subarray(pOff));
            if (this.onMessage) {
              try { this.onMessage(topic, payload); } catch {}
            }
          }
        }
      }
    }
  }

  _sendSubscribe(topic) {
    if (!this.isConnected()) return;
    const pid = this._pid = (this._pid % 65000) + 1;
    const body = _concatU8([new Uint8Array([(pid >> 8) & 0xff, pid & 0xff]), _mqttStr(topic), new Uint8Array([0])]);
    const pkt = _concatU8([new Uint8Array([0x82, ..._mqttVarInt(body.length)]), body]);
    try { this.ws.send(pkt); } catch {}
  }

  _sendUnsubscribe(topic) {
    if (!this.isConnected()) return;
    const pid = this._pid = (this._pid % 65000) + 1;
    const body = _concatU8([new Uint8Array([(pid >> 8) & 0xff, pid & 0xff]), _mqttStr(topic)]);
    const pkt = _concatU8([new Uint8Array([0xa2, ..._mqttVarInt(body.length)]), body]);
    try { this.ws.send(pkt); } catch {}
  }

  _sendPublish(topic, payloadStr) {
    if (!this.isConnected()) return false;
    const body = _concatU8([_mqttStr(topic), _encUtf8(payloadStr)]);
    const pkt = _concatU8([new Uint8Array([0x30, ..._mqttVarInt(body.length)]), body]);
    try { this.ws.send(pkt); return true; } catch { return false; }
  }

  subscribe(topic) {
    if (!topic) return;
    const isNew = !this.topics.has(topic);
    this.topics.add(topic);
    this.ensureConnected();
    if (isNew && this.isConnected()) this._sendSubscribe(topic);
  }

  unsubscribe(topic) {
    if (!topic || !this.topics.has(topic)) return;
    this.topics.delete(topic);
    if (this.isConnected()) this._sendUnsubscribe(topic);
  }

  publish(topic, payloadStr, queueIfOffline = false) {
    if (!topic) return false;
    if (this.isConnected()) return this._sendPublish(topic, payloadStr);
    this.ensureConnected();
    if (queueIfOffline) {
      this._outQueue.push({ topic, payload: payloadStr });
      if (this._outQueue.length > 24) this._outQueue.shift();
    }
    return false;
  }

  close() {
    this._closedManually = true;
    this._clearTimers();
    this.connected = false;
    try { if (this.ws) this.ws.close(); } catch {}
    this.ws = null;
  }
}
const ICE_SERVERS = [
  { urls: 'stun:stun.l.google.com:19302' },
  { urls: 'stun:stun1.l.google.com:19302' },
];

export function cleanTopicId(raw) {
  return String(raw || '').replace(/[^a-zA-Z0-9_-]/g, '').toLowerCase().slice(0, 32);
}

export function normalizePlayerName(name) {
  return String(name || '')
    .trim()
    .replace(/\s+/g, ' ')
    .toLowerCase();
}

export function suggestUniqueNames(baseName, takenSet) {
  const clean = String(baseName || 'لاعب').trim().replace(/\s+/g, '_').slice(0, 14) || 'Player';
  const out = [];
  for (let i = 0; i < 16 && out.length < 3; i++) {
    const num = Math.floor(10 + Math.random() * 989);
    const cand = `${clean}_${num}`.slice(0, 20);
    if (!takenSet.has(normalizePlayerName(cand)) && !out.includes(cand)) {
      out.push(cand);
    }
  }
  return out;
}

// Strict Global Unique Username Validation:
// Rejects any name matching another player's name (case-insensitive) until changed or numbers are added!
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
    const taken = new Set([norm]);
    return {
      ok: false,
      reason: 'default_name',
      message: '⚠️ يرجى تغيير الاسم الافتراضي «أسم لاعب» واختيار اسم فريد خاص بك للدخول للأونلاين.',
      suggestions: suggestUniqueNames('ناجي', taken),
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
      message: `⚠️ الاسم «${trimmed}» مستخدم بالفعل من لاعب آخر! غيّر الاسم أو أضف أرقاماً مثل (${suggestions.slice(0, 2).join(' أو ')}) ليتم قبوله.`,
    };
  }
  return { ok: true, name: trimmed };
}

export function buildShareJoinLink(profile = {}, room = null, localIp = '') {
  const params = new URLSearchParams();
  params.set('id', String(profile.id || 'JQ-100001'));
  params.set('name', String(profile.name || DEFAULT_PLAYER_NAME).slice(0, 20));
  if (room && room.roomCode) params.set('room', String(room.roomCode));
  if (room && room.worldSeed) params.set('seed', String(room.worldSeed));
  if (room && room.worldName) params.set('world', String(room.worldName).slice(0, 28));
  if (localIp) params.set('ip', String(localIp));
  return `jeefatalqahl://join?${params.toString()}`;
}

export function parseShareJoinLink(raw) {
  if (!raw || typeof raw !== 'string') return null;
  const txt = raw.trim();
  const match = txt.match(/jeefatalqahl:\/\/join\?[^\s"'<>]+/i);
  const candidate = match ? match[0] : (txt.includes('id=') ? `jeefatalqahl://join?${txt.replace(/^[?]+/, '')}` : '');
  if (!candidate) return null;
  try {
    const qIdx = candidate.indexOf('?');
    const qs = qIdx >= 0 ? candidate.slice(qIdx + 1) : '';
    const p = new URLSearchParams(qs);
    const id = (p.get('id') || '').trim().slice(0, 24);
    if (!id || id.length < 3) return null;
    return {
      id,
      name: (p.get('name') || 'صديق').trim().slice(0, 22),
      roomCode: (p.get('room') || '').trim().slice(0, 24),
      worldSeed: parseInt(p.get('seed') || '0', 10) || 0,
      worldName: (p.get('world') || '').trim().slice(0, 28),
      lanIp: (p.get('ip') || '').trim().slice(0, 40),
    };
  } catch {
    return null;
  }
}

// Re-uses non-blocking AndroidBridge.rankingsServerRequest (already allows https://ntfy.sh/) or fetch
let _mpReqSeq = 1;
const _mpPending = new Map();

async function signalHttp(url, method = 'GET', body = '') {
  let bridgeRes = null;
  try {
    const br = typeof window !== 'undefined' && window.AndroidBridge;
    if (br && typeof br.rankingsServerRequest === 'function') {
      if (!window.__mpRankCbHooked) {
        window.__mpRankCbHooked = true;
        const prevCb = window.__onRankServerResp || null;
        window.__onRankServerResp = (reqId, status, text) => {
          if (reqId && String(reqId).startsWith('mp_')) {
            const fn = _mpPending.get(reqId);
            if (fn) {
              _mpPending.delete(reqId);
              fn({ ok: status >= 200 && status < 300, status, text: text || '' });
            }
            return;
          }
          if (prevCb) prevCb(reqId, status, text);
        };
      }
      const id = `mp_${_mpReqSeq++}`;
      bridgeRes = await new Promise((resolve) => {
        const timer = setTimeout(() => {
          _mpPending.delete(id);
          resolve({ ok: false, status: 0, text: '' });
        }, 7000);
        _mpPending.set(id, (res) => {
          clearTimeout(timer);
          resolve(res);
        });
        br.rankingsServerRequest(id, url, method, body || '');
      });
      if (bridgeRes && (bridgeRes.ok || (bridgeRes.status >= 400 && bridgeRes.status < 500))) {
        return bridgeRes;
      }
    }
  } catch {}

  if (typeof fetch === 'function') {
    try {
      const headers = {};
      if (method === 'POST' && url.startsWith('https://ntfy.sh/')) {
        headers.Cache = 'yes';
        headers['Content-Type'] = 'text/plain; charset=utf-8';
      }
      const resp = await fetch(url, {
        method,
        headers,
        body: method !== 'GET' && body ? body : undefined,
      });
      const text = resp.ok ? await resp.text() : '';
      return { ok: resp.ok, status: resp.status, text };
    } catch {
      return bridgeRes || { ok: false, status: 0, text: '' };
    }
  }
  return bridgeRes || { ok: false, status: 0, text: '' };
}

function makeNameTagSprite(name, avatar) {
  let tex = null;
  let ctx = null;
  let canvas = null;
  try {
    if (typeof document !== 'undefined' && document.createElement) {
      canvas = document.createElement('canvas');
      canvas.width = 256;
      canvas.height = 72;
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
      ctx.beginPath();
      ctx.roundRect(8, 8, 240, 56, 14);
      ctx.fill();
      ctx.stroke();
    } else {
      ctx.fillRect(8, 8, 240, 56);
      if (ctx.strokeRect) ctx.strokeRect(8, 8, 240, 56);
    }

    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 23px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const label = `${speaking ? '🎤 ' : ''}${av || '🪖'} ${String(n || 'لاعب').slice(0, 14)}`;
    ctx.fillText(label, 128, 30);

    // HP Bar
    const pct = Math.max(0, Math.min(1, (hp || 100) / 100));
    ctx.fillStyle = 'rgba(255,255,255,0.2)';
    ctx.fillRect(36, 49, 184, 8);
    ctx.fillStyle = pct > 0.45 ? '#22c55e' : pct > 0.2 ? '#f59e0b' : '#ef4444';
    ctx.fillRect(36, 49, Math.round(184 * pct), 8);
    tex.needsUpdate = true;
  };
  redraw(name, avatar, 100, false);
  return { sprite, redraw };
}

function buildRemoteAvatarRig(outfitId, name, avatar) {
  const op = buildSpecOpsOperatorRig(outfitId || 'ranger', true);
  const tag = makeNameTagSprite(name, avatar);
  op.root.add(tag.sprite);
  op.tag = tag;
  return op;
}

export class MultiplayerManager {
  constructor(G) {
    this.G = G;
    this.friends = [];         // [{ id, name, avatar, outfit, level, addedAt, source }]
    this.friendRequests = [];  // [{ id, name, avatar, level, ts }]
    this.lanPeers = new Map(); // ip -> { ip, id, name, avatar, outfit, level, linked, inWorld, worldName, worldSeed, roomCode, lastSeen }
    this.remotePlayers = new Map(); // id -> { id, name, avatar, outfit, hp, kills, weapon, stance, swimming, pos, targetPos, yaw, targetYaw, lanIp, transport, lastSeen, rig }
    this.chatMessages = [];    // [{ id, senderId, name, text, ts, system }]
    this.unreadChat = 0;
    this.chatOpen = false;

    this.roomCode = null;
    this.roomMode = 'offline'; // 'offline' | 'lan' | 'online' | 'hybrid'
    this.isHost = true;
    this.hostId = null;
    this.hostLanIp = '';
    this.pingMs = 0;
    this._pingSentAt = 0;

    this.pendingInvite = null;
    this.micActive = false;
    this.micLevel = 0;
    this.speakerEnabled = true;
    this.speakingPeers = new Map(); // playerId -> expireMs

    this.netInfo = { online: true, wifi: false, cellular: false, hotspot: false, localIp: '' };
    this._seenMsgIds = new Set();
    // Server-clock-immune ntfy.sh cursors (start with relative window, then advance to exact env.id -> ZERO missed messages!)
    this._inboxSince = '120s';
    this._roomSince = '30s';
    this._inboxAcc = 5.0;
    this._roomPollAcc = 0;
    this._inboxTopic = '';
    this._inboxEs = null;
    this._inboxEsOpen = false;
    this._inboxBackoffUntil = 0;
    this._roomTopic = '';
    this._roomEs = null;
    this._roomEsOpen = false;
    this._roomBackoffUntil = 0;
    this._lastSignalStatus = 0;
    this._stateTxAcc = 0;
    this._zSyncAcc = 0;
    this._pingAcc = 0;
    this._beaconAcc = 0;
    this._netInfoAcc = 0;
    this._pollingInbox = false;
    this._pollingRoom = false;
    this._voiceBatchBuf = [];
    this._voiceBatchTimer = null;
    this._joinedAcked = false;
    this._lastLanRxMs = 0;
    this._lastRtcRxMs = 0;
    this._lastOnlineZSyncMs = 0;
    this._lastMqttFastMs = 0;
    this._lastMqttZSyncMs = 0;
    this._lastNtfyVoiceMs = 0;
    this._lobbyPingAcc = 0;
    this._joiningWorld = false;
    this._pendingWorldSync = null;
    this._lanVoiceRxByPeer = new Map();
    this._mqttInboxTopic = '';
    this._mqttRoomTopic = '';

    // Reusable scratch vectors for remote 2-Bone Arm IK & vehicle seat positioning (zero per-frame GC!)
    this._ikTargetL = new THREE.Vector3();
    this._ikPalmL = new THREE.Vector3();
    this._ikPoleL = new THREE.Vector3(-0.85, -0.45, 0.30);
    this._tmpSeatPos = new THREE.Vector3();

    // WebRTC direct P2P data channels keyed by peerId (for ultra-low ping on same ISP/region!)
    this._rtcPeers = new Map(); // peerId -> { pc, dc, ready, lastRx }
    this._webVoiceStream = null;
    this._webVoiceCtx = null;

    // Primary Real-Time Online Transport (WSS MQTT 3.1.1 — 100ms push, ZERO 429, 64KB+ payloads!)
    this._mqtt = new MqttRealtimeTransport(
      (_topic, payload) => {
        try {
          if (payload && payload.trim().startsWith('{')) {
            this._handlePacket(JSON.parse(payload), '', 'online');
          }
        } catch {}
      },
      (isUp) => {
        if (isUp && this.roomCode) {
          this._syncVoiceTargets();
          if (this.G && this.G.started) this._sendMyStateNow(true);
        }
        this._notifyUI();
      }
    );

    this._loadFriends();
    this._bindNativeCallbacks();
    this._initNativeTransport();
    this._bindLifecycleEvents();
    this._syncMqttSubscriptions();
  }

  _bindLifecycleEvents() {
    if (typeof document !== 'undefined' && document.addEventListener) {
      document.addEventListener('visibilitychange', () => {
        if (!document.hidden) {
          this._refreshNetworkInfo();
          if (this._mqtt && !this._mqtt.isConnected()) this._mqtt.reconnectNow();
          this._syncMqttSubscriptions();
          this._closeInboxStream();
          if (this.roomCode) this._closeRoomStream();
          this.pollInboxNow();
          if (this.roomCode) this._ensureRoomStream();
        }
      });
    }
    if (typeof window !== 'undefined' && window.addEventListener) {
      window.addEventListener('online', () => {
        this._refreshNetworkInfo();
        if (this._mqtt && !this._mqtt.isConnected()) this._mqtt.reconnectNow();
        this._syncMqttSubscriptions();
        this.pollInboxNow();
        if (this.roomCode) this._ensureRoomStream();
      });
      window.addEventListener('pagehide', () => {
        this._closeInboxStream();
        this._closeRoomStream();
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
    for (const lp of this.lanPeers.values()) {
      map.set(lp.id, { id: lp.id, name: lp.name, avatar: lp.avatar, level: lp.level || 1, lanIp: lp.ip, inWorld: lp.inWorld, worldName: lp.worldName, roomCode: lp.roomCode, source: 'lan' });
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

  // Strict Rule: Remote Internet Online requires Linked Account (Google/Discord/GitHub) + Unique Custom Name!
  // Same Wi-Fi / Hotspot LAN works for EVERYONE (Linked OR Unlinked Guest, WITH OR WITHOUT Internet)!
  checkOnlineEligibility() {
    const linked = !!(this.G && this.G.account && this.G.account.isLinked());
    if (!linked) {
      return {
        ok: false,
        reason: 'not_linked',
        message: '🔒 اللعب عن بُعد (عبر الإنترنت) متاح فقط للحسابات المربوطة (Google / Discord / GitHub). أما إذا كنتما على نفس الواي فاي أو نقطة الاتصال فيمكنكم اللعب معاً فوراً من تبويب «📶 واي فاي محلي» حتى بدون ربط حساب!',
      };
    }
    const nameCheck = this.validateName(this._myProfile().name, true);
    if (!nameCheck.ok) return nameCheck;
    return { ok: true };
  }

  _bindNativeCallbacks() {
    if (typeof window === 'undefined') return;
    window.__onLanPeer = (ip, json) => this._handleLanBeacon(ip, json);
    window.__onLanPacket = (ip, json) => this._handleLanPacket(ip, json);
    window.__onLocalVoiceChunk = (b64, level) => this._handleLocalVoiceChunk(b64, level);
    window.__onPeerSpeaking = (senderId) => {
      if (senderId) {
        const now = Date.now();
        this._lanVoiceRxByPeer.set(senderId, now);
        this._lastLanRxMs = now;
      }
      this._markSpeaking(senderId);
    };
    window.__onVoiceMicState = (active, err) => {
      this.micActive = !!active;
      if (this.micActive) this._syncVoiceTargets();
      if (err && this.G.ui) this.G.ui.toast(`🎤 ${err}`);
      this._notifyUI();
    };
    window.__onDeepLinkJoin = (url) => this.handleIncomingJoinLink(url);
  }

  _initNativeTransport() {
    const br = typeof window !== 'undefined' && window.AndroidBridge;
    const me = this._myProfile();
    this._refreshNetworkInfo();
    if (br) {
      try { if (typeof br.setLocalPlayerId === 'function') br.setLocalPlayerId(me.id); } catch {}
      try { if (typeof br.lanStart === 'function') br.lanStart(this._buildLanBeaconJson()); } catch {}
      try {
        if (typeof br.consumePendingJoinLink === 'function') {
          const pending = br.consumePendingJoinLink();
          if (pending) setTimeout(() => this.handleIncomingJoinLink(pending), 400);
        }
      } catch {}
    }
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

  _buildLanBeaconJson() {
    const me = this._myProfile();
    return JSON.stringify({
      app: 'JQ',
      id: me.id,
      name: me.name,
      avatar: me.avatar,
      outfit: me.outfit,
      level: me.level,
      linked: me.linked,
      inWorld: !!(this.G && this.G.started),
      worldName: (this.G && this.G.activeWorld && this.G.activeWorld.name) || '',
      worldSeed: (this.G && this.G.seed) || 0,
      roomCode: this.roomCode || '',
      ts: Date.now(),
    });
  }

  updateLanBeacon() {
    const br = typeof window !== 'undefined' && window.AndroidBridge;
    const me = this._myProfile();
    if (br) {
      try { if (typeof br.setLocalPlayerId === 'function') br.setLocalPlayerId(me.id); } catch {}
      try { if (typeof br.lanUpdateBeacon === 'function') br.lanUpdateBeacon(this._buildLanBeaconJson()); } catch {}
    }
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
    const text = `⚔️ تعال العب معي «جيفة القحل»!\n👤 اسمي: ${me.name}\n🆔 المعرّف: ${me.id}${this.roomCode ? `\n🏠 رمز الغرفة: ${this.roomCode}` : ''}\n🔗 رابط الانضمام المباشر:\n${link}`;
    const br = typeof window !== 'undefined' && window.AndroidBridge;
    if (br && typeof br.shareText === 'function') {
      try {
        br.shareText('دعوة للعب جيفة القحل', text);
        return true;
      } catch {}
    }
    if (typeof navigator !== 'undefined' && navigator.share) {
      try {
        navigator.share({ title: 'جيفة القحل', text });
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
      lanIp: rec.lanIp || (idx >= 0 ? this.friends[idx].lanIp : '') || '',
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
    const isLanPeer = !!parsed.lanIp && (this.lanPeers.has(parsed.lanIp) || !this.netInfo.online);
    if (!isLanPeer) {
      const elig = this.checkOnlineEligibility();
      if (!elig.ok) return elig;
    }

    this._upsertFriend({
      id: parsed.id,
      name: parsed.name,
      lanIp: parsed.lanIp,
      source: isLanPeer ? 'lan' : 'link',
    });

    // Notify the friend over Online Inbox / LAN so we appear on their list too
    this._sendInboxPacket(parsed.id, {
      type: 'friend_req',
      fromId: me.id,
      fromName: me.name,
      fromAvatar: me.avatar,
      fromOutfit: me.outfit,
      fromLevel: me.level,
      ts: Date.now(),
    }, parsed.lanIp);

    // If the link includes an active room, prompt/show invite immediately!
    if (parsed.roomCode) {
      this._presentIncomingInvite({
        fromId: parsed.id,
        fromName: parsed.name,
        fromAvatar: '🪖',
        roomCode: parsed.roomCode,
        inWorld: !!parsed.worldSeed,
        worldName: parsed.worldName || `عالم ${parsed.name}`,
        worldSeed: parsed.worldSeed || 123456,
        lanIp: parsed.lanIp || '',
        transport: parsed.lanIp ? 'lan' : 'online',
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

    // Search LAN peers first (allows adding same-WiFi friends even offline or as guest!)
    let lanMatch = null;
    for (const lp of this.lanPeers.values()) {
      if (String(lp.id).toLowerCase() === qLower || normalizePlayerName(lp.name) === qNorm) {
        lanMatch = lp;
        break;
      }
    }
    if (lanMatch) {
      this._upsertFriend({
        id: lanMatch.id, name: lanMatch.name, avatar: lanMatch.avatar,
        outfit: lanMatch.outfit, level: lanMatch.level, lanIp: lanMatch.ip, source: 'lan',
      });
      this._sendLan(lanMatch.ip, {
        type: 'friend_req',
        fromId: me.id, fromName: me.name, fromAvatar: me.avatar, fromOutfit: me.outfit, fromLevel: me.level,
        ts: Date.now(),
      });
      return { ok: true, friend: lanMatch, message: `📶 تمت إضافة «${lanMatch.name}» من نفس شبكة الواي فاي!` };
    }

    // Remote Online lookup requires Linked Account + Unique Name
    const elig = this.checkOnlineEligibility();
    if (!elig.ok) return elig;

    if (qLower === me.id.toLowerCase() || qNorm === normalizePlayerName(me.name)) {
      return { ok: false, message: '⚠️ لا يمكنك إضافة نفسك كصديق!' };
    }

    // Search global real players synced from Rankings server
    let match = null;
    if (this.G.rankings && this.G.rankings.peers) {
      for (const p of this.G.rankings.peers.values()) {
        if (String(p.id).toLowerCase() === qLower || normalizePlayerName(p.name) === qNorm) {
          match = p;
          break;
        }
      }
    }

    // Direct Player ID format (JQ-xxxxxx or bare 5-7 digits) works even if peer wasn't cached yet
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
    this._upsertFriend({ id: req.id, name: req.name, avatar: req.avatar, outfit: req.outfit, level: req.level, lanIp: req.lanIp || '', source: req.lanIp ? 'lan' : 'online' });
    const me = this._myProfile();
    this._sendInboxPacket(req.id, {
      type: 'friend_acc', fromId: me.id, fromName: me.name, fromAvatar: me.avatar, fromOutfit: me.outfit, fromLevel: me.level, ts: Date.now(),
    }, req.lanIp || '');
    if (this.G.ui) this.G.ui.toast(`🤝 أصبح «${req.name}» الآن في قائمة أصدقائك!`);
    this._notifyUI();
  }

  declineFriendRequest(reqId) {
    this.friendRequests = this.friendRequests.filter(r => r.id !== reqId);
    this._notifyUI();
  }

  // ---------- Room Hosting, Sending Invites & Accepting Invites into Friend's World ----------

  ensureHostRoom() {
    if (this.roomCode) return this.roomCode;
    const me = this._myProfile();
    const room = this.G.coop ? this.G.coop.createRoom(this.G.activeWorld) : { roomCode: 'SQ-' + Math.random().toString(36).slice(2, 7).toUpperCase() };
    this.roomCode = room.roomCode;
    this.isHost = true;
    this.hostId = me.id;
    this.hostLanIp = this.netInfo.localIp || '';
    this.roomMode = this._isOnlineSignalReady() ? 'hybrid' : 'lan';
    this._roomSince = '15s';
    this._syncMqttSubscriptions();
    this.updateLanBeacon();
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
    this._closeAllRtc();
    this._closeRoomStream();
    this.roomCode = null;
    this._pendingWorldSync = null;
    this._joiningWorld = false;
    this._syncMqttSubscriptions();
    this.roomMode = 'offline';
    this.isHost = true;
    this.hostId = me.id;
    this.hostLanIp = '';
    this.pingMs = 0;
    this._syncVoiceTargets();
    this.updateLanBeacon();
    if (this.G.lobby && this.G.lobby.syncSquadMembers) this.G.lobby.syncSquadMembers([]);
    if (this.G.ui) {
      if (this.G.ui.renderSquadKillBar) this.G.ui.renderSquadKillBar();
      if (!silent) this.G.ui.toast('🚪 غادرت الغرفة الجماعية');
    }
    this._notifyUI();
  }

  async sendGameInvite(target, forceLan = false) {
    if (!target || !target.id) return { ok: false, message: '⚠️ صديق غير صالح' };
    const liveLanPeer = this._findLanPeerById(target.id);
    const lanPeer = liveLanPeer || (forceLan && target.lanIp ? { ip: target.lanIp } : null);
    const useLan = !!(forceLan || liveLanPeer);
    const canOnline = this._isOnlineSignalReady();

    if (!useLan) {
      const elig = this.checkOnlineEligibility();
      if (!elig.ok) return elig;
    }

    const code = this.ensureHostRoom();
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
      lanIp: this.netInfo.localIp || '',
      transport: useLan ? (canOnline ? 'hybrid' : 'lan') : 'online',
      ts: Date.now(),
    };

    let sentLan = false;
    if (lanPeer && lanPeer.ip) {
      this._sendLan(lanPeer.ip, pkt);
      sentLan = true;
    }
    let sentOnline = false;
    if (canOnline && (!forceLan || me.linked)) {
      sentOnline = await this._sendInboxPacket(target.id, pkt);
    }
    this.roomMode = canOnline ? (sentLan ? 'hybrid' : 'online') : 'lan';
    this._ensureRoomStream();

    if (!sentLan && !sentOnline) {
      const errHint = this._lastSignalStatus === 429
        ? 'الخادم مزدحم مؤقتاً — انتظر 5 ثوانٍ وحاول مجدداً'
        : 'تحقق من اتصال الإنترنت لديك وحاول مرة أخرى';
      return { ok: false, message: `⚠️ فشل إرسال الدعوة إلى «${target.name || target.id}»: ${errHint}` };
    }

    this._addSystemChat(`📩 تم إرسال دعوة انضمام إلى «${target.name || target.id}»`);
    this._notifyUI();
    return {
      ok: true,
      message: sentLan && sentOnline
        ? `📶🌐 تم إرسال الدعوة (محلي + أونلاين) إلى «${target.name}»!`
        : sentLan
          ? `📶 تم إرسال دعوة فورية عبر الواي فاي المحلي إلى «${target.name}»!`
          : `📩 تم إرسال دعوة أونلاين إلى «${target.name}»! بانتظار قبوله...`,
    };
  }

  // Direct manual LAN IP join fallback (in case router disables UDP broadcast)
  connectLanByIp(ipRaw) {
    const ip = String(ipRaw || '').trim();
    if (!/^\d{1,3}(\.\d{1,3}){3}$/.test(ip)) {
      return { ok: false, message: '⚠️ أدخل عنوان IP محلي صحيح مثل 192.168.1.5' };
    }
    const me = this._myProfile();
    this._sendLan(ip, {
      type: 'lan_hello',
      fromId: me.id, fromName: me.name, fromAvatar: me.avatar, fromOutfit: me.outfit,
      level: me.level, linked: me.linked, inWorld: !!(this.G && this.G.started),
      worldName: (this.G && this.G.activeWorld && this.G.activeWorld.name) || '',
      worldSeed: (this.G && this.G.seed) || 0,
      roomCode: this.roomCode || '',
      ts: Date.now(),
    });
    return { ok: true, message: `📶 جاري الاتصال بالجهاز ${ip} على نفس الشبكة...` };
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

    const isLan = !!(inv.lanIp && (inv.transport === 'lan' || inv.transport === 'hybrid' || this.lanPeers.has(inv.lanIp) || !this._isOnlineSignalReady()));
    if (!isLan) {
      const elig = this.checkOnlineEligibility();
      if (!elig.ok) {
        if (this.G.ui) this.G.ui.toast(elig.message);
        return false;
      }
    }

    const me = this._myProfile();
    this.roomCode = inv.roomCode;
    this.isHost = false;
    this.hostId = inv.fromId;
    this.hostLanIp = isLan ? inv.lanIp : '';
    // Keep hybrid mode whenever internet is available so AP-isolated Wi-Fi routers NEVER drop chat/voice/positions!
    this.roomMode = isLan ? (this._isOnlineSignalReady() ? 'hybrid' : 'lan') : 'online';
    this._roomSince = '30s';
    this._roomBackoffUntil = 0;
    this._joinedAcked = false;
    this._pendingWorldSync = null;
    this._syncMqttSubscriptions();
    this._ensureRoomStream();

    // Register host as a remote teammate immediately WITH exact hostPos so they appear on frame 1!
    const hostRp = this._ensureRemotePlayer(inv.fromId, {
      name: inv.fromName, avatar: inv.fromAvatar || '🪖', outfit: inv.fromOutfit || 'ranger',
      lanIp: inv.lanIp || '', transport: this.roomMode, isHost: true,
    });
    if (hostRp && inv.hostPos && Number.isFinite(inv.hostPos.x) && Number.isFinite(inv.hostPos.z)) {
      hostRp.pos.set(inv.hostPos.x, inv.hostPos.y || 0, inv.hostPos.z);
      hostRp.targetPos.copy(hostRp.pos);
      hostRp.hasPos = true;
    }
    this._upsertFriend({
      id: inv.fromId, name: inv.fromName, avatar: inv.fromAvatar || '🪖',
      outfit: inv.fromOutfit || 'ranger', lanIp: inv.lanIp || '', source: isLan ? 'lan' : 'online',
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
      lanIp: this.netInfo.localIp || '',
      ts: Date.now(),
    };
    this._syncLobbySquad();
    this._broadcastRoomPacket(joinPkt, false);
    if (this.hostLanIp) this._sendLan(this.hostLanIp, joinPkt);
    // Dual-path guarantee: mirror join directly to Host's Inbox so Host NEVER misses it!
    if (this._isOnlineSignalReady()) {
      this._sendInboxPacket(inv.fromId, joinPkt, this.hostLanIp);
      setTimeout(() => {
        if (this.roomCode === inv.roomCode && !this._joinedAcked) {
          this._broadcastRoomPacket({ ...joinPkt, msgId: `${me.id}_jr1_${Date.now()}`, ts: Date.now() }, false);
          this._sendInboxPacket(inv.fromId, { ...joinPkt, msgId: `${me.id}_ji1_${Date.now()}`, ts: Date.now() }, this.hostLanIp);
        }
      }, 1800);
      setTimeout(() => {
        if (this.roomCode === inv.roomCode && !this._joinedAcked) {
          this._broadcastRoomPacket({ ...joinPkt, msgId: `${me.id}_jr2_${Date.now()}`, ts: Date.now() }, false);
          this._sendInboxPacket(inv.fromId, { ...joinPkt, msgId: `${me.id}_ji2_${Date.now()}`, ts: Date.now() }, this.hostLanIp);
        }
      }, 4200);
    }

    // Try WebRTC direct P2P channel with host for lowest internet ping!
    if (this._isOnlineSignalReady() && typeof RTCPeerConnection === 'function') {
      this._startWebRtcOffer(inv.fromId);
    }

    this._syncVoiceTargets();
    this.updateLanBeacon();
    this._addSystemChat(`✅ انضممت مع «${inv.fromName}» (${isLan ? '📶 واي فاي محلي' : '🌐 أونلاين'})`);
    this._notifyUI();

    // If friend is ALREADY inside a world -> show loading bar & enter their exact world right next to them!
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
      const pkt = { type: 'invite_decline', fromId: me.id, name: me.name, roomCode: inv.roomCode, ts: Date.now() };
      if (inv.lanIp) this._sendLan(inv.lanIp, pkt);
    }
  }

  // Called by Host in main.js when creating/loading a world while teammates are in the Lobby squad
  notifySquadWorldStart() {
    if (!this.roomCode || !this.isHost || !this.G.activeWorld) return;
    const me = this._myProfile();
    const pkt = {
      type: 'world_start',
      msgId: `${me.id}_ws_${Date.now()}`,
      fromId: me.id,
      fromName: me.name,
      fromAvatar: me.avatar,
      fromOutfit: me.outfit,
      roomCode: this.roomCode,
      inWorld: true,
      worldName: this.G.activeWorld.name || `عالم ${me.name}`,
      worldSeed: this.G.seed || 123456,
      worldDay: this.G.sky ? this.G.sky.day : 1,
      worldTime: this.G.sky ? this.G.sky.time : 0.3,
      hostPos: this.G.player ? { x: Math.round(this.G.player.pos.x * 100) / 100, y: Math.round(this.G.player.pos.y * 100) / 100, z: Math.round(this.G.player.pos.z * 100) / 100 } : null,
      lanIp: this.netInfo.localIp || '',
      transport: this.roomMode,
      ts: Date.now(),
    };
    this._broadcastRoomPacket(pkt, false);
    if (this._isOnlineSignalReady()) {
      for (const rp of this.remotePlayers.values()) {
        this._sendInboxPacket(rp.id, pkt, rp.lanIp || '');
      }
    }
    this.updateLanBeacon();
  }

  _sendMyStateNow(reliable = false) {
    if (!this.roomCode || !this.G.started || !this.G.player) return;
    const me = this._myProfile();
    const p = this.G.player;
    const v = p.vehicle;
    const vi = v && v.netId !== undefined ? v.netId : -1;
    const vs = p.vehSeat === 'passenger' ? 1 : 0;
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
      k: (this.G.zombies && this.G.zombies.kills) || 0,
      st: p.stance || 'stand',
      sw: !!p.swimming,
      w: (this.G.weapons && this.G.weapons.current) || 'hands',
      vi,
      vs,
      vl,
      day: (this.isHost && this.G.sky) ? this.G.sky.day : 0,
      tm: (this.isHost && this.G.sky) ? Number(this.G.sky.time.toFixed(3)) : 0,
      lanIp: this.netInfo.localIp || '',
    };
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
    this.updateLanBeacon();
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
          lanIp: this.netInfo.localIp || '',
          ts: Date.now(),
        };
        if (this.hostLanIp) this._sendLan(this.hostLanIp, readyPkt);
        this._broadcastRoomPacket(readyPkt, false);
      }
    }
    this.updateLanBeacon();
    this._notifyUI();
  }

  onLeaveWorld() {
    for (const rp of this.remotePlayers.values()) {
      rp.rig = null;
    }
    this.updateLanBeacon();
    this._syncLobbySquad();
    this._notifyUI();
  }

  // ---------- Live Text Chat & Real-Time Microphone Voice Chat (Lobby + World) ----------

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
      // Mirror chat to teammates' inboxes when on online relay so messages NEVER drop!
      if (this._isOnlineSignalReady() && this.remotePlayers.size > 0) {
        const hasFast = (this._mqtt && this._mqtt.isConnected()) || (Date.now() - this._lastLanRxMs < 3800) || (Date.now() - this._lastRtcRxMs < 3800);
        if (!hasFast) {
          for (const rp of this.remotePlayers.values()) {
            this._sendInboxPacket(rp.id, msg, rp.lanIp || '');
          }
        }
      }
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
    const lanIps = [];
    for (const rp of this.remotePlayers.values()) {
      if (rp.lanIp && !lanIps.includes(rp.lanIp)) lanIps.push(rp.lanIp);
    }
    if (this.hostLanIp && !lanIps.includes(this.hostLanIp)) lanIps.push(this.hostLanIp);
    // Always enable online voice chunk emission whenever a room is active & internet is available
    // (guarantees clear voice even if LAN router isolates UDP between devices!)
    const hasOnline = !!this.roomCode && (this._isOnlineSignalReady() || this._rtcPeers.size > 0);
    try { br.voiceSetTargets(lanIps.join(','), hasOnline); } catch {}
  }

  _handleLocalVoiceChunk(b64Mulaw, level) {
    this.micLevel = Number(level) || 0;
    const me = this._myProfile();
    if (this.micLevel >= 1) this._markSpeaking(me.id);
    if (!b64Mulaw || !this.roomCode) return;

    const now = Date.now();
    const pkt = { type: 'voice', msgId: `v_${me.id}_${now}_${Math.random().toString(36).slice(2, 5)}`, fromId: me.id, d: b64Mulaw, ts: now };
    const json = JSON.stringify(pkt);
    // 1. Direct WebRTC P2P DataChannel (ultra-low latency when bidirectional!)
    let sentBidirectionalRtc = false;
    for (const rtc of this._rtcPeers.values()) {
      if (rtc.dc && rtc.dc.readyState === 'open') {
        try {
          rtc.dc.send(json);
          if (rtc.lastRx && now - rtc.lastRx < 6500) sentBidirectionalRtc = true;
        } catch {}
      }
    }
    if (sentBidirectionalRtc) return;

    // 2. Real-Time WSS MQTT Room (instant ~100ms voice, ZERO 429, ZERO 4KB truncation!)
    if (this._mqtt && this._mqtt.isConnected() && this._mqttRoomTopic) {
      this._mqtt.publish(this._mqttRoomTopic, json, false);
      return;
    }

    // 3. Fallback ntfy.sh HTTP Relay: strictly 1 chunk (<3600 bytes) per POST so ntfy.sh NEVER turns it into attachment.json!
    if (this._isOnlineSignalReady() && json.length <= NTFY_MAX_BYTES && now - this._lastNtfyVoiceMs >= 520) {
      this._lastNtfyVoiceMs = now;
      this._sendRoomNtfyOnly(pkt, false);
    }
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

  broadcastStructurePlace(type, x, y, z, yaw, mat) {
    if (!this.roomCode) return;
    const me = this._myProfile();
    this._broadcastRoomPacket({
      type: 'struct',
      msgId: `st_${me.id}_${Date.now()}`,
      fromId: me.id,
      sType: type,
      x: Math.round(x * 100) / 100,
      y: Math.round(y * 100) / 100,
      z: Math.round(z * 100) / 100,
      yaw: Math.round(yaw * 100) / 100,
      mat: mat || 'wood',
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

  sendZombieHit(zid, dmg, head = false, kx = 0, kz = 0) {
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
      ts: Date.now(),
    }, false);
  }

  broadcastZombieDeath(zid, killerId = '', head = false) {
    if (!this.roomCode || !this.isHost || !zid || this.remotePlayers.size === 0) return;
    const me = this._myProfile();
    this._broadcastRoomPacket({
      type: 'zdead',
      msgId: `zd_${zid}_${Date.now()}`,
      fromId: me.id,
      zid: Number(zid),
      kid: killerId || me.id,
      head: !!head,
      ts: Date.now(),
    }, false);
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
  broadcastDowned(isDown) {
    if (!this.roomCode) return;
    const me = this._myProfile();
    this._broadcastRoomPacket({ type: 'downed', msgId: `dn_${me.id}_${Date.now()}`, roomCode: this.roomCode, fromId: me.id, name: me.name, downed: !!isDown }, true);
  }
  broadcastRevive(targetId) {
    if (!this.roomCode || !targetId) return;
    const me = this._myProfile();
    this._broadcastRoomPacket({ type: 'revive', msgId: `rv_${me.id}_${Date.now()}`, roomCode: this.roomCode, fromId: me.id, name: me.name, targetId }, true);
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

  broadcastWorldSync(targetIp = '') {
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
    if (targetIp) this._sendLan(targetIp, pkt);
    this._broadcastRoomPacket(pkt, false);
  }

  // ---------- Transport Internals (LAN UDP + WebRTC P2P + Online ntfy.sh Relay) ----------

  _findLanPeerById(id) {
    for (const lp of this.lanPeers.values()) {
      if (lp.id === id) return lp;
    }
    return null;
  }

  _sendLan(ip, obj) {
    if (!ip) return;
    const br = typeof window !== 'undefined' && window.AndroidBridge;
    if (br && typeof br.lanSend === 'function') {
      try { br.lanSend(ip, JSON.stringify(obj)); } catch {}
    }
  }

  _isOnlineSignalReady() {
    if (this.netInfo && this.netInfo.online) return true;
    if (typeof navigator !== 'undefined' && navigator.onLine !== false) return true;
    if (this.G && this.G.rankings && this.G.rankings.serverState === 'online') return true;
    return false;
  }

  _syncMqttSubscriptions() {
    if (!this._mqtt || !this._isOnlineSignalReady()) return;
    const me = this._myProfile();
    const cleanId = cleanTopicId(me.id);
    const nextInbox = cleanId ? (MQTT_INBOX_PREFIX + cleanId) : '';
    if (this._mqttInboxTopic && this._mqttInboxTopic !== nextInbox) {
      this._mqtt.unsubscribe(this._mqttInboxTopic);
      this._mqttInboxTopic = '';
    }
    if (nextInbox && this._mqttInboxTopic !== nextInbox) {
      this._mqttInboxTopic = nextInbox;
      this._mqtt.subscribe(nextInbox);
    }

    const nextRoom = this.roomCode ? (MQTT_ROOM_PREFIX + cleanTopicId(this.roomCode)) : '';
    if (this._mqttRoomTopic && this._mqttRoomTopic !== nextRoom) {
      this._mqtt.unsubscribe(this._mqttRoomTopic);
      this._mqttRoomTopic = '';
    }
    if (nextRoom && this._mqttRoomTopic !== nextRoom) {
      this._mqttRoomTopic = nextRoom;
      this._mqtt.subscribe(nextRoom);
    }
  }

  _fitNtfyPayload(obj) {
    let payload = JSON.stringify(obj);
    if (payload.length <= NTFY_MAX_BYTES) return payload;
    // Trim heavy world_sync arrays for ntfy.sh fallback so ntfy NEVER turns it into attachment.json!
    if (obj && obj.type === 'world_sync') {
      const slim = {
        ...obj,
        structs: Array.isArray(obj.structs) ? obj.structs.slice(0, 12) : [],
        drops: Array.isArray(obj.drops) ? obj.drops.slice(-12) : [],
        zs: Array.isArray(obj.zs) ? obj.zs.slice(0, 10) : [],
      };
      payload = JSON.stringify(slim);
      if (payload.length <= NTFY_MAX_BYTES) return payload;
      const tiny = {
        type: 'world_sync', msgId: obj.msgId, fromId: obj.fromId,
        day: obj.day, time: obj.time, brokenWindows: (obj.brokenWindows || []).slice(0, 30),
        traderDay: obj.traderDay, traderDiscount: obj.traderDiscount, traderStock: obj.traderStock,
        ts: obj.ts,
      };
      payload = JSON.stringify(tiny);
      if (payload.length <= NTFY_MAX_BYTES) return payload;
    }
    return '';
  }

  async _sendInboxPacket(targetId, obj, lanIp = '') {
    if (lanIp) this._sendLan(lanIp, obj);
    const cleanId = cleanTopicId(targetId);
    if (!cleanId || !this._isOnlineSignalReady()) return false;
    const payload = JSON.stringify(obj);
    // 1. Instant WSS MQTT Inbox push (~100ms, ZERO 429!)
    let sentMqtt = false;
    if (this._mqtt) {
      sentMqtt = this._mqtt.publish(MQTT_INBOX_PREFIX + cleanId, payload, true);
    }
    // 2. Redundant ntfy.sh HTTP Inbox mirror (always <3600B)
    let sentNtfy = false;
    if (payload.length <= NTFY_MAX_BYTES) {
      const topic = INBOX_PREFIX + cleanId;
      for (let attempt = 0; attempt < 2; attempt++) {
        const res = await signalHttp(`${SIGNAL_BASE}/${topic}`, 'POST', payload);
        this._lastSignalStatus = (res && res.status) || 0;
        if (res && res.ok) { sentNtfy = true; break; }
        if (res && res.status === 429) {
          if (sentMqtt) break;
          await new Promise(r => setTimeout(r, 1200));
        } else if (attempt === 0 && !sentMqtt) {
          await new Promise(r => setTimeout(r, 450));
        } else {
          break;
        }
      }
    }
    return sentMqtt || sentNtfy;
  }

  async _sendRoomNtfyOnly(obj, reliable = false) {
    if (!this.roomCode || !this._isOnlineSignalReady()) return false;
    const payload = this._fitNtfyPayload(obj);
    if (!payload) return false;
    const topic = ROOM_PREFIX + cleanTopicId(this.roomCode);
    for (let attempt = 0; attempt < (reliable ? 2 : 1); attempt++) {
      const res = await signalHttp(`${SIGNAL_BASE}/${topic}`, 'POST', payload);
      this._lastSignalStatus = (res && res.status) || 0;
      if (res && res.ok) return true;
      if (res && res.status === 429) {
        this._roomBackoffUntil = Date.now() + 2500;
        if (reliable && attempt === 0) {
          await new Promise(r => setTimeout(r, 750));
          continue;
        }
      }
      if (reliable && attempt === 0) {
        await new Promise(r => setTimeout(r, 450));
      }
    }
    return false;
  }

  async _sendRoomOnline(obj, reliable = false) {
    if (!this.roomCode || !this._isOnlineSignalReady()) return false;
    const payload = JSON.stringify(obj);
    let sentMqtt = false;
    if (this._mqtt && this._mqttRoomTopic) {
      sentMqtt = this._mqtt.publish(this._mqttRoomTopic, payload, reliable);
    }
    // Only mirror to ntfy.sh for critical control packets or when MQTT is not yet connected
    const mirrorNtfy = !sentMqtt || (reliable && ['join', 'join_ack', 'chat', 'world_start', 'outfit', 'leave'].includes(obj.type));
    let sentNtfy = false;
    if (mirrorNtfy) {
      sentNtfy = await this._sendRoomNtfyOnly(obj, reliable && !sentMqtt);
    }
    return sentMqtt || sentNtfy;
  }

  _broadcastRoomPacket(obj, fastOnly = false) {
    const json = JSON.stringify(obj);
    const now = Date.now();
    // 1. Direct LAN UDP peers (2-15ms!)
    const lanIps = [];
    for (const rp of this.remotePlayers.values()) {
      if (rp.lanIp && !lanIps.includes(rp.lanIp)) lanIps.push(rp.lanIp);
    }
    if (this.hostLanIp && !lanIps.includes(this.hostLanIp)) lanIps.push(this.hostLanIp);
    if (lanIps.length > 0) {
      const br = typeof window !== 'undefined' && window.AndroidBridge;
      if (br && typeof br.lanBroadcast === 'function') {
        try { br.lanBroadcast(lanIps.join(','), json); } catch {}
      }
    }

    // 2. Direct WebRTC P2P DataChannel peers (20-65ms on same ISP/region — require confirmed bidirectional lastRx!)
    let allRtcBidirectional = this._rtcPeers.size > 0;
    for (const rtc of this._rtcPeers.values()) {
      if (rtc.dc && rtc.dc.readyState === 'open') {
        try { rtc.dc.send(json); } catch { allRtcBidirectional = false; }
        if (!rtc.lastRx || now - rtc.lastRx >= 6500) allRtcBidirectional = false;
      } else {
        allRtcBidirectional = false;
      }
    }

    // 3. Real-Time Online Transport (Primary WSS MQTT @ 8Hz state + instant events, Fallback ntfy.sh <3600B!)
    if (this._isOnlineSignalReady() && this.roomCode) {
      const mqttUp = !!(this._mqtt && this._mqtt.isConnected() && this._mqttRoomTopic);
      if (!fastOnly) {
        this._sendRoomOnline(obj, true);
      } else if (!allRtcBidirectional) {
        if (mqttUp) {
          if (obj.type === 'ping') {
            this._mqtt.publish(this._mqttRoomTopic, json, false);
          } else if (obj.type === 'zsync') {
            if (!this._lastMqttZSyncMs || now - this._lastMqttZSyncMs >= 350) {
              this._lastMqttZSyncMs = now;
              this._mqtt.publish(this._mqttRoomTopic, json, false);
            }
          } else {
            if (!this._lastMqttFastMs || now - this._lastMqttFastMs >= 125) {
              this._lastMqttFastMs = now;
              this._mqtt.publish(this._mqttRoomTopic, json, false);
            }
          }
        } else {
          // MQTT temporarily offline -> rate-limit-safe ntfy.sh fallback
          if (obj.type === 'ping') {
            // Skip ping on ntfy fallback
          } else if (obj.type === 'zsync') {
            if (!this._lastOnlineZSyncMs || now - this._lastOnlineZSyncMs >= 1450) {
              this._lastOnlineZSyncMs = now;
              this._sendRoomNtfyOnly(obj, false);
            }
          } else {
            if (!this._lastOnlineFastMs || now - this._lastOnlineFastMs >= 800) {
              this._lastOnlineFastMs = now;
              this._sendRoomNtfyOnly(obj, false);
            }
          }
        }
      }
    }
  }

  // ---------- WebRTC Direct P2P (Ultra-Low Ping Over Internet on Same Carrier/Region!) ----------

  async _startWebRtcOffer(targetPeerId) {
    if (typeof RTCPeerConnection !== 'function' || this._rtcPeers.has(targetPeerId)) return;
    try {
      const pc = new RTCPeerConnection({ iceServers: ICE_SERVERS });
      const dc = pc.createDataChannel('jq_game', { ordered: false, maxRetransmits: 0 });
      const slot = { pc, dc, ready: false, lastRx: 0 };
      this._rtcPeers.set(targetPeerId, slot);
      this._wireRtcDataChannel(targetPeerId, dc, slot);
      const cands = [];
      pc.onicecandidate = (e) => {
        if (e.candidate) cands.push(e.candidate);
      };
      const offer = await pc.createOffer();
      await pc.setLocalDescription(offer);
      // Wait briefly (up to 700ms) to gather ICE candidates into a single signaling packet
      await new Promise(r => setTimeout(r, 700));
      const me = this._myProfile();
      this._sendRoomOnline({
        type: 'rtc_offer',
        fromId: me.id,
        toId: targetPeerId,
        sdp: pc.localDescription.sdp,
        cands: cands.slice(0, 6),
        ts: Date.now(),
      });
    } catch {}
  }

  async _handleRtcOffer(pkt) {
    if (typeof RTCPeerConnection !== 'function' || !pkt.fromId || !pkt.sdp) return;
    const me = this._myProfile();
    if (pkt.toId && pkt.toId !== me.id) return;
    try {
      const pc = new RTCPeerConnection({ iceServers: ICE_SERVERS });
      const slot = { pc, dc: null, ready: false, lastRx: 0 };
      this._rtcPeers.set(pkt.fromId, slot);
      pc.ondatachannel = (ev) => {
        slot.dc = ev.channel;
        this._wireRtcDataChannel(pkt.fromId, ev.channel, slot);
      };
      const cands = [];
      pc.onicecandidate = (e) => { if (e.candidate) cands.push(e.candidate); };
      await pc.setRemoteDescription({ type: 'offer', sdp: pkt.sdp });
      if (Array.isArray(pkt.cands)) {
        for (const c of pkt.cands) { try { await pc.addIceCandidate(c); } catch {} }
      }
      const answer = await pc.createAnswer();
      await pc.setLocalDescription(answer);
      await new Promise(r => setTimeout(r, 700));
      this._sendRoomOnline({
        type: 'rtc_answer',
        fromId: me.id,
        toId: pkt.fromId,
        sdp: pc.localDescription.sdp,
        cands: cands.slice(0, 6),
        ts: Date.now(),
      });
    } catch {}
  }

  async _handleRtcAnswer(pkt) {
    const me = this._myProfile();
    if (pkt.toId && pkt.toId !== me.id) return;
    const slot = this._rtcPeers.get(pkt.fromId);
    if (!slot || !slot.pc || !pkt.sdp) return;
    try {
      await slot.pc.setRemoteDescription({ type: 'answer', sdp: pkt.sdp });
      if (Array.isArray(pkt.cands)) {
        for (const c of pkt.cands) { try { await slot.pc.addIceCandidate(c); } catch {} }
      }
    } catch {}
  }

  _wireRtcDataChannel(peerId, dc, slot) {
    dc.onopen = () => {
      slot.ready = true;
      this._syncVoiceTargets();
      this._notifyUI();
    };
    dc.onclose = () => {
      slot.ready = false;
      this._rtcPeers.delete(peerId);
    };
    dc.onmessage = (ev) => {
      try {
        const now = Date.now();
        slot.lastRx = now;
        this._lastRtcRxMs = now;
        const pkt = JSON.parse(ev.data);
        this._handlePacket(pkt, '', 'p2p');
      } catch {}
    };
  }

  _closeAllRtc() {
    for (const slot of this._rtcPeers.values()) {
      try { if (slot.dc) slot.dc.close(); } catch {}
      try { if (slot.pc) slot.pc.close(); } catch {}
    }
    this._rtcPeers.clear();
  }

  // ---------- Incoming Packets & Polling ----------

  _handleLanBeacon(ip, json) {
    try {
      const b = JSON.parse(json);
      if (!b || b.app !== 'JQ' || !b.id) return;
      if (b.id === this._myProfile().id) return;
      const prev = this.lanPeers.get(ip);
      const next = {
        ip,
        id: String(b.id).slice(0, 24),
        name: String(b.name || 'لاعب محلي').slice(0, 22),
        avatar: String(b.avatar || '🪖').slice(0, 4),
        outfit: String(b.outfit || 'ranger'),
        level: Number(b.level) || 1,
        linked: !!b.linked,
        inWorld: !!b.inWorld,
        worldName: String(b.worldName || ''),
        worldSeed: Number(b.worldSeed) || 0,
        roomCode: String(b.roomCode || ''),
        lastSeen: Date.now(),
      };
      this.lanPeers.set(ip, next);
      // Update matching friend's LAN IP automatically so invites route over ultra-fast LAN!
      const fr = this.friends.find(f => f.id === b.id);
      if (fr && fr.lanIp !== ip) { fr.lanIp = ip; }
      // Zero-stutter optimization: ONLY notify UI when peer is newly discovered or visible metadata changed!
      const changed = !prev || prev.id !== next.id || prev.name !== next.name || prev.inWorld !== next.inWorld || prev.roomCode !== next.roomCode || prev.worldName !== next.worldName;
      if (changed) this._notifyUI();
    } catch {}
  }

  _handleLanPacket(ip, json) {
    try {
      this._lastLanRxMs = Date.now();
      const pkt = JSON.parse(json);
      if (pkt && typeof pkt === 'object') {
        this._handlePacket(pkt, ip, 'lan');
      }
    } catch {}
  }

  _handlePacket(pkt, senderIp = '', via = 'online') {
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
      case 'lan_hello': {
        if (senderIp) {
          this._handleLanBeacon(senderIp, JSON.stringify({
            app: 'JQ', id: pkt.fromId, name: pkt.fromName, avatar: pkt.fromAvatar,
            outfit: pkt.fromOutfit, level: pkt.level, linked: pkt.linked,
            inWorld: pkt.inWorld, worldName: pkt.worldName, worldSeed: pkt.worldSeed,
            roomCode: pkt.roomCode,
          }));
          // Reply with our own beacon so both devices discover each other immediately
          this._sendLan(senderIp, { ...JSON.parse(this._buildLanBeaconJson()), type: 'lan_hello_ack' });
        }
        break;
      }
      case 'lan_hello_ack': {
        if (senderIp) this._handleLanBeacon(senderIp, JSON.stringify({ ...pkt, app: 'JQ' }));
        break;
      }
      case 'friend_req': {
        if (!senderId) return;
        const already = this.friends.some(f => f.id === senderId);
        if (already) return;
        if (!this.friendRequests.some(r => r.id === senderId)) {
          this.friendRequests.unshift({
            id: senderId, name: pkt.fromName || 'لاعب', avatar: pkt.fromAvatar || '🪖',
            outfit: pkt.fromOutfit || 'ranger', level: pkt.fromLevel || 1,
            lanIp: senderIp || '', ts: Date.now(),
          });
          if (this.G.ui) this.G.ui.toast(`👥 طلب صداقة جديد من «${pkt.fromName || senderId}»! افتح قائمة الأصدقاء`);
          this._notifyUI();
        }
        break;
      }
      case 'friend_acc': {
        if (!senderId) return;
        this._upsertFriend({
          id: senderId, name: pkt.fromName, avatar: pkt.fromAvatar,
          outfit: pkt.fromOutfit, level: pkt.fromLevel, lanIp: senderIp || '',
        });
        if (this.G.ui) this.G.ui.toast(`🤝 قبل «${pkt.fromName}» طلب الصداقة!`);
        break;
      }
      case 'invite': {
        this._presentIncomingInvite({
          ...pkt,
          lanIp: senderIp || pkt.lanIp || '',
          transport: via === 'lan' ? 'lan' : (pkt.transport || 'online'),
        });
        if (senderId) {
          const ackPkt = {
            type: 'invite_ack',
            msgId: `iack_${me.id}_${pkt.msgId || Date.now()}`,
            fromId: me.id,
            name: me.name,
            roomCode: pkt.roomCode || '',
            ts: Date.now(),
          };
          this._sendInboxPacket(senderId, ackPkt, senderIp || pkt.lanIp || '');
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
        const joiner = this._ensureRemotePlayer(senderId, {
          name: pkt.name, avatar: pkt.avatar, outfit: pkt.outfit,
          lanIp: senderIp || pkt.lanIp || '', transport: via,
        });
        if (joiner && !joiner.hasPos && this.G.started && this.G.player) {
          joiner.pos.set(this.G.player.pos.x + 2.2, this.G.player.pos.y, this.G.player.pos.z + 2.2);
          joiner.targetPos.copy(joiner.pos);
          joiner.hasPos = true;
          if (joiner.rig) joiner.rig.root.position.copy(joiner.pos);
        }
        this._syncVoiceTargets();
        this._addSystemChat(`🟢 انضم «${pkt.name}» إلى التجربة!`);
        if (this.G.ui) this.G.ui.toast(`🟢 انضم «${pkt.name}» إلى عالمك!`);
        // Reply with our exact position, outfit, weapon, world state & squad roster so joiner sees everyone immediately!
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
          lanIp: this.netInfo.localIp || '',
          ts: Date.now(),
        };
        if (senderIp) this._sendLan(senderIp, ack);
        this._broadcastRoomPacket(ack, false);
        if (this._isOnlineSignalReady()) {
          this._sendInboxPacket(senderId, ack, senderIp || pkt.lanIp || '');
        }
        this._syncLobbySquad();
        this._sendMyStateNow(true);
        if (this.isHost && this.G.started) {
          this.notifySquadWorldStart();
          this.broadcastWorldSync(senderIp || pkt.lanIp || '');
        }
        this._notifyUI();
        break;
      }
      case 'join_ack': {
        if (this.roomCode && pkt.roomCode && pkt.roomCode !== this.roomCode) break;
        this._joinedAcked = true;
        const rp = this._ensureRemotePlayer(senderId, {
          name: pkt.name, avatar: pkt.avatar, outfit: pkt.outfit,
          lanIp: senderIp || pkt.lanIp || '', transport: via, isHost: !!pkt.isHost,
        });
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
        // If Host is already inside a world while we were still in Lobby, auto-enter Host's world seamlessly!
        if (!this.isHost && pkt.isHost && pkt.inWorld && pkt.worldSeed && this.G && !this.G.started && !this._joiningWorld && typeof this.G.joinCoopWorld === 'function') {
          this._joiningWorld = true;
          Promise.resolve(this.G.joinCoopWorld({
            fromId: senderId, fromName: pkt.name, fromAvatar: pkt.avatar, fromOutfit: pkt.outfit,
            roomCode: this.roomCode, inWorld: true, worldName: pkt.worldName, worldSeed: pkt.worldSeed,
            worldDay: pkt.worldDay, worldTime: pkt.worldTime, hostPos: pkt.pos, lanIp: senderIp || pkt.lanIp || '',
          })).finally(() => { this._joiningWorld = false; });
        }
        break;
      }
      case 'lobby_ping': {
        if (!this.roomCode || (pkt.roomCode && pkt.roomCode !== this.roomCode)) break;
        this._joinedAcked = true;
        this._ensureRemotePlayer(senderId, {
          name: pkt.name, avatar: pkt.avatar, outfit: pkt.outfit,
          lanIp: senderIp || pkt.lanIp || '', transport: via, isHost: !!pkt.isHost,
        });
        break;
      }
      case 'world_ready': {
        if (this.isHost && this.G.started) {
          this._sendMyStateNow(true);
          this.broadcastWorldSync(senderIp || pkt.lanIp || '');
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
        if (!this.roomCode || pkt.roomCode !== this.roomCode || this.isHost) return;
        if (this._joiningWorld) return;
        if (this.G && this.G.started && this.G.seed === Number(pkt.worldSeed)) return;
        if (this.G && typeof this.G.joinCoopWorld === 'function') {
          this._joiningWorld = true;
          Promise.resolve(this.G.joinCoopWorld({ ...pkt, lanIp: senderIp || pkt.lanIp || '' }))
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
        const prevLanIp = prevRp ? prevRp.lanIp : '';
        const prevVehIdx = prevRp ? prevRp.vehIdx : -1;
        const prevVehSeat = prevRp ? prevRp.vehSeat : 0;
        const rp = this._ensureRemotePlayer(senderId, {
          name: pkt.n, avatar: pkt.av, outfit: pkt.o,
          lanIp: senderIp || pkt.lanIp || '', transport: via,
        });
        if (!rp) return;
        if (rp.lanIp && rp.lanIp !== prevLanIp) this._syncVoiceTargets();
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
        rp.kills = Number(pkt.k || 0);
        rp.stance = pkt.st || 'stand';
        rp.swimming = !!pkt.sw;
        rp.weapon = pkt.w || 'hands';
        rp.vehIdx = pkt.vi !== undefined ? Number(pkt.vi) : -1;
        rp.vehSeat = Number(pkt.vs) || 0;
        rp.vehLean = !!pkt.vl;

        // Sync remote-driven vehicle position/wheels/headlights smoothly (works BOTH ways: Host->Guest AND Guest->Host!)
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
        // Host gently syncs world sky time/day to guests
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
            this.G.audio.shot3D(pkt.w, dist);
          } else if (!isGunOrBow && typeof this.G.audio.swing3D === 'function') {
            this.G.audio.swing3D(dist);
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
          this.G.zombies.applyRemoteHit(pkt.zid, pkt.dmg, pkt.head, pkt.kx, pkt.kz, senderId);
        }
        break;
      }
      case 'zdead': {
        if (!this.isHost && this.G.started && this.G.zombies && pkt.zid) {
          this.G.zombies.applyRemoteDeath(pkt.zid, pkt.kid, pkt.head);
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
          // Anti-echo guard: if ultra-low-latency native LAN UDP already played this peer's voice <900ms ago, skip duplicate online relay!
          const lastLanV = this._lanVoiceRxByPeer.get(senderId) || 0;
          if (via !== 'online' || Date.now() - lastLanV > 900) {
            const br = typeof window !== 'undefined' && window.AndroidBridge;
            if (br && typeof br.voicePlayChunk === 'function') {
              try { br.voicePlayChunk(senderId, pkt.d); } catch {}
            }
          }
          this._markSpeaking(senderId);
        }
        break;
      }
      case 'voice_batch': {
        if (Array.isArray(pkt.chunks) && this.speakerEnabled) {
          const lastLanV = this._lanVoiceRxByPeer.get(senderId) || 0;
          if (via !== 'online' || Date.now() - lastLanV > 900) {
            const br = typeof window !== 'undefined' && window.AndroidBridge;
            if (br && typeof br.voicePlayChunk === 'function') {
              for (const ch of pkt.chunks) {
                if (ch) { try { br.voicePlayChunk(senderId, ch); } catch {} }
              }
            }
          }
          this._markSpeaking(senderId);
        }
        break;
      }
      case 'struct': {
        if (this.G.started && this.G.structures && typeof this.G.structures.spawnRemotePiece === 'function') {
          this.G.structures.spawnRemotePiece(pkt.sType, pkt.x, pkt.y, pkt.z, pkt.yaw, pkt.mat);
        }
        break;
      }
      case 'ping': {
        const pong = { type: 'pong', fromId: me.id, t: pkt.t, ts: Date.now() };
        if (senderIp) this._sendLan(senderIp, pong);
        else this._broadcastRoomPacket(pong, true);
        break;
      }
      case 'pong': {
        if (pkt.t) {
          const rtt = Math.max(1, Math.min(999, Math.round(Date.now() - Number(pkt.t))));
          this.pingMs = this.pingMs ? Math.round(this.pingMs * 0.6 + rtt * 0.4) : rtt;
          // Zero-stutter: do NOT trigger full modal DOM rebuild on every ping RTT tick!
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
        if (rp) rp.downed = !!pkt.downed;
        if (pkt.downed && this.G.ui && pkt.name) {
          this.G.ui.toast(`🩸 صديقك ${pkt.name} سقط مصاباً! اذهب لإنعاشه`);
        }
        break;
      }
      case 'revive': {
        const me = this._myProfile();
        if (pkt.targetId === me.id && this.G.player && this.G.player.revive) {
          this.G.player.revive(pkt.name || '');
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
      case 'rtc_offer': {
        this._handleRtcOffer(pkt);
        break;
      }
      case 'rtc_answer': {
        this._handleRtcAnswer(pkt);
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

  // Called after linking/switching/signing-out of an account so online invites immediately bind to the new Player ID!
  refreshIdentity() {
    this._closeInboxStream();
    this._inboxTopic = '';
    this._inboxSince = '120s';
    this._inboxBackoffUntil = 0;
    this._syncMqttSubscriptions();
    if (this._isOnlineSignalReady()) {
      this._ensureInboxStream();
      this._pollOnlineInbox();
    }
    this._notifyUI();
  }

  _closeInboxStream() {
    if (this._inboxEs) {
      try { this._inboxEs.close(); } catch {}
      this._inboxEs = null;
    }
    this._inboxEsOpen = false;
  }

  _closeRoomStream() {
    if (this._roomEs) {
      try { this._roomEs.close(); } catch {}
      this._roomEs = null;
    }
    this._roomEsOpen = false;
    this._roomTopic = '';
  }

  _ensureInboxStream() {
    if (!this._isOnlineSignalReady()) return;
    const me = this._myProfile();
    const cleanId = cleanTopicId(me.id);
    if (!cleanId) return;
    const topic = INBOX_PREFIX + cleanId;
    if (this._inboxTopic && this._inboxTopic !== topic) {
      this._closeInboxStream();
      this._inboxSince = '120s';
    }
    this._inboxTopic = topic;
    if (this._inboxEs || typeof EventSource !== 'function') return;
    if (Date.now() < this._inboxBackoffUntil) return;
    try {
      const url = `${SIGNAL_BASE}/${topic}/sse?since=${encodeURIComponent(String(this._inboxSince))}`;
      const es = new EventSource(url);
      this._inboxEs = es;
      es.onopen = () => {
        this._inboxEsOpen = true;
      };
      es.onmessage = (ev) => {
        try {
          const env = JSON.parse(ev.data);
          if (env && env.event === 'message') {
            if (env.id) this._inboxSince = env.id;
            if (env.message) this._handlePacket(JSON.parse(env.message), '', 'online');
          }
        } catch {}
      };
      es.onerror = () => {
        this._closeInboxStream();
        this._inboxBackoffUntil = Date.now() + 8000;
      };
    } catch {
      this._closeInboxStream();
    }
  }

  _ensureRoomStream() {
    if (!this.roomCode || !this._isOnlineSignalReady()) return;
    const topic = ROOM_PREFIX + cleanTopicId(this.roomCode);
    if (this._roomTopic && this._roomTopic !== topic) {
      this._closeRoomStream();
      this._roomSince = '30s';
    }
    this._roomTopic = topic;
    if (this._roomEs || typeof EventSource !== 'function') return;
    if (Date.now() < this._roomBackoffUntil) return;
    try {
      const url = `${SIGNAL_BASE}/${topic}/sse?since=${encodeURIComponent(String(this._roomSince))}`;
      const es = new EventSource(url);
      this._roomEs = es;
      es.onopen = () => {
        this._roomEsOpen = true;
      };
      es.onmessage = (ev) => {
        try {
          const env = JSON.parse(ev.data);
          if (env && env.event === 'message') {
            if (env.id) this._roomSince = env.id;
            if (env.message) this._handlePacket(JSON.parse(env.message), '', 'online');
          }
        } catch {}
      };
      es.onerror = () => {
        this._closeRoomStream();
        this._roomBackoffUntil = Date.now() + 2500;
      };
    } catch {
      this._closeRoomStream();
    }
  }

  pollInboxNow() {
    this._inboxBackoffUntil = 0;
    this._ensureInboxStream();
    this._pollOnlineInbox();
  }

  async _pollOnlineInbox() {
    if (this._pollingInbox || !this._isOnlineSignalReady()) return;
    if (Date.now() < this._inboxBackoffUntil) return;
    const me = this._myProfile();
    const cleanId = cleanTopicId(me.id);
    if (!cleanId) return;
    const topic = INBOX_PREFIX + cleanId;
    if (this._inboxTopic && this._inboxTopic !== topic) {
      this._closeInboxStream();
      this._inboxSince = '120s';
    }
    this._inboxTopic = topic;
    this._ensureInboxStream();

    this._pollingInbox = true;
    try {
      const res = await signalHttp(`${SIGNAL_BASE}/${topic}/json?poll=1&since=${encodeURIComponent(String(this._inboxSince))}`, 'GET');
      if (res && res.status === 429) {
        this._inboxBackoffUntil = Date.now() + 15000;
        return;
      }
      if (res && res.ok && res.text) {
        const lines = res.text.split('\n');
        for (const ln of lines) {
          if (!ln.trim().startsWith('{')) continue;
          try {
            const env = JSON.parse(ln);
            if (env.event === 'message' && env.message) {
              if (env.id) this._inboxSince = env.id;
              this._handlePacket(JSON.parse(env.message), '', 'online');
            }
          } catch {}
        }
      }
    } finally {
      this._pollingInbox = false;
    }
  }

  async _pollOnlineRoom() {
    if (this._pollingRoom || !this.roomCode || !this._isOnlineSignalReady()) return;
    if (Date.now() < this._roomBackoffUntil) return;
    this._ensureRoomStream();
    this._pollingRoom = true;
    try {
      const topic = ROOM_PREFIX + cleanTopicId(this.roomCode);
      const res = await signalHttp(`${SIGNAL_BASE}/${topic}/json?poll=1&since=${encodeURIComponent(String(this._roomSince))}`, 'GET');
      if (res && res.status === 429) {
        this._roomBackoffUntil = Date.now() + 2500;
        return;
      }
      if (res && res.ok && res.text) {
        const lines = res.text.split('\n');
        for (const ln of lines) {
          if (!ln.trim().startsWith('{')) continue;
          try {
            const env = JSON.parse(ln);
            if (env.event === 'message' && env.message) {
              if (env.id) this._roomSince = env.id;
              this._handlePacket(JSON.parse(env.message), '', 'online');
            }
          } catch {}
        }
      }
    } finally {
      this._pollingRoom = false;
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
        lanIp: info.lanIp || '',
        transport: info.transport || 'online',
        lastSeen: Date.now(),
        _lastTagDrawMs: 0,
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
      if (info.lanIp) rp.lanIp = info.lanIp;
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

    // Refresh network status every 5s & prune stale LAN beacons (> 8s)
    this._netInfoAcc += dt;
    if (this._netInfoAcc >= 5.0) {
      this._netInfoAcc = 0;
      this._refreshNetworkInfo();
      let changed = false;
      for (const [ip, lp] of this.lanPeers.entries()) {
        if (now - lp.lastSeen > 8500) {
          this.lanPeers.delete(ip);
          changed = true;
        }
      }
      if (changed) this._notifyUI();
      // Prune disconnected ghost teammates who stopped sending packets (45s in-world, 120s in lobby)
      if (this.roomCode && this.remotePlayers.size > 0) {
        const timeoutMs = this.G && this.G.started ? 45000 : 120000;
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

    // Keep LAN beacon updated every 3s
    this._beaconAcc += dt;
    if (this._beaconAcc >= 3.0) {
      this._beaconAcc = 0;
      this.updateLanBeacon();
    }

    // Keep Real-Time WSS MQTT connected & subscribed to Inbox + Room!
    this._syncMqttSubscriptions();
    const mqttUp = !!(this._mqtt && this._mqtt.isConnected());

    // Backup ntfy.sh Inbox stream/poll (25s when MQTT or SSE is live, 5s if neither -> ZERO HTTP 429!)
    if (!mqttUp) this._ensureInboxStream();
    this._inboxAcc += dt;
    const inboxRate = (mqttUp || this._inboxEsOpen) ? 25.0 : 5.0;
    if (this._inboxAcc >= inboxRate) {
      this._inboxAcc = 0;
      this._pollOnlineInbox();
    }

    // Active Room Sync (Primary WSS MQTT push + backup ntfy.sh fallback when MQTT unavailable!)
    if (this.roomCode) {
      if (!mqttUp) this._ensureRoomStream();
      this._roomPollAcc += dt;
      const fastDirectLink = mqttUp || (now - this._lastLanRxMs < 3800) || (now - this._lastRtcRxMs < 3800);
      const pollRate = mqttUp ? 12.0 : (this._roomEsOpen ? 4.5 : (fastDirectLink ? 3.0 : 1.0));
      if (this._roomPollAcc >= pollRate) {
        this._roomPollAcc = 0;
        this._pollOnlineRoom();
      }

      // Keep Lobby squad presence & outfit alive every 5s while waiting in Lobby
      if (!this.G.started) {
        this._lobbyPingAcc += dt;
        if (this._lobbyPingAcc >= 5.0) {
          this._lobbyPingAcc = 0;
          const me = this._myProfile();
          this._broadcastRoomPacket({
            type: 'lobby_ping',
            fromId: me.id,
            name: me.name,
            avatar: me.avatar,
            outfit: me.outfit,
            isHost: this.isHost,
            roomCode: this.roomCode,
            lanIp: this.netInfo.localIp || '',
          }, true);
        }
      }

      // Send local player state (15 Hz over LAN/WebRTC P2P + automatic throttled Online relay inside _broadcastRoomPacket!)
      this._stateTxAcc += dt;
      if (this.G.started && this.G.player && this._stateTxAcc >= 0.068) {
        this._stateTxAcc = 0;
        this._sendMyStateNow(false);
      }

      // Host authoritative zombie snapshot sync (~4.5 Hz LAN/P2P, ~1.7 Hz Online relay!)
      if (this.isHost && this.G.started && this.remotePlayers.size > 0) {
        this._zSyncAcc += dt;
        if (this._zSyncAcc >= 0.22) {
          this._zSyncAcc = 0;
          this.broadcastZombieSnapshot();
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

        // Check if remote teammate is riding/driving a vehicle!
        const veh = (rp.vehIdx >= 0 && this.G.vehicles && this.G.vehicles.list) ? this.G.vehicles.list[rp.vehIdx] : null;
        const inVehicle = !!veh;
        const isSeatedInside = inVehicle && !(rp.vehSeat === 1 && rp.vehLean);
        const isLeaningOut = inVehicle && rp.vehSeat === 1 && rp.vehLean;

        if (rp.rig.weaponMesh) {
          rp.rig.weaponMesh.visible = !isSeatedInside;
        }

        const speed = Math.hypot(rp.pos.x - prevX, rp.pos.z - prevZ) / Math.max(dt, 0.008);
        const moving = !inVehicle && speed > 0.25;
        if (moving || (!inVehicle && rp.swimming)) {
          rp.animT += dt * (rp.swimming ? 6.5 : Math.min(11, 4.2 + speed * 1.35));
        }
        const sw = Math.sin(rp.animT);
        const aimP = clamp(rp.pitch || 0, -0.78, 0.78);

        let bodyY = 0, bodyRX = 0, bodyRZ = 0, torsoRX = -0.04, torsoRY = 0, headRX = aimP * 0.5;
        let legLRX = 0, legRRX = 0, shinLRX = -0.10, shinRRX = -0.10;
        let armRRX = 0.45, armRRY = 0.14, armRRZ = 0, foreRRX = 0.55;
        let armLRX = 0.45, armLRY = -0.18, armLRZ = 0, foreLRX = 0.55;
        let useLeftIK = false;

        if (inVehicle) {
          veh.root.updateMatrixWorld(false);
          const seatLocal = rp.vehSeat === 0
            ? (veh.driverSeatLocal || new THREE.Vector3(-0.46, 0.70, -0.05))
            : isLeaningOut
              ? (veh.passengerLeanSeatLocal || new THREE.Vector3(1.12, 1.02, 0.06))
              : (veh.passengerSeatLocal || new THREE.Vector3(0.46, 0.70, -0.05));
          this._tmpSeatPos.copy(seatLocal).applyMatrix4(veh.root.matrixWorld);
          rp.rig.root.position.copy(this._tmpSeatPos);
          rp.pos.copy(this._tmpSeatPos);

          if (isLeaningOut) {
            // PASSENGER LEANING OUT WINDOW IN ATTACK STANCE: aims & fires weapon cleanly outside door!
            rp.rig.root.rotation.set(0, rp.yaw, 0);
            bodyY = -0.66;
            bodyRZ = 0;
            torsoRX = -0.18;
            legLRX = 1.15; legRRX = 1.15;
            shinLRX = -1.10; shinRRX = -1.10;
            if (wid === 'pistol') {
              armRRX = 1.44 + aimP + rec * 0.42; armRRY = 0.26; armRRZ = 0.05; foreRRX = 0.22;
              useLeftIK = true;
            } else if (isTwoHand) {
              armRRX = 1.16 + aimP + rec * 0.34; armRRY = 0.24; armRRZ = 0.10; foreRRX = 0.54;
              useLeftIK = true;
            } else {
              armRRX = 0.95 + aimP + rec * 0.6; armRRY = 0.14; foreRRX = 0.52;
              armLRX = 0.72; armLRY = -0.24; foreLRX = 0.58;
            }
          } else {
            // SEATED INSIDE CABIN (Driver gripping steering wheel OR Passenger seated beside driver!)
            // v1.7.0: Match vehicle full 3D tilt/quaternion AND keep friend's exact chosen outfit synced!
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
              // Driver hands on steering wheel (turns smoothly with vehicle steering!)
              const stTilt = clamp((veh.steer || 0) * 0.35, -0.35, 0.35);
              armRRX = 1.12 + stTilt * 0.25; armRRY = 0.22; armRRZ = -0.06; foreRRX = 0.44;
              armLRX = 1.12 - stTilt * 0.25; armLRY = -0.22; armLRZ = 0.06; foreLRX = 0.44;
            } else {
              // Passenger seated calmly inside cabin
              armRRX = 0.58; armRRY = 0.16; foreRRX = 0.72;
              armLRX = 0.58; armLRY = -0.16; foreLRX = 0.72;
            }
          }
        } else {
          rp.rig.root.position.copy(rp.pos);
          rp.rig.root.rotation.set(0, rp.yaw, 0);

          if (rp.swimming) {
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
          } else if (rp.stance === 'prone') {
            bodyRX = -1.46;
            bodyY = 0.17;
            headRX = 1.22;
            legLRX = moving ? Math.max(0, sw) * 0.45 : 0;
            legRRX = moving ? Math.max(0, -sw) * 0.45 : 0;
            armRRX = 2.40 + aimP * 0.4 - rec * 0.25; armRRY = 0.22; armRRZ = 0.20; foreRRX = 0.52;
            armLRX = 2.45 + aimP * 0.4; armLRY = -0.42; armLRZ = -0.18; foreLRX = 0.50;
            if (!moving && (isTwoHand || wid === 'pistol')) useLeftIK = true;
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

          if (!rp.swimming && rp.stance !== 'prone') {
            const crouchComp = rp.stance === 'crouch' ? 0.32 : 0;
            if (wid === 'pistol') {
              armRRX = 1.44 + aimP + crouchComp + rec * 0.42; armRRY = 0.26; armRRZ = 0.05; foreRRX = 0.22;
              armLRX = 1.42 + aimP + crouchComp + rec * 0.35; armLRY = -0.40; armLRZ = -0.05; foreLRX = 0.28;
              useLeftIK = true;
            } else if (isTwoHand) {
              const heavyDrop = wid === 'm60' ? -0.22 : 0;
              armRRX = 1.14 + aimP + crouchComp + heavyDrop + rec * 0.34; armRRY = 0.24; armRRZ = 0.12; foreRRX = 0.56;
              armLRX = 1.24 + aimP + crouchComp + heavyDrop + rec * 0.28; armLRY = -0.64; armLRZ = -0.08; foreLRX = 0.52;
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
          }
        }

        rp.rig.body.position.y = lerp(rp.rig.body.position.y, bodyY, k);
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
        if (rp.rig.shinL) rp.rig.shinL.rotation.x = lerp(rp.rig.shinL.rotation.x, shinLRX, k);
        if (rp.rig.shinR) rp.rig.shinR.rotation.x = lerp(rp.rig.shinR.rotation.x, shinRRX, k);
        rp.rig.armR.rotation.x = lerp(rp.rig.armR.rotation.x, armRRX, k);
        rp.rig.armR.rotation.y = lerp(rp.rig.armR.rotation.y, armRRY, k);
        rp.rig.armR.rotation.z = lerp(rp.rig.armR.rotation.z, armRRZ, k);
        if (rp.rig.foreR) rp.rig.foreR.rotation.x = lerp(rp.rig.foreR.rotation.x, foreRRX, k);

        // Exact 2-Bone Arm IK for Left Support Hand locked directly onto weapon handguard / pistol grip!
        const supSock = rp.rig.weaponMesh && rp.rig.weaponMesh.userData && rp.rig.weaponMesh.userData.supportSocket;
        if (useLeftIK && supSock && rp.rig.torso && rp.rig.foreL && rp.rig.weaponMesh.visible) {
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
    const hasRtc = [...this._rtcPeers.values()].some(s => s.ready);
    const mode = this.roomCode
      ? (this.roomMode === 'lan' ? 'lan' : hasRtc ? 'p2p' : 'online')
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
