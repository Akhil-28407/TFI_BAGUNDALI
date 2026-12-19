import { useEffect, useRef, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Poster, TeamLogo, useToast } from './ui';
import { cr } from '../lib/format';
import { sound } from '../lib/sound';

// ---------------------------------------------------------------- Countdown
export function Countdown({ lot, status, now, total }) {
  const paused = status !== 'live';
  const ms = lot.phase !== 'bidding' ? 0 : paused ? lot.remainingMs ?? 0 : Math.max(0, (lot.deadline || 0) - now);
  const secs = Math.ceil(ms / 1000);
  const pct = Math.max(0, Math.min(1, ms / (total * 1000)));
  const urgent = lot.phase === 'bidding' && !paused && secs <= 5;
  const lastTick = useRef(null);
  useEffect(() => {
    if (urgent && secs > 0 && lastTick.current !== secs) {
      lastTick.current = secs;
      sound.tick();
    }
  }, [urgent, secs]);
  const R = 52;
  const C = 2 * Math.PI * R;
  return (
    <div className={`relative h-28 w-28 shrink-0 sm:h-36 sm:w-36 ${urgent ? 'animate-pulse' : ''}`}>
      <svg viewBox="0 0 120 120" className="h-full w-full -rotate-90">
        <circle cx="60" cy="60" r={R} stroke="#222" strokeWidth="8" fill="rgba(0,0,0,0.6)" />
        <circle
          cx="60"
          cy="60"
          r={R}
          stroke={urgent ? '#E50914' : '#FFD700'}
          strokeWidth="8"
          fill="none"
          strokeLinecap="round"
          strokeDasharray={C}
          strokeDashoffset={C * (1 - pct)}
          style={{ transition: 'stroke-dashoffset 0.1s linear, stroke 0.3s', filter: `drop-shadow(0 0 8px ${urgent ? '#E50914' : '#FFD700'})` }}
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center">
        <div className={`font-display text-4xl leading-none sm:text-6xl ${urgent ? 'text-scarlet' : 'text-white'}`}>{lot.phase === 'bidding' ? secs : '—'}</div>
        <div className="text-[10px] tracking-[0.3em] text-white/50 uppercase">{paused && lot.phase === 'bidding' ? 'Paused' : lot.phase === 'bidding' ? 'Seconds' : 'Closed'}</div>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- Bid panel
export function BidPanel({ room, me, placeBid, myMovieCount }) {
  const toast = useToast();
  const lot = room.lot;
  const c = room.config;
  const [custom, setCustom] = useState('');
  const [busy, setBusy] = useState(false);
  const minNext = lot.currentBid == null ? lot.basePrice : lot.currentBid + c.minIncrement;
  useEffect(() => setCustom(''), [lot.lotNo]);

  let blocked = null;
  if (!me) blocked = 'Spectating';
  else if (room.status === 'paused') blocked = '⏸ Auction paused';
  else if (room.status !== 'live') blocked = 'Waiting for the host';
  else if (lot.phase !== 'bidding') blocked = 'Bidding closed — next movie coming up';
  else if (lot.highestBidderId === me.id) blocked = '👑 You hold the highest bid';
  else if (c.maxMoviesPerTeam && myMovieCount >= c.maxMoviesPerTeam) blocked = `Your team is full (${c.maxMoviesPerTeam} movies)`;
  else if (me.purse < minNext) blocked = `Insufficient purse — you have ${cr(me.purse)}`;

  async function bid(amount) {
    if (busy) return;
    setBusy(true);
    const r = await placeBid(amount);
    setBusy(false);
    if (!r.ok) {
      sound.error();
      toast(`❌ ${r.error}`, 'error');
    } else {
      sound.myBid();
      setCustom('');
    }
  }

  const base = lot.currentBid ?? lot.basePrice;
  const quick = [1, 2, 5, 10].map((x) => ({ x, amount: base + x }));

  return (
    <div className="space-y-3">
      {blocked ? (
        <div className={`rounded-xl border px-4 py-3 text-center text-sm font-semibold ${lot.highestBidderId === me?.id ? 'border-gold/50 bg-gold/10 text-gold' : 'border-white/10 bg-black/40 text-white/60'}`}>{blocked}</div>
      ) : (
        <>
          <div className="grid grid-cols-4 gap-2">
            {quick.map(({ x, amount }) => {
              const disabled = busy || amount > me.purse || amount < minNext;
              return (
                <button
                  key={x}
                  disabled={disabled}
                  onClick={() => bid(amount)}
                  className="group rounded-xl border border-scarlet/50 bg-gradient-to-b from-scarlet/25 to-scarlet/5 py-3 transition hover:border-scarlet hover:from-scarlet/40 active:scale-95 disabled:cursor-not-allowed disabled:opacity-30"
                >
                  <div className="font-display text-2xl leading-none text-white">+₹{x} Cr</div>
                  <div className="mt-0.5 text-[10px] text-white/55">→ {cr(amount)}</div>
                </button>
              );
            })}
          </div>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const v = Number(custom);
              if (!v) return;
              bid(v);
            }}
            className="flex gap-2"
          >
            <div className="relative flex-1">
              <span className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-white/40">₹</span>
              <input
                type="number"
                inputMode="numeric"
                min={minNext}
                max={me.purse}
                value={custom}
                onChange={(e) => setCustom(e.target.value)}
                placeholder={`${minNext} or more`}
                className="input py-3.5 pr-10 pl-7"
                aria-label="Custom bid amount in crores"
              />
              <span className="pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 text-sm text-white/40">Cr</span>
            </div>
            <button disabled={busy || !custom} className="btn-primary px-6 font-display text-xl tracking-wider">
              Place Bid
            </button>
          </form>
          {lot.currentBid == null && (
            <button disabled={busy} onClick={() => bid(lot.basePrice)} className="btn-gold w-full py-3.5 font-display text-xl tracking-wider">
              🔨 Open at Base Price · {cr(lot.basePrice)}
            </button>
          )}
        </>
      )}
      <div className="flex justify-between text-[11px] text-white/40">
        <span>Next minimum: <b className="text-white/70">{cr(minNext)}</b></span>
        <span>Your purse: <b className="text-gold">{cr(me?.purse)}</b></span>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- Stage
export function Stage({ room, me, now, placeBid, myMovieCount, catalog }) {
  const lot = room.lot;
  const movie = lot.movie;
  const leader = room.players.find((p) => p.id === lot.highestBidderId);
  const revealed = lot.surprise && lot.phase === 'closed' ? catalog.get(room.history.find((h) => h.lotNo === lot.lotNo)?.movieId) : null;
  const shownMovie = movie || revealed;
  const bidKey = `${lot.lotNo}-${lot.bidCount}`;

  return (
    <div className="glass relative overflow-hidden rounded-3xl">
      {/* backdrop */}
      {shownMovie?.posterUrl && (
        <div className="absolute inset-0 scale-110 opacity-25 blur-3xl" style={{ backgroundImage: `url(${shownMovie.posterUrl})`, backgroundSize: 'cover', backgroundPosition: 'center' }} />
      )}
      <div className="absolute inset-0 bg-gradient-to-br from-black/60 via-black/80 to-black" />

      <div className="relative grid grid-cols-[104px_1fr] gap-x-4 gap-y-4 p-3.5 sm:grid-cols-[180px_1fr] sm:gap-x-6 sm:p-6 xl:grid-cols-[240px_1fr]">
        <AnimatePresence mode="wait">
          <motion.div
            key={lot.lotNo}
            initial={{ opacity: 0, rotateY: -50, scale: 0.85 }}
            animate={{ opacity: 1, rotateY: 0, scale: 1 }}
            exit={{ opacity: 0, x: -60, scale: 0.9 }}
            transition={{ type: 'spring', damping: 18, stiffness: 120 }}
            className="w-full self-start sm:row-span-2"
            style={{ perspective: 1000 }}
          >
            <div className="relative">
              <Poster movie={shownMovie} hidden={!shownMovie} className="shadow-[0_30px_80px_-20px_rgba(229,9,20,0.6)] ring-1 ring-white/10" rounded="rounded-2xl" />
              <div className="absolute -bottom-2 left-1/2 -translate-x-1/2 rounded-lg bg-scarlet px-2.5 py-0.5 font-display text-base tracking-wider whitespace-nowrap shadow-lg sm:text-lg">LOT #{lot.lotNo}</div>
              {lot.round > 1 && <div className="absolute -top-2 -right-2 rounded-lg bg-gold px-2 py-1 text-[10px] font-bold text-ink">RE-AUCTION</div>}
            </div>
          </motion.div>
        </AnimatePresence>

        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="chip border-gold/40 text-gold">{shownMovie?.tier || lot.hints?.tier}</span>
            {lot.surprise && <span className="chip border-scarlet/50 text-scarlet">🎁 Surprise lot</span>}
          </div>
          <h2 className="mt-2 font-display text-3xl leading-[0.95] tracking-wide sm:text-5xl xl:text-6xl">
            {shownMovie ? shownMovie.title : 'Mystery Movie'}
          </h2>
          {shownMovie ? (
            <div className="mt-2 space-y-0.5 text-xs text-white/70 sm:text-sm">
              <div>
                <span className="text-white/40">{shownMovie.year}</span> · {shownMovie.genres.join(' · ')} · <span className="text-gold">★ {shownMovie.rating}</span>
              </div>
              <div className="line-clamp-2"><span className="text-white/40">Starring</span> {shownMovie.leadActors.join(', ')}</div>
              <div className="truncate"><span className="text-white/40">Director</span> {shownMovie.director}</div>
            </div>
          ) : (
            <div className="mt-2 text-xs text-white/70 sm:text-sm">
              Hints: a <b>{lot.hints?.decade}</b> <b>{lot.hints?.genre}</b> film rated <span className="text-gold">★ {lot.hints?.rating}</span>. Identity revealed when sold!
            </div>
          )}
        </div>

        <div className="col-span-2 min-w-0 sm:col-span-1 sm:col-start-2">
          <div className="grid grid-cols-[auto_1fr] items-stretch gap-3">
            <div className="flex items-center justify-center">
              <Countdown lot={lot} status={room.status} now={now} total={room.config.timerSeconds} />
            </div>
            <motion.div
              key={bidKey}
              initial={{ scale: lot.bidCount ? 1.06 : 1, boxShadow: lot.bidCount ? '0 0 50px rgba(255,215,0,0.5)' : 'none' }}
              animate={{ scale: 1, boxShadow: '0 0 0px rgba(255,215,0,0)' }}
              transition={{ duration: 0.6 }}
              className="flex min-w-0 flex-col justify-center rounded-2xl border border-gold/40 bg-gradient-to-br from-gold/15 to-black/60 p-3"
            >
              <div className="text-[10px] tracking-[0.2em] text-gold/80 uppercase">Current highest bid</div>
              <div className="gold-text font-display text-4xl leading-tight sm:text-6xl">{lot.currentBid == null ? 'No bids' : cr(lot.currentBid)}</div>
              {leader ? (
                <div className="flex min-w-0 items-center gap-2">
                  <TeamLogo logo={leader.logo} size={26} className="border-gold" />
                  <span className="truncate text-sm font-bold">{leader.teamName}</span>
                  {leader.id === me?.id && <span className="text-xs text-gold">(you)</span>}
                </div>
              ) : (
                <div className="text-xs text-white/45">Opens at base price</div>
              )}
              <div className="mt-1.5 flex justify-between border-t border-white/10 pt-1.5 text-[11px] text-white/50">
                <span>Base <b className="text-white/80">{cr(lot.basePrice)}</b></span>
                <span>{lot.bidCount} bids · {lot.activeBidders} bidders</span>
              </div>
            </motion.div>
          </div>

          <div className="mt-4">
            <BidPanel room={room} me={me} placeBid={placeBid} myMovieCount={myMovieCount} />
          </div>
        </div>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- SOLD / UNSOLD overlay
export function ResultOverlay({ overlay, catalog, players }) {
  const movie = overlay ? catalog.get(overlay.movieId) : null;
  const team = overlay?.winnerId ? players.find((p) => p.id === overlay.winnerId) : null;
  return (
    <AnimatePresence>
      {overlay && (
        <motion.div className="pointer-events-none fixed inset-0 z-[65] flex items-center justify-center bg-black/70 backdrop-blur-sm" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
          <div className="text-center">
            {movie && (
              <motion.div initial={{ y: 40, opacity: 0 }} animate={{ y: 0, opacity: 1 }} className="mx-auto mb-4 w-36 sm:w-44">
                <Poster movie={movie} rounded="rounded-xl" className="shadow-2xl ring-1 ring-white/20" />
              </motion.div>
            )}
            <motion.div
              initial={{ scale: 4, rotate: -25, opacity: 0 }}
              animate={{ scale: 1, rotate: -8, opacity: 1 }}
              transition={{ type: 'spring', damping: 11, stiffness: 180 }}
              className={`inline-block rounded-2xl border-[6px] px-8 py-2 font-display text-8xl tracking-widest sm:text-9xl ${overlay.type === 'sold' ? 'border-scarlet text-scarlet shadow-[0_0_80px_rgba(229,9,20,0.7)]' : 'border-white/40 text-white/60'}`}
            >
              {overlay.type === 'sold' ? 'SOLD!' : 'UNSOLD'}
            </motion.div>
            {movie && <div className="mt-5 font-display text-3xl tracking-wide">{movie.title}</div>}
            {overlay.type === 'sold' && team && (
              <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.35 }} className="mt-3 flex items-center justify-center gap-3">
                <TeamLogo logo={team.logo} size={44} className="border-gold" />
                <div className="text-left">
                  <div className="font-bold">{team.teamName}</div>
                  <div className="gold-text font-display text-3xl">{cr(overlay.price)}</div>
                </div>
              </motion.div>
            )}
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
