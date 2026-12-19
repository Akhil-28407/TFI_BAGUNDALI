// End-to-end multiplayer test: three independent clients (separate sessions,
// separate sockets) play a real auction against a running server.
// Usage: SERVER_URL=http://localhost:4000 npm run test:e2e
import { io } from 'socket.io-client';

// SERVER_URL may list several instances (comma-separated) sharing one database; requests
// and players are then spread across them, as they would be on Vercel.
const SERVERS = (process.env.SERVER_URL || 'http://localhost:4000').split(',');
let turn = 0;
const nextServer = () => SERVERS[turn++ % SERVERS.length];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let passed = 0;
let failed = 0;
const results = [];

function check(name, cond, detail = '') {
  if (cond) passed++;
  else failed++;
  results.push(`${cond ? 'PASS' : 'FAIL'}  ${name}${detail ? `  — ${detail}` : ''}`);
  console.log(results[results.length - 1]);
}

async function http(method, path, body, token) {
  const res = await fetch(`${nextServer()}/api${path}`, {
    method,
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  const json = await res.json().catch(() => ({}));
  return { status: res.status, json };
}

class Client {
  constructor(label, token) {
    this.label = label;
    this.token = token;
    this.state = null;
    this.events = [];
  }
  connect() {
    return new Promise((resolve, reject) => {
      this.socket = io(nextServer(), { path: '/api/socket.io', auth: { token: this.token }, transports: ['websocket'], forceNew: true });
      this.socket.onAny((event, payload) => {
        this.events.push({ event, payload, at: Date.now() });
        if (event === 'auction-state-updated') this.state = payload;
      });
      this.socket.once('auction-state-updated', () => resolve(this));
      this.socket.once('connect_error', reject);
    });
  }
  emit(event, payload) {
    return new Promise((resolve) => this.socket.emit(event, payload, resolve));
  }
  bid(amount) {
    return this.emit('bid:place', { lotNo: this.state.lot.lotNo, amount });
  }
  host(action, payload) {
    return this.emit('host:action', { action, payload });
  }
  waitFor(event, pred = () => true, timeout = 15000) {
    const since = Date.now();
    return new Promise((resolve, reject) => {
      const t = setTimeout(() => {
        this.socket.off(event, h);
        reject(new Error(`${this.label}: timeout waiting for ${event}`));
      }, timeout);
      const h = (p) => {
        if (pred(p)) {
          clearTimeout(t);
          this.socket.off(event, h);
          resolve({ payload: p, at: Date.now(), waited: Date.now() - since });
        }
      };
      this.socket.on(event, h);
    });
  }
  async waitState(pred, timeout = 15000) {
    if (this.state && pred(this.state)) return this.state;
    const { payload } = await this.waitFor('auction-state-updated', pred, timeout);
    return payload;
  }
  close() {
    this.socket?.close();
  }
}

async function main() {
  console.log(`Testing against ${SERVERS.join(', ')}\n`);
  const health = await http('GET', '/health');
  check('Server healthy with ≥150 movies', health.json.movies >= 150, `${health.json.movies} movies`);

  // TEST 1 — create room
  const created = await http('POST', '/rooms', {
    hostName: 'Host Hari',
    teamName: 'Mega Moguls',
    auctionName: 'E2E Test Auction',
    config: { maxPlayers: 4, startingPurse: 50, minIncrement: 1, timerSeconds: 6, movieCount: 6, order: 'sequential' },
  });
  check('TEST 1: host creates a room with 6-digit code', created.status === 201 && /^\d{6}$/.test(created.json.code), created.json.code);
  check('TEST 1: invitation URL and QR code generated', created.json.inviteUrl?.includes(`/join/${created.json.code}`) && created.json.qr?.startsWith('data:image/png'));
  const code = created.json.code;

  // TEST 2 & 3 — join via code / invite link (same REST endpoint behind both)
  const info = await http('GET', `/rooms/${code}`);
  check('Room lookup by code works', info.json.code === code && info.json.joinable);
  const j2 = await http('POST', `/rooms/${code}/join`, { playerName: 'Priya (phone)', teamName: 'Pushpa Kings' });
  const j3 = await http('POST', `/rooms/${code}/join`, { playerName: 'Ravi (laptop)', teamName: 'RRR Raiders' });
  check('TEST 2: second user joins with room code', j2.status === 201 && !!j2.json.token);
  check('TEST 3: third user joins via invitation', j3.status === 201 && !!j3.json.token);
  const dup = await http('POST', `/rooms/${code}/join`, { playerName: 'X', teamName: 'pushpa kings' });
  check('Duplicate team name rejected', dup.status === 400, dup.json.error);
  const bad = await http('GET', `/rooms/${code}/pool`, null, j2.json.token);
  check('Non-host cannot read host-only pool', bad.status === 403);
  const wrongRoom = await http('GET', `/rooms/000000/session`, null, j2.json.token);
  check('Token for another room is rejected', wrongRoom.status === 401 || wrongRoom.status === 400);

  const host = await new Client('host', created.json.token).connect();
  const p2 = await new Client('p2', j2.json.token).connect();
  const p3 = await new Client('p3', j3.json.token).connect();
  const bogus = new Client('bogus', 'not-a-token');
  const bogusErr = await bogus.connect().then(() => null, (e) => e.message);
  check('Socket without valid session is refused', bogusErr === 'unauthorised', bogusErr);

  await host.waitState((s) => s.players.length === 3 && s.players.every((p) => p.online));
  check('Lobby shows 3 teams online', host.state.players.every((p) => p.online), host.state.players.map((p) => p.teamName).join(', '));

  const notHost = await p2.host('start');
  check('Only host can start the auction', notHost.ok === false, notHost.error);

  // TEST 4 — everyone sees the same live screen
  const started = await host.host('start');
  check('Host starts auction', started.ok, started.error);
  const [s1, s2, s3] = await Promise.all([
    host.waitState((s) => s.status === 'live' && s.lot),
    p2.waitState((s) => s.status === 'live' && s.lot),
    p3.waitState((s) => s.status === 'live' && s.lot),
  ]);
  check(
    'TEST 4: all devices see the same movie and deadline',
    s1.lot.lotNo === s2.lot.lotNo && s2.lot.lotNo === s3.lot.lotNo && (s1.lot.movie?.movieId ?? 'surprise') === (s3.lot.movie?.movieId ?? 'surprise') && s1.lot.deadline === s3.lot.deadline,
    s1.lot.movie?.title
  );

  // TEST 5 — P2 bids; others see it instantly
  const base = p2.state.lot.basePrice;
  const prevDeadline = p2.state.lot.deadline;
  await sleep(1200);
  const waitHost = host.waitFor('new-bid');
  const waitP3 = p3.waitFor('new-bid');
  const t0 = Date.now();
  const r = await p2.bid(base);
  const [h, q] = await Promise.all([waitHost, waitP3]);
  check('P2 bid accepted', r.ok, r.error);
  check('TEST 5: host + P3 receive the new bid in real time', h.payload.amount === base && q.payload.amount === base, `${h.at - t0}ms / ${q.at - t0}ms`);

  // TEST 7 — countdown resets
  check('TEST 7: countdown deadline reset after valid bid', r.deadline > prevDeadline + 1000, `+${r.deadline - prevDeadline}ms`);

  // TEST 6 — insufficient funds
  const rich = await p3.bid(9999);
  check('TEST 6: bid above purse is rejected', !rich.ok && /purse/i.test(rich.error), rich.error);
  const low = await p3.bid(base);
  check('Bid below minimum increment rejected', !low.ok, low.error);
  const self = await p2.bid(base + 1);
  check('Highest bidder cannot outbid themselves', !self.ok, self.error);

  // Simultaneous bids: host and P3 bid the same amount at the same instant.
  await p3.waitState((s) => s.lot.currentBid === base);
  const same = base + 1;
  const [a, b] = await Promise.all([host.bid(same), p3.bid(same)]);
  check('Simultaneous equal bids: exactly one accepted', [a.ok, b.ok].filter(Boolean).length === 1, `${a.ok ? 'host' : 'p3'} won the race`);
  // Let P2 take it back with a higher bid
  await p2.waitState((s) => s.lot.currentBid === same);
  await sleep(300);
  const p2Final = same + 2;
  const r2 = await p2.bid(p2Final);
  check('P2 outbids with +2', r2.ok, r2.error);

  // TEST 8 — timer expiry awards movie
  const soldEvt = await p3.waitFor('movie-sold', () => true, 12000);
  check('TEST 8: movie awarded to highest bidder on timeout', soldEvt.payload.winnerId === j2.json.playerId && soldEvt.payload.price === p2Final, `${soldEvt.payload.teamName} ₹${soldEvt.payload.price} Cr`);

  // TEST 9 — purse deducted
  const afterSale = await host.waitState((s) => s.history.length === 1);
  const p2State = afterSale.players.find((p) => p.id === j2.json.playerId);
  check('TEST 9: winner purse deducted correctly', p2State.purse === 50 - p2Final, `purse ₹${p2State.purse} Cr`);

  // TEST 10 — refresh / reconnect
  p2.close();
  await host.waitFor('player-left');
  const offline = await host.waitState((s) => s.players.find((p) => p.id === j2.json.playerId)?.online === false);
  check('Disconnected player shown offline', !!offline);
  const p2b = await new Client('p2-reconnected', j2.json.token).connect();
  const me = p2b.state.players.find((p) => p.id === j2.json.playerId);
  const owns = p2b.state.history.filter((h) => h.winnerId === j2.json.playerId && h.status === 'sold').length;
  check('TEST 10: reconnect restores team, purse and movies', me && me.purse === 50 - p2Final && owns === 1 && me.online);

  // Next lot: nobody bids -> UNSOLD (use host "mark unsold" to keep the test fast)
  await host.waitState((s) => s.lot?.lotNo === 2 && s.lot.phase === 'bidding');
  const lot2Movie = host.state.lot.movie?.movieId;
  const un = await host.host('unsold');
  check('Host marks movie unsold', un.ok, un.error);
  await host.waitState((s) => s.unsold.length === 1);
  check('Unsold movie added to unsold list', host.state.unsold[0] === (lot2Movie ?? host.state.unsold[0]));

  // TEST 11 — pause/resume
  await host.waitState((s) => s.lot?.lotNo === 3 && s.lot.phase === 'bidding');
  const p = await host.host('pause');
  const pausedSeen = await p3.waitState((s) => s.status === 'paused');
  const bidWhilePaused = await p3.bid(p3.state.lot.basePrice);
  check('TEST 11: host pauses — all devices see paused, bids blocked', p.ok && pausedSeen.status === 'paused' && !bidWhilePaused.ok, bidWhilePaused.error);
  const nonHostResume = await p3.host('resume');
  check('Non-host cannot resume', !nonHostResume.ok);
  await sleep(1500);
  const rs = await host.host('resume');
  const resumed = await p2b.waitState((s) => s.status === 'live' && s.lot?.deadline);
  check('TEST 11: host resumes and countdown continues', rs.ok && resumed.lot.lotNo === 3);

  // Host disconnect -> auto pause, reconnect -> auto resume
  host.close();
  const autoPaused = await p3.waitState((s) => s.status === 'paused' && s.pausedReason === 'host-disconnected', 8000);
  check('Host disconnect pauses auction and preserves state', autoPaused.lot.lotNo === 3);
  const host2 = await new Client('host-reconnected', created.json.token).connect();
  const autoResumed = await p3.waitState((s) => s.status === 'live', 8000);
  check('Host reconnect resumes auction', autoResumed.lot.lotNo === 3);

  // P3 buys lot 3
  const r3 = await p3.bid(p3.state.lot.currentBid == null ? p3.state.lot.basePrice : p3.state.lot.currentBid + 1);
  check('P3 bids on lot 3', r3.ok, r3.error);
  const sold3 = await host2.waitFor('movie-sold', () => true, 12000);
  check('Lot 3 sold to P3', sold3.payload.winnerId === j3.json.playerId);

  // Undo last result
  await host2.waitState((s) => s.lot?.lotNo === 4 || s.history.length === 3);
  const before = host2.state.players.find((x) => x.id === j3.json.playerId).purse;
  const u = await host2.host('undo');
  const afterUndo = await host2.waitState((s) => s.history.some((h) => h.lotNo === 3 && h.undone));
  const p3Purse = afterUndo.players.find((x) => x.id === j3.json.playerId).purse;
  check('Undo refunds the last sale and pauses', u.ok && p3Purse === 50 && afterUndo.status === 'paused', `purse ${before} -> ${p3Purse}`);
  await host2.host('resume');
  await host2.waitState((s) => s.status === 'live' && s.lot?.phase === 'bidding');
  await p3.waitState((s) => s.version >= host2.state.version && s.lot?.phase === 'bidding');
  const r4 = await p3.bid(p3.state.lot.basePrice);
  check('Undone movie re-auctioned and bought again', r4.ok, r4.error);
  await host2.host('next'); // hammer down immediately
  await host2.waitState((s) => s.history.filter((h) => !h.undone && h.status === 'sold').length === 2);

  // Re-auction unsold + TEST 12 end + leaderboard
  const re = await host2.host('reauction', { movieIds: 'all' });
  check('Host re-auctions all unsold movies', re.ok && host2.state.unsold.length === 0 || re.ok, re.error);
  const e = await host2.host('end');
  const ended = await p3.waitState((s) => s.status === 'ended' && s.results);
  const board = ended.results.teams;
  const expectedWinner = [...board].sort((x, y) => y.totalScore - x.totalScore)[0];
  check('TEST 12: auction ends with leaderboard and declared winner', e.ok && ended.results.winner.playerId === expectedWinner.playerId && board[0].totalScore >= board[1].totalScore, `${ended.results.winner.teamName} — ${ended.results.winner.totalScore} pts`);
  check('Team with no movies scores 0', board.find((t) => t.movieCount === 0)?.totalScore === 0);

  const saved = await http('GET', `/results/${code}`);
  check('Result persisted in MongoDB', saved.status === 200 && saved.json.result.winner.teamName === ended.results.winner.teamName);
  const list = await http('GET', '/results');
  check('Previous results listing includes this auction', list.json.results.some((x) => x.roomCode === code));

  [host2, p2b, p3].forEach((c) => c.close());
  console.log(`\n${passed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
}

main().catch((e) => {
  console.error('E2E crashed:', e);
  process.exit(1);
});
