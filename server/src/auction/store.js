// Shares rooms between server instances through MongoDB.
//
// Vercel may run several copies of this server, and players in one room can be
// connected to different copies. So MongoDB holds the truth: each change is written
// only if the room's revision is still the one it was based on, otherwise it is
// re-run against the newer state. Every instance with players in a room follows its
// changes (change stream, with polling as a safety net) and passes them to its sockets.
import mongoose from 'mongoose';
import { AuctionRoom, Connection, Player, Team } from '../models/index.js';
import { engine, AuctionError } from './engine.js';

const HEARTBEAT_MS = 4000;
const STALE_MS = 13000;
const LINGER_MS = 30000;
const MAX_ATTEMPTS = 12;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

class RoomStore {
  entries = new Map(); // code -> room followed by this instance
  queues = new Map(); // code -> tail of this instance's pending changes
  io = null;
  stream = null;
  streamHealthy = false;
  streamRetryAt = 0;

  start(io) {
    this.io = io;
    const loop = (fn, delay) => {
      const run = async () => {
        await fn().catch((e) => console.error('[store]', e.message));
        setTimeout(run, delay()).unref();
      };
      setTimeout(run, delay()).unref();
    };
    loop(() => this.poll(), () => (this.streamHealthy ? 2500 : 300));
    loop(() => this.heartbeat(), () => HEARTBEAT_MS);
  }

  // ---------------------------------------------------------------- reading
  async load(code) {
    const doc = await AuctionRoom.findOne({ code: String(code), rev: { $exists: true } }, { state: 1 }).lean();
    return doc?.state?.version ? doc.state : null;
  }

  async get(code) {
    return this.entries.get(String(code))?.room || this.load(code);
  }

  // ---------------------------------------------------------------- writing
  fields(room) {
    const lot = room.lot;
    return {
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
      state: room,
      ...(room.endedAt ? { endedAt: new Date(room.endedAt) } : {}),
    };
  }

  async create(room) {
    await AuctionRoom.create({ code: room.code, rev: room.version, ...this.fields(room) });
    await this.saveMembers(room);
  }

  // Applies `fn` to the room. `fn` may run more than once, so it must only touch the
  // draft it is given. Returning false means "nothing to change".
  mutate(code, fn, opts) {
    code = String(code);
    const run = (this.queues.get(code) || Promise.resolve()).then(() => this.commit(code, fn, opts));
    const tail = run.catch(() => {});
    this.queues.set(code, tail);
    tail.then(() => this.queues.get(code) === tail && this.queues.delete(code));
    return run;
  }

