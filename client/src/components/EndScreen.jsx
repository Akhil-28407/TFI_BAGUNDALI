import { useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import confetti from 'canvas-confetti';
import { Poster, TeamLogo, Stat } from './ui';
import { cr, download, toCsv } from '../lib/format';
import { sound } from '../lib/sound';

function fireConfetti() {
  const colors = ['#E50914', '#FFD700', '#ffffff'];
  const end = Date.now() + 3500;
  (function frame() {
    confetti({ particleCount: 6, angle: 60, spread: 70, origin: { x: 0, y: 0.7 }, colors });
    confetti({ particleCount: 6, angle: 120, spread: 70, origin: { x: 1, y: 0.7 }, colors });
    if (Date.now() < end) requestAnimationFrame(frame);
  })();
  setTimeout(() => confetti({ particleCount: 180, spread: 120, startVelocity: 45, origin: { y: 0.35 }, colors }), 400);
}

// history rows: { lotNo, title, basePrice, status, price, winnerTeam, bidCount }
export default function EndScreen({ auctionName, code, teams, weights, catalog, history, celebrate = true }) {
  const [open, setOpen] = useState(null);
  const winner = teams[0];
  useEffect(() => {
    if (!celebrate || !winner) return;
    fireConfetti();
    sound.win();
  }, [celebrate, winner?.playerId]);

  const exportJson = () =>
    download(
      `tollywood-auction-${code}.json`,
      JSON.stringify({ auction: auctionName, roomCode: code, weights, leaderboard: teams, history }, null, 2)
    );
  const exportCsv = () => {
    const rows = [
      ['Rank', 'Team', 'Player', 'Score', 'Popularity', 'Rating', 'Diversity', 'Efficiency', 'Bonus', 'Movies', 'Spent (Cr)', 'Remaining (Cr)', 'Avg Rating', 'Genres', 'Best Purchase', 'Most Expensive', 'Collection'],
      ...teams.map((t) => [
        t.rank,
        t.teamName,
        t.playerName,
        t.totalScore,
        t.scores?.popularity,
        t.scores?.rating,
        t.scores?.diversity,
        t.scores?.efficiency,
        (t.bonuses || []).reduce((a, b) => a + b.points, 0),
        t.movieCount,
        t.spent,
        t.remainingPurse,
        t.avgRating,
        t.genreCount,
        t.bestPurchase?.title || '',
        t.mostExpensive ? `${t.mostExpensive.title} (${t.mostExpensive.price})` : '',
        (t.purchases || []).map((p) => `${catalog.get(p.movieId)?.title || p.movieId} (${p.price})`).join('; '),
      ]),
      [],
      ['Lot', 'Movie', 'Base (Cr)', 'Status', 'Final (Cr)', 'Winner', 'Bids'],
      ...history.map((h) => [h.lotNo, h.title, h.basePrice, h.status, h.price ?? '', h.winnerTeam || '', h.bidCount]),
    ];
    download(`tollywood-auction-${code}.csv`, toCsv(rows), 'text/csv');
  };

  if (!winner) return <div className="py-20 text-center text-white/50">No teams took part.</div>;

  return (
    <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6">
      {/* Winner */}
      <div className="relative overflow-hidden rounded-3xl border border-gold/30 bg-gradient-to-b from-[#2a2000] via-black to-black p-6 text-center sm:p-10">
        <div className="absolute inset-0 spotlight opacity-70" />
        <div className="relative">
          <motion.div initial={{ opacity: 0, y: -10 }} animate={{ opacity: 1, y: 0 }} className="text-xs font-bold tracking-[0.5em] text-gold uppercase">
            {auctionName} · Final Result
          </motion.div>
          <motion.div initial={{ scale: 0, rotate: -30 }} animate={{ scale: 1, rotate: 0 }} transition={{ type: 'spring', damping: 10, delay: 0.2 }} className="mt-4 text-7xl">
            🏆
          </motion.div>
          <motion.h1 initial={{ letterSpacing: '0.6em', opacity: 0 }} animate={{ letterSpacing: '0.12em', opacity: 1 }} transition={{ duration: 1, delay: 0.3 }} className="gold-text font-display text-6xl sm:text-8xl">
            WINNER
          </motion.h1>
          <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.8 }} className="mt-4 flex flex-col items-center gap-3">
            <TeamLogo logo={winner.logo} size={96} className="border-2 border-gold shadow-[0_0_60px_rgba(255,215,0,0.5)]" />
            <div className="font-display text-4xl tracking-wide sm:text-5xl">{winner.teamName}</div>
            <div className="text-white/60">
              {winner.playerName} · <b className="text-gold">{winner.totalScore} points</b> · {winner.movieCount} movies · {cr(winner.spent)} spent
            </div>
          </motion.div>
          <div className="mt-6 flex flex-wrap justify-center gap-2">
            <button onClick={exportCsv} className="btn-gold px-4 py-2.5 text-sm">⬇ Download CSV</button>
            <button onClick={exportJson} className="btn-ghost px-4 py-2.5 text-sm">⬇ Download JSON</button>
            <button onClick={() => window.print()} className="btn-ghost px-4 py-2.5 text-sm">🖨 Print / PDF</button>
          </div>
        </div>
      </div>

      {/* Leaderboard */}
      <h2 className="mt-10 mb-4 font-display text-4xl tracking-wide">Final Leaderboard</h2>
      <p className="-mt-3 mb-4 text-xs text-white/40">
        Weights — Popularity {weights?.popularity} · Rating {weights?.rating} · Diversity {weights?.diversity} · Efficiency {weights?.efficiency}
      </p>
      <div className="space-y-3">
        {teams.map((t, i) => (
          <motion.div key={t.playerId} initial={{ opacity: 0, x: -30 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: 0.15 * i }} className={`glass overflow-hidden rounded-2xl ${i === 0 ? 'gold-glow' : ''}`}>
            <button onClick={() => setOpen(open === t.playerId ? null : t.playerId)} className="flex w-full items-center gap-3 p-4 text-left sm:gap-4">
              <div className={`w-10 text-center font-display text-4xl ${i === 0 ? 'text-gold' : i === 1 ? 'text-white/80' : i === 2 ? 'text-[#cd7f32]' : 'text-white/35'}`}>{t.rank}</div>
              <TeamLogo logo={t.logo} size={48} />
              <div className="min-w-0 flex-1">
                <div className="truncate font-semibold">{t.teamName}</div>
                <div className="truncate text-xs text-white/45">
                  {t.playerName} · {t.movieCount} movies · ★ {t.avgRating || '—'} · {t.genreCount} genres
                </div>
                <div className="mt-1.5 hidden gap-1 sm:flex">
                  {['popularity', 'rating', 'diversity', 'efficiency'].map((k) => (
                    <div key={k} className="flex-1">
                      <div className="h-1 overflow-hidden rounded-full bg-white/10">
                        <div className="h-full bg-gradient-to-r from-scarlet to-gold" style={{ width: `${t.scores?.[k] || 0}%` }} />
                      </div>
                      <div className="mt-0.5 text-[9px] tracking-wider text-white/35 uppercase">{k} {t.scores?.[k]}</div>
                    </div>
                  ))}
                </div>
              </div>
              <div className="text-right">
                <div className="font-display text-4xl text-gold">{t.totalScore}</div>
                <div className="text-[10px] tracking-widest text-white/40 uppercase">points</div>
              </div>
            </button>
            {open === t.playerId && (
              <div className="border-t border-white/5 p-4">
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                  <Stat label="Total spent" value={cr(t.spent)} accent="text-scarlet" />
                  <Stat label="Remaining purse" value={cr(t.remainingPurse)} accent="text-gold" />
                  <Stat label="Best purchase" value={t.bestPurchase?.title || '—'} sub={t.bestPurchase ? cr(t.bestPurchase.price) : ''} />
                  <Stat label="Most expensive" value={t.mostExpensive?.title || '—'} sub={t.mostExpensive ? cr(t.mostExpensive.price) : ''} />
                </div>
                {t.bonuses?.length > 0 && (
                  <div className="mt-2 flex flex-wrap gap-2">
                    {t.bonuses.map((b) => (
                      <span key={b.label} className="chip border-gold/40 text-gold">+{b.points} {b.label}</span>
                    ))}
                  </div>
                )}
                <div className="mt-3 grid grid-cols-4 gap-2 sm:grid-cols-6 lg:grid-cols-8">
                  {(t.purchases || []).map((p) => (
                    <div key={p.movieId} className="relative">
                      <Poster movie={catalog.get(p.movieId)} showTitle />
                      <div className="absolute top-1 right-1 rounded bg-black/80 px-1 text-[10px] font-bold text-gold">{cr(p.price)}</div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </motion.div>
        ))}
      </div>

      {/* History */}
      {history.length > 0 && (
        <>
          <h2 className="mt-10 mb-4 font-display text-4xl tracking-wide">Auction History</h2>
          <div className="glass overflow-x-auto rounded-2xl p-4">
            <table className="w-full min-w-[560px] text-sm">
              <thead>
                <tr className="text-left text-[10px] tracking-[0.2em] text-white/40 uppercase">
                  <th className="py-2">Lot</th>
                  <th>Movie</th>
                  <th>Base</th>
                  <th>Final</th>
                  <th>Winner</th>
                  <th>Bids</th>
                </tr>
              </thead>
              <tbody>
                {history.map((h) => (
                  <tr key={h.lotNo} className="border-t border-white/5">
                    <td className="py-2 text-white/45">#{h.lotNo}</td>
                    <td>{h.title}</td>
                    <td className="text-white/60">{cr(h.basePrice)}</td>
                    <td className="font-bold text-gold">{h.status === 'sold' ? cr(h.price) : <span className="text-white/40">Unsold</span>}</td>
                    <td>{h.winnerTeam || '—'}</td>
                    <td className="text-white/60">{h.bidCount}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  );
}
