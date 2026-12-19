import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { motion } from 'framer-motion';
import Navbar from '../components/Navbar';
import { Poster, TeamLogo } from '../components/ui';
import { useCatalog } from '../lib/catalog';
import { api } from '../lib/api';
import { timeAgo } from '../lib/format';

const STEPS = [
  { n: '01', title: 'Create a room', text: 'The host sets the purse, timer, movie pool and scoring rules, then gets a 6-digit code, invite link and QR code.' },
  { n: '02', title: 'Friends join anywhere', text: 'Players join from any phone, tablet or laptop on any network with the code, link or QR — and register their team.' },
  { n: '03', title: 'Bid live', text: 'Movies go under the hammer one by one. Every bid resets the clock and appears instantly on every device.' },
  { n: '04', title: 'Build your empire', text: 'Win blockbusters, cult classics and hidden gems without blowing your purse. Watch your collection grow.' },
  { n: '05', title: 'Crown the champion', text: 'Teams are scored on popularity, ratings, genre diversity and budget efficiency. Highest score wins!' },
];

const FEATURES = [
  ['⚡', 'Real-time bidding', 'Socket.IO keeps every device on the same clock and the same bid.'],
  ['🎬', '220+ Telugu films', 'From Mayabazar to Kalki 2898 AD — every era of Tollywood.'],
  ['🌟', 'Game modes', 'Superstar, Director, Genre and Classic Cinema modes.'],
  ['🎁', 'Surprise movies', 'Mystery lots hide the film until the hammer falls.'],
  ['🛡️', 'Fair play', 'The server validates every bid, purse and countdown.'],
  ['🔄', 'Reconnect safe', 'Refresh or lose signal — your team and movies are waiting.'],
];

