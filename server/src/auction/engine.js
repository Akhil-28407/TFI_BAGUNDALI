// Auction rules. Every method here is a synchronous change to a draft of one room's
// state; store.js commits the draft to MongoDB only if nobody else changed the room
// first, then shares it with every server instance. That makes simultaneous bids safe
// across instances: the loser is re-validated against the winner's committed bid.
// Nothing here may touch the network: queue events with emit() and writes with effect().
import crypto from 'node:crypto';
import { config } from '../config.js';
import { AuctionRoom, AuctionHistory, AuctionResult, Bid, Movie, User } from '../models/index.js';
import { computeLeaderboard, computeStats, normaliseWeights, DEFAULT_WEIGHTS } from './scoring.js';

const MAX_ACTIVITY = 300;
const MAX_EVENTS = 40;
// A deadline missed by this much means no server was watching the room.
const UNATTENDED_MS = 5000;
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
    this.movies = new Map();
  }

  async loadMovies() {
    const movies = await Movie.find().lean();
    this.movies = new Map(movies.map((m) => [m.movieId, m]));
  }

  // ---------------------------------------------------------------- helpers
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

  // Events are stored with the room so every instance can deliver them, in order.
  emit(room, event, payload, to = null) {
    room.eventSeq += 1;
    room.events.push({ seq: room.eventSeq, event, to, payload: { ...payload, serverNow: Date.now() } });
    if (room.events.length > MAX_EVENTS) room.events.splice(0, room.events.length - MAX_EVENTS);
  }

  // Queues a database write that runs once the room change has been committed.
  effect(room, fn) {
    room._effects?.push(fn);
  }

  // When the room next needs attention without any player doing something.
  nextWake(room) {
    const times = room.players.filter((p) => p.online && p.awaySince).map((p) => p.awaySince + config.hostGraceMs);
    if (room.status === 'live') {
      if (!room.lot) times.push(0);
      else if (room.lot.phase === 'bidding') times.push(room.lot.deadline);
      else times.push(room.lot.nextAt);
    }
    return times.length ? Math.min(...times) : null;
  }

  // Applies everything that is due. Any instance may call it; returns false if nothing is.
  tick(room) {
    const now = Date.now();
    let changed = false;
    // Disconnects first, so a host who left pauses the auction before the lot can close.
    for (const p of room.players) {
      if (p.online && p.awaySince && now >= p.awaySince + config.hostGraceMs) {
        this.markOffline(room, p);
        changed = true;
      }
    }
    if (room.status !== 'live') return changed;
    const lot = room.lot;
    if (!lot || (lot.phase === 'closed' && now >= lot.nextAt)) {
      this.nextLot(room);
      return true;
    }
    if (lot.phase === 'bidding' && now >= lot.deadline) {
      if (now > lot.deadline + UNATTENDED_MS) {
        // Nobody could have bid while no server was running, so give the time back.
        lot.deadline = now + Math.min(10, room.config.timerSeconds) * 1000;
        this.log(room, 'system', 'Connection restored; bidding time extended');
      } else this.closeLot(room);
      return true;
    }
    return changed;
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
      eventSeq: 0,
      events: [],
      version: 1,
    };
    room.pool = this.buildPool(room);
    this.log(room, 'room', `${hostName} created the room`);
    this.emit(room, 'room-created', { code });
    return { room, playerId, userId: String(user._id) };
  }

  joinRoom(room, { playerName, teamName, logo }) {
    playerName = cleanText(playerName, 30);
    teamName = cleanText(teamName, 30);
    if (!playerName) throw new AuctionError('Player name is required');
    if (!teamName) throw new AuctionError('Team name is required');
    if (room.status !== 'lobby') throw new AuctionError('This auction has already started');
    if (room.players.length >= room.config.maxPlayers) throw new AuctionError('Room is full');
    if (room.players.some((p) => p.teamName.toLowerCase() === teamName.toLowerCase()))
      throw new AuctionError('That team name is taken');
    const user = new User({ name: playerName });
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
    this.effect(room, () => user.save());
    this.log(room, 'join', `${playerName} joined as ${teamName}`);
    this.emit(room, 'player-joined', { playerId: player.id, name: playerName, teamName });
    return { playerId: player.id, userId: player.userId };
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
  // `connected` is the set of player ids with a live connection to any instance.
  // Short gaps (refreshes, Vercel recycling a connection) are only marked, not announced.
  reconcile(room, connected) {
    let changed = false;
    for (const p of room.players) {
      if (connected.has(p.id)) {
        if (p.awaySince) {
          p.awaySince = null;
          changed = true;
        }
        if (!p.online) {
          p.online = true;
          changed = true;
          this.log(room, 'presence', `${p.name} is online`);
          this.emit(room, 'player-joined', { playerId: p.id, name: p.name, teamName: p.teamName, reconnected: true });
        }
      } else if (p.online && !p.awaySince) {
        p.awaySince = Date.now();
        changed = true;
      }
    }
    if (room.status === 'paused' && room.pausedReason === 'host-disconnected' && connected.has(room.hostId)) {
      this.resume(room, 'Host reconnected');
      changed = true;
    }
    return changed;
  }

  markOffline(room, p) {
    p.online = false;
    p.awaySince = null;
    this.log(room, 'presence', `${p.name} went offline`);
    this.emit(room, 'player-left', { playerId: p.id, name: p.name, teamName: p.teamName });
    if (p.id === room.hostId && room.status === 'live') this.pause(room, 'host-disconnected');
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
  }

  removePlayer(room, hostId, targetId) {
    this.assertHost(room, hostId);
    if (room.status !== 'lobby') throw new AuctionError('Players can only be removed in the lobby');
    if (targetId === room.hostId) throw new AuctionError('The host cannot be removed');
    const p = this.player(room, targetId);
    if (!p) throw new AuctionError('Player not found');
    room.players = room.players.filter((x) => x.id !== targetId);
    this.log(room, 'host', `Host removed ${p.teamName}`);
    this.emit(room, 'kicked', {}, targetId);
    this.emit(room, 'player-left', { playerId: targetId, name: p.name, teamName: p.teamName, removed: true });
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
    if (room.status !== 'live') return;
    if (!room.queue.length) {
      room.lot = null;
      if (room.unsold.length) {
        room.status = 'unsold-review';
        this.log(room, 'system', `All movies auctioned. ${room.unsold.length} unsold awaiting host decision`);
        this.emit(room, 'auction-paused', { reason: 'unsold-review' });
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
    const title = surprise ? 'a Surprise Movie' : this.movies.get(movieId)?.title;
    this.log(room, 'lot', `Lot #${room.lotCounter}: ${title} (base ₹${room.lot.basePrice} Cr)`);
    const payload = { lotNo: room.lot.lotNo, movieId: surprise ? null : movieId, surprise, deadline: room.lot.deadline };
    this.emit(room, 'next-movie', payload);
    this.emit(room, 'movie-selected', payload);
  }

  placeBid(room, playerId, { lotNo, amount }) {
    const reject = (reason) => {
      const record = { roomCode: room.code, lotNo, movieId: room.lot?.movieId, playerId, amount, accepted: false, reason };
      throw Object.assign(new AuctionError(reason), { effect: () => Bid.create(record) });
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
    const record = { roomCode: room.code, lotNo: lot.lotNo, movieId: lot.movieId, playerId, teamName: p.teamName, amount, accepted: true };
    this.effect(room, () => Bid.create(record));
    this.log(room, 'bid', `${p.teamName} bid ₹${amount} Cr`);
    this.emit(room, 'new-bid', {
      lotNo: lot.lotNo,
      amount,
      playerId,
      teamName: p.teamName,
      deadline: lot.deadline,
      bidCount: lot.bids.length,
    });
    return { amount, deadline: lot.deadline };
  }

  closeLot(room, { forceUnsold = false, intermissionMs = config.intermissionMs } = {}) {
    const lot = room.lot;
    if (!lot || lot.phase !== 'bidding') return;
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
    const record = {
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
    };
    this.effect(room, () => AuctionHistory.create(record));
    lot.phase = 'closed';
    lot.deadline = null;
    lot.nextAt = Date.now() + intermissionMs;
  }

  pause(room, reason = 'host') {
    if (room.status !== 'live') throw new AuctionError('Auction is not live');
    if (room.lot?.phase === 'bidding') {
      room.lot.remainingMs = Math.max(3000, room.lot.deadline - Date.now());
      room.lot.deadline = null;
    }
    room.status = 'paused';
    room.pausedReason = reason;
    this.log(room, 'host', reason === 'host' ? 'Host paused the auction' : 'Auction paused: host disconnected');
    this.emit(room, 'auction-paused', { reason });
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
      room.status = 'paused';
      room.pausedReason = 'host';
    }
  }

  undo(room) {
    if (!['live', 'paused', 'unsold-review'].includes(room.status)) throw new AuctionError('Nothing to undo right now');
    const last = [...room.history].reverse().find((h) => !h.undone);
    if (!last) throw new AuctionError('No auction result to undo');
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
    this.effect(room, () => AuctionHistory.updateOne({ roomCode: room.code, lotNo: last.lotNo }, { $set: { undone: true } }));
    this.log(room, 'host', `Host undid lot #${last.lotNo} (${movie.title}); it will be re-auctioned next`);
    this.emit(room, 'auction-paused', { reason: 'host', undo: last.lotNo });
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
    }
  }

  skipUnsold(room, movieIds) {
    const ids = movieIds === 'all' || !movieIds ? [...room.unsold] : movieIds.filter((id) => room.unsold.includes(id));
    room.unsold = room.unsold.filter((id) => !ids.includes(id));
    room.skipped.push(...ids);
    this.log(room, 'host', `Host skipped ${ids.length} unsold movie(s)`);
    if (room.status === 'unsold-review' && !room.unsold.length) this.end(room, room.hostId, true);
   
  }

  end(room, playerId, auto = false) {
    this.assertHost(room, playerId);
    if (room.status === 'ended') throw new AuctionError('Auction already ended');
    if (room.status === 'lobby') throw new AuctionError('Auction has not started');
    if (room.lot?.phase === 'bidding') {
      // Settle the open lot: award it if anyone bid.
      const wasStatus = room.status;
      room.status = 'live';
      this.closeLot(room, { intermissionMs: 0 });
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
    const saveResult = () => AuctionResult.updateOne(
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
    );
    this.effect(room, saveResult);
    this.emit(room, 'auction-ended', { winner: room.results.winner });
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
