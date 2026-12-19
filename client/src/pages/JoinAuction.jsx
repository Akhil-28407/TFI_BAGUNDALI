import { useEffect, useState } from 'react';
import { useNavigate, useParams, Link } from 'react-router-dom';
import { motion } from 'framer-motion';
import Navbar from '../components/Navbar';
import TeamIdentity from '../components/TeamIdentity';
import { TeamLogo, useToast } from '../components/ui';
import { api } from '../lib/api';
import { getSession, getLastSession, restoreLastSession, saveSession, clearSession } from '../lib/session';
import { cr } from '../lib/format';

export default function JoinAuction() {
  const { code: urlCode } = useParams();
  const navigate = useNavigate();
  const toast = useToast();
  const [code, setCode] = useState(urlCode || '');
  const [room, setRoom] = useState(null);
  const [error, setError] = useState('');
  const [name, setName] = useState('');
  const [teamName, setTeamName] = useState('');
  const [logo, setLogo] = useState('🔥');
  const [busy, setBusy] = useState(false);
  const [last, setLast] = useState(null);

  useEffect(() => {
    if (urlCode) lookup(urlCode);
  }, [urlCode]);

  async function lookup(c) {
    setError('');
    setRoom(null);
    if (getSession(c)) return navigate(`/room/${c}`, { replace: true });
    try {
      const r = await api(`/rooms/${c}`);
      setRoom(r);
      const prev = getLastSession(c);
      if (prev) {
        // Validate the remembered identity before offering it.
        api(`/rooms/${c}/session`, { token: prev.token })
          .then((s) => setLast({ ...prev, ...s }))
          .catch(() => clearSession(c));
      }
    } catch (e) {
      setError(e.message);
    }
  }

  async function join(e) {
    e.preventDefault();
    setBusy(true);
    try {
      const r = await api(`/rooms/${room.code}/join`, { method: 'POST', body: { playerName: name, teamName, logo } });
      saveSession(r.code, { token: r.token, playerId: r.playerId });
      navigate(`/room/${r.code}`);
    } catch (err) {
      toast(err.message, 'error');
      setBusy(false);
      if (/started|full/.test(err.message)) lookup(room.code);
    }
  }

  return (
    <div>
      <Navbar />
      <div className="relative">
        <div className="absolute inset-x-0 top-0 h-80 spotlight" />
        <div className="relative mx-auto max-w-2xl px-4 py-10 sm:px-6">
          <div className="text-xs font-semibold tracking-[0.4em] text-scarlet uppercase">Player</div>
          <h1 className="font-display text-5xl tracking-wide sm:text-6xl">Join Auction</h1>

          {!room && (
            <form
              className="glass mt-8 rounded-2xl p-6"
              onSubmit={(e) => {
                e.preventDefault();
                if (/^\d{6}$/.test(code)) navigate(`/join/${code}`);
              }}
            >
              <label className="label" htmlFor="code">6-digit room code</label>
              <input
                id="code"
                value={code}
                onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                inputMode="numeric"
                autoFocus
                placeholder="• • • • • •"
                className="input text-center font-display text-5xl tracking-[0.5em] text-gold"
              />
              {error && <div className="mt-3 rounded-lg bg-scarlet/15 px-3 py-2 text-sm text-red-300">{error}</div>}
              <button disabled={code.length !== 6} className="btn-gold mt-4 w-full py-4 text-lg">
                Find Room →
              </button>
              <p className="mt-4 text-center text-xs text-white/40">Got an invite link or QR code? Just open it — it brings you straight here.</p>
            </form>
          )}

          {room && (
            <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} className="mt-8 space-y-5">
              <div className="glass rounded-2xl p-5">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="text-xs tracking-widest text-white/40 uppercase">Room {room.code}</div>
                    <div className="truncate font-display text-3xl tracking-wide">{room.name}</div>
                    <div className="text-sm text-white/55">Hosted by {room.hostName || '—'}</div>
                  </div>
                  <span className={`chip shrink-0 ${room.status === 'lobby' ? 'border-green-500/40 text-green-300' : 'border-scarlet/40 text-scarlet'}`}>
                    {room.status === 'lobby' ? 'In lobby' : room.status === 'ended' ? 'Ended' : 'Live'}
                  </span>
                </div>
                {room.teams && (
                  <div className="mt-4 grid grid-cols-3 gap-2 text-center text-sm">
                    <div className="rounded-lg bg-black/40 p-2"><div className="text-white/40 text-xs">Teams</div>{room.playerCount}/{room.maxPlayers}</div>
                    <div className="rounded-lg bg-black/40 p-2"><div className="text-white/40 text-xs">Purse</div>{cr(room.startingPurse)}</div>
                    <div className="rounded-lg bg-black/40 p-2"><div className="text-white/40 text-xs">Movies</div>{room.movieCount}</div>
                  </div>
                )}
                {room.teams?.length > 0 && (
                  <div className="mt-3 flex flex-wrap gap-2">
                    {room.teams.map((t) => (
                      <span key={t.teamName} className="chip"><TeamLogo logo={t.logo} size={18} className="border-0" /> {t.teamName}</span>
                    ))}
                  </div>
                )}
              </div>

              {last && (
                <div className="glass gold-glow flex items-center justify-between gap-3 rounded-2xl p-4">
                  <div className="text-sm">
                    You were in this auction as <b className="text-gold">{last.teamName}</b>.
                  </div>
                  <button
                    className="btn-gold shrink-0 px-4 py-2 text-sm"
                    onClick={() => {
                      restoreLastSession(room.code);
                      navigate(`/room/${room.code}`);
                    }}
                  >
                    Continue →
                  </button>
                </div>
              )}

              {room.joinable ? (
                <form onSubmit={join} className="glass rounded-2xl p-5 sm:p-6">
                  <TeamIdentity name={name} onName={setName} teamName={teamName} onTeamName={setTeamName} logo={logo} onLogo={setLogo} />
                  <button disabled={busy || !name.trim() || !teamName.trim()} className="btn-primary mt-6 w-full py-4 text-lg">
                    {busy ? 'Joining…' : '🎟️ Join the Lobby'}
                  </button>
                </form>
              ) : (
                <div className="glass rounded-2xl p-6 text-center text-white/65">
                  {room.status === 'ended' ? (
                    <>This auction is over. <Link className="text-gold underline" to={`/results/${room.code}`}>See the results</Link></>
                  ) : room.status === 'lobby' ? (
                    'This room is full.'
                  ) : (
                    'This auction has already started — new teams can no longer join. Registered players can rejoin from their device.'
                  )}
                </div>
              )}
              <button onClick={() => { setRoom(null); navigate('/join'); }} className="text-sm text-white/50 hover:text-white">
                ← Different room
              </button>
            </motion.div>
          )}
        </div>
      </div>
    </div>
  );
}