export default function Home() {
  const catalog = useCatalog();
  const navigate = useNavigate();
  const [code, setCode] = useState('');
  const [results, setResults] = useState(null);

  useEffect(() => {
    api('/results').then((r) => setResults(r.results)).catch(() => setResults([]));
  }, []);

  const wall = useMemo(() => {
    const withPosters = [...catalog.values()].filter((m) => m.posterUrl).sort((a, b) => b.popularity - a.popularity);
    return withPosters.slice(0, 24);
  }, [catalog]);
  const rows = [wall.slice(0, 12), wall.slice(12, 24)];

  return (
    <div>
      <Navbar />

      {/* HERO */}
      <section className="relative overflow-hidden">
        <div className="absolute inset-0 spotlight" />
        <div className="pointer-events-none absolute inset-0 flex flex-col justify-center gap-4 opacity-[0.22] [mask-image:linear-gradient(180deg,transparent,black_30%,black_70%,transparent)]">
          {rows.map((row, i) =>
            row.length ? (
              <div key={i} className="flex w-max gap-4 marquee" style={{ animationDirection: i ? 'reverse' : 'normal' }}>
                {[...row, ...row].map((m, j) => (
                  <Poster key={`${m.movieId}-${j}`} movie={m} className="w-28 sm:w-36" />
                ))}
              </div>
            ) : null
          )}
        </div>
        <div className="absolute inset-0 bg-gradient-to-b from-ink/30 via-ink/60 to-ink" />

        <div className="relative mx-auto flex min-h-[78vh] max-w-5xl flex-col items-center justify-center px-5 py-20 text-center">
          <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.1 }} className="chip mb-6 border-scarlet/40 bg-scarlet/10 text-scarlet">
            <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-scarlet" /> LIVE MULTIPLAYER · 2–10 TEAMS
          </motion.div>
          <motion.h1
            initial={{ opacity: 0, scale: 0.92, letterSpacing: '0.2em' }}
            animate={{ opacity: 1, scale: 1, letterSpacing: '0.02em' }}
            transition={{ duration: 0.9, ease: [0.2, 0.8, 0.2, 1] }}
            className="font-display text-[clamp(3.2rem,11vw,8.5rem)] leading-[0.85]"
          >
            <span className="block text-white">Tollywood</span>
            <span className="block text-scarlet drop-shadow-[0_0_40px_rgba(229,9,20,0.55)]">Auction</span>
            <span className="gold-text block">League</span>
          </motion.h1>
          <motion.p initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.5 }} className="mt-6 font-display text-2xl tracking-[0.25em] text-white/85 sm:text-3xl">
            Build Your Dream Tollywood Empire!
          </motion.p>
          <motion.p initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.65 }} className="mt-3 max-w-xl text-white/60">
            An IPL-style mega auction for Telugu cinema. Invite your friends, get an equal purse, and battle for blockbusters in real time.
          </motion.p>

          <motion.div initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.8 }} className="mt-10 flex w-full max-w-lg flex-col gap-3 sm:flex-row">
            <Link to="/create" className="btn-primary flex-1 py-4 text-lg">
              🎬 Create Auction
            </Link>
            <Link to="/join" className="btn-gold flex-1 py-4 text-lg">
              🎟️ Join Auction
            </Link>
          </motion.div>

          <motion.form
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ delay: 1 }}
            onSubmit={(e) => {
              e.preventDefault();
              if (/^\d{6}$/.test(code)) navigate(`/join/${code}`);
            }}
            className="mt-5 flex w-full max-w-sm items-center gap-2 rounded-2xl border border-white/10 bg-black/60 p-1.5 pl-4"
          >
            <span className="text-xs tracking-widest text-white/40 uppercase">Code</span>
            <input
              value={code}
              onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
              inputMode="numeric"
              placeholder="000000"
              className="min-w-0 flex-1 bg-transparent font-display text-2xl tracking-[0.4em] text-gold outline-none placeholder:text-white/15"
              aria-label="Room code"
            />
            <button disabled={code.length !== 6} className="btn-ghost px-4 py-2 text-sm">
              Go →
            </button>
          </motion.form>
        </div>
      </section>

      {/* HOW TO PLAY */}
      <section id="how" className="mx-auto max-w-7xl scroll-mt-20 px-5 py-20">
        <SectionTitle kicker="The Rules" title="How to Play" />
        <div className="mt-10 grid gap-4 md:grid-cols-5">
          {STEPS.map((s, i) => (
            <motion.div
              key={s.n}
              initial={{ opacity: 0, y: 24 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true }}
              transition={{ delay: i * 0.08 }}
              className="glass group relative overflow-hidden rounded-2xl p-5"
            >
              <div className="font-display text-5xl text-scarlet/80 transition group-hover:text-gold">{s.n}</div>
              <h3 className="mt-2 font-display text-2xl tracking-wide">{s.title}</h3>
              <p className="mt-2 text-sm leading-relaxed text-white/60">{s.text}</p>
            </motion.div>
          ))}
        </div>

        <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {FEATURES.map(([icon, t, d]) => (
            <div key={t} className="flex gap-4 rounded-2xl border border-white/5 bg-coal/60 p-5">
              <div className="text-3xl">{icon}</div>
              <div>
                <div className="font-semibold">{t}</div>
                <div className="text-sm text-white/55">{d}</div>
              </div>
            </div>
          ))}
        </div>

        <div className="mt-8 glass rounded-2xl p-6">
          <div className="font-display text-2xl tracking-wide text-gold">Scoring</div>
          <div className="mt-3 grid gap-3 text-sm sm:grid-cols-4">
            {[
              ['Popularity', '40%', 'Total star power of your collection'],
              ['Avg. rating', '30%', 'Quality over quantity'],
              ['Genre diversity', '20%', 'A balanced slate of films'],
              ['Budget efficiency', '10%', 'Value for every crore spent'],
            ].map(([a, b, c]) => (
              <div key={a} className="rounded-xl bg-black/40 p-4">
                <div className="flex items-baseline justify-between">
                  <span className="font-semibold">{a}</span>
                  <span className="font-display text-2xl text-scarlet">{b}</span>
                </div>
                <div className="mt-1 text-white/50">{c}</div>
              </div>
            ))}
          </div>
          <p className="mt-3 text-xs text-white/40">Hosts can change the weights and enable Blockbuster Bonus and Budget Challenge bonus points.</p>
        </div>
      </section>

      {/* PREVIOUS RESULTS */}
      <section id="results" className="mx-auto max-w-7xl scroll-mt-20 px-5 pb-24">
        <SectionTitle kicker="Hall of Fame" title="Previous Auction Results" />
        <div className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {results === null && <div className="text-white/40">Loading results…</div>}
          {results?.length === 0 && (
            <div className="glass col-span-full rounded-2xl p-10 text-center text-white/50">
              No auctions completed yet. <Link to="/create" className="text-gold underline">Host the first one!</Link>
            </div>
          )}
          {results?.map((r) => (
            <Link key={r.roomCode} to={`/results/${r.roomCode}`} className="glass group rounded-2xl p-5 transition hover:-translate-y-1 hover:border-gold/40">
              <div className="flex items-center justify-between text-xs text-white/40">
                <span>{r.playerCount} teams</span>
                <span>{timeAgo(r.endedAt)}</span>
              </div>
              <div className="mt-1 truncate font-display text-2xl tracking-wide">{r.auctionName}</div>
              {r.winner && (
                <div className="mt-4 flex items-center gap-3 rounded-xl bg-gradient-to-r from-gold/15 to-transparent p-3">
                  <TeamLogo logo={r.winner.logo} size={44} />
                  <div className="min-w-0">
                    <div className="text-[10px] tracking-[0.25em] text-gold uppercase">🏆 Champion</div>
                    <div className="truncate font-semibold">{r.winner.teamName}</div>
                    <div className="text-xs text-white/50">
                      {r.winner.playerName} · {r.winner.totalScore} pts · {r.winner.movieCount} movies
                    </div>
                  </div>
                </div>
              )}
            </Link>
          ))}
        </div>
      </section>

      <footer className="border-t border-white/5 py-8 text-center text-xs text-white/35">
        Tollywood Auction League · A fan-made game. Movie data is for entertainment; posters © their respective owners, via Wikipedia.
      </footer>
    </div>
  );
}

export function SectionTitle({ kicker, title }) {
  return (
    <div className="text-center">
      <div className="text-xs font-semibold tracking-[0.4em] text-scarlet uppercase">{kicker}</div>
      <h2 className="mt-2 font-display text-5xl tracking-wide sm:text-6xl">{title}</h2>
    </div>
  );
}
