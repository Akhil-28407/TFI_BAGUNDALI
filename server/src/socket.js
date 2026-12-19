import { Server } from 'socket.io';
import { engine, AuctionError } from './auction/engine.js';
import { verifySession } from './auth.js';

export function createSocketServer(httpServer, corsOrigin) {
  const io = new Server(httpServer, {
    cors: { origin: corsOrigin, credentials: true },
    pingInterval: 10000,
    pingTimeout: 8000,
    maxHttpBufferSize: 300_000,
    connectionStateRecovery: { maxDisconnectionDuration: 2 * 60 * 1000 },
  });
  engine.attach(io);

  // Every socket must present a valid session token for an existing room.
  io.use((socket, next) => {
    const s = verifySession(socket.handshake.auth?.token);
    if (!s) return next(new Error('unauthorised'));
    const room = engine.findRoom(s.roomCode);
    if (!room) return next(new Error('room-not-found'));
    if (!engine.player(room, s.playerId)) return next(new Error('not-in-room'));
    socket.data.session = s;
    next();
  });

  io.on('connection', (socket) => {
    const { roomCode, playerId } = socket.data.session;
    socket.join(`room:${roomCode}`);
    socket.join(`player:${roomCode}:${playerId}`);
    engine.connect(roomCode, playerId);
    const room = engine.findRoom(roomCode);
    socket.emit('auction-state-updated', engine.snapshot(room));

    const handle = (fn) => (payload, ack) => {
      const reply = typeof ack === 'function' ? ack : () => {};
      try {
        const r = engine.findRoom(roomCode);
        if (!r) throw new AuctionError('Room not found');
        const out = fn(r, payload || {});
        reply({ ok: true, ...(out || {}) });
      } catch (e) {
        const message = e instanceof AuctionError ? e.message : 'Server error';
        if (!(e instanceof AuctionError)) console.error(e);
        reply({ ok: false, error: message });
        return message;
      }
    };

    socket.on('bid:place', (payload, ack) => {
      const err = handle((r, p) => engine.placeBid(r, playerId, p))(payload, ack);
      if (err) socket.emit('bid-rejected', { reason: err, serverNow: Date.now() });
    });

    socket.on('host:action', (payload, ack) =>
      handle((r, p) => {
        engine.hostAction(r, playerId, p.action, p.payload);
      })(payload, ack)
    );

    socket.on('state:request', (_, ack) => {
      const r = engine.findRoom(roomCode);
      if (typeof ack === 'function') ack(r ? engine.snapshot(r) : null);
    });

    socket.on('time:sync', (_, ack) => typeof ack === 'function' && ack({ serverNow: Date.now() }));

    socket.on('disconnect', () => engine.disconnect(roomCode, playerId));
  });

  return io;
}
