// Serves the game and passes messages between the phones in a room.
// The match itself runs on the phone of whoever created the room.
const http = require('http');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { WebSocketServer } = require('ws');

const PORT = Number(process.env.PORT) || 4173;
const MAX_ROOMS = 500;
const MAX_GUESTS = 5;
const HOST_GRACE = 20000; // time a host has to return, for example after a screen lock
const LETTERS = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
const TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.png': 'image/png', '.webmanifest': 'application/manifest+json', '.mp3': 'audio/mpeg'
};
const FOLDERS = new Set(['textures', 'icons', 'vendor']);

function lanAddresses() {
  const all = Object.values(os.networkInterfaces()).flat()
    .filter(net => net.family === 'IPv4' && !net.internal).map(net => net.address);
  // Home networks first; virtual adapters usually use other ranges.
  const rank = address => (address.startsWith('192.168.') ? 0 : address.startsWith('10.') ? 1 : 2);
  return all.sort((a, b) => rank(a) - rank(b));
}

const server = http.createServer((request, response) => {
  const fail = status => { response.writeHead(status); response.end(); };
  let name;
  try { name = decodeURIComponent(new URL(request.url, 'http://x').pathname).slice(1) || 'index.html'; } catch { return fail(400); }
  if (name === 'api/info') {
    response.writeHead(200, { 'Content-Type': 'application/json' });
    return response.end(JSON.stringify({ addresses: lanAddresses() }));
  }
  const parts = name.split('/');
  const type = TYPES[path.extname(name)];
  const allowed = parts.length === 1 || (parts.length === 2 && FOLDERS.has(parts[0]));
  if (!type || !allowed || name === 'server.js' || /\\|\.\./.test(name)) return fail(404);
  fs.readFile(path.join(__dirname, ...parts), (error, data) => {
    if (error) return fail(404);
    response.writeHead(200, { 'Content-Type': type, 'Cache-Control': type === 'audio/mpeg' ? 'max-age=86400' : 'no-cache' });
    response.end(data);
  });
});

const rooms = new Map(); // code -> { key, host, guests: Map(id -> socket), lastHost, graceTimer }
let nextId = 1;

const sockets = new WebSocketServer({ server, path: '/ws', maxPayload: 16 * 1024 });

function send(socket, text) {
  // A phone that cannot keep up skips messages; the next ones contain all it needs.
  if (socket && socket.readyState === 1 && socket.bufferedAmount < 16 * 1024) socket.send(text);
}

function refuse(socket, reason) {
  send(socket, `E${reason}`);
  socket.close();
}

function closeRoom(code, reason) {
  const room = rooms.get(code);
  if (!room) return;
  rooms.delete(code);
  for (const guest of room.guests.values()) refuse(guest, reason);
}

function newCode() {
  let code;
  do code = Array.from({ length: 4 }, () => LETTERS[Math.floor(Math.random() * LETTERS.length)]).join('');
  while (rooms.has(code));
  return code;
}

function hostRoom(socket, { code, key }) {
  if (typeof key !== 'string' || key.length < 8) return refuse(socket, 'gone');
  let room = rooms.get(code);
  if (code) {
    if (!room || room.key !== key) return refuse(socket, 'gone');
    clearTimeout(room.graceTimer);
    if (room.host && room.host !== socket) room.host.terminate();
  } else {
    if (rooms.size >= MAX_ROOMS) return refuse(socket, 'full');
    code = newCode();
    room = { key, host: null, guests: new Map(), lastHost: '' };
    rooms.set(code, room);
  }
  room.host = socket;
  send(socket, `O${code}`);
  socket.onText = text => {
    room.lastHost = `Dhost|${text}`;
    for (const guest of room.guests.values()) send(guest, room.lastHost);
  };
  // Like onText, but not for the guests in `ids`: they have a direct line to the host.
  socket.onPartial = (ids, text) => {
    const direct = new Set(ids.split(','));
    for (const [id, guest] of room.guests) if (!direct.has(id)) send(guest, `Dhost|${text}`);
  };
  socket.onSignal = (id, text) => send(room.guests.get(id), `Shost|${text}`);
  socket.onGone = () => {
    if (room.host !== socket) return;
    room.host = null;
    if (socket.leftOnPurpose) closeRoom(code, 'gone');
    else room.graceTimer = setTimeout(() => closeRoom(code, 'gone'), HOST_GRACE);
  };
}

function joinRoom(socket, { code }) {
  const room = rooms.get(code);
  if (!room) return refuse(socket, 'no-room');
  if (room.guests.size >= MAX_GUESTS) return refuse(socket, 'full');
  const id = String(nextId++);
  room.guests.set(id, socket);
  send(socket, `O${code}`);
  if (room.lastHost) send(socket, room.lastHost);
  socket.onText = text => send(room.host, `D${id}|${text}`);
  socket.onSignal = (_, text) => send(room.host, `S${id}|${text}`);
  socket.onGone = () => {
    room.guests.delete(id);
    send(room.host, `X${id}`);
  };
}

sockets.on('connection', socket => {
  socket.alive = true;
  let budget = 150;
  let refilled = Date.now();
  socket.on('pong', () => { socket.alive = true; });
  socket.on('error', () => {});
  socket.on('message', data => {
    socket.alive = true;
    const now = Date.now();
    budget = Math.min(150, budget + (now - refilled) * .15);
    refilled = now;
    if (--budget < 0) return socket.terminate();
    const text = data.toString();
    if (text[0] === 'P') {
      if (socket.onText) socket.onText(text.slice(1));
      return;
    }
    if (text[0] === 'Q' || text[0] === 'S') {
      const split = text.indexOf('|');
      const pass = text[0] === 'Q' ? socket.onPartial : socket.onSignal;
      if (pass && split > 0) pass(text.slice(1, split), text.slice(split + 1));
      return;
    }
    if (socket.onText) return;
    let request;
    try { request = JSON.parse(text.slice(1)); } catch { return socket.terminate(); }
    if (!request || typeof request !== 'object') return socket.terminate();
    if (text[0] === 'H') hostRoom(socket, request);
    else if (text[0] === 'J') joinRoom(socket, request);
  });
  socket.on('close', code => {
    socket.leftOnPurpose = code === 1000;
    if (socket.onGone) socket.onGone();
  });
});

setInterval(() => {
  for (const socket of sockets.clients) {
    if (!socket.alive) { socket.terminate(); continue; }
    socket.alive = false;
    socket.ping();
  }
}, 10000);

server.on('error', error => {
  console.error(error.code === 'EADDRINUSE' ? `Port ${PORT} is in use. Is the game already running?` : error.message);
  process.exit(1);
});
server.listen(PORT, () => {
  console.log(`Curve Fieber on this computer:  http://localhost:${PORT}/`);
  for (const address of lanAddresses()) console.log(`On phones in the same Wi-Fi:    http://${address}:${PORT}/`);
});
