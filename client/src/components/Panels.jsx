import { useMemo, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Poster, TeamLogo, Stat, Modal, useToast, useConfirm } from './ui';
import { cr, clockTime } from '../lib/format';

export const soldTo = (room, playerId) => room.history.filter((h) => h.status === 'sold' && !h.undone && h.winnerId === playerId);

// ---------------------------------------------------------------- Teams sidebar
export function TeamsPanel({ room, me, onSelect }) {
  const leaderId = room.lot?.phase === 'bidding' ? room.lot.highestBidderId : null;
  const start = room.config.startingPurse;
  return (
    <div className="space-y-2">
      {room.players.map((p) => {
        const n = soldTo(room, p.id).length;
        const lead = p.id === leaderId;
        return (
          <motion.button
            layout
            key={p.id}
            onClick={() => onSelect?.(p.id)}
            className={`flex w-full items-center gap-3 rounded-xl border p-2.5 text-left transition ${lead ? 'border-gold bg-gold/10 gold-glow' : p.id === me?.id ? 'border-white/20 bg-white/5' : 'border-white/5 bg-black/40 hover:border-white/15'}`}
          >
            <div className="relative">
              <TeamLogo logo={p.logo} size={38} />
              <span className={`absolute -right-0.5 -bottom-0.5 h-3 w-3 rounded-full border-2 border-coal ${p.online ? 'bg-green-400' : 'bg-white/25'}`} />
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-1.5">
                <span className="truncate text-sm font-semibold">{p.teamName}</span>
                {p.isHost && <span className="rounded bg-gold/90 px-1 text-[9px] font-bold text-ink">HOST</span>}
                {lead && <span className="text-xs">👑</span>}
              </div>
              <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-white/10">
                <div className="h-full rounded-full bg-gradient-to-r from-scarlet to-gold transition-all duration-700" style={{ width: `${(p.purse / start) * 100}%` }} />
              </div>
            </div>
            <div className="text-right">
              <div className="text-sm font-bold text-gold">{cr(p.purse)}</div>
              <div className="text-[10px] text-white/45">{n} movie{n === 1 ? '' : 's'}</div>
            </div>
          </motion.button>
        );
      })}
    </div>
  );
}

// ---------------------------------------------------------------- Live bid feed
export function BidFeed({ room }) {
  const bids = [...(room.lot?.bids || [])].reverse();
  const byId = Object.fromEntries(room.players.map((p) => [p.id, p]));
  if (!bids.length) return <div className="py-6 text-center text-sm text-white/35">No bids yet on this movie</div>;
  return (
    <div className="space-y-1.5">
      <AnimatePresence initial={false}>
        {bids.slice(0, 8).map((b, i) => (
          <motion.div
            key={`${b.at}-${b.playerId}`}
            initial={{ opacity: 0, x: 30, backgroundColor: 'rgba(255,215,0,0.25)' }}
            animate={{ opacity: 1, x: 0, backgroundColor: i === 0 ? 'rgba(255,215,0,0.08)' : 'rgba(0,0,0,0.35)' }}
            className="flex items-center gap-2 rounded-lg px-2.5 py-1.5"
          >
            <TeamLogo logo={byId[b.playerId]?.logo} size={22} className="border-0" />
            <span className="min-w-0 flex-1 truncate text-sm">{b.teamName}</span>
            <span className={`font-display text-lg ${i === 0 ? 'text-gold' : 'text-white/60'}`}>{cr(b.amount)}</span>
          </motion.div>
        ))}
      </AnimatePresence>
    </div>
  );
}

// ---------------------------------------------------------------- Team dashboard
const SORTS = {
  price: ['Purchase price', (a, b) => b.price - a.price],
  year: ['Release year', (a, b) => b.movie.year - a.movie.year],
  rating: ['Movie rating', (a, b) => b.movie.rating - a.movie.rating],
  genre: ['Genre', (a, b) => a.movie.genres[0].localeCompare(b.movie.genres[0])],
};

