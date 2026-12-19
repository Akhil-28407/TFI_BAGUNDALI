import jwt from 'jsonwebtoken';
import { config } from './config.js';

// Session tokens bind a browser to one player in one room.
export function signSession({ userId, playerId, roomCode }) {
  return jwt.sign({ uid: userId, pid: playerId, room: roomCode }, config.jwtSecret, {
    expiresIn: '7d',
  });
}

export function verifySession(token) {
  try {
    const p = jwt.verify(token, config.jwtSecret);
    return { userId: p.uid, playerId: p.pid, roomCode: p.room };
  } catch {
    return null;
  }
}

export function bearer(req) {
  const h = req.headers.authorization || '';
  return h.startsWith('Bearer ') ? h.slice(7) : null;
}
