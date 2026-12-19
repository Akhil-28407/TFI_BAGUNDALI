// Team scoring. Every factor is normalised to a 0–100 scale, then combined with
// host-configurable weights. Optional bonuses are added on top.

export const DEFAULT_WEIGHTS = { popularity: 40, rating: 30, diversity: 20, efficiency: 10 };

export function normaliseWeights(w = {}) {
  const out = {};
  for (const k of Object.keys(DEFAULT_WEIGHTS)) {
    const v = Number(w[k]);
    out[k] = Number.isFinite(v) && v >= 0 ? Math.min(100, v) : DEFAULT_WEIGHTS[k];
  }
  const sum = Object.values(out).reduce((a, b) => a + b, 0);
  if (sum === 0) return { ...DEFAULT_WEIGHTS };
  return out;
}

const round1 = (n) => Math.round(n * 10) / 10;

export function teamPurchases(room, playerId) {
  return room.history.filter((h) => h.status === 'sold' && !h.undone && h.winnerId === playerId);
}

export function computeLeaderboard(room, movieMap) {
  const weights = normaliseWeights(room.config.scoring?.weights);
  const wSum = Object.values(weights).reduce((a, b) => a + b, 0);
  const bonuses = room.config.scoring || {};

  const teams = room.players.map((p) => {
    const buys = teamPurchases(room, p.id).map((h) => ({
      ...h,
      movie: movieMap.get(h.movieId),
    }));
    const movies = buys.map((b) => b.movie).filter(Boolean);
    const spent = buys.reduce((a, b) => a + b.price, 0);
    const baseSum = buys.reduce((a, b) => a + b.basePrice, 0);
    const totalPopularity = movies.reduce((a, m) => a + m.popularity, 0);
    const avgRating = movies.length ? movies.reduce((a, m) => a + m.rating, 0) / movies.length : 0;
    const genres = new Set(movies.flatMap((m) => m.genres));
    let best = null;
    let mostExpensive = null;
    for (const b of buys) {
      if (!b.movie) continue;
      const value = (b.movie.popularity * b.movie.rating) / 10 / Math.max(1, b.price);
      if (!best || value > best.value) best = { movieId: b.movieId, title: b.movie.title, price: b.price, value };
      if (!mostExpensive || b.price > mostExpensive.price)
        mostExpensive = { movieId: b.movieId, title: b.movie.title, price: b.price };
    }
    return {
      playerId: p.id,
      playerName: p.name,
      teamName: p.teamName,
      logo: p.logo,
      initialPurse: room.config.startingPurse,
      remainingPurse: p.purse,
      spent,
      movieCount: movies.length,
      movieIds: buys.map((b) => b.movieId),
      purchases: buys.map((b) => ({ movieId: b.movieId, price: b.price, basePrice: b.basePrice })),
      totalPopularity,
      avgRating: round1(avgRating),
      genreCount: genres.size,
      genres: [...genres],
      efficiencyRaw: spent > 0 ? Math.min(1, baseSum / spent) : 0,
      bestPurchase: best,
      mostExpensive,
    };
  });

  const maxPop = Math.max(1, ...teams.map((t) => t.totalPopularity));
  const maxGenres = Math.max(1, ...teams.map((t) => t.genreCount));

  for (const t of teams) {
    const empty = t.movieCount === 0;
    const s = {
      popularity: empty ? 0 : (t.totalPopularity / maxPop) * 100,
      rating: empty ? 0 : t.avgRating * 10,
      diversity: empty ? 0 : (t.genreCount / maxGenres) * 100,
      efficiency: empty ? 0 : t.efficiencyRaw * 100,
    };
    let total = 0;
    for (const k of Object.keys(weights)) total += (s[k] * weights[k]) / wSum;
    const bonus = [];
    if (!empty && bonuses.blockbusterBonus && t.genreCount >= 6) bonus.push({ label: 'Blockbuster Bonus (genre diversity)', points: 5 });
    if (!empty && bonuses.budgetChallenge && t.movieCount >= 3 && t.spent <= 0.7 * t.initialPurse)
      bonus.push({ label: 'Budget Challenge (efficient spending)', points: 5 });
    total += bonus.reduce((a, b) => a + b.points, 0);
    t.scores = Object.fromEntries(Object.entries(s).map(([k, v]) => [k, round1(v)]));
    t.bonuses = bonus;
    t.totalScore = round1(total);
  }

  teams.sort(
    (a, b) => b.totalScore - a.totalScore || b.remainingPurse - a.remainingPurse || b.movieCount - a.movieCount
  );
  teams.forEach((t, i) => (t.rank = i + 1));
  return { weights, teams };
}

export function computeStats(room) {
  const sold = room.history.filter((h) => h.status === 'sold' && !h.undone);
  const unsold = room.history.filter((h) => h.status === 'unsold' && !h.undone);
  const totalBids = room.history.filter((h) => !h.undone).reduce((a, h) => a + h.bids.length, 0);
  const totalSpent = sold.reduce((a, h) => a + h.price, 0);
  const top = [...sold].sort((a, b) => b.price - a.price)[0] || null;
  const mostContested = [...room.history.filter((h) => !h.undone)].sort((a, b) => b.bids.length - a.bids.length)[0] || null;
  const perTeam = room.players.map((p) => {
    const bids = room.history.filter((h) => !h.undone).reduce((a, h) => a + h.bids.filter((b) => b.playerId === p.id).length, 0);
    const buys = sold.filter((h) => h.winnerId === p.id);
    return {
      playerId: p.id,
      teamName: p.teamName,
      bids,
      spent: buys.reduce((a, h) => a + h.price, 0),
      movies: buys.length,
    };
  });
  return {
    lots: sold.length + unsold.length,
    sold: sold.length,
    unsold: unsold.length,
    totalBids,
    totalSpent,
    avgPrice: sold.length ? Math.round((totalSpent / sold.length) * 10) / 10 : 0,
    highestSale: top ? { movieId: top.movieId, price: top.price, winnerId: top.winnerId } : null,
    mostContested: mostContested && mostContested.bids.length
      ? { movieId: mostContested.movieId, bids: mostContested.bids.length }
      : null,
    perTeam,
  };
}
