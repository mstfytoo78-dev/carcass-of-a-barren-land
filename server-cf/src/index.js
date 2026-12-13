// خادم الأونلاين (WebSocket Relay) للعبة "جيفة القحل" — نسخة Cloudflare Workers (مجانية بدون بطاقة)
// نفس بروتوكول server/index.js تماماً، لكن يعمل داخل Durable Object واحد عالمي.
//   العميل -> السيرفر: {op:'hello',id,name,avatar,outfit,level} | {op:'join_room',room} | {op:'leave_room'} | {op:'send',to:'<id>'|'room',pkt}
//   السيرفر -> العميل: {op:'hello_ack',ok:true} | {op:'pkt',pkt}
// الفرق عن نسخة Render: الرسائل المتأخرة (طلب صداقة/دعوة لصديق غير متصل) تُحفظ في تخزين
// Durable Object فلا تضيع عند إعادة تشغيل السيرفر.

import { DurableObject } from 'cloudflare:workers';

const MAX_MESSAGE_BYTES = 64 * 1024;
const INBOX_CAP_PER_ID = 40;
const INBOX_TTL_MS = 3 * 24 * 60 * 60 * 1000;
const RATE_LIMIT_PER_SEC = 80;
const HELLO_GRACE_MS = 10 * 1000;

const validId = (id) => typeof id === 'string' && id.length >= 2 && id.length <= 40;
const validRoom = (room) => typeof room === 'string' && room.length >= 2 && room.length <= 24;

export default {
  async fetch(request, env) {
    const stub = env.RELAY.get(env.RELAY.idFromName('global'));
    return stub.fetch(request);
  },
};

export class Relay extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.clients = new Map();
    this.rooms = new Map();
    this.totalConnections = 0;
    this.messagesRelayed = 0;
  }

  async fetch(request) {
    if (request.headers.get('Upgrade') !== 'websocket') {
      return new Response(
        `OK - jeefat-alqahl online relay (cloudflare)\nconnected: ${this.clients.size}\nrooms: ${this.rooms.size}\n` +
          `totalConnections: ${this.totalConnections}\nmessagesRelayed: ${this.messagesRelayed}\n`,
        { headers: { 'Content-Type': 'text/plain; charset=utf-8' } }
      );
    }
    const pair = new WebSocketPair();
    const [clientSide, server] = Object.values(pair);
    server.accept();
    this.totalConnections++;
    this.handleSocket(server);
    return new Response(null, { status: 101, webSocket: clientSide });
  }

  send(ws, obj) {
    try {
      ws.send(JSON.stringify(obj));
      return true;
    } catch {
      return false;
    }
  }

  leaveCurrentRoom(id, client) {
    if (!client || !client.room) return;
    const set = this.rooms.get(client.room);
    if (set) {
      set.delete(id);
      if (set.size === 0) this.rooms.delete(client.room);
    }
    client.room = null;
  }

  broadcastToRoom(room, fromId, pkt) {
    const set = this.rooms.get(room);
    if (!set || !set.size) return;
    for (const otherId of set) {
      if (otherId === fromId) continue;
      const c = this.clients.get(otherId);
      if (c && this.send(c.ws, { op: 'pkt', pkt })) this.messagesRelayed++;
    }
  }

  async queueInbox(id, pkt) {
    const key = `inbox:${id}`;
    const now = Date.now();
    const arr = ((await this.ctx.storage.get(key)) || []).filter((e) => now - e.ts < INBOX_TTL_MS);
    arr.push({ pkt, ts: now });
    while (arr.length > INBOX_CAP_PER_ID) arr.shift();
    await this.ctx.storage.put(key, arr);
  }

  async flushInbox(id, ws) {
    const key = `inbox:${id}`;
    const arr = await this.ctx.storage.get(key);
    if (!arr || !arr.length) return;
    await this.ctx.storage.delete(key);
    const now = Date.now();
    for (const entry of arr) {
      if (now - entry.ts < INBOX_TTL_MS) this.send(ws, { op: 'pkt', pkt: entry.pkt });
    }
  }

  async sendToPlayer(targetId, pkt) {
    const c = this.clients.get(targetId);
    if (c && this.send(c.ws, { op: 'pkt', pkt })) {
      this.messagesRelayed++;
      return;
    }
    await this.queueInbox(targetId, pkt);
  }

  handleSocket(ws) {
    let myId = null;
    let helloed = false;
    let msgCount = 0;
    let windowStart = Date.now();

    const helloTimer = setTimeout(() => {
      if (!helloed) { try { ws.close(4001, 'hello timeout'); } catch {} }
    }, HELLO_GRACE_MS);

    ws.addEventListener('message', async (ev) => {
      const now = Date.now();
      if (now - windowStart > 1000) { windowStart = now; msgCount = 0; }
      if (++msgCount > RATE_LIMIT_PER_SEC) { try { ws.close(4008, 'rate limit'); } catch {} return; }
      if (typeof ev.data !== 'string' || ev.data.length > MAX_MESSAGE_BYTES) return;

      let msg;
      try { msg = JSON.parse(ev.data); } catch { return; }
      if (!msg || typeof msg !== 'object' || !msg.op) return;

      switch (msg.op) {
        case 'hello': {
          if (!validId(msg.id)) return;
          const prev = this.clients.get(msg.id);
          if (prev && prev.ws !== ws) {
            try { prev.ws.close(4000, 'replaced by newer connection'); } catch {}
            this.leaveCurrentRoom(msg.id, prev);
          }
          myId = msg.id;
          helloed = true;
          this.clients.set(myId, {
            ws,
            name: String(msg.name || 'لاعب').slice(0, 24),
            avatar: String(msg.avatar || '🪖').slice(0, 4),
            outfit: String(msg.outfit || 'ranger').slice(0, 24),
            level: Number(msg.level) || 1,
            room: null,
          });
          this.send(ws, { op: 'hello_ack', ok: true });
          await this.flushInbox(myId, ws);
          break;
        }
        case 'join_room': {
          if (!helloed || !myId || !validRoom(msg.room)) return;
          const client = this.clients.get(myId);
          if (!client) return;
          this.leaveCurrentRoom(myId, client);
          client.room = msg.room;
          let set = this.rooms.get(msg.room);
          if (!set) { set = new Set(); this.rooms.set(msg.room, set); }
          set.add(myId);
          break;
        }
        case 'leave_room': {
          if (!helloed || !myId) return;
          this.leaveCurrentRoom(myId, this.clients.get(myId));
          break;
        }
        case 'send': {
          if (!helloed || !myId) return;
          const client = this.clients.get(myId);
          const pkt = msg.pkt;
          if (!client || !pkt || typeof pkt !== 'object') return;
          if (msg.to === 'room') {
            if (client.room) this.broadcastToRoom(client.room, myId, pkt);
          } else if (validId(msg.to)) {
            await this.sendToPlayer(msg.to, pkt);
          }
          break;
        }
        default:
          break;
      }
    });

    const onClose = () => {
      clearTimeout(helloTimer);
      if (!myId) return;
      const client = this.clients.get(myId);
      if (!client || client.ws !== ws) return;
      if (client.room) {
        this.broadcastToRoom(client.room, myId, { type: 'leave', fromId: myId, name: client.name });
        this.leaveCurrentRoom(myId, client);
      }
      this.clients.delete(myId);
    };
    ws.addEventListener('close', onClose);
    ws.addEventListener('error', () => { try { ws.close(); } catch {} });
  }
}
