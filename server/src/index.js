import http from 'node:http';
import path from 'node:path';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import compression from 'compression';
import { config } from './config.js';
import { connectDb, seedMovies } from './db.js';
import { engine } from './auction/engine.js';
import { api } from './routes/api.js';
import { createSocketServer } from './socket.js';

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

async function main() {
  await connectDb();
  await seedMovies();
  await engine.init();

  const app = express();
  app.set('trust proxy', 1);
  app.use(helmet({ contentSecurityPolicy: false, crossOriginResourcePolicy: { policy: 'cross-origin' } }));
  app.use(compression());
  app.use(cors({ origin: corsOrigin, credentials: true }));
  app.use(express.json({ limit: '300kb' }));
  app.use('/api', api);

  // Optional single-service deployment: serve the built React app from ../client/dist.
  const dist = path.resolve(__dirname, '../../client/dist');
  if (existsSync(dist)) {
    app.use(express.static(dist, { maxAge: '1h', index: false }));
    app.get(/^(?!\/api|\/socket\.io).*/, (req, res) => res.sendFile(path.join(dist, 'index.html')));
  }

  const server = http.createServer(app);
  createSocketServer(server, corsOrigin);

  server.listen(config.port, '0.0.0.0', () => {
    console.log(`[server] Tollywood Auction League API on :${config.port}`);
  });

  const shutdown = async () => {
    console.log('[server] shutting down, saving rooms…');
    await engine.flushAll();
    process.exit(0);
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
