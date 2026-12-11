// Offline Single-Player Compatibility Stub for «جيفة القحل» (v1.7.5)
// Online Co-Op, LAN, Microphone Voice & Text Chat have been removed; Global Rankings (التصنيف) remains active.

import { DEFAULT_PLAYER_NAME } from './lobby.js';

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

export class MultiplayerManager {
  constructor(G) {
    this.G = G;
    this.friends = [];
    this.friendRequests = [];
    this.lanPeers = new Map();
    this.remotePlayers = new Map();
    this.chatMessages = [];
    this.unreadChat = 0;
    this.chatOpen = false;
    this.roomCode = null;
    this.roomMode = 'offline';
    this.isHost = true;
    this.hostId = null;
    this.pingMs = 0;
    this.micActive = false;
    this.speakerEnabled = false;
  }

  get myId() {
    return String((this.G && this.G.profile && this.G.profile.id) || 'JQ-100001');
  }

  isCoopGuest() { return false; }
  hasActiveCoopTeammates() { return false; }
  isSpeaking() { return false; }

  getAllKnownPeers() {
    const out = [];
    if (this.G && this.G.rankings && this.G.rankings.peers) {
      for (const p of this.G.rankings.peers.values()) {
        out.push({ id: p.id, name: p.name, avatar: p.avatar, level: p.level || 1, lastSeenSec: p.lastSeenSec || 0 });
      }
    }
    return out;
  }

  validateName(rawName, requireCustom = false) {
    return validateUniquePlayerName(rawName, this.myId, this.getAllKnownPeers(), { requireCustom });
  }

  copyMyId() {
    const id = this.myId;
    const br = typeof window !== 'undefined' && window.AndroidBridge;
    let ok = false;
    try { if (br && typeof br.copyToClipboard === 'function') ok = !!br.copyToClipboard(id); } catch {}
    if (!ok && typeof navigator !== 'undefined' && navigator.clipboard && navigator.clipboard.writeText) {
      try { navigator.clipboard.writeText(id); ok = true; } catch {}
    }
    if (this.G && this.G.ui) this.G.ui.toast(`📋 تم نسخ معرّفك: ${id}`);
    return ok;
  }

  // Safe no-ops for all gameplay hooks
  update() {}
  refreshIdentity() {}
  onEnterWorld() {}
  onLeaveWorld() {}
  broadcastOutfitChange() {}
  broadcastStructurePlace() {}
  broadcastFire() {}
  broadcastZombieSnapshot() {}
  sendZombieHit() {}
  broadcastZombieDeath() {}
  broadcastLootSpawn() {}
  broadcastLootTake() {}
  broadcastChestOpen() {}
  broadcastWindowBreak() {}
  broadcastFlareAirdrop() {}
  broadcastAirdropOpen() {}
  broadcastTraderBuy() {}
  broadcastDowned() {}
  broadcastRevive() {}
  _sendMyStateNow() {}
  getStatusSummary() {
    return { roomCode: null, mode: 'offline', squadCount: 1, maxPlayers: 1, pingMs: 0, lanPeersCount: 0, friendsCount: 0, requestsCount: 0, micActive: false, speakerEnabled: false, online: false, localIp: '' };
  }
}
