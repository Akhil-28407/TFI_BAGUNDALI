import { useEffect, useMemo, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { api } from '../lib/api';
import { cr } from '../lib/format';
import { Modal, Poster, TeamLogo, useToast, useConfirm } from './ui';
import SettingsForm from './SettingsForm';

function InvitePanel({ code, token }) {
  const toast = useToast();
  const [invite, setInvite] = useState(() => {
    try {
      return JSON.parse(sessionStorage.getItem(`tal:invite:${code}`) || 'null');
    } catch {
      return null;
    }
  });
  useEffect(() => {
    api(`/rooms/${code}/invite`, { token })
      .then((r) => {
        // Prefer the link for the origin this page is served from.
        const url = `${window.location.origin}/join/${code}`;
        setInvite({ ...r, inviteUrl: r.inviteUrl.includes(window.location.host) ? r.inviteUrl : url });
      })
      .catch(() => {});
  }, [code, token]);
  const url = invite?.inviteUrl || `${window.location.origin}/join/${code}`;
  const copy = async (text, what) => {
    try {
      await navigator.clipboard.writeText(text);
      toast(`${what} copied!`, 'success');
    } catch {
      toast(text);
    }
  };
  const share = () =>
    navigator.share
      ? navigator.share({ title: 'Tollywood Auction League', text: `Join my Telugu movie auction! Room code ${code}`, url }).catch(() => {})
      : copy(url, 'Invite link');

  return (
    <div className="glass relative overflow-hidden rounded-2xl p-5">
      <div className="absolute -top-20 -right-20 h-56 w-56 rounded-full bg-scarlet/20 blur-3xl" />
      <div className="relative flex flex-col items-center gap-5 sm:flex-row sm:items-start">
        <div className="shrink-0 rounded-2xl bg-gold p-2 shadow-[0_0_40px_-10px_rgba(255,215,0,0.7)]">
          {invite?.qr ? <img src={invite.qr} alt="QR code to join" className="h-40 w-40 rounded-lg" /> : <div className="h-40 w-40 animate-pulse rounded-lg bg-black/20" />}
        </div>
        <div className="w-full min-w-0 flex-1 text-center sm:text-left">
          <div className="text-xs tracking-[0.3em] text-white/45 uppercase">Room code</div>
          <button onClick={() => copy(code, 'Room code')} className="font-display text-6xl tracking-[0.25em] text-gold transition hover:scale-[1.02]" title="Copy code">
            {code}
          </button>
          <div className="mt-2 flex items-center gap-2 rounded-xl border border-white/10 bg-black/50 p-1.5 pl-3">
            <span className="min-w-0 flex-1 truncate text-left text-xs text-white/60">{url}</span>
            <button onClick={() => copy(url, 'Invite link')} className="btn-ghost px-3 py-1.5 text-xs">Copy</button>
          </div>
          <div className="mt-3 flex gap-2">
            <button onClick={share} className="btn-gold flex-1 py-2.5 text-sm">📤 Share invite</button>
            <a href={`https://wa.me/?text=${encodeURIComponent(`Join my Tollywood Auction League room ${code}: ${url}`)}`} target="_blank" rel="noreferrer" className="btn-ghost flex-1 py-2.5 text-sm">
              WhatsApp
            </a>
          </div>
        </div>
      </div>
    </div>
  );
}

function PriceEditor({ open, onClose, code, token, room, hostAction }) {
  const toast = useToast();
  const [movies, setMovies] = useState(null);
  const [draft, setDraft] = useState({});
  const [q, setQ] = useState('');
  useEffect(() => {
    if (!open) return;
    api(`/rooms/${code}/pool`, { token }).then((r) => setMovies(r.movies)).catch((e) => toast(e.message, 'error'));
    setDraft({});
  }, [open, code, token, room.poolSig]);
  const shown = useMemo(() => (movies || []).filter((m) => m.title.toLowerCase().includes(q.toLowerCase())), [movies, q]);
  const save = async () => {
    const r = await hostAction('settings', { priceOverrides: draft });
    if (!r.ok) return toast(r.error, 'error');
    toast('Base prices updated', 'success');
    onClose();
  };
  return (
    <Modal open={open} onClose={onClose} title="Edit base prices" wide>
      <div className="mb-3 flex gap-2">
        <input className="input" placeholder="Search movies in this auction…" value={q} onChange={(e) => setQ(e.target.value)} />
        <button
          className="btn-ghost shrink-0 text-sm"
          onClick={async () => {
            const r = await hostAction('settings', { config: { reshuffle: true } });
            if (!r.ok) toast(r.error, 'error');
            else toast('Movie pool reshuffled', 'success');
          }}
        >
          🎲 Reshuffle
        </button>
      </div>
      {!movies ? (
        <div className="py-10 text-center text-white/50">Loading pool…</div>
      ) : (
        <div className="grid max-h-[55vh] gap-2 overflow-y-auto pr-1 sm:grid-cols-2">
          {shown.map((m) => {
            const v = draft[m.movieId] ?? m.basePrice;
            return (
              <div key={m.movieId} className="flex items-center gap-3 rounded-xl border border-white/5 bg-black/40 p-2">
                <Poster movie={m} className="w-10 shrink-0" rounded="rounded-md" />
                <div className="min-w-0 flex-1">
                  <div className="truncate text-sm font-semibold">{m.title}</div>
                  <div className="text-[11px] text-white/45">{m.year} · {m.tier}</div>
                </div>
                <input
                  type="number"
                  min={1}
                  max={room.config.startingPurse}
                  value={v}
                  onChange={(e) => setDraft({ ...draft, [m.movieId]: Number(e.target.value) })}
                  className="input w-20 px-2 py-1.5 text-center"
                />
                <span className="text-xs text-white/40">Cr</span>
              </div>
            );
          })}
        </div>
      )}
      <div className="mt-4 flex justify-end gap-2">
        <button className="btn-ghost" onClick={onClose}>Cancel</button>
        <button className="btn-primary" disabled={!Object.keys(draft).length} onClick={save}>Save {Object.keys(draft).length || ''} changes</button>
      </div>
    </Modal>
  );
}

export default function Lobby({ room, me, isHost, hostAction, code, token, catalog, connected }) {
  const toast = useToast();
  const ask = useConfirm();
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [pricesOpen, setPricesOpen] = useState(false);
  const [draft, setDraft] = useState(room.config);
  const [starting, setStarting] = useState(false);
  const online = room.players.filter((p) => p.online).length;
  const canStart = room.players.length >= 2;

  const c = room.config;
  const modeText = c.mode.type === 'all' ? 'All movies' : c.mode.type === 'classic' ? `Classics before ${c.mode.classicBefore}` : `${c.mode.type[0].toUpperCase() + c.mode.type.slice(1)}: ${c.mode.values.join(', ')}`;

  return (
    <div className="mx-auto max-w-6xl px-4 py-6 sm:px-6">
      <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
        <div>
          <div className="text-xs font-semibold tracking-[0.4em] text-scarlet uppercase">Auction Lobby</div>
          <h1 className="font-display text-4xl tracking-wide sm:text-5xl">{room.name}</h1>
        </div>
        <div className="chip border-green-500/30 text-green-300">
          <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-green-400" /> {online} of {room.players.length} online
        </div>
      </div>

      <div className="grid gap-5 lg:grid-cols-[1fr_380px]">
        <div className="space-y-5">
          <InvitePanel code={code} token={token} />

          <div className="glass rounded-2xl p-5">
            <div className="mb-4 flex items-center justify-between">
              <h2 className="font-display text-2xl tracking-wide">
                Registered Teams <span className="text-white/40">{room.players.length}/{c.maxPlayers}</span>
              </h2>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <AnimatePresence>
                {room.players.map((p, i) => (
                  <motion.div
                    layout
                    key={p.id}
                    initial={{ opacity: 0, scale: 0.9 }}
                    animate={{ opacity: 1, scale: 1 }}
                    exit={{ opacity: 0, scale: 0.9 }}
                    transition={{ delay: i * 0.03 }}
                    className={`relative flex items-center gap-3 rounded-xl border p-3 ${p.id === me?.id ? 'border-gold/40 bg-gold/5' : 'border-white/5 bg-black/40'}`}
                  >
                    <div className="relative">
                      <TeamLogo logo={p.logo} size={48} />
                      <span className={`absolute -right-0.5 -bottom-0.5 h-3.5 w-3.5 rounded-full border-2 border-coal ${p.online ? 'bg-green-400' : 'bg-white/25'}`} title={p.online ? 'Online' : 'Offline'} />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="truncate font-semibold">{p.teamName}</div>
                      <div className="truncate text-xs text-white/50">
                        {p.name} {p.isHost && <span className="ml-1 rounded bg-gold px-1.5 py-px text-[10px] font-bold text-ink">HOST</span>} {p.id === me?.id && <span className="text-gold">· you</span>}
                      </div>
                      <div className="text-[11px] text-white/35">{p.online ? 'Online' : 'Offline'} · {cr(p.purse)}</div>
                    </div>
                    {isHost && !p.isHost && (
                      <button
                        onClick={async () => {
                          if (!(await ask(`Remove ${p.teamName} from the lobby?`, { confirmLabel: 'Remove' }))) return;
                          const r = await hostAction('remove-player', { playerId: p.id });
                          if (!r.ok) toast(r.error, 'error');
                        }}
                        className="rounded-lg p-1.5 text-xs text-white/40 hover:bg-scarlet/20 hover:text-scarlet"
                        title="Remove team"
                      >
                        ✕
                      </button>
                    )}
                  </motion.div>
                ))}
              </AnimatePresence>
              {Array.from({ length: Math.max(0, Math.min(2, c.maxPlayers - room.players.length)) }).map((_, i) => (
                <div key={`empty-${i}`} className="flex items-center gap-3 rounded-xl border border-dashed border-white/10 p-3 text-sm text-white/30">
                  <div className="h-12 w-12 rounded-full border border-dashed border-white/15" /> Waiting for a team…
                </div>
              ))}
            </div>
          </div>
        </div>

        <div className="space-y-5">
          <div className="glass rounded-2xl p-5">
            <h2 className="mb-3 font-display text-2xl tracking-wide">Auction Settings</h2>
            <dl className="grid grid-cols-2 gap-2 text-sm">
              {[
                ['Starting purse', cr(c.startingPurse)],
                ['Min increment', cr(c.minIncrement)],
                ['Bid timer', `${c.timerSeconds}s`],
                ['Movies', room.poolCount],
                ['Order', c.order === 'random' ? 'Random' : 'Sequential'],
                ['Max per team', c.maxMoviesPerTeam || 'Unlimited'],
              ].map(([k, v]) => (
                <div key={k} className="rounded-lg bg-black/40 px-3 py-2">
                  <dt className="text-[10px] tracking-widest text-white/40 uppercase">{k}</dt>
                  <dd className="font-semibold">{v}</dd>
                </div>
              ))}
            </dl>
            <div className="mt-2 rounded-lg bg-black/40 px-3 py-2 text-sm">
              <div className="text-[10px] tracking-widest text-white/40 uppercase">Mode</div>
              <div className="font-semibold">{modeText}{c.surpriseMovies && ' · 🎁 Surprises on'}</div>
            </div>
            <div className="mt-2 rounded-lg bg-black/40 px-3 py-2 text-xs text-white/60">
              Scoring — Popularity {c.scoring.weights.popularity} · Rating {c.scoring.weights.rating} · Diversity {c.scoring.weights.diversity} · Efficiency {c.scoring.weights.efficiency}
            </div>
            {isHost && (
              <div className="mt-4 grid grid-cols-2 gap-2">
                <button className="btn-ghost py-2.5 text-sm" onClick={() => { setDraft(room.config); setSettingsOpen(true); }}>⚙️ Edit rules</button>
                <button className="btn-ghost py-2.5 text-sm" onClick={() => setPricesOpen(true)}>💰 Base prices</button>
              </div>
            )}
          </div>

          {isHost ? (
            <div className="glass rounded-2xl p-5">
              <button
                disabled={!canStart || starting || !connected}
                onClick={async () => {
                  setStarting(true);
                  const r = await hostAction('start');
                  if (!r.ok) {
                    toast(r.error, 'error');
                    setStarting(false);
                  }
                }}
                className="btn-primary shine relative w-full overflow-hidden py-5 font-display text-2xl tracking-widest"
              >
                {starting ? 'Starting…' : '🔨 Start Auction'}
              </button>
              <p className="mt-2 text-center text-xs text-white/45">{canStart ? 'Everyone ready? Bring down the hammer.' : 'At least 2 teams must join before you can start.'}</p>
            </div>
          ) : (
            <div className="glass rounded-2xl p-6 text-center">
              <div className="mx-auto mb-3 h-10 w-10 animate-spin rounded-full border-2 border-white/10 border-t-gold" />
              <div className="font-display text-2xl tracking-wide">Waiting for the host</div>
              <div className="text-sm text-white/50">The auction begins when the host starts it.</div>
            </div>
          )}
        </div>
      </div>

      <Modal open={settingsOpen} onClose={() => setSettingsOpen(false)} title="Edit auction rules" wide>
        <SettingsForm value={draft} onChange={setDraft} catalog={catalog} minPlayers={Math.max(2, room.players.length)} />
        <div className="mt-6 flex justify-end gap-2">
          <button className="btn-ghost" onClick={() => setSettingsOpen(false)}>Cancel</button>
          <button
            className="btn-primary"
            onClick={async () => {
              const r = await hostAction('settings', { config: draft });
              if (!r.ok) return toast(r.error, 'error');
              toast('Rules updated for everyone', 'success');
              setSettingsOpen(false);
            }}
          >
            Save rules
          </button>
        </div>
      </Modal>
      {isHost && <PriceEditor open={pricesOpen} onClose={() => setPricesOpen(false)} code={code} token={token} room={room} hostAction={hostAction} />}
    </div>
  );
}