  async commit(code, fn, { wait = false } = {}) {
    for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt++) {
      const cached = attempt === 0 ? this.entries.get(code)?.room : null;
      const base = cached || (await this.load(code));
      if (!base) throw new AuctionError('Room not found');
      const draft = structuredClone(base);
      const effects = [];
      draft._effects = effects;
      let result;
      try {
        result = fn(draft);
      } catch (e) {
        if (!(e instanceof AuctionError)) throw e;
        if (cached) continue; // the local copy may be slightly behind: decide on fresh state
        if (e.effect) this.runEffects([e.effect]);
        throw e;
      }
      if (result === false) return false;
      delete draft._effects;
      draft.version = base.version + 1;
      const { matchedCount } = await AuctionRoom.updateOne(
        { code, rev: base.version },
        { $set: { rev: draft.version, ...this.fields(draft) } }
      );
      if (!matchedCount) {
        await sleep(Math.random() * 15 * (attempt + 1));
        continue;
      }
      this.accept(code, draft);
      if (this.membersKey(base) !== this.membersKey(draft)) effects.push(() => this.saveMembers(draft));
      const done = this.runEffects(effects);
      if (wait) await done;
      return result;
    }
    throw new AuctionError('The room is busy, please try again');
  }

  runEffects(effects) {
    return Promise.all(effects.map((fn) => Promise.resolve().then(fn).catch((e) => console.error('[db]', e.message))));
  }

  membersKey(room) {
    return JSON.stringify([room.config.startingPurse, room.players.map((p) => [p.id, p.online, p.purse])]);
  }

  // Readable copies of players and teams; the room document remains authoritative.
  async saveMembers(room) {
    const rev = room.version;
    const ops = (build) =>
      room.players.map((p) => ({
        updateOne: {
          filter: { roomCode: room.code, playerId: p.id, $or: [{ rev: { $exists: false } }, { rev: { $lt: rev } }] },
          update: { $set: { rev, ...build(p) } },
          upsert: true,
        },
      }));
    // An older copy arriving late fails on the unique index, which is what we want.
    const write = (Model, build) =>
      Model.bulkWrite(ops(build), { ordered: false }).catch((e) => {
        if (e.code !== 11000) throw e;
      });
    const ids = room.players.map((p) => p.id);
    await Promise.all([
      write(Player, (p) => ({ userId: p.userId, name: p.name, isHost: p.id === room.hostId, online: !!p.online, lastSeenAt: new Date() })),
      write(Team, (p) => ({
        name: p.teamName,
        logo: p.logo,
        initialPurse: room.config.startingPurse,
        purse: p.purse,
        spent: room.config.startingPurse - p.purse,
        movies: room.history
          .filter((h) => h.status === 'sold' && !h.undone && h.winnerId === p.id)
          .map((h) => ({ movieId: h.movieId, price: h.price, lotNo: h.lotNo })),
      })),
      ...(room.status === 'lobby'
        ? [Player, Team].map((M) => M.deleteMany({ roomCode: room.code, playerId: { $nin: ids }, rev: { $lt: rev } }))
        : []),
    ]);
  }

  // ---------------------------------------------------------------- following
  // Takes a newer state, tells this instance's sockets, and re-arms the timer.
  accept(code, room) {
    const entry = this.entries.get(code);
    if (!entry || room.version <= entry.room.version) return;
    entry.room = room;
    const now = Date.now();
    for (const e of room.events) {
      if (e.seq <= entry.seq) continue;
      const target = e.to ? `player:${code}:${e.to}` : `room:${code}`;
      this.io.to(target).emit(e.event, { ...e.payload, serverNow: now });
    }
    entry.seq = room.eventSeq;
    this.io.to(`room:${code}`).emit('auction-state-updated', engine.snapshot(room));
    this.schedule(entry);
  }

  async refresh(code) {
    const room = await this.load(code);
    if (room) this.accept(code, room);
  }

  async poll() {
    if (!this.entries.size) return;
    if (!this.stream && Date.now() >= this.streamRetryAt) this.openStream();
    const docs = await AuctionRoom.find({ code: { $in: [...this.entries.keys()] } }, { code: 1, rev: 1 }).lean();
    await Promise.all(
      docs.filter((d) => d.rev > (this.entries.get(d.code)?.room.version ?? Infinity)).map((d) => this.refresh(d.code))
    );
  }

  openStream() {
    const stream = mongoose.connection.db
      .collection(AuctionRoom.collection.collectionName)
      .watch([{ $match: { operationType: 'update' } }, { $project: { code: '$fullDocument.code', rev: '$fullDocument.rev' } }], {
        fullDocument: 'updateLookup',
      });
    this.stream = stream;
    const fail = (e) => {
      if (this.stream !== stream) return;
      this.stream = null;
      this.streamHealthy = false;
      // A standalone MongoDB has no change streams; polling alone covers it.
      const unsupported = e?.code === 40573;
      this.streamRetryAt = Date.now() + (unsupported ? 3600_000 : 3000);
      if (e) console.warn(unsupported ? '[store] no change streams here, using polling' : `[store] change stream: ${e.message}`);
      stream.close().catch(() => {});
    };
    stream.on('resumeTokenChanged', () => this.stream === stream && (this.streamHealthy = true));
    stream.on('change', ({ code, rev }) => {
      const entry = this.entries.get(code);
      if (entry && rev > entry.room.version) this.refresh(code).catch((e) => console.error('[store]', e.message));
    });
    stream.on('error', fail);
    stream.on('close', () => fail());
  }

  // ---------------------------------------------------------------- timers
  // Every instance following a room arms the same deadline; the revision check lets
  // exactly one of them apply it.
  schedule(entry) {
    clearTimeout(entry.timer);
    const wake = engine.nextWake(entry.room);
    if (wake == null) return;
    entry.timer = setTimeout(() => this.runDue(entry), Math.max(5, wake - Date.now() + 5));
  }

  async runDue(entry) {
    const { code } = entry.room;
    try {
      const away = entry.room.players.some((p) => p.online && p.awaySince);
      const online = away ? await this.onlinePlayers(code) : null;
      const changed = await this.mutate(code, (r) => {
        const a = online ? engine.reconcile(r, online) : false;
        const b = engine.tick(r);
        return a || b;
      });
      if (changed === false && this.entries.get(code) === entry) {
        clearTimeout(entry.timer);
        entry.timer = setTimeout(() => this.schedule(entry), 50);
      }
    } catch (e) {
      console.error('[timer]', code, e.message);
      clearTimeout(entry.timer);
      entry.timer = setTimeout(() => this.schedule(entry), 1000);
    }
  }

  // ---------------------------------------------------------------- presence
  async onlinePlayers(code) {
    const docs = await Connection.find({ roomCode: code, seenAt: { $gt: new Date(Date.now() - STALE_MS) } }, { playerId: 1 }).lean();
    return new Set(docs.map((d) => d.playerId));
  }

  async syncPresence(code) {
    const online = await this.onlinePlayers(code);
    await this.mutate(code, (r) => {
      const a = engine.tick(r);
      const b = engine.reconcile(r, online);
      return a || b;
    });
  }

  async connect(code, playerId, socketId) {
    await Connection.updateOne({ _id: socketId }, { $set: { roomCode: code, playerId, seenAt: new Date() } }, { upsert: true });
    let entry = this.entries.get(code);
    if (!entry) {
      const room = await this.load(code);
      if (!room) throw new AuctionError('Room not found');
      entry = this.entries.get(code); // another socket may have added it meanwhile
      if (!entry) {
        entry = { room, seq: room.eventSeq, sockets: new Set(), timer: null };
        this.entries.set(code, entry);
        this.schedule(entry);
      }
    }
    clearTimeout(entry.linger);
    entry.sockets.add(socketId);
    await this.syncPresence(code);
    return this.entries.get(code)?.room || entry.room;
  }

  async disconnect(code, socketId) {
    const entry = this.entries.get(code);
    if (entry) {
      entry.sockets.delete(socketId);
      if (!entry.sockets.size) {
        // Stay long enough to record that people left (and pause the auction).
        clearTimeout(entry.linger);
        entry.linger = setTimeout(() => {
          if (entry.sockets.size) return;
          clearTimeout(entry.timer);
          this.entries.delete(code);
        }, LINGER_MS);
        entry.linger.unref();
      }
    }
    await Connection.deleteOne({ _id: socketId });
    await this.syncPresence(code);
  }

  async heartbeat() {
    const entries = [...this.entries];
    if (!entries.length) return;
    const ids = entries.flatMap(([, e]) => [...e.sockets]);
    await Connection.updateMany({ _id: { $in: ids } }, { $set: { seenAt: new Date() } });
    // Catches instances that vanished without reporting their disconnects.
    for (const [code, entry] of entries) {
      const online = await this.onlinePlayers(code);
      const off = entry.room.players.some((p) => (online.has(p.id) ? !p.online || p.awaySince : p.online && !p.awaySince));
      if (off) await this.mutate(code, (r) => engine.reconcile(r, online));
    }
  }

  async shutdown() {
    const ids = [...this.entries.values()].flatMap((e) => [...e.sockets]);
    for (const e of this.entries.values()) clearTimeout(e.timer);
    await Connection.deleteMany({ _id: { $in: ids } });
    await Promise.all(this.queues.values());
  }
}

export const store = new RoomStore();
