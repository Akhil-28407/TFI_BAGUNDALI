// Authoritative auction engine. One in-memory state object per room is the single
// source of truth while the server runs; every mutation is persisted to MongoDB so
// rooms survive restarts. Node's single-threaded event loop makes each handler
// atomic, so two simultaneous bids are always applied one after the other and the
// second is re-validated against the first.
import crypto from 'node:crypto';
import { config } from '../config.js';
import {
  AuctionRoom,
  AuctionHistory,
  AuctionResult,
  Bid,
  Movie,
  Player,
  Team,
  User,
} from '../models/index.js';
import { computeLeaderboard, computeStats, normaliseWeights, DEFAULT_WEIGHTS } from './scoring.js';

const ACTIVE = ['lobby', 'live', 'paused', 'unsold-review'];
const MAX_ACTIVITY = 300;
const LOGO_PRESETS = ['🎬', '🦁', '🔥', '👑', '⚔️', '🐯', '🦅', '💎', '🌟', '🎭', '🚀', '🐉', '⚡', '🏆', '🎯', '🌪️'];

export class AuctionError extends Error {}

const clampInt = (v, min, max, dflt) => {
  const n = Math.round(Number(v));
  if (!Number.isFinite(n)) return dflt;
  return Math.max(min, Math.min(max, n));
};
const cleanText = (s, max) =>
  String(s ?? '')
    .replace(/[\u0000-\u001f<>]/g, '')
    .trim()
    .slice(0, max);

export function sanitizeLogo(logo) {
  if (!logo) return LOGO_PRESETS[0];
  const s = String(logo);
  if (LOGO_PRESETS.includes(s)) return s;
  if (/^data:image\/(png|jpeg|webp|gif);base64,[A-Za-z0-9+/=]+$/.test(s) && s.length <= 200_000) return s;
  return LOGO_PRESETS[0];
}

export function sanitizeConfig(input = {}, catalogSize = 200) {
  const mode = input.mode || {};
  const modeType = ['all', 'superstar', 'director', 'genre', 'classic'].includes(mode.type) ? mode.type : 'all';
  const values = Array.isArray(mode.values)
    ? mode.values.map((v) => cleanText(v, 60)).filter(Boolean).slice(0, 20)
    : [];
  const scoring = input.scoring || {};
  return {
    maxPlayers: clampInt(input.maxPlayers, 2, 10, 10),
    startingPurse: clampInt(input.startingPurse, 20, 1000, 100),
    minIncrement: clampInt(input.minIncrement, 1, 50, 1),
    timerSeconds: clampInt(input.timerSeconds, 5, 120, 20),
    movieCount: clampInt(input.movieCount, 2, catalogSize, Math.min(40, catalogSize)),
    order: input.order === 'sequential' ? 'sequential' : 'random',
    mode: { type: modeType, values, classicBefore: clampInt(mode.classicBefore, 1960, 2026, 2000) },
    maxMoviesPerTeam: clampInt(input.maxMoviesPerTeam, 0, 100, 0), // 0 = unlimited
    surpriseMovies: Boolean(input.surpriseMovies),
    soundEffects: input.soundEffects !== false,
    scoring: {
      weights: normaliseWeights(scoring.weights || DEFAULT_WEIGHTS),
      blockbusterBonus: scoring.blockbusterBonus !== false,
      budgetChallenge: scoring.budgetChallenge !== false,
    },
  };
}

