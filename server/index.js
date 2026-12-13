// خادم الأونلاين (WebSocket Relay) للعبة "جيفة القحل"
// -----------------------------------------------------------------------------
// سيرفر بسيط وموثوق: لا يخزّن منطق اللعبة، فقط يوصل الرسائل بين اللاعبين:
//   - طلبات/قبول الصداقة
//   - الدعوات (Invites) لعالم اللاعب
//   - الشات النصي
//   - مزامنة الحركة/الزومبي/الأسلحة/الهياكل أثناء اللعب التعاوني
//
// البروتوكول (JSON عبر WebSocket):
//   العميل -> السيرفر:
//     { op:'hello', id, name, avatar, outfit, level }   أول رسالة بعد الاتصال
//     { op:'join_room', room }                          الانضمام لغرفة (بثّ الرسائل بين أعضائها)
//     { op:'leave_room' }                                مغادرة الغرفة الحالية
//     { op:'send', to:'<playerId>'|'room', pkt:{...} }   توصيل حزمة لعبة لهدف محدد أو لكل الغرفة
//   السيرفر -> العميل:
//     { op:'hello_ack', ok:true }
//     { op:'pkt', pkt:{...} }                            حزمة واردة من لاعب آخر
//
// لا يوجد قاعدة بيانات: قائمة الأصدقاء تبقى محفوظة محلياً بجهاز كل لاعب (كما كانت
// مصممة أصلاً)، والسيرفر فقط "يوصل" رسائل لحظية + صندوق وارد بسيط بالذاكرة لتسليم
// الرسائل المتأخرة (دعوة/طلب صداقة) عندما يعود الصديق للاتصال، لمدة محدودة.

const http = require('http');
const { WebSocketServer } = require('ws');

const PORT = process.env.PORT || 8080;
const MAX_PAYLOAD_BYTES = 64 * 1024; // 64KB لكل رسالة كحد أقصى
const INBOX_CAP_PER_ID = 40; // أقصى عدد رسائل غير مُسلَّمة نحتفظ بها لكل لاعب
const INBOX_TTL_MS = 3 * 24 * 60 * 60 * 1000; // 3 أيام قبل إسقاط الرسائل غير المُسلَّمة
const RATE_LIMIT_PER_SEC = 80; // أقصى عدد رسائل بالثانية لكل اتصال (حماية بسيطة من الإساءة)
const HELLO_GRACE_MS = 10 * 1000; // مهلة إرسال أول hello بعد الاتصال

/** @type {Map<string, {ws: import('ws').WebSocket, name:string, avatar:string, outfit:string, level:number, room:string|null, lastSeen:number}>} */
const clients = new Map();
/** @type {Map<string, Set<string>>} */
const rooms = new Map();
/** @type {Map<string, Array<{pkt:any, ts:number}>>} */
const inbox = new Map();

let totalConnections = 0;
let messagesRelayed = 0;

function log(...args) {
  console.log(new Date().toISOString(), ...args);
}

function safeSend(ws, obj) {
  if (!ws || ws.readyState !== ws.OPEN) return false;
  try {
    ws.send(JSON.stringify(obj));
    return true;
  } catch {
    return false;
  }
}

function pruneInboxFor(id) {
  const arr = inbox.get(id);
  if (!arr) return;
  const now = Date.now();
  const fresh = arr.filter((e) => now - e.ts < INBOX_TTL_MS);
  if (fresh.length) inbox.set(id, fresh);
  else inbox.delete(id);
}

function queueInbox(id, pkt) {
  if (!id) return;
  let arr = inbox.get(id);
  if (!arr) {
    arr = [];
    inbox.set(id, arr);
  }
  arr.push({ pkt, ts: Date.now() });
  while (arr.length > INBOX_CAP_PER_ID) arr.shift();
}

function flushInbox(id, ws) {
  const arr = inbox.get(id);
  if (!arr || !arr.length) return;
  for (const entry of arr) {
    safeSend(ws, { op: 'pkt', pkt: entry.pkt });
  }
  inbox.delete(id);
}

function roomSet(room) {
  let set = rooms.get(room);
  if (!set) {
    set = new Set();
    rooms.set(room, set);
  }
  return set;
}

function leaveCurrentRoom(id, client) {
  if (!client || !client.room) return;
  const set = rooms.get(client.room);
  if (set) {
    set.delete(id);
    if (set.size === 0) rooms.delete(client.room);
  }
  client.room = null;
}

function broadcastToRoom(room, fromId, pkt) {
  const set = rooms.get(room);
  if (!set || !set.size) return;
  for (const otherId of set) {
    if (otherId === fromId) continue;
    const c = clients.get(otherId);
    if (c && c.ws.readyState === c.ws.OPEN) {
      safeSend(c.ws, { op: 'pkt', pkt });
      messagesRelayed++;
    }
  }
}