export function TeamDashboard({ room, playerId, catalog, standings }) {
  const [sort, setSort] = useState('price');
  const p = room.players.find((x) => x.id === playerId);
  const buys = useMemo(
    () => soldTo(room, playerId).map((h) => ({ ...h, movie: catalog.get(h.movieId) })).filter((h) => h.movie),
    [room.history, playerId, catalog]
  );
  if (!p) return null;
  const sorted = [...buys].sort(SORTS[sort][1]);
  const spent = buys.reduce((a, b) => a + b.price, 0);
  const avg = buys.length ? (buys.reduce((a, b) => a + b.movie.rating, 0) / buys.length).toFixed(1) : '—';
  const genres = new Set(buys.flatMap((b) => b.movie.genres));
  const top = [...buys].sort((a, b) => b.price - a.price)[0];
  const st = standings?.teams?.find((t) => t.playerId === playerId);

  return (
    <div>
      <div className="flex items-center gap-4">
        <TeamLogo logo={p.logo} size={64} className="border-gold" />
        <div className="min-w-0">
          <div className="truncate font-display text-3xl tracking-wide">{p.teamName}</div>
          <div className="text-sm text-white/50">
            {p.name} {p.isHost && '· Host'} {st && <>· Rank <b className="text-gold">#{st.rank}</b> · {st.totalScore} pts</>}
          </div>
        </div>
      </div>
      <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-4">
        <Stat label="Initial purse" value={cr(room.config.startingPurse)} />
        <Stat label="Remaining" value={cr(p.purse)} accent="text-gold" />
        <Stat label="Spent" value={cr(spent)} accent="text-scarlet" />
        <Stat label="Movies" value={buys.length} />
        <Stat label="Avg rating" value={`★ ${avg}`} />
        <Stat label="Genre diversity" value={`${genres.size} genres`} sub={[...genres].slice(0, 4).join(', ')} />
        <Stat label="Most expensive" value={top ? cr(top.price) : '—'} sub={top?.movie.title} />
        <Stat label="Score" value={st ? `${st.totalScore}` : '—'} accent="text-gold" sub={st ? `Pop ${st.scores.popularity} · Rat ${st.scores.rating}` : ''} />
      </div>

      <div className="mt-5 flex flex-wrap items-center justify-between gap-2">
        <h4 className="font-display text-xl tracking-wide">Movie Collection</h4>
        <div className="flex gap-1 rounded-xl bg-black/40 p-1">
          {Object.entries(SORTS).map(([k, [l]]) => (
            <button key={k} onClick={() => setSort(k)} className={`rounded-lg px-2.5 py-1 text-xs transition ${sort === k ? 'bg-scarlet text-white' : 'text-white/60 hover:text-white'}`}>
              {l}
            </button>
          ))}
        </div>
      </div>
      {sorted.length === 0 ? (
        <div className="mt-3 rounded-xl border border-dashed border-white/10 py-10 text-center text-sm text-white/40">No movies yet — start bidding!</div>
      ) : (
        <div className="mt-3 grid grid-cols-3 gap-3 sm:grid-cols-4 lg:grid-cols-6">
          {sorted.map((b) => (
            <motion.div layout key={b.lotNo} className="group relative">
              <Poster movie={b.movie} showTitle className="ring-1 ring-white/10 transition group-hover:ring-gold/60" />
              <div className="absolute top-1.5 right-1.5 rounded-md bg-black/80 px-1.5 py-0.5 text-[11px] font-bold text-gold">{cr(b.price)}</div>
              <div className="mt-1 flex justify-between text-[10px] text-white/45">
                <span>★ {b.movie.rating}</span>
                <span className="truncate pl-1">{b.movie.genres[0]}</span>
              </div>
            </motion.div>
          ))}
        </div>
      )}
    </div>
  );
}

// ---------------------------------------------------------------- History
export function HistoryPanel({ room, catalog }) {
  const [open, setOpen] = useState(null);
  const byId = Object.fromEntries(room.players.map((p) => [p.id, p]));
  const rows = [...room.history].reverse();
  const entry = open != null ? room.history.find((h) => h.lotNo === open) : null;
  if (!rows.length) return <div className="py-10 text-center text-sm text-white/40">No movies auctioned yet.</div>;
  return (
    <>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[640px] text-sm">
          <thead>
            <tr className="text-left text-[10px] tracking-[0.2em] text-white/40 uppercase">
              <th className="py-2 pr-2">Lot</th>
              <th className="py-2 pr-2">Movie</th>
              <th className="py-2 pr-2">Base</th>
              <th className="py-2 pr-2">Final</th>
              <th className="py-2 pr-2">Winner</th>
              <th className="py-2 pr-2">Bids</th>
              <th className="py-2">Status</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((h) => {
              const m = catalog.get(h.movieId);
              const w = byId[h.winnerId];
              return (
                <tr key={h.lotNo} onClick={() => setOpen(h.lotNo)} className={`cursor-pointer border-t border-white/5 hover:bg-white/5 ${h.undone ? 'opacity-40 line-through' : ''}`}>
                  <td className="py-2 pr-2 text-white/50">#{h.lotNo}</td>
                  <td className="py-2 pr-2">
                    <div className="flex items-center gap-2">
                      <Poster movie={m} className="w-7 shrink-0" rounded="rounded" />
                      <span className="font-medium">{m?.title}</span>
                      {h.surprise && <span title="Surprise lot">🎁</span>}
                    </div>
                  </td>
                  <td className="py-2 pr-2 text-white/60">{cr(h.basePrice)}</td>
                  <td className="py-2 pr-2 font-bold text-gold">{h.status === 'sold' ? cr(h.price) : '—'}</td>
                  <td className="py-2 pr-2">{w ? <span className="flex items-center gap-1.5"><TeamLogo logo={w.logo} size={20} className="border-0" />{w.teamName}</span> : '—'}</td>
                  <td className="py-2 pr-2 text-white/60">{h.bids.length}</td>
                  <td className="py-2">
                    <span className={`rounded-md px-2 py-0.5 text-[11px] font-bold ${h.undone ? 'bg-white/10' : h.status === 'sold' ? 'bg-scarlet/20 text-scarlet' : 'bg-white/10 text-white/60'}`}>
                      {h.undone ? 'UNDONE' : h.status.toUpperCase()}
                    </span>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <Modal open={!!entry} onClose={() => setOpen(null)} title={entry ? `Lot #${entry.lotNo} · ${catalog.get(entry.movieId)?.title}` : ''}>
        {entry && (
          <div>
            <div className="mb-3 grid grid-cols-3 gap-2">
              <Stat label="Base" value={cr(entry.basePrice)} />
              <Stat label="Final" value={entry.status === 'sold' ? cr(entry.price) : 'Unsold'} accent="text-gold" />
              <Stat label="Bids" value={entry.bids.length} />
            </div>
            {entry.bids.length === 0 ? (
              <div className="py-6 text-center text-sm text-white/40">No bids were placed.</div>
            ) : (
              <ol className="space-y-1.5">
                {entry.bids.map((b, i) => (
                  <li key={i} className="flex items-center gap-2 rounded-lg bg-black/40 px-3 py-2 text-sm">
                    <span className="w-6 text-white/35">{i + 1}.</span>
                    <TeamLogo logo={byId[b.playerId]?.logo} size={22} className="border-0" />
                    <span className="flex-1">{b.teamName}</span>
                    <span className="text-xs text-white/35">{clockTime(b.at)}</span>
                    <span className="w-20 text-right font-bold text-gold">{cr(b.amount)}</span>
                  </li>
                ))}
              </ol>
            )}
          </div>
        )}
      </Modal>
    </>
  );
}

// ---------------------------------------------------------------- Unsold
export function UnsoldPanel({ room, catalog, isHost, hostAction }) {
  const toast = useToast();
  const ask = useConfirm();
  const [sel, setSel] = useState([]);
  const run = async (action, payload, msg) => {
    const r = await hostAction(action, payload);
    if (!r.ok) toast(r.error, 'error');
    else {
      toast(msg, 'success');
      setSel([]);
    }
  };
  const list = room.unsold.map((id) => catalog.get(id)).filter(Boolean);
  return (
    <div>
      {room.status === 'unsold-review' && (
        <div className="mb-4 rounded-xl border border-gold/40 bg-gold/10 p-4 text-sm">
          🎬 All movies have been auctioned. {isHost ? 'Re-auction unsold movies, skip them, or end the auction.' : 'Waiting for the host to decide on the unsold movies.'}
        </div>
      )}
      {isHost && list.length > 0 && (
        <div className="mb-4 flex flex-wrap gap-2">
          <button className="btn-gold px-4 py-2 text-sm" disabled={!sel.length} onClick={() => run('reauction', { movieIds: sel }, `${sel.length} movie(s) queued for re-auction`)}>
            🔁 Re-auction selected ({sel.length})
          </button>
          <button className="btn-primary px-4 py-2 text-sm" onClick={() => run('reauction', { movieIds: 'all' }, 'All unsold movies queued')}>
            🔁 Re-auction all
          </button>
          <button className="btn-ghost px-4 py-2 text-sm" onClick={() => run('skip-unsold', { movieIds: sel.length ? sel : 'all' }, 'Unsold movies skipped')}>
            ⏭ Skip {sel.length ? 'selected' : 'all'}
          </button>
          {room.status === 'unsold-review' && (
            <button className="btn-ghost px-4 py-2 text-sm" onClick={async () => (await ask('End the auction without re-auctioning the unsold movies?')) && run('end', {}, 'Auction ended')}>
              🏁 End without re-auction
            </button>
          )}
        </div>
      )}
      {list.length === 0 ? (
        <div className="py-10 text-center text-sm text-white/40">No unsold movies{room.skipped?.length ? ` · ${room.skipped.length} skipped` : ''}.</div>
      ) : (
        <div className="grid grid-cols-3 gap-3 sm:grid-cols-5 lg:grid-cols-7">
          {list.map((m) => {
            const on = sel.includes(m.movieId);
            const base = room.priceOverrides?.[m.movieId] ?? m.basePrice;
            return (
              <button
                key={m.movieId}
                disabled={!isHost}
                onClick={() => setSel(on ? sel.filter((x) => x !== m.movieId) : [...sel, m.movieId])}
                className={`relative rounded-xl text-left transition ${on ? 'ring-2 ring-gold' : ''} disabled:cursor-default`}
              >
                <Poster movie={m} showTitle className="opacity-80" />
                <div className="absolute top-1.5 left-1.5 rounded bg-black/80 px-1.5 text-[10px] text-white/80">{cr(base)}</div>
                {on && <div className="absolute top-1.5 right-1.5 flex h-5 w-5 items-center justify-center rounded-full bg-gold text-xs text-ink">✓</div>}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

// ---------------------------------------------------------------- Statistics
export function StatsPanel({ room, catalog }) {
  const s = room.stats;
  const maxSpent = Math.max(1, ...s.perTeam.map((t) => t.spent));
  const maxBids = Math.max(1, ...s.perTeam.map((t) => t.bids));
  const top = s.highestSale && catalog.get(s.highestSale.movieId);
  const contested = s.mostContested && catalog.get(s.mostContested.movieId);
  const byId = Object.fromEntries(room.players.map((p) => [p.id, p]));
  return (
    <div className="space-y-5">
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        <Stat label="Lots completed" value={`${s.lots}`} sub={`${s.sold} sold · ${s.unsold} unsold`} />
        <Stat label="Total bids" value={s.totalBids} />
        <Stat label="Total spent" value={cr(s.totalSpent)} accent="text-scarlet" />
        <Stat label="Avg sale price" value={cr(s.avgPrice)} accent="text-gold" />
        <Stat label="Highest sale" value={s.highestSale ? cr(s.highestSale.price) : '—'} sub={top ? `${top.title} → ${byId[s.highestSale.winnerId]?.teamName}` : ''} />
        <Stat label="Most contested" value={contested ? `${s.mostContested.bids} bids` : '—'} sub={contested?.title} />
        <Stat label="Movies remaining" value={room.queueCount + (room.lot?.phase === 'bidding' ? 1 : 0)} />
        <Stat label="Unsold pool" value={room.unsold.length} />
      </div>
      <div className="grid gap-4 md:grid-cols-2">
        {[
          ['Spending by team', 'spent', maxSpent, (v) => cr(v), 'from-scarlet to-[#ff5a5f]'],
          ['Bids by team', 'bids', maxBids, (v) => v, 'from-gold-dim to-gold'],
        ].map(([title, key, max, fmt, grad]) => (
          <div key={key} className="rounded-xl bg-black/40 p-4">
            <div className="mb-3 text-xs font-semibold tracking-[0.2em] text-white/50 uppercase">{title}</div>
            <div className="space-y-2.5">
              {s.perTeam.map((t) => (
                <div key={t.playerId}>
                  <div className="mb-1 flex justify-between text-xs">
                    <span className="truncate">{t.teamName}</span>
                    <span className="text-white/60">{fmt(t[key])}</span>
                  </div>
                  <div className="h-2 overflow-hidden rounded-full bg-white/5">
                    <div className={`h-full rounded-full bg-gradient-to-r ${grad} transition-all duration-700`} style={{ width: `${(t[key] / max) * 100}%` }} />
                  </div>
                </div>
              ))}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- Activity (host)
const ICON = { bid: '💸', sold: '🔨', unsold: '🚫', join: '👋', presence: '📶', host: '🎛️', lot: '🎬', system: '⚙️', room: '🏟️' };
export function ActivityPanel({ room }) {
  const items = [...room.activity].reverse();
  return (
    <div className="max-h-[420px] space-y-1 overflow-y-auto pr-1 font-mono text-xs">
      {items.map((a, i) => (
        <div key={i} className="flex gap-2 rounded-md px-2 py-1 odd:bg-white/[0.03]">
          <span className="text-white/30">{clockTime(a.at)}</span>
          <span>{ICON[a.type] || '•'}</span>
          <span className="text-white/75">{a.text}</span>
        </div>
      ))}
    </div>
  );
}
