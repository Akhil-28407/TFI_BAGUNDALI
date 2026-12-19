import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { motion } from 'framer-motion';
import Navbar from '../components/Navbar';
import TeamIdentity from '../components/TeamIdentity';
import SettingsForm, { DEFAULT_CONFIG } from '../components/SettingsForm';
import { useCatalog } from '../lib/catalog';
import { api } from '../lib/api';
import { saveSession } from '../lib/session';
import { useToast } from '../components/ui';

export default function CreateAuction() {
  const navigate = useNavigate();
  const toast = useToast();
  const catalog = useCatalog();
  const [hostName, setHostName] = useState('');
  const [teamName, setTeamName] = useState('');
  const [logo, setLogo] = useState('👑');
  const [auctionName, setAuctionName] = useState('');
  const [config, setConfig] = useState(DEFAULT_CONFIG);
  const [busy, setBusy] = useState(false);

  async function submit(e) {
    e.preventDefault();
    if (!hostName.trim() || !teamName.trim()) return toast('Enter your name and team name', 'error');
    if (config.mode.type !== 'all' && config.mode.type !== 'classic' && !config.mode.values.length)
      return toast('Pick at least one option for the selected game mode', 'error');
    setBusy(true);
    try {
      const r = await api('/rooms', { method: 'POST', body: { hostName, teamName, logo, auctionName, config } });
      saveSession(r.code, { token: r.token, playerId: r.playerId });
      sessionStorage.setItem(`tal:invite:${r.code}`, JSON.stringify({ inviteUrl: r.inviteUrl, qr: r.qr }));
      navigate(`/room/${r.code}`);
    } catch (err) {
      toast(err.message, 'error');
      setBusy(false);
    }
  }

  return (
    <div>
      <Navbar />
      <div className="relative">
        <div className="absolute inset-x-0 top-0 h-80 spotlight" />
        <form onSubmit={submit} className="relative mx-auto max-w-4xl px-4 py-10 sm:px-6">
          <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }}>
            <div className="text-xs font-semibold tracking-[0.4em] text-scarlet uppercase">Host</div>
            <h1 className="font-display text-5xl tracking-wide sm:text-6xl">Create Auction Room</h1>
            <p className="mt-1 text-white/55">Set the stage. You'll get a room code, invite link and QR code to share.</p>
          </motion.div>

          <div className="glass mt-8 space-y-6 rounded-2xl p-5 sm:p-7">
            <div>
              <label className="label" htmlFor="aname">Auction name</label>
              <input id="aname" className="input font-display text-2xl tracking-wide" value={auctionName} onChange={(e) => setAuctionName(e.target.value)} maxLength={60} placeholder="Sankranthi Mega Auction 2026" />
            </div>
            <TeamIdentity name={hostName} onName={setHostName} nameLabel="Host name" teamName={teamName} onTeamName={setTeamName} logo={logo} onLogo={setLogo} />
          </div>

          <div className="glass mt-6 rounded-2xl p-5 sm:p-7">
            <SettingsForm value={config} onChange={setConfig} catalog={catalog} />
          </div>

          <div className="sticky bottom-0 mt-6 -mx-4 bg-gradient-to-t from-ink via-ink to-transparent px-4 pt-6 pb-5 sm:static sm:mx-0 sm:bg-none sm:p-0">
            <button disabled={busy} className="btn-primary w-full py-4 text-lg">
              {busy ? 'Creating room…' : '🎬 Create Room & Open Lobby'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
