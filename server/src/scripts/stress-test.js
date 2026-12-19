// Runs a fast auction with six teams bidding at once across several server instances,
// then checks that nothing was sold twice and every purse adds up.
// Usage: SERVER_URL=http://localhost:4001,http://localhost:4002 node src/scripts/stress-test.js
// KILL_PID: optionally kill the first instance (the host's) partway through.
import { io } from 'socket.io-client';

const SERVERS = (process.env.SERVER_URL || 'http://localhost:4000').split(',');
const PURSE = 200;
const LOTS = process.env.KILL_PID ? 8 : 6;
const alive = () => (killed ? SERVERS.slice(1) : SERVERS);
let killed = false;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const post = async (path, body) => {
  const res = await fetch(`${SERVERS.at(-1)}/api${path}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const json = await res.json();
  if (!res.ok) throw new Error(json.error);
  return json;
};

const host = await post('/rooms', { hostName: 'H', teamName: 'T0', config: { maxPlayers: 10, startingPurse: PURSE, timerSeconds: 5, movieCount: LOTS } });
// Everyone joins at the same moment, which also races for the room.
const guests = await Promise.all([1, 2, 3, 4, 5].map((i) => post(`/rooms/${host.code}/join`, { playerName: `P${i}`, teamName: `T${i}` })));
const players = [host, ...guests].map((p, i) => ({ ...p, i, sold: [] }));

function connect(p) {
  const list = alive();
  p.socket = io(list[p.i % list.length], { path: '/api/socket.io', transports: ['websocket'], auth: { token: p.token }, forceNew: true, reconnectionDelay: 100 });
  p.socket.on('auction-state-updated', (s) => {
    if (!p.state || s.version >= p.state.version) p.state = s;
  });
  p.socket.on('movie-sold', (e) => p.sold.push(e.lotNo));
}
players.forEach(connect);
while (!players.every((p) => p.state?.players.length === 6 && p.state.players.every((x) => x.online))) await sleep(50);

const act = (action) => new Promise((r) => players[0].socket.emit('host:action', { action }, r));
const t0 = Date.now();
await act('start');
let accepted = 0;
let done = false;
const bidder = async (p) => {
  while (!done) {
    await sleep(100 + Math.random() * 200);
    const lot = p.state.lot;
    if (p.state.status !== 'live' || lot?.phase !== 'bidding' || lot.bidCount >= 12) continue;
    const amount = (lot.currentBid ?? lot.basePrice - 1) + 1;
    const r = await p.socket.timeout(5000).emitWithAck('bid:place', { lotNo: lot.lotNo, amount }).catch(() => ({}));
    if (r.ok) accepted++;
  }
};
players.forEach(bidder);

let sawPause = false;
if (process.env.KILL_PID) {
  await sleep(8000);
  process.kill(Number(process.env.KILL_PID), 'SIGKILL');
  killed = true;
  for (const p of players.filter((x) => x.i % SERVERS.length === 0)) {
    p.socket.close();
    if (p.i) connect(p); // guests move to a surviving instance straight away
  }
  const limit = Date.now() + 45000;
  while (players[1].state.pausedReason !== 'host-disconnected' && Date.now() < limit) await sleep(100);
  sawPause = players[1].state.status === 'paused';
  connect(players[0]);
}
while (!['unsold-review', 'ended'].includes(players[1].state.status) && Date.now() - t0 < 110000) await sleep(100);
done = true;
await sleep(500);
const s = players[1].state;
const sold = s.history.filter((h) => h.status === 'sold');
const checks = {
  'auction finished': ['unsold-review', 'ended'].includes(s.status),
  'each lot closed exactly once': new Set(s.history.map((h) => h.lotNo)).size === s.history.length && s.history.length === LOTS,
  'bids strictly increase in every lot': s.history.every((h) => h.bids.every((b, i) => !i || b.amount > h.bids[i - 1].amount)),
  'no accepted bid was lost': s.history.reduce((a, h) => a + h.bids.length, 0) >= accepted,
  'every purse adds up': s.players.every((p) => p.purse === PURSE - sold.filter((h) => h.winnerId === p.id).reduce((a, h) => a + h.price, 0)),
  'no SOLD event shown twice': players.every((p) => new Set(p.sold).size === p.sold.length),
  'all players see the same state': new Set(players.map((p) => p.state.version)).size === 1,
  ...(process.env.KILL_PID ? { 'losing the host\'s server paused the auction': sawPause } : {}),
};
for (const [k, v] of Object.entries(checks)) console.log(v ? 'PASS' : 'FAIL', k);
console.log(`${accepted} bids accepted over ${s.history.length} lots in ${Math.round((Date.now() - t0) / 1000)}s`);
process.exit(Object.values(checks).every(Boolean) ? 0 : 1);