function sendToPlayer(targetId, pkt) {
  const c = clients.get(targetId);
  if (c && c.ws.readyState === c.ws.OPEN) {
    safeSend(c.ws, { op: 'pkt', pkt });
    messagesRelayed++;
    return true;
  }
  queueInbox(targetId, pkt);
  return false;
}

function validId(id) {
  return typeof id === 'string' && id.length >= 2 && id.length <= 40;
}

function validRoom(room) {
  return typeof room === 'string' && room.length >= 2 && room.length <= 24;
}

const server = http.createServer((req, res) => {
  // فحص صحة بسيط يستخدمه Render (ويفيد أيضاً بفتح الرابط في المتصفح للتأكد إن السيرفر شغال)
  res.writeHead(200, { 'Content-Type': 'text/plain; charset=utf-8' });
  res.end(
    `OK - jeefat-alqahl online relay\n` +
      `connected: ${clients.size}\nrooms: ${rooms.size}\n` +
      `totalConnections: ${totalConnections}\nmessagesRelayed: ${messagesRelayed}\n`
  );
});

const wss = new WebSocketServer({ server, maxPayload: MAX_PAYLOAD_BYTES });

wss.on('connection', (ws) => {
  totalConnections++;
  let myId = null;
  let helloed = false;
  let msgCount = 0;
  let msgWindowStart = Date.now();

  const helloTimer = setTimeout(() => {
    if (!helloed) {
      try { ws.close(4001, 'hello timeout'); } catch {}
    }
  }, HELLO_GRACE_MS);

  ws.on('message', (raw) => {
    // حماية بسيطة من الإغراق بالرسائل
    const now = Date.now();
    if (now - msgWindowStart > 1000) {
      msgWindowStart = now;
      msgCount = 0;
    }
    msgCount++;
    if (msgCount > RATE_LIMIT_PER_SEC) {
      try { ws.close(4008, 'rate limit'); } catch {}
      return;
    }

    let msg;
    try {
      msg = JSON.parse(raw.toString());
    } catch {
      return;
    }
    if (!msg || typeof msg !== 'object' || !msg.op) return;

    switch (msg.op) {
      case 'hello': {
        if (!validId(msg.id)) return;
        // إذا كان هذا المعرّف متصل من جهاز/تبويب آخر، نقفل الاتصال القديم (نفس المعرّف الجديد يحل محله)
        const prev = clients.get(msg.id);
        if (prev && prev.ws !== ws) {
          try { prev.ws.close(4000, 'replaced by newer connection'); } catch {}
          leaveCurrentRoom(msg.id, prev);
        }
        myId = msg.id;
        helloed = true;
        clients.set(myId, {
          ws,
          name: String(msg.name || 'لاعب').slice(0, 24),
          avatar: String(msg.avatar || '🪖').slice(0, 4),
          outfit: String(msg.outfit || 'ranger').slice(0, 24),
          level: Number(msg.level) || 1,
          room: null,
          lastSeen: Date.now(),
        });
        safeSend(ws, { op: 'hello_ack', ok: true });
        pruneInboxFor(myId);
        flushInbox(myId, ws);
        break;
      }
      case 'join_room': {
        if (!helloed || !myId || !validRoom(msg.room)) return;
        const client = clients.get(myId);
        if (!client) return;
        leaveCurrentRoom(myId, client);
        client.room = msg.room;
        roomSet(msg.room).add(myId);
        break;
      }
      case 'leave_room': {
        if (!helloed || !myId) return;
        const client = clients.get(myId);
        leaveCurrentRoom(myId, client);
        break;
      }
      case 'send': {
        if (!helloed || !myId) return;
        const client = clients.get(myId);
        if (!client) return;
        client.lastSeen = Date.now();
        const pkt = msg.pkt;
        if (!pkt || typeof pkt !== 'object') return;
        if (msg.to === 'room') {
          if (client.room) broadcastToRoom(client.room, myId, pkt);
        } else if (validId(msg.to)) {
          sendToPlayer(msg.to, pkt);
        }
        break;
      }
      default:
        break;
    }
  });

  ws.on('close', () => {
    clearTimeout(helloTimer);
    if (!myId) return;
    const client = clients.get(myId);
    if (!client || client.ws !== ws) return; // تم استبداله باتصال أحدث لنفس المعرّف، لا تحذف الأحدث
    if (client.room) {
      broadcastToRoom(client.room, myId, { type: 'leave', fromId: myId, name: client.name });
      leaveCurrentRoom(myId, client);
    }
    clients.delete(myId);
  });

  ws.on('error', () => {
    try { ws.close(); } catch {}
  });
});

// تنظيف دوري لصندوق الوارد (رسائل منتهية الصلاحية) كل 10 دقائق
setInterval(() => {
  for (const id of [...inbox.keys()]) pruneInboxFor(id);
}, 10 * 60 * 1000).unref();

server.listen(PORT, () => {
  log(`jeefat-alqahl online relay listening on :${PORT}`);
});
