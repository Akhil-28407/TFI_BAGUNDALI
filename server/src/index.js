import { config } from './config.js';
import { createServer, ready } from './app.js';
import { seedMovies } from './db.js';
import { engine } from './auction/engine.js';
import { store } from './auction/store.js';

async function main() {
  const server = createServer();
  await ready();
  await seedMovies(); // picks up edits to the catalogue or posters
  await engine.loadMovies();
  server.listen(config.port, '0.0.0.0', () => console.log(`[server] Tollywood Auction League API on :${config.port}`));

  const shutdown = async () => {
    console.log('[server] shutting down');
    await store.shutdown().catch(() => {});
    process.exit(0);
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
