// Looks up official film posters from Wikipedia (infobox images hosted on upload.wikimedia.org)
// and caches them in src/data/posters.json. Run: npm run posters
// Movies without a poster fall back to a generated cinematic poster in the client.
import { writeFileSync, readFileSync, existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildMovies } from '../data/movies.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const OUT = path.join(__dirname, '../data/posters.json');
const UA = 'TollywoodAuctionLeague/1.0 (poster lookup script)';
const force = process.argv.includes('--force');

const norm = (s) => s.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]/g, '');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function lookup(movie) {
  const q = `${movie.title} ${movie.year} Telugu film`;
  const url =
    'https://en.wikipedia.org/w/api.php?action=query&format=json&generator=search&gsrlimit=3' +
    '&prop=pageimages&piprop=thumbnail&pithumbsize=500&pilicense=any&gsrsearch=' +
    encodeURIComponent(q);
  let res;
  for (let attempt = 0; attempt < 5; attempt++) {
    res = await fetch(url, { headers: { 'User-Agent': UA } });
    if (res.status !== 429) break;
    await sleep(5000 * (attempt + 1)); // respect Wikipedia rate limits
  }
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const data = await res.json();
  const pages = Object.values(data?.query?.pages || {}).sort((a, b) => a.index - b.index);
  const key = norm(movie.title).slice(0, 6);
  for (const p of pages) {
    if (!p.thumbnail?.source) continue;
    if (!norm(p.title).includes(key.slice(0, Math.min(4, key.length)))) continue;
    return p.thumbnail.source.split('?')[0];
  }
  return null;
}

const existing = existsSync(OUT) && !force ? JSON.parse(readFileSync(OUT, 'utf8')) : {};
const movies = buildMovies();
let found = 0;
for (const m of movies) {
  if (existing[m.movieId]) { found++; continue; }
  try {
    const src = await lookup(m);
    if (src) { existing[m.movieId] = src; found++; }
    else console.log('no poster:', m.title);
  } catch (e) {
    console.log('error:', m.title, e.message);
  }
  await sleep(1200);
}
writeFileSync(OUT, JSON.stringify(existing, null, 2));
console.log(`Posters: ${found}/${movies.length} saved to ${OUT}`);
