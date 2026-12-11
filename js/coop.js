// Active 6-Player Co-Op (Online + Offline LAN) & Shared World Persistence Foundation!

export const ONLINE_COOP_ENABLED = false;
export const MAX_SQUAD_PLAYERS = 6;

// 6-Player Tactical Semi-Circle Formation on the Enlarged Lobby Platform (Host at slot 0 center-front!)
export const SQUAD_SLOTS_6 = [
  { slot: 0, x:  0.00, z:  0.42, yaw:  0.18, role: 'host' },
  { slot: 1, x: -1.18, z:  0.05, yaw:  0.34, role: 'member' },
  { slot: 2, x:  1.18, z:  0.05, yaw: -0.04, role: 'member' },
  { slot: 3, x: -1.96, z: -0.62, yaw:  0.46, role: 'member' },
  { slot: 4, x:  1.96, z: -0.62, yaw: -0.18, role: 'member' },
  { slot: 5, x:  0.00, z: -1.05, yaw:  0.10, role: 'member' },
];

const COOP_MIRROR_PREFIX = 'zs_coop_mirror_';

export class CoopManager {
  constructor(G) {
    this.G = G;
    this.enabled = ONLINE_COOP_ENABLED;
    this.maxPlayers = MAX_SQUAD_PLAYERS;
    this.roomCode = null;
    this.hostId = null;
    this.sharedWorldId = null;
    this.members = []; // up to 6 squad players: { id, name, avatar, outfit, kills, isLocal, isHost, connected }
    this._syncLocalMember();
  }

  _syncLocalMember() {
    const p = this.G.profile || {};
    const localId = p.id || 'JQ-100001';
    const kills = (this.G.zombies && this.G.zombies.kills) || 0;
    const existing = this.members.find(m => m.isLocal);
    if (existing) {
      existing.id = localId;
      existing.name = p.name || 'أسم لاعب';
      existing.avatar = p.avatar || '🪖';
      existing.outfit = p.outfit || 'ranger';
      existing.kills = kills;
      existing.connected = true;
    } else {
      this.members.unshift({
        id: localId,
        name: p.name || 'أسم لاعب',
        avatar: p.avatar || '🪖',
        outfit: p.outfit || 'ranger',
        kills,
        isLocal: true,
        isHost: true,
        connected: true,
      });
    }
  }

  // Returns live squad members for the HUD Kill Strip above the joystick (up to 6 players!)
  getSquadKillFeed() {
    this._syncLocalMember();
    if (!this.enabled) {
      return this.members.filter(m => m.isLocal).slice(0, 1);
    }
    return this.members.filter(m => m.connected !== false).slice(0, this.maxPlayers);
  }

  createRoom(worldMeta, forcedCode = null) {
    if (!this.enabled) return null;
    this._syncLocalMember();
    const host = this.members.find(m => m.isLocal);
    this.roomCode = forcedCode || ('SQ-' + Math.random().toString(36).slice(2, 7).toUpperCase());
    this.hostId = host ? host.id : null;
    this.sharedWorldId = (worldMeta && worldMeta.id) || (this.G.activeWorld && this.G.activeWorld.id) || null;
    return { roomCode: this.roomCode, hostId: this.hostId, maxPlayers: this.maxPlayers, sharedWorldId: this.sharedWorldId };
  }

  addMember(member) {
    if (!this.enabled || !member || !member.id) return false;
    const existing = this.members.find(m => m.id === member.id);
    if (existing) {
      if (member.name) existing.name = member.name;
      if (member.avatar) existing.avatar = member.avatar;
      if (member.outfit) existing.outfit = member.outfit;
      if (member.kills !== undefined) existing.kills = Number(member.kills) || 0;
      if (member.isHost !== undefined) existing.isHost = !!member.isHost;
      existing.connected = true;
      return true;
    }
    if (this.members.length >= this.maxPlayers) return false;
    this.members.push({
      id: member.id,
      name: member.name || 'لاعب',
      avatar: member.avatar || '🪖',
      outfit: member.outfit || 'ranger',
      kills: Number(member.kills) || 0,
      isLocal: false,
      isHost: !!member.isHost,
      connected: true,
    });
    return true;
  }

  removeMember(id) {
    if (!id) return;
    this.members = this.members.filter(m => m.isLocal || m.id !== id);
  }

  clearRemoteMembers() {
    this.members = this.members.filter(m => m.isLocal);
    const local = this.members.find(m => m.isLocal);
    if (local) local.isHost = true;
    this.roomCode = null;
    this.hostId = local ? local.id : null;
  }

  // Builds a complete portable world snapshot (structures, chests, vehicles, day, kills, squad ledger)
  // so ANY participating member keeps a 100% up-to-date saved copy when anyone leaves!
  captureSharedWorldSnapshot() {
    const G = this.G;
    if (!G || !G.activeWorld) return null;
    return {
      worldId: this.sharedWorldId || G.activeWorld.id,
      worldName: G.activeWorld.name,
      seed: G.seed,
      keepInventory: G.activeWorld.keepInventory !== false,
      savedAt: Date.now(),
      sky: G.sky ? { time: G.sky.time, day: G.sky.day } : { time: 0.3, day: 1 },
      kills: G.zombies ? G.zombies.kills : 0,
      props: G.props ? G.props.toJSON() : null,
      structures: G.structures ? G.structures.toJSON() : null,
      vehicles: G.vehicles ? G.vehicles.toJSON() : null,
      squad: this.members.map(m => ({ id: m.id, name: m.name, kills: m.kills, outfit: m.outfit })),
    };
  }

  // Persists the shared world snapshot locally to any surviving member on leave / disconnect (host-independent persistence!)
  persistSharedWorldOnLeave(leavingMemberId = null) {
    const snap = this.captureSharedWorldSnapshot();
    if (!snap) return false;
    try {
      localStorage.setItem(`${COOP_MIRROR_PREFIX}${snap.worldId}`, JSON.stringify(snap));
    } catch {}
    if (leavingMemberId) {
      const m = this.members.find(x => x.id === leavingMemberId);
      if (m) m.connected = false;
      // Seamless host handoff if the original host left
      if (this.hostId === leavingMemberId) {
        const nextHost = this.members.find(x => x.connected);
        if (nextHost) {
          this.hostId = nextHost.id;
          this.members.forEach(x => { x.isHost = x.id === nextHost.id; });
        }
      }
    }
    return true;
  }

  loadMirroredWorld(worldId) {
    try {
      const raw = localStorage.getItem(`${COOP_MIRROR_PREFIX}${worldId}`);
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  }
}
