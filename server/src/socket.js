import { Server } from 'socket.io';
import { engine, AuctionError } from './auction/engine.js';
import { store } from './auction/store.js';
import { verifySession } from './auth.js';
import { config } from './config.js';

export const SOCKET_PATH = '/api/socket.io';

export function createSocketServer(httpServer, corsOrigin, ready) {
  const io = new Server(httpServer, {
    path: SOCKET_PATH,
    transports: ['websocket'],
    cors: { origin: corsOrigin, credentials: true },
    pingInterval: 10000,
    pingTimeout: 8000,
    maxHttpBufferSize: 300_000,
  });

  // Every socket must present a valid session token for an existing room.
  io.use(async (socket, next) => {
    try {
      const s = verifySession(socket.handshake.auth?.token);
      if (!s) return next(new Error('unauthorised'));
      await ready();
      const room = await store.get(s.roomCode);
      if (!room) return next(new Error('room-not-found'));
      if (!engine.player(room, s.playerId)) return next(new Error('not-in-room'));
      socket.data.session = s;
      next();
    } catch (e) {
      console.error('[socket]', e.message);
      next(new Error('server-unavailable')); // temporary: the client retries
    }
  });

  io.on('connection', (socket) => {
    const { roomCode, playerId } = socket.data.session;
    socket.join(`room:${roomCode}`);
    socket.join(`player:${roomCode}:${playerId}`);
    const connected = store
      .connect(roomCode, playerId, socket.id)
      .then((room) => socket.emit('auction-state-updated', engine.snapshot(room)))
      .catch((e) => {
        console.error('[connect]', e.message);
        socket.conn.close();
      });

    const handle = (fn) => async (payload, ack) => {
      const reply = typeof ack === 'function' ? ack : () => {};
      try {
        await connected;
        const out = await store.mutate(roomCode, (r) => fn(r, payload || {}));
        reply({ ok: true, ...(out || {}) });
        return null;
      } catch (e) {
        const known = e instanceof AuctionError;
        if (!known) console.error(e);
        const error = known ? e.message : 'Server error';
        reply({ ok: false, error });
        return error;
      }
    };

    socket.on('bid:place', async (payload, ack) => {
      const reason = await handle((r, p) => engine.placeBid(r, playerId, p))(payload, ack);
      if (reason) socket.emit('bid-rejected', { reason, serverNow: Date.now() });
    });

    socket.on(
      'host:action',
      handle((r, p) => {
        engine.hostAction(r, playerId, p.action, p.payload);
      })
    );

    socket.on('state:request', async (_, ack) => {
      await connected;
      const r = await store.get(roomCode).catch(() => null);
      if (typeof ack === 'function') ack(r ? engine.snapshot(r) : null);
    });

    socket.on('time:sync', (_, ack) => typeof ack === 'function' && ack({ serverNow: Date.now() }));

    const recycle = config.socketMaxAgeMs ? recycleSocket(socket, roomCode) : null;
    socket.on('disconnect', async () => {
      clearTimeout(recycle?.timer);
      await connected;
      store.disconnect(roomCode, socket.id).catch((e) => console.error('[disconnect]', e.message));
    });
  });

  return io;
}

// Closes an ageing connection so the client reconnects on our terms, preferably
// while no bidding is open, before the host platform cuts it at a random moment.
function recycleSocket(socket, roomCode) {
  const state = {};
  const started = Date.now();
  const check = () => {
    const room = store.entries.get(roomCode)?.room;
    const bidding = room?.status === 'live' && room.lot?.phase === 'bidding';
    if (bidding && Date.now() - started < config.socketMaxAgeMs + config.socketForceMs) state.timer = setTimeout(check, 500);
    else socket.conn.close();
  };
  state.timer = setTimeout(check, config.socketMaxAgeMs);
  return state;
}
