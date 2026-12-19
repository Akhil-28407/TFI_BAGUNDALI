// Builds the HTTP + Socket.IO server. Used by src/index.js (a normal long-running
// server) and by /api/index.mjs (Vercel).
import http from 'node:http';
import path from 'node:path';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import compression from 'compression';
import { config } from './config.js';
import { connectDb, ensureMovies } from './db.js';
import { engine } from './auction/engine.js';
import { store } from './auction/store.js';
import { api } from './routes/api.js';
import { createSocketServer, SOCKET_PATH } from './socket.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

// Allow configured origins; in development also allow any LAN/localhost origin so
// phones on the same network can test against a laptop.
function corsOrigin(origin, cb) {
  if (!origin) return cb(null, true);
  if (config.clientOrigins.includes('*') || config.clientOrigins.includes(origin)) return cb(null, true);
  if (!config.isProd && /^https?:\/\/(localhost|127\.0\.0\.1|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(origin))
    return cb(null, true);
  cb(null, false); // no CORS headers: same-origin still works, other sites are blocked by the browser
}

let io;
let readyPromise = null;
// Connects once per instance; a failed attempt is retried on the next request.
export function ready() {
  readyPromise ??= (async () => {
    await connectDb();
    await ensureMovies();
    await engine.loadMovies();
    store.start(io);
  })().catch((e) => {
    readyPromise = null;
    throw e;
  });
  return readyPromise;
}

export function createServer() {
  const app = express();
  app.set('trust proxy', 1);
  app.use(helmet({ contentSecurityPolicy: false, crossOriginResourcePolicy: { policy: 'cross-origin' } }));
  app.use(compression());
  app.use(cors({ origin: corsOrigin, credentials: true }));
  app.use(express.json({ limit: '300kb' }));
  app.use('/api', async (req, res, next) => {
    try {
      await ready();
      next();
    } catch (e) {
      console.error('[startup]', e.message);
      res.status(503).json({ error: 'The auction server cannot reach its database right now' });
    }
  });
  app.use('/api', api);

  // Outside Vercel this server can also serve the built React app.
  const dist = path.resolve(__dirname, '../../client/dist');
  if (!process.env.VERCEL && existsSync(dist)) {
    app.use(express.static(dist, { maxAge: '1h', index: false }));
    app.get(/^(?!\/api).*/, (req, res) => res.sendFile(path.join(dist, 'index.html')));
  }

  const server = http.createServer(app);
  io = createSocketServer(server, corsOrigin, ready);

  // Hosting platforms may strip or add a path prefix in front of /socket.io.
  const normalise = (req) => {
    const i = req.url.indexOf('/socket.io');
    if (i >= 0 && !req.url.slice(0, i).includes('?')) req.url = SOCKET_PATH + req.url.slice(i + '/socket.io'.length);
  };
  server.prependListener('request', normalise);
  server.prependListener('upgrade', normalise);
  return server;
}
