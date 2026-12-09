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
import { buildWeaponMesh } from './weapons.js';
import { lerp } from './utils.js';

const FRIENDS_KEY = 'zs_friends_v1';
const SIGNAL_BASE = 'https://ntfy.sh';
const INBOX_PREFIX = 'jeefat_al_qahl_inbox_v1_';
const ROOM_PREFIX = 'jeefat_al_qahl_room_v1_';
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
  try {
    const br = typeof window !== 'undefined' && window.AndroidBridge;
    if (br && typeof br.rankingsServerRequest === 'function') {
      if (!window.__mpOrigRankCb) {
        window.__mpOrigRankCb = window.__onRankServerResp || null;
        window.__onRankServerResp = (reqId, status, text) => {
          if (reqId && String(reqId).startsWith('mp_')) {
            const fn = _mpPending.get(reqId);
            if (fn) {
              _mpPending.delete(reqId);
              fn({ ok: status >= 200 && status < 300, status, text: text || '' });
            }
            return;
          }
          if (window.__mpOrigRankCb) window.__mpOrigRankCb(reqId, status, text);
        };
      }
      const id = `mp_${_mpReqSeq++}`;
      return await new Promise((resolve) => {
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
    }
  } catch {}

  if (typeof fetch === 'function') {
    try {
      const headers = {};
      if (method === 'POST' && url.startsWith('https://ntfy.sh/')) headers.Cache = 'yes';
      const resp = await fetch(url, {
        method,
        headers,
        body: method !== 'GET' && body ? body : undefined,
      });
      const text = resp.ok ? await resp.text() : '';
      return { ok: resp.ok, status: resp.status, text };
    } catch {
      return { ok: false, status: 0, text: '' };
    }
  }
  return { ok: false, status: 0, text: '' };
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
    this._inboxSince = '90s';
    this._roomSince = '25s';
    this._inboxAcc = 0;
    this._roomPollAcc = 0;
    this._stateTxAcc = 0;
    this._pingAcc = 0;
    this._beaconAcc = 0;
    this._netInfoAcc = 0;
    this._pollingInbox = false;
    this._pollingRoom = false;

    // WebRTC direct P2P data channels keyed by peerId (for ultra-low ping on same ISP/region!)
    this._rtcPeers = new Map(); // peerId -> { pc, dc, ready }
    this._webVoiceStream = null;
    this._webVoiceCtx = null;

    this._loadFriends();
    this._bindNativeCallbacks();
    this._initNativeTransport();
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
    window.__onPeerSpeaking = (senderId) => this._markSpeaking(senderId);
    window.__onVoiceMicState = (active, err) => {
      this.micActive = !!active;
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

    // Direct Player ID format (JQ-xxxxxx) works even if peer wasn't cached yet
    const looksLikeId = /^jq-[a-z0-9]{4,}$/i.test(q);
    if (!match && !looksLikeId) {
      return {
        ok: false,
        message: `⚠️ لم يُعثر على لاعب باسم «${q}» حالياً. تأكد من كتابة الاسم بدقة أو استخدم معرّف الـ ID الخاص به (مثل JQ-123456).`,
      };
    }

    const targetId = match ? match.id : q.toUpperCase();
    const targetName = match ? match.name : q.toUpperCase();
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
    this.roomMode = this.netInfo.online ? 'hybrid' : 'lan';
    this._roomSince = '15s';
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
    this.roomCode = null;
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
    const lanPeer = this._findLanPeerById(target.id) || (target.lanIp ? { ip: target.lanIp } : null);
    const useLan = !!(forceLan || lanPeer);

    if (!useLan) {
      const elig = this.checkOnlineEligibility();
      if (!elig.ok) return elig;
    }

    const code = this.ensureHostRoom();
    const me = this._myProfile();
    const inWorld = !!(this.G && this.G.started && this.G.activeWorld);
    const pkt = {
      type: 'invite',
      msgId: `${me.id}_${Date.now()}`,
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
      transport: useLan ? (this.netInfo.online ? 'hybrid' : 'lan') : 'online',
      ts: Date.now(),
    };

    if (lanPeer && lanPeer.ip) {
      this._sendLan(lanPeer.ip, pkt);
    }
    if (!forceLan && this.netInfo.online && me.linked) {
      await this._sendInboxPacket(target.id, pkt);
    }
    this.roomMode = this.netInfo.online ? (lanPeer ? 'hybrid' : 'online') : 'lan';

    this._addSystemChat(`📩 تم إرسال دعوة انضمام إلى «${target.name || target.id}»`);
    this._notifyUI();
    return {
      ok: true,
      message: useLan
        ? `📶 تم إرسال دعوة فورية عبر الواي فاي المحلي إلى «${target.name}»!`
        : `📩 تم إرسال دعوة أونلاين إلى «${target.name}»!`,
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
    if (inv.fromId === me.id) return;
    this.pendingInvite = inv;
    if (this.G.audio && this.G.audio.pickup) this.G.audio.pickup();
    if (this.G.ui && this.G.ui.showInviteBanner) {
      this.G.ui.showInviteBanner(inv);
    }
  }

  async acceptInvite(invite = this.pendingInvite) {
    const inv = invite || this.pendingInvite;
    if (!inv) return false;
    this.pendingInvite = null;
    if (this.G.ui && this.G.ui.hideInviteBanner) this.G.ui.hideInviteBanner();

    const isLan = !!(inv.lanIp && (inv.transport === 'lan' || inv.transport === 'hybrid' || this.lanPeers.has(inv.lanIp) || !this.netInfo.online));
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
    this.roomMode = isLan ? (this.netInfo.online ? 'hybrid' : 'lan') : 'online';
    this._roomSince = '15s';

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
    this._broadcastRoomPacket(joinPkt);
    if (this.hostLanIp) this._sendLan(this.hostLanIp, joinPkt);

    // Try WebRTC direct P2P channel with host for lowest internet ping!
    if (this.netInfo.online && typeof RTCPeerConnection === 'function') {
      this._startWebRtcOffer(inv.fromId);
    }

    this._syncVoiceTargets();
    this.updateLanBeacon();
    this._addSystemChat(`✅ انضممت مع «${inv.fromName}» (${isLan ? '📶 واي فاي محلي' : '🌐 أونلاين'})`);
    this._notifyUI();

    // If friend is ALREADY inside a world -> show loading bar & enter their exact world right next to them!
    if (inv.inWorld && inv.worldSeed && this.G && typeof this.G.joinCoopWorld === 'function') {
      await this.G.joinCoopWorld(inv);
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
    this._broadcastRoomPacket({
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
      hostPos: this.G.player ? { x: this.G.player.pos.x, y: this.G.player.pos.y, z: this.G.player.pos.z } : null,
      lanIp: this.netInfo.localIp || '',
      transport: this.roomMode,
      ts: Date.now(),
    });
    this.updateLanBeacon();
  }

  _sendMyStateNow(reliable = false) {
    if (!this.roomCode || !this.G.started || !this.G.player) return;
    const me = this._myProfile();
    const p = this.G.player;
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
      hp: Math.round(p.hp),
      k: (this.G.zombies && this.G.zombies.kills) || 0,
      st: p.stance || 'stand',
      sw: !!p.swimming,
      w: (this.G.weapons && this.G.weapons.current) || 'hands',
      day: (this.isHost && this.G.sky) ? this.G.sky.day : 0,
      lanIp: this.netInfo.localIp || '',
    };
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
    }
    // Immediately announce our exact position, outfit & weapon to all teammates!
    if (this.roomCode) {
      this._sendMyStateNow(true);
      this._syncVoiceTargets();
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
    const hasOnline = !!this.roomCode && (this.netInfo.online || this._rtcPeers.size > 0);
    try { br.voiceSetTargets(lanIps.join(','), hasOnline); } catch {}
  }

  _handleLocalVoiceChunk(b64Mulaw, level) {
    this.micLevel = Number(level) || 0;
    const me = this._myProfile();
    if (this.micLevel >= 1) this._markSpeaking(me.id);
    if (!b64Mulaw || !this.roomCode) return;

    const pkt = { type: 'voice', msgId: `v_${me.id}_${Date.now()}`, fromId: me.id, d: b64Mulaw, ts: Date.now() };
    // 1. Direct WebRTC P2P DataChannel (lowest internet latency!)
    let sentRtc = false;
    for (const rtc of this._rtcPeers.values()) {
      if (rtc.dc && rtc.dc.readyState === 'open') {
        try { rtc.dc.send(JSON.stringify(pkt)); sentRtc = true; } catch {}
      }
    }
    // 2. Reliable Online Room channel whenever WebRTC P2P isn't open (320ms smooth chunks, zero drops!)
    if (!sentRtc && this.netInfo.online) {
      this._sendRoomOnline(pkt);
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

  // ---------- Structure & Gameplay Event Sync ----------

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

  async _sendInboxPacket(targetId, obj, lanIp = '') {
    if (lanIp) this._sendLan(lanIp, obj);
    const topic = INBOX_PREFIX + cleanTopicId(targetId);
    if (!topic || !this.netInfo.online) return false;
    const res = await signalHttp(`${SIGNAL_BASE}/${topic}`, 'POST', JSON.stringify(obj));
    return !!(res && res.ok);
  }

  async _sendRoomOnline(obj) {
    if (!this.roomCode || !this.netInfo.online) return false;
    const topic = ROOM_PREFIX + cleanTopicId(this.roomCode);
    const res = await signalHttp(`${SIGNAL_BASE}/${topic}`, 'POST', JSON.stringify(obj));
    return !!(res && res.ok);
  }

  _broadcastRoomPacket(obj, fastOnly = false) {
    const json = JSON.stringify(obj);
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

    // 2. Direct WebRTC P2P DataChannel peers (20-65ms on same ISP/region!)
    let allRtcReady = this._rtcPeers.size > 0;
    for (const rtc of this._rtcPeers.values()) {
      if (rtc.dc && rtc.dc.readyState === 'open') {
        try { rtc.dc.send(json); } catch { allRtcReady = false; }
      } else {
        allRtcReady = false;
      }
    }

    // 3. Reliable Online HTTPS Room channel:
    //    - ALWAYS delivered for reliable events (!fastOnly: chat, join, join_ack, outfit, world_start, struct, leave)!
    //    - For fastOnly (state/ping): delivered whenever online & WebRTC P2P isn't open (throttled to ~2.2Hz for online relay!)
    if (this.netInfo.online && this.roomCode) {
      if (!fastOnly) {
        this._sendRoomOnline(obj);
      } else if (!allRtcReady) {
        const now = Date.now();
        if (!this._lastOnlineFastMs || now - this._lastOnlineFastMs >= 420) {
          this._lastOnlineFastMs = now;
          this._sendRoomOnline(obj);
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
      const slot = { pc, dc, ready: false };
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
      const slot = { pc, dc: null, ready: false };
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
      this.lanPeers.set(ip, {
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
      });
      // Update matching friend's LAN IP automatically so invites route over ultra-fast LAN!
      const fr = this.friends.find(f => f.id === b.id);
      if (fr && fr.lanIp !== ip) { fr.lanIp = ip; }
      this._notifyUI();
    } catch {}
  }

  _handleLanPacket(ip, json) {
    try {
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
        // Reply with our exact position, outfit & weapon so joiner sees us immediately on BOTH LAN and Online!
        const ack = {
          type: 'join_ack',
          msgId: `ja_${me.id}_${Date.now()}`,
          fromId: me.id,
          name: me.name,
          avatar: me.avatar,
          outfit: me.outfit,
          weapon: (this.G.weapons && this.G.weapons.current) || 'hands',
          isHost: this.isHost,
          pos: (this.G.started && this.G.player)
            ? { x: Math.round(this.G.player.pos.x * 100) / 100, y: Math.round(this.G.player.pos.y * 100) / 100, z: Math.round(this.G.player.pos.z * 100) / 100 }
            : null,
          lanIp: this.netInfo.localIp || '',
          ts: Date.now(),
        };
        if (senderIp) this._sendLan(senderIp, ack);
        this._broadcastRoomPacket(ack, false);
        this._sendMyStateNow(true);
        this._notifyUI();
        break;
      }
      case 'join_ack': {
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
        this._syncVoiceTargets();
        this._notifyUI();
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
        if (this.G && typeof this.G.joinCoopWorld === 'function') {
          this.G.joinCoopWorld({ ...pkt, lanIp: senderIp || pkt.lanIp || '' });
        }
        break;
      }
      case 'leave': {
        this._removeRemotePlayer(senderId);
        this._syncVoiceTargets();
        this._addSystemChat(`🚪 غادر «${pkt.name || senderId}» الغرفة`);
        this._notifyUI();
        break;
      }
      case 'state': {
        const prevRp = this.remotePlayers.get(senderId);
        const prevOutfit = prevRp ? prevRp.outfit : '';
        const rp = this._ensureRemotePlayer(senderId, {
          name: pkt.n, avatar: pkt.av, outfit: pkt.o,
          lanIp: senderIp || pkt.lanIp || '', transport: via,
        });
        if (!rp) return;
        rp.lastSeen = Date.now();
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
        rp.hp = Number(pkt.hp ?? 100);
        rp.kills = Number(pkt.k || 0);
        rp.stance = pkt.st || 'stand';
        rp.swimming = !!pkt.sw;
        rp.weapon = pkt.w || 'hands';
        if (this.G.coop) {
          const m = this.G.coop.members.find(x => x.id === senderId);
          if (m && m.kills !== rp.kills) {
            m.kills = rp.kills;
            if (this.G.ui && this.G.ui.renderSquadKillBar) this.G.ui.renderSquadKillBar();
          }
        }
        // Host gently syncs world sky time/day to guests
        if (!this.isHost && senderId === this.hostId && this.G.sky && pkt.day) {
          this.G.sky.day = Number(pkt.day) || this.G.sky.day;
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
          this._notifyUI();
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

  async _pollOnlineInbox() {
    if (this._pollingInbox || !this.netInfo.online) return;
    const me = this._myProfile();
    if (!me.linked) return;
    this._pollingInbox = true;
    try {
      const topic = INBOX_PREFIX + cleanTopicId(me.id);
      const res = await signalHttp(`${SIGNAL_BASE}/${topic}/json?poll=1&since=${encodeURIComponent(String(this._inboxSince))}`, 'GET');
      if (res && res.ok && res.text) {
        const lines = res.text.split('\n');
        for (const ln of lines) {
          if (!ln.trim().startsWith('{')) continue;
          try {
            const env = JSON.parse(ln);
            if (env.id) this._inboxSince = env.id;
            if (env.event === 'message' && env.message) {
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
    if (this._pollingRoom || !this.roomCode || !this.netInfo.online) return;
    this._pollingRoom = true;
    try {
      const topic = ROOM_PREFIX + cleanTopicId(this.roomCode);
      const res = await signalHttp(`${SIGNAL_BASE}/${topic}/json?poll=1&since=${encodeURIComponent(String(this._roomSince))}`, 'GET');
      if (res && res.ok && res.text) {
        const lines = res.text.split('\n');
        for (const ln of lines) {
          if (!ln.trim().startsWith('{')) continue;
          try {
            const env = JSON.parse(ln);
            if (env.id) this._roomSince = env.id;
            if (env.event === 'message' && env.message) {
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
        pos: new THREE.Vector3(0, 0, 0),
        targetPos: new THREE.Vector3(0, 0, 0),
        hasPos: false,
        yaw: 0,
        targetYaw: 0,
        animT: 0,
        lanIp: info.lanIp || '',
        transport: info.transport || 'online',
        lastSeen: Date.now(),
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
    this.remotePlayers.delete(id);
    if (this.G.coop) this.G.coop.removeMember(id);
    this._syncLobbySquad();
    if (this.G.ui && this.G.ui.renderSquadKillBar) this.G.ui.renderSquadKillBar();
  }

  _clearRemotePlayers() {
    for (const rp of this.remotePlayers.values()) {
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
    }

    // Keep LAN beacon updated every 3s
    this._beaconAcc += dt;
    if (this._beaconAcc >= 3.0) {
      this._beaconAcc = 0;
      this.updateLanBeacon();
    }

    // Poll personal Online Inbox every 3.0s (for friend requests & world invites!)
    this._inboxAcc += dt;
    if (this._inboxAcc >= 3.0) {
      this._inboxAcc = 0;
      this._pollOnlineInbox();
    }

    // Active Room Sync (State, Ping, Online Room Polling — ALWAYS active when online!)
    if (this.roomCode) {
      this._roomPollAcc += dt;
      const hasRtc = [...this._rtcPeers.values()].some(s => s.ready);
      const pollRate = hasRtc ? 1.5 : 0.45;
      if (this._roomPollAcc >= pollRate) {
        this._roomPollAcc = 0;
        this._pollOnlineRoom();
      }

      // Send local player state (15 Hz over LAN/WebRTC P2P + automatic throttled Online relay inside _broadcastRoomPacket!)
      this._stateTxAcc += dt;
      if (this.G.started && this.G.player && this._stateTxAcc >= 0.068) {
        this._stateTxAcc = 0;
        this._sendMyStateNow(false);
      }

      // Measure real live Ping RTT every 2.5s
      this._pingAcc += dt;
      if (this._pingAcc >= 2.5 && this.remotePlayers.size > 0) {
        this._pingAcc = 0;
        this._broadcastRoomPacket({ type: 'ping', fromId: this._myProfile().id, t: now }, true);
      }
    }

    // Smooth 60 FPS animation & interpolation for all 3D Remote Teammates in World!
    if (this.G.started && this.remotePlayers.size > 0) {
      const k = Math.min(1, dt * 14);
      for (const rp of this.remotePlayers.values()) {
        if (!rp.rig) this._ensureRemoteRigInScene(rp);
        if (!rp.rig) continue;

        const prevX = rp.pos.x, prevZ = rp.pos.z;
        rp.pos.lerp(rp.targetPos, k);
        let dYaw = rp.targetYaw - rp.yaw;
        while (dYaw > Math.PI) dYaw -= Math.PI * 2;
        while (dYaw < -Math.PI) dYaw += Math.PI * 2;
        rp.yaw += dYaw * k;

        const speed = Math.hypot(rp.pos.x - prevX, rp.pos.z - prevZ) / Math.max(dt, 0.008);
        rp.rig.root.position.copy(rp.pos);
        rp.rig.root.rotation.y = rp.yaw;

        // Body posture & exact Spec-Ops animation (matching player.js worldNegZ orientation!)
        const wid = rp.weapon || 'hands';
        const isTwoHand = ['shotgun', 'rifle', 'm4', 'm60', 'sniper'].includes(wid);
        const moving = speed > 0.25;
        if (moving || rp.swimming) {
          rp.animT += dt * (rp.swimming ? 6.5 : Math.min(11, 4.2 + speed * 1.35));
        }
        const sw = Math.sin(rp.animT);

        let bodyY = 0, bodyRX = 0, torsoRX = -0.04, headRX = 0;
        let legLRX = 0, legRRX = 0, shinLRX = -0.10, shinRRX = -0.10;
        let armRRX = 0.45, armRRY = 0.14, foreRRX = 0.55;
        let armLRX = 0.45, armLRY = -0.18, foreLRX = 0.55;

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
          armRRX = 2.15; foreRRX = 0.48;
          armLRX = 2.25; foreLRX = 0.55;
        } else if (rp.stance === 'crouch') {
          bodyY = -0.30;
          torsoRX = -0.32;
          headRX = 0.30;
          legLRX = 0.85 + (moving ? sw * 0.42 : 0);
          legRRX = 0.85 - (moving ? sw * 0.42 : 0);
          shinLRX = -1.28;
          shinRRX = -1.28;
        } else if (moving) {
          bodyY = Math.abs(Math.cos(rp.animT)) * 0.035;
          torsoRX = -0.09;
          legLRX = sw * 0.62;
          legRRX = -sw * 0.62;
          shinLRX = Math.min(0, -Math.max(0, -sw) * 0.72 - 0.08);
          shinRRX = Math.min(0, -Math.max(0, sw) * 0.72 - 0.08);
        }

        if (!rp.swimming && rp.stance !== 'prone') {
          const crouchComp = rp.stance === 'crouch' ? 0.30 : 0;
          if (wid === 'pistol') {
            armRRX = 1.40 + crouchComp; armRRY = 0.24; foreRRX = 0.22;
            armLRX = 1.38 + crouchComp; armLRY = -0.38; foreLRX = 0.28;
          } else if (isTwoHand) {
            armRRX = 1.12 + crouchComp; armRRY = 0.22; foreRRX = 0.52;
            armLRX = 1.24 + crouchComp; armLRY = -0.58; foreLRX = 0.48;
          } else if (wid !== 'hands') {
            armRRX = 0.82 + crouchComp; armRRY = 0.10; foreRRX = 0.62;
            armLRX = (moving ? -sw * 0.35 : 0) + 0.40 + crouchComp * 0.4; armLRY = -0.20; foreLRX = 0.45;
          } else if (moving) {
            armRRX = -sw * 0.55 + 0.15; foreRRX = 0.42;
            armLRX = sw * 0.55 + 0.15; foreLRX = 0.42;
          }
        }

        rp.rig.body.position.y = lerp(rp.rig.body.position.y, bodyY, k);
        rp.rig.body.rotation.x = lerp(rp.rig.body.rotation.x, bodyRX, k);
        if (rp.rig.torso) rp.rig.torso.rotation.x = lerp(rp.rig.torso.rotation.x, torsoRX, k);
        if (rp.rig.head) rp.rig.head.rotation.x = lerp(rp.rig.head.rotation.x, headRX, k);
        rp.rig.legL.rotation.x = lerp(rp.rig.legL.rotation.x, legLRX, k);
        rp.rig.legR.rotation.x = lerp(rp.rig.legR.rotation.x, legRRX, k);
        if (rp.rig.shinL) rp.rig.shinL.rotation.x = lerp(rp.rig.shinL.rotation.x, shinLRX, k);
        if (rp.rig.shinR) rp.rig.shinR.rotation.x = lerp(rp.rig.shinR.rotation.x, shinRRX, k);
        rp.rig.armR.rotation.x = lerp(rp.rig.armR.rotation.x, armRRX, k);
        rp.rig.armR.rotation.y = lerp(rp.rig.armR.rotation.y, armRRY, k);
        rp.rig.armL.rotation.x = lerp(rp.rig.armL.rotation.x, armLRX, k);
        rp.rig.armL.rotation.y = lerp(rp.rig.armL.rotation.y, armLRY, k);
        if (rp.rig.foreR) rp.rig.foreR.rotation.x = lerp(rp.rig.foreR.rotation.x, foreRRX, k);
        if (rp.rig.foreL) rp.rig.foreL.rotation.x = lerp(rp.rig.foreL.rotation.x, foreLRX, k);

        // Sync held 3D weapon mesh if changed
        if (rp.weapon !== rp.rig.weaponId) {
          rp.rig.weaponId = rp.weapon;
          if (rp.rig.weaponMesh) rp.rig.weaponSocket.remove(rp.rig.weaponMesh);
          if (rp.weapon && rp.weapon !== 'hands') {
            try {
              const wm = buildWeaponMesh(rp.weapon, false);
              wm.scale.setScalar(0.92);
              rp.rig.weaponMesh = wm;
              rp.rig.weaponSocket.add(wm);
            } catch {}
          } else {
            rp.rig.weaponMesh = null;
          }
        }

        // Refresh floating nametag HP & speaking ring periodically
        const speaking = this.isSpeaking(rp.id);
        if (rp._lastHp !== rp.hp || rp._lastSpk !== speaking) {
          rp._lastHp = rp.hp;
          rp._lastSpk = speaking;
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
