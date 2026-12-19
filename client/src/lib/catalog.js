import { useEffect, useState } from 'react';
import { api } from './api';

// Movie catalogue (static reference data) fetched once from the backend.
let cache = null;
let pending = null;

export function loadCatalog() {
  if (cache) return Promise.resolve(cache);
  if (!pending)
    pending = api('/movies')
      .then(({ movies }) => {
        cache = new Map(movies.map((m) => [m.movieId, m]));
        return cache;
      })
      .finally(() => (pending = null));
  return pending;
}

export function useCatalog() {
  const [map, setMap] = useState(cache);
  useEffect(() => {
    if (!cache) loadCatalog().then(setMap).catch(() => {});
  }, []);
  return map || new Map();
}

export function catalogFacets(map) {
  const actors = new Map();
  const directors = new Map();
  const genres = new Map();
  for (const m of map.values()) {
    m.leadActors.forEach((a) => actors.set(a, (actors.get(a) || 0) + 1));
    directors.set(m.director, (directors.get(m.director) || 0) + 1);
    m.genres.forEach((g) => genres.set(g, (genres.get(g) || 0) + 1));
  }
  const sorted = (m, min = 1) => [...m.entries()].filter(([, n]) => n >= min).sort((a, b) => b[1] - a[1]).map(([k, n]) => ({ name: k, count: n }));
  return { actors: sorted(actors, 3), directors: sorted(directors, 2), genres: sorted(genres, 2) };
}