function shuffle(arr) {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = crypto.randomInt(i + 1);
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

export class AuctionEngine {
  constructor() {
    this.rooms = new Map();
    this.movies = new Map();
    this.timers = new Map(); // code -> { lot, intermission, hostGrace }
    this.persistTimers = new Map();
    this.presence = new Map(); // `${code}:${playerId}` -> connection count
    this.io = null;
  }

  attach(io) {
    this.io = io;
  }

  async init() {
    const movies = await Movie.find().lean();
    this.movies = new Map(movies.map((m) => [m.movieId, m]));
    const docs = await AuctionRoom.find({ status: { $in: ACTIVE } }).lean();
    for (const doc of docs) {
      const room = doc.state;
      if (!room?.code) continue;
      // A restart counts as a host disconnect: preserve the clock and wait for the host.
      if (room.status === 'live') {
        if (room.lot?.phase === 'bidding') {
          room.lot.remainingMs = Math.max(5000, (room.lot.deadline || 0) - Date.now());
          room.lot.deadline = null;
        }
        room.status = 'paused';
        room.pausedReason = 'host-disconnected';
      }
      room.players.forEach((p) => (p.online = false));
      this.rooms.set(room.code, room);
    }
    console.log(`[engine] ${this.movies.size} movies, restored ${this.rooms.size} active rooms`);
  }

  // ---------------------------------------------------------------- helpers
  getRoom(code) {
    const room = this.rooms.get(String(code));
    if (!room) throw new AuctionError('Room not found');
    return room;
  }

  findRoom(code) {
    return this.rooms.get(String(code)) || null;
  }

  player(room, playerId) {
    return room.players.find((p) => p.id === playerId) || null;
  }

  assertHost(room, playerId) {
    if (room.hostId !== playerId) throw new AuctionError('Only the host can do that');
  }

  basePrice(room, movieId) {
    const o = room.priceOverrides?.[movieId];
    return Number.isFinite(o) ? o : this.movies.get(movieId)?.basePrice ?? 1;
  }

  log(room, type, text, extra = {}) {
    room.activity.push({ at: Date.now(), type, text, ...extra });
    if (room.activity.length > MAX_ACTIVITY) room.activity.splice(0, room.activity.length - MAX_ACTIVITY);
  }

  timersFor(code) {
    if (!this.timers.has(code)) this.timers.set(code, {});
    return this.timers.get(code);
  }

  clearTimer(code, key) {
    const t = this.timersFor(code);
    if (t[key]) clearTimeout(t[key]);
    t[key] = null;
  }

  emit(room, event, payload) {
    this.io?.to(`room:${room.code}`).emit(event, { ...payload, serverNow: Date.now() });
  }

  // Coalesces multiple state changes in one tick into a single broadcast.
  broadcast(room) {
    room.version = (room.version || 0) + 1;
    if (room._broadcastQueued) return;
    room._broadcastQueued = true;
    setImmediate(() => {
      room._broadcastQueued = false;
      this.io?.to(`room:${room.code}`).emit('auction-state-updated', this.snapshot(room));
    });
    this.schedulePersist(room);
  }

  // ---------------------------------------------------------------- persistence
  schedulePersist(room) {
    if (this.persistTimers.has(room.code)) return;
    this.persistTimers.set(
      room.code,
      setTimeout(() => {
        this.persistTimers.delete(room.code);
        this.persist(room).catch((e) => console.error('[persist]', room.code, e.message));
      }, 150)
    );
  }

  serialise(room) {
    const { _broadcastQueued, ...rest } = room;
    return JSON.parse(JSON.stringify(rest));
  }

  async persist(room) {
    const state = this.serialise(room);
    const lot = room.lot;
    await AuctionRoom.updateOne(
      { code: room.code },
      {
        $set: {
          name: room.name,
          hostUserId: room.hostUserId,
          hostPlayerId: room.hostId,
          status: room.status,
          config: room.config,
          currentMovieId: lot?.movieId || null,
          currentBid: lot?.currentBid ?? null,
          highestBidderId: lot?.highestBidderId || null,
          deadline: lot?.deadline || null,
          unsoldMovieIds: room.unsold,
          purchasedMovieIds: room.history.filter((h) => h.status === 'sold' && !h.undone).map((h) => h.movieId),
          state,
          ...(room.status === 'ended' ? { endedAt: new Date(room.endedAt) } : {}),
        },
      },
      { upsert: true }
    );
    const now = new Date();
    await Promise.all([
      Player.bulkWrite(
        room.players.map((p) => ({
          updateOne: {
            filter: { roomCode: room.code, playerId: p.id },
            update: {
              $set: { userId: p.userId, name: p.name, isHost: p.id === room.hostId, online: !!p.online, lastSeenAt: now },
            },
            upsert: true,
          },
        }))
      ),
      Team.bulkWrite(
        room.players.map((p) => {
          const buys = room.history.filter((h) => h.status === 'sold' && !h.undone && h.winnerId === p.id);
          return {
            updateOne: {
              filter: { roomCode: room.code, playerId: p.id },
              update: {
                $set: {
                  name: p.teamName,
                  logo: p.logo,
                  initialPurse: room.config.startingPurse,
                  purse: p.purse,
                  spent: room.config.startingPurse - p.purse,
                  movies: buys.map((h) => ({ movieId: h.movieId, price: h.price, lotNo: h.lotNo })),
                },
              },
              upsert: true,
            },
          };
        })
      ),
    ]);
  }

  async flushAll() {
    for (const [code, t] of this.persistTimers) {
      clearTimeout(t);
      this.persistTimers.delete(code);
    }
    await Promise.all([...this.rooms.values()].map((r) => this.persist(r).catch(() => {})));
  }

  // ---------------------------------------------------------------- snapshot
  publicMovie(movieId, room) {
    const m = this.movies.get(movieId);
    if (!m) return null;
    return {
      movieId: m.movieId,
      title: m.title,
      year: m.year,
      leadActors: m.leadActors,
      director: m.director,
      genres: m.genres,
      language: m.language,
      rating: m.rating,
      popularity: m.popularity,
      tier: m.tier,
      posterUrl: m.posterUrl,
      basePrice: this.basePrice(room, movieId),
    };
  }

  snapshot(room) {
    const lot = room.lot;
    let lotView = null;
    if (lot) {
      const hidden = lot.surprise && lot.phase === 'bidding';
      const m = this.movies.get(lot.movieId);
      lotView = {
        lotNo: lot.lotNo,
        round: lot.round,
        phase: lot.phase,
        surprise: !!lot.surprise,
        movie: hidden ? null : this.publicMovie(lot.movieId, room),
        hints: hidden
          ? { decade: `${Math.floor(m.year / 10) * 10}s`, genre: m.genres[0], tier: m.tier, rating: m.rating }
          : null,
        basePrice: lot.basePrice,
        currentBid: lot.currentBid,
        highestBidderId: lot.highestBidderId,
        bids: lot.bids.slice(-20),
        bidCount: lot.bids.length,
        activeBidders: new Set(lot.bids.map((b) => b.playerId)).size,
        deadline: lot.deadline,
        remainingMs: lot.remainingMs ?? null,
        result: lot.result || null,
        nextAt: lot.nextAt || null,
      };
    }
    return {
      code: room.code,
      name: room.name,
      status: room.status,
      pausedReason: room.pausedReason,
      hostId: room.hostId,
      createdAt: room.createdAt,
      config: room.config,
      priceOverrides: room.priceOverrides,
      players: room.players.map((p) => ({
        id: p.id,
        name: p.name,
        teamName: p.teamName,
        logo: p.logo,
        isHost: p.id === room.hostId,
        online: !!p.online,
        purse: p.purse,
        joinedAt: p.joinedAt,
      })),
      lot: lotView,
      queueCount: room.queue.length,
      poolCount: room.pool.length,
      poolSig: `${room.pool.length}:${room.pool.slice(0, 6).join('|')}`,
      history: room.history,
      unsold: room.unsold,
      skipped: room.skipped,
      activity: room.activity.slice(-150),
      standings: computeLeaderboard(room, this.movies),
      stats: computeStats(room),
      results: room.results || null,
      endedAt: room.endedAt || null,
      version: room.version,
      serverNow: Date.now(),
    };
  }

  // ---------------------------------------------------------------- rooms
  async generateCode() {
    for (let i = 0; i < 50; i++) {
      const code = String(crypto.randomInt(100000, 1000000));
      if (this.rooms.has(code)) continue;
      if (await AuctionRoom.exists({ code })) continue;
      return code;
    }
    throw new AuctionError('Could not allocate a room code, try again');
  }

  async createRoom({ hostName, teamName, logo, auctionName, config: cfg }) {
    hostName = cleanText(hostName, 30);
    teamName = cleanText(teamName, 30);
    if (!hostName) throw new AuctionError('Host name is required');
    if (!teamName) throw new AuctionError('Team name is required');
    const code = await this.generateCode();
    const user = await User.create({ name: hostName });
    const playerId = crypto.randomUUID();
    const conf = sanitizeConfig(cfg, this.movies.size);
    const room = {
      code,
      name: cleanText(auctionName, 60) || `${hostName}'s Auction`,
      createdAt: Date.now(),
      hostId: playerId,
      hostUserId: String(user._id),
      status: 'lobby',
      pausedReason: null,
      config: conf,
      priceOverrides: {},
      pool: [],
      queue: [],
      lot: null,
      lotCounter: 0,
      round: 0,
      history: [],
      unsold: [],
      skipped: [],
      players: [
        {
          id: playerId,
          userId: String(user._id),
          name: hostName,
          teamName,
          logo: sanitizeLogo(logo),
          purse: conf.startingPurse,
          joinedAt: Date.now(),
          online: false,
        },
      ],
      activity: [],
      results: null,
      version: 0,
    };
    room.pool = this.buildPool(room);
    this.log(room, 'room', `${hostName} created the room`);
    this.rooms.set(code, room);
    await AuctionRoom.create({ code, name: room.name, status: 'lobby', hostPlayerId: playerId, hostUserId: room.hostUserId, config: conf, state: this.serialise(room) });
    await this.persist(room);
    return { room, playerId, userId: String(user._id) };
  }

  async joinRoom(code, { playerName, teamName, logo }) {
    const room = this.getRoom(code);
    playerName = cleanText(playerName, 30);
    teamName = cleanText(teamName, 30);
    if (!playerName) throw new AuctionError('Player name is required');
    if (!teamName) throw new AuctionError('Team name is required');
    if (room.status !== 'lobby') throw new AuctionError('This auction has already started');
    if (room.players.length >= room.config.maxPlayers) throw new AuctionError('Room is full');
    if (room.players.some((p) => p.teamName.toLowerCase() === teamName.toLowerCase()))
      throw new AuctionError('That team name is taken');
    const user = await User.create({ name: playerName });
    const player = {
      id: crypto.randomUUID(),
      userId: String(user._id),
      name: playerName,
      teamName,
      logo: sanitizeLogo(logo),
      purse: room.config.startingPurse,
      joinedAt: Date.now(),
      online: false,
    };
    room.players.push(player);
    this.log(room, 'join', `${playerName} joined as ${teamName}`);
    this.emit(room, 'player-joined', { playerId: player.id, name: playerName, teamName });
    this.broadcast(room);
    return { room, playerId: player.id, userId: player.userId };
  }

  publicInfo(room) {
    const host = this.player(room, room.hostId);
    return {
      code: room.code,
      name: room.name,
      status: room.status,
      hostName: host?.name,
      playerCount: room.players.length,
      maxPlayers: room.config.maxPlayers,
      startingPurse: room.config.startingPurse,
      timerSeconds: room.config.timerSeconds,
      movieCount: room.pool.length,
      joinable: room.status === 'lobby' && room.players.length < room.config.maxPlayers,
      teams: room.players.map((p) => ({ teamName: p.teamName, logo: p.logo })),
    };
  }

  // ---------------------------------------------------------------- presence
  connect(code, playerId) {
    const room = this.findRoom(code);
    if (!room) return;
    const key = `${code}:${playerId}`;
    const n = (this.presence.get(key) || 0) + 1;
    this.presence.set(key, n);
    const p = this.player(room, playerId);
    if (!p) return;
    const wasOffline = !p.online;
    p.online = true;
    if (wasOffline) {
      this.log(room, 'presence', `${p.name} is online`);
      this.emit(room, 'player-joined', { playerId, name: p.name, teamName: p.teamName, reconnected: true });
    }
    if (playerId === room.hostId) {
      this.clearTimer(code, 'hostGrace');
      if (room.status === 'paused' && room.pausedReason === 'host-disconnected') {
        this.resume(room, 'Host reconnected');
        return;
      }
    }
    this.broadcast(room);
  }

  disconnect(code, playerId) {
    const room = this.findRoom(code);
    if (!room) return;
    const key = `${code}:${playerId}`;
    const n = Math.max(0, (this.presence.get(key) || 1) - 1);
    this.presence.set(key, n);
    if (n > 0) return;
    const p = this.player(room, playerId);
    if (!p) return;
    p.online = false;
    this.log(room, 'presence', `${p.name} went offline`);
    this.emit(room, 'player-left', { playerId, name: p.name, teamName: p.teamName });
    if (playerId === room.hostId && room.status === 'live') {
      this.clearTimer(code, 'hostGrace');
      this.timersFor(code).hostGrace = setTimeout(() => {
        if (!p.online && room.status === 'live') this.pause(room, 'host-disconnected');
      }, config.hostGraceMs);
    }
    this.broadcast(room);
  }

  // ---------------------------------------------------------------- lobby
  buildPool(room) {
    const c = room.config;
    let list = [...this.movies.values()];
    const vals = c.mode.values.map((v) => v.toLowerCase());
    if (c.mode.type === 'superstar' && vals.length)
      list = list.filter((m) => m.leadActors.some((a) => vals.some((v) => a.toLowerCase().includes(v))));
    else if (c.mode.type === 'director' && vals.length)
      list = list.filter((m) => vals.some((v) => m.director.toLowerCase().includes(v)));
    else if (c.mode.type === 'genre' && vals.length)
      list = list.filter((m) => m.genres.some((g) => vals.includes(g.toLowerCase())));
    else if (c.mode.type === 'classic') list = list.filter((m) => m.year < c.mode.classicBefore);
    if (c.order === 'sequential') list.sort((a, b) => a.year - b.year || a.title.localeCompare(b.title));
    else list = shuffle(list);
    return list.slice(0, c.movieCount).map((m) => m.movieId);
  }

  updateSettings(room, playerId, { config: cfg, priceOverrides, auctionName }) {
    this.assertHost(room, playerId);
    if (room.status !== 'lobby') throw new AuctionError('Settings can only change in the lobby');
    if (cfg) {
      const merged = sanitizeConfig({ ...room.config, ...cfg, scoring: { ...room.config.scoring, ...(cfg.scoring || {}) }, mode: { ...room.config.mode, ...(cfg.mode || {}) } }, this.movies.size);
      if (merged.maxPlayers < room.players.length) throw new AuctionError('More players have already joined');
      const poolChanged = ['movieCount', 'order'].some((k) => merged[k] !== room.config[k]) || JSON.stringify(merged.mode) !== JSON.stringify(room.config.mode);
      room.config = merged;
      room.players.forEach((p) => (p.purse = merged.startingPurse));
      if (poolChanged || cfg.reshuffle) room.pool = this.buildPool(room);
    }
    if (priceOverrides && typeof priceOverrides === 'object') {
      for (const [movieId, price] of Object.entries(priceOverrides)) {
        if (!this.movies.has(movieId)) continue;
        if (price === null) delete room.priceOverrides[movieId];
        else room.priceOverrides[movieId] = clampInt(price, 1, room.config.startingPurse, this.movies.get(movieId).basePrice);
      }
    }
    if (auctionName) room.name = cleanText(auctionName, 60) || room.name;
    this.log(room, 'host', 'Host updated auction settings');
    this.broadcast(room);
  }

  removePlayer(room, hostId, targetId) {
    this.assertHost(room, hostId);
    if (room.status !== 'lobby') throw new AuctionError('Players can only be removed in the lobby');
    if (targetId === room.hostId) throw new AuctionError('The host cannot be removed');
    const p = this.player(room, targetId);
    if (!p) throw new AuctionError('Player not found');
    room.players = room.players.filter((x) => x.id !== targetId);
    this.log(room, 'host', `Host removed ${p.teamName}`);
    this.io?.to(`player:${room.code}:${targetId}`).emit('kicked', {});
    this.emit(room, 'player-left', { playerId: targetId, name: p.name, teamName: p.teamName, removed: true });
    this.broadcast(room);
  }

  // ---------------------------------------------------------------- auction flow
  start(room, playerId) {
    this.assertHost(room, playerId);
    if (room.status !== 'lobby') throw new AuctionError('Auction already started');
    if (room.players.length < 2) throw new AuctionError('At least two teams are needed to start');
    if (!room.pool.length) room.pool = this.buildPool(room);
    if (!room.pool.length) throw new AuctionError('No movies match the selected mode');
    room.players.forEach((p) => (p.purse = room.config.startingPurse));
    room.queue = [...room.pool];
    room.round = 1;
    room.status = 'live';
    room.pausedReason = null;
    room.startedAt = Date.now();
    this.log(room, 'host', `Auction started with ${room.queue.length} movies`);
    this.emit(room, 'auction-started', { movieCount: room.queue.length });
    this.nextLot(room);
  }

  nextLot(room) {
    this.clearTimer(room.code, 'intermission');
    this.clearTimer(room.code, 'lot');
    if (room.status !== 'live') return;
    if (!room.queue.length) {
      room.lot = null;
      if (room.unsold.length) {
        room.status = 'unsold-review';
        this.log(room, 'system', `All movies auctioned. ${room.unsold.length} unsold awaiting host decision`);
        this.emit(room, 'auction-paused', { reason: 'unsold-review' });
        this.broadcast(room);
      } else {
        this.end(room, room.hostId, true);
      }
      return;
    }
    const movieId = room.queue.shift();
    room.lotCounter += 1;
    const surprise = room.config.surpriseMovies && crypto.randomInt(100) < 15;
    room.lot = {
      lotNo: room.lotCounter,
      round: room.round,
      movieId,
      basePrice: this.basePrice(room, movieId),
      currentBid: null,
      highestBidderId: null,
      bids: [],
      phase: 'bidding',
      surprise,
      deadline: Date.now() + room.config.timerSeconds * 1000,
      remainingMs: null,
      result: null,
      nextAt: null,
      openedAt: Date.now(),
    };
    this.scheduleLotTimer(room);
    const title = surprise ? 'a Surprise Movie' : this.movies.get(movieId)?.title;
    this.log(room, 'lot', `Lot #${room.lotCounter}: ${title} (base ₹${room.lot.basePrice} Cr)`);
    const payload = { lotNo: room.lot.lotNo, movieId: surprise ? null : movieId, surprise, deadline: room.lot.deadline };
    this.emit(room, 'next-movie', payload);
    this.emit(room, 'movie-selected', payload);
    this.broadcast(room);
  }

  scheduleLotTimer(room) {
    this.clearTimer(room.code, 'lot');
    const lot = room.lot;
    if (!lot || lot.phase !== 'bidding' || !lot.deadline) return;
    const lotNo = lot.lotNo;
    const delay = Math.max(0, lot.deadline - Date.now());
    this.timersFor(room.code).lot = setTimeout(() => {
      if (room.status !== 'live' || room.lot?.lotNo !== lotNo || room.lot.phase !== 'bidding') return;
      if (room.lot.deadline - Date.now() > 15) return this.scheduleLotTimer(room);
      this.closeLot(room, { forceUnsold: false });
    }, delay);
  }

  placeBid(room, playerId, { lotNo, amount }) {
    const reject = (reason) => {
      Bid.create({ roomCode: room.code, lotNo, movieId: room.lot?.movieId, playerId, amount, accepted: false, reason }).catch(() => {});
      throw new AuctionError(reason);
    };
    const p = this.player(room, playerId);
    if (!p) throw new AuctionError('You are not part of this auction');
    if (room.status !== 'live') return reject(room.status === 'paused' ? 'Auction is paused' : 'Auction is not live');
    const lot = room.lot;
    if (!lot || lot.phase !== 'bidding') return reject('Bidding is closed for this movie');
    if (Number(lotNo) !== lot.lotNo) return reject('That movie is no longer on the block');
    if (lot.deadline && Date.now() > lot.deadline) return reject('Time is up for this movie');
    amount = Number(amount);
    if (!Number.isInteger(amount) || amount <= 0) return reject('Bid must be a whole number of crores');
    if (lot.highestBidderId === playerId) return reject('You already hold the highest bid');
    const now = Date.now();
    if (p.lastBidAt && now - p.lastBidAt < 150) return reject('Slow down — duplicate bid ignored');
    const min = lot.currentBid == null ? lot.basePrice : lot.currentBid + room.config.minIncrement;
    if (amount < min) return reject(`Minimum bid is ₹${min} Cr`);
    if (amount > p.purse) return reject(`Insufficient purse — you have ₹${p.purse} Cr left`);
    const owned = room.history.some((h) => h.status === 'sold' && !h.undone && h.winnerId === playerId && h.movieId === lot.movieId);
    if (owned) return reject('Your team already owns this movie');
    const cap = room.config.maxMoviesPerTeam;
    if (cap > 0) {
      const count = room.history.filter((h) => h.status === 'sold' && !h.undone && h.winnerId === playerId).length;
      if (count >= cap) return reject(`Your team has reached the ${cap}-movie limit`);
    }

    p.lastBidAt = now;
    lot.currentBid = amount;
    lot.highestBidderId = playerId;
    lot.bids.push({ playerId, teamName: p.teamName, amount, at: now });
    lot.deadline = now + room.config.timerSeconds * 1000;
    this.scheduleLotTimer(room);
    Bid.create({ roomCode: room.code, lotNo: lot.lotNo, movieId: lot.movieId, playerId, teamName: p.teamName, amount, accepted: true }).catch(() => {});
    this.log(room, 'bid', `${p.teamName} bid ₹${amount} Cr`);
    this.emit(room, 'new-bid', {
      lotNo: lot.lotNo,
      amount,
      playerId,
      teamName: p.teamName,
      deadline: lot.deadline,
      bidCount: lot.bids.length,
    });
    this.broadcast(room);
    return { amount, deadline: lot.deadline };
  }

  closeLot(room, { forceUnsold = false, intermissionMs = config.intermissionMs } = {}) {
    const lot = room.lot;
    if (!lot || lot.phase !== 'bidding') return;
    this.clearTimer(room.code, 'lot');
    const movie = this.movies.get(lot.movieId);
    const entry = {
      lotNo: lot.lotNo,
      round: lot.round,
      movieId: lot.movieId,
      basePrice: lot.basePrice,
      bids: lot.bids,
      surprise: !!lot.surprise,
      closedAt: Date.now(),
      undone: false,
    };
    if (lot.bids.length && !forceUnsold) {
      const winner = this.player(room, lot.highestBidderId);
      winner.purse -= lot.currentBid; // server-side purse accounting
      Object.assign(entry, { status: 'sold', price: lot.currentBid, winnerId: winner.id });
      lot.result = { status: 'sold', price: lot.currentBid, winnerId: winner.id, teamName: winner.teamName };
      this.log(room, 'sold', `SOLD! ${movie.title} to ${winner.teamName} for ₹${lot.currentBid} Cr`);
      this.emit(room, 'movie-sold', { lotNo: lot.lotNo, movieId: lot.movieId, price: lot.currentBid, winnerId: winner.id, teamName: winner.teamName });
    } else {
      Object.assign(entry, { status: 'unsold', price: null, winnerId: null });
      if (!room.unsold.includes(lot.movieId)) room.unsold.push(lot.movieId);
      lot.result = { status: 'unsold' };
      this.log(room, 'unsold', `UNSOLD: ${movie.title}${forceUnsold && lot.bids.length ? ' (marked by host)' : ''}`);
      this.emit(room, 'movie-unsold', { lotNo: lot.lotNo, movieId: lot.movieId });
    }
    room.history.push(entry);
    AuctionHistory.create({
      roomCode: room.code,
      lotNo: entry.lotNo,
      round: entry.round,
      movieId: entry.movieId,
      title: movie.title,
      basePrice: entry.basePrice,
      status: entry.status,
      finalPrice: entry.price,
      winnerPlayerId: entry.winnerId,
      winnerTeamName: lot.result.teamName || null,
      bidCount: entry.bids.length,
      bids: entry.bids,
    }).catch((e) => console.error('[history]', e.message));
    lot.phase = 'closed';
    lot.deadline = null;
    lot.nextAt = Date.now() + intermissionMs;
    this.timersFor(room.code).intermission = setTimeout(() => this.nextLot(room), intermissionMs);
    this.broadcast(room);
  }

  pause(room, reason = 'host') {
    if (room.status !== 'live') throw new AuctionError('Auction is not live');
    this.clearTimer(room.code, 'lot');
    this.clearTimer(room.code, 'intermission');
    if (room.lot?.phase === 'bidding') {
      room.lot.remainingMs = Math.max(3000, room.lot.deadline - Date.now());
      room.lot.deadline = null;
    }
    room.status = 'paused';
    room.pausedReason = reason;
    this.log(room, 'host', reason === 'host' ? 'Host paused the auction' : 'Auction paused: host disconnected');
    this.emit(room, 'auction-paused', { reason });
    this.broadcast(room);
  }

  resume(room, note = 'Host resumed the auction') {
    if (room.status !== 'paused') throw new AuctionError('Auction is not paused');
    room.status = 'live';
    room.pausedReason = null;
    this.log(room, 'host', note);
    this.emit(room, 'auction-resumed', {});
    const lot = room.lot;
    if (lot?.phase === 'bidding') {
      lot.deadline = Date.now() + (lot.remainingMs || room.config.timerSeconds * 1000);
      lot.remainingMs = null;
      this.scheduleLotTimer(room);
      this.broadcast(room);
    } else {
      this.nextLot(room);
    }
  }

  hostNext(room) {
    if (room.status !== 'live') throw new AuctionError('Auction is not live');
    if (room.lot?.phase === 'bidding') this.closeLot(room, { intermissionMs: 2500 });
    else this.nextLot(room);
  }

  hostUnsold(room) {
    if (room.status !== 'live' && room.status !== 'paused') throw new AuctionError('Auction is not running');
    if (room.lot?.phase !== 'bidding') throw new AuctionError('No movie is up for bidding');
    const wasPaused = room.status === 'paused';
    if (wasPaused) {
      room.status = 'live';
      room.pausedReason = null;
    }
    this.closeLot(room, { forceUnsold: true, intermissionMs: wasPaused ? 0 : 2500 });
    if (wasPaused) {
      this.clearTimer(room.code, 'intermission');
      room.status = 'paused';
      room.pausedReason = 'host';
      this.broadcast(room);
    }
  }

  undo(room) {
    if (!['live', 'paused', 'unsold-review'].includes(room.status)) throw new AuctionError('Nothing to undo right now');
    const last = [...room.history].reverse().find((h) => !h.undone);
    if (!last) throw new AuctionError('No auction result to undo');
    this.clearTimer(room.code, 'lot');
    this.clearTimer(room.code, 'intermission');
    last.undone = true;
    const movie = this.movies.get(last.movieId);
    if (last.status === 'sold') {
      const w = this.player(room, last.winnerId);
      if (w) w.purse += last.price; // refund
    } else {
      room.unsold = room.unsold.filter((id) => id !== last.movieId);
    }
    // Any open lot is cancelled and goes back to the front of the queue.
    if (room.lot?.phase === 'bidding' && room.lot.movieId !== last.movieId) room.queue.unshift(room.lot.movieId);
    room.queue.unshift(last.movieId);
    room.lot = null;
    room.status = 'paused';
    room.pausedReason = 'host';
    AuctionHistory.updateOne({ roomCode: room.code, lotNo: last.lotNo }, { $set: { undone: true } }).catch(() => {});
    this.log(room, 'host', `Host undid lot #${last.lotNo} (${movie.title}); it will be re-auctioned next`);
    this.emit(room, 'auction-paused', { reason: 'host', undo: last.lotNo });
    this.broadcast(room);
  }

  reauction(room, movieIds) {
    if (!['live', 'paused', 'unsold-review'].includes(room.status)) throw new AuctionError('Auction is not running');
    const ids = movieIds === 'all' ? [...room.unsold] : (Array.isArray(movieIds) ? movieIds : []).filter((id) => room.unsold.includes(id));
    if (!ids.length) throw new AuctionError('Select at least one unsold movie');
    room.unsold = room.unsold.filter((id) => !ids.includes(id));
    room.queue.push(...ids);
    this.log(room, 'host', `Host sent ${ids.length} unsold movie(s) back to auction`);
    if (room.status === 'unsold-review') {
      room.round += 1;
      room.status = 'live';
      this.emit(room, 'auction-resumed', { reauction: ids.length });
      this.nextLot(room);
    } else this.broadcast(room);
  }

  skipUnsold(room, movieIds) {
    const ids = movieIds === 'all' || !movieIds ? [...room.unsold] : movieIds.filter((id) => room.unsold.includes(id));
    room.unsold = room.unsold.filter((id) => !ids.includes(id));
    room.skipped.push(...ids);
    this.log(room, 'host', `Host skipped ${ids.length} unsold movie(s)`);
    if (room.status === 'unsold-review' && !room.unsold.length) this.end(room, room.hostId, true);
    else this.broadcast(room);
  }

  end(room, playerId, auto = false) {
    this.assertHost(room, playerId);
    if (room.status === 'ended') throw new AuctionError('Auction already ended');
    if (room.status === 'lobby') throw new AuctionError('Auction has not started');
    this.clearTimer(room.code, 'lot');
    this.clearTimer(room.code, 'intermission');
    this.clearTimer(room.code, 'hostGrace');
    if (room.lot?.phase === 'bidding') {
      // Settle the open lot: award it if anyone bid.
      const wasStatus = room.status;
      room.status = 'live';
      this.closeLot(room, { intermissionMs: 0 });
      this.clearTimer(room.code, 'intermission');
      room.status = wasStatus;
    }
    room.lot = null;
    room.status = 'ended';
    room.pausedReason = null;
    room.endedAt = Date.now();
    const board = computeLeaderboard(room, this.movies);
    const stats = computeStats(room);
    room.results = { ...board, winner: board.teams[0] || null, stats };
    this.log(room, 'system', auto ? 'All movies done — auction complete' : 'Host ended the auction');
    AuctionResult.updateOne(
      { roomCode: room.code },
      {
        $set: {
          auctionName: room.name,
          endedAt: new Date(room.endedAt),
          winner: room.results.winner,
          leaderboard: board.teams,
          weights: board.weights,
          stats,
          playerCount: room.players.length,
        },
      },
      { upsert: true }
    ).catch((e) => console.error('[result]', e.message));
    this.emit(room, 'auction-ended', { winner: room.results.winner });
    this.broadcast(room);
  }

  // ---------------------------------------------------------------- host dispatcher
  hostAction(room, playerId, action, payload = {}) {
    this.assertHost(room, playerId);
    switch (action) {
      case 'start': return this.start(room, playerId);
      case 'pause': return this.pause(room, 'host');
      case 'resume': return this.resume(room);
      case 'next': return this.hostNext(room);
      case 'unsold': return this.hostUnsold(room);
      case 'undo': return this.undo(room);
      case 'reauction': return this.reauction(room, payload.movieIds);
      case 'skip-unsold': return this.skipUnsold(room, payload.movieIds);
      case 'end': return this.end(room, playerId);
      case 'settings': return this.updateSettings(room, playerId, payload);
      case 'remove-player': return this.removePlayer(room, playerId, payload.playerId);
      default: throw new AuctionError('Unknown host action');
    }
  }

  poolPreview(room) {
    return room.pool.map((id) => this.publicMovie(id, room)).filter(Boolean);
  }
}

export const engine = new AuctionEngine();
export { LOGO_PRESETS };
