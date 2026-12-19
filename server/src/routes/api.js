import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import QRCode from 'qrcode';
import { engine, AuctionError, LOGO_PRESETS } from '../auction/engine.js';
import { store } from '../auction/store.js';
import { signSession, verifySession, bearer } from '../auth.js';
import { config } from '../config.js';
import { AuctionResult, AuctionHistory, Bid } from '../models/index.js';

export const api = Router();

const writeLimiter = rateLimit({ windowMs: 60_000, limit: 30, standardHeaders: true, legacyHeaders: false });

const wrap = (fn) => async (req, res) => {
  try {
    await fn(req, res);
  } catch (e) {
    if (e instanceof AuctionError) return res.status(400).json({ error: e.message });
    console.error(e);
    res.status(500).json({ error: 'Server error' });
  }
};

const isCode = (c) => /^\d{6}$/.test(String(c));

function inviteUrlFor(req, code) {
  const origin = config.clientUrl || req.get('origin') || `${req.protocol}://${req.get('host')}`;
  return `${origin.replace(/\/$/, '')}/join/${code}`;
}

async function inviteBundle(req, code) {
  const inviteUrl = inviteUrlFor(req, code);
  const qr = await QRCode.toDataURL(inviteUrl, {
    margin: 1,
    width: 360,
    color: { dark: '#080808', light: '#FFD700' },
  });
  return { inviteUrl, qr };
}

// Resolves the caller's session for a room; 401 if the token does not belong to it.
async function requireSession(req, res) {
  const s = verifySession(bearer(req));
  if (!s || s.roomCode !== req.params.code) {
    res.status(401).json({ error: 'Not authorised for this room' });
    return null;
  }
  const room = await store.get(req.params.code);
  if (!room || !engine.player(room, s.playerId)) {
    res.status(401).json({ error: 'Session is no longer valid for this room' });
    return null;
  }
  return { ...s, room };
}

api.get('/health', (req, res) => res.json({ ok: true, movies: engine.movies.size }));

api.get('/movies', (req, res) => {
  res.set('Cache-Control', 'public, max-age=300');
  res.json({ movies: [...engine.movies.values()].map(({ _id, __v, createdAt, updatedAt, ...m }) => m) });
});

api.get('/logos', (req, res) => res.json({ logos: LOGO_PRESETS }));

api.post(
  '/rooms',
  writeLimiter,
  wrap(async (req, res) => {
    const { room, playerId, userId } = await engine.createRoom(req.body || {});
    await store.create(room);
    const token = signSession({ userId, playerId, roomCode: room.code });
    res.status(201).json({ code: room.code, token, playerId, ...(await inviteBundle(req, room.code)) });
  })
);

api.get(
  '/rooms/:code',
  wrap(async (req, res) => {
    if (!isCode(req.params.code)) return res.status(400).json({ error: 'Room codes are 6 digits' });
    const room = await store.get(req.params.code);
    if (room) return res.json(engine.publicInfo(room));
    const result = await AuctionResult.findOne({ roomCode: req.params.code }).lean();
    if (result) return res.json({ code: req.params.code, name: result.auctionName, status: 'ended', joinable: false });
    res.status(404).json({ error: 'No auction with that code' });
  })
);

api.post(
  '/rooms/:code/join',
  writeLimiter,
  wrap(async (req, res) => {
    if (!isCode(req.params.code)) return res.status(400).json({ error: 'Room codes are 6 digits' });
    const { code } = req.params;
    const { playerId, userId } = await store.mutate(code, (room) => engine.joinRoom(room, req.body || {}), { wait: true });
    const token = signSession({ userId, playerId, roomCode: code });
    res.status(201).json({ code, token, playerId });
  })
);

api.get(
  '/rooms/:code/session',
  wrap(async (req, res) => {
    const s = await requireSession(req, res);
    if (!s) return;
    const p = engine.player(s.room, s.playerId);
    res.json({ playerId: s.playerId, isHost: s.room.hostId === s.playerId, teamName: p.teamName, name: p.name });
  })
);

api.get(
  '/rooms/:code/invite',
  wrap(async (req, res) => {
    if (!(await store.get(req.params.code))) return res.status(404).json({ error: 'Room not found' });
    res.json(await inviteBundle(req, req.params.code));
  })
);

// Host-only: the movies selected for this auction, with effective base prices.
api.get(
  '/rooms/:code/pool',
  wrap(async (req, res) => {
    const s = await requireSession(req, res);
    if (!s) return;
    if (s.room.hostId !== s.playerId) return res.status(403).json({ error: 'Host only' });
    res.json({ movies: engine.poolPreview(s.room) });
  })
);

// Full persisted bidding log for one lot (includes rejected attempts for the host).
api.get(
  '/rooms/:code/lots/:lotNo/bids',
  wrap(async (req, res) => {
    const s = await requireSession(req, res);
    if (!s) return;
    const q = { roomCode: req.params.code, lotNo: Number(req.params.lotNo) };
    if (s.room.hostId !== s.playerId) q.accepted = true;
    const bids = await Bid.find(q).sort({ createdAt: 1 }).lean();
    res.json({ bids: bids.map(({ _id, __v, ...b }) => b) });
  })
);

api.get(
  '/results',
  wrap(async (req, res) => {
    const results = await AuctionResult.find({}, { leaderboard: 0, stats: 0 })
      .sort({ endedAt: -1 })
      .limit(12)
      .lean();
    res.json({
      results: results.map((r) => ({
        roomCode: r.roomCode,
        auctionName: r.auctionName,
        endedAt: r.endedAt,
        playerCount: r.playerCount,
        winner: r.winner && {
          teamName: r.winner.teamName,
          playerName: r.winner.playerName,
          logo: r.winner.logo,
          totalScore: r.winner.totalScore,
          movieCount: r.winner.movieCount,
        },
      })),
    });
  })
);

api.get(
  '/results/:code',
  wrap(async (req, res) => {
    const r = await AuctionResult.findOne({ roomCode: req.params.code }).lean();
    if (!r) return res.status(404).json({ error: 'Result not found' });
    const history = await AuctionHistory.find({ roomCode: req.params.code, undone: false }).sort({ lotNo: 1 }).lean();
    res.json({ result: r, history });
  })
);
