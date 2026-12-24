import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { motion } from 'framer-motion';
import { useAuction, useServerClock } from '../hooks/useAuction';
import { getSession, clearSession } from '../lib/session';
import { useCatalog } from '../lib/catalog';
import { sound } from '../lib/sound';
import { cr } from '../lib/format';
import { Brand, MuteButton, Spinner, TeamLogo, useToast, Modal } from '../components/ui';
import MusicPlayer, { useMusic, MusicButton } from '../components/MusicPlayer';
import Footer from '../components/Footer';
import Lobby from '../components/Lobby';
import { Stage, ResultOverlay } from '../components/Stage';
import HostControls from '../components/HostControls';
import EndScreen from '../components/EndScreen';
import { TeamsPanel, BidFeed, TeamDashboard, HistoryPanel, UnsoldPanel, StatsPanel, ActivityPanel, soldTo } from '../components/Panels';

export default function Room() {
  const { code } = useParams();
  const navigate = useNavigate();
  const toast = useToast();
  const catalog = useCatalog();
  const session = getSession(code);
  const [overlay, setOverlay] = useState(null);
  const overlayTimer = useRef(null);
  const meRef = useRef(session?.playerId);
  const music = useMusic();

  useEffect(() => {
    if (!session) navigate(`/join/${code}`, { replace: true });
  }, [session, code, navigate]);

  const onEvent = useCallback(
    (event, p) => {
      const mine = p?.playerId === meRef.current;
      switch (event) {
        case 'new-bid':
          if (!mine) {
            sound.bid();
            toast(`🔥 ${p.teamName} bids ${cr(p.amount)}`, 'bid', 2200);
          }
          break;
        case 'bid-rejected':
          break;
        case 'movie-sold':
          sound.sold();
          clearTimeout(overlayTimer.current);
          setOverlay({ type: 'sold', ...p });
          overlayTimer.current = setTimeout(() => setOverlay(null), 3600);
          break;
        case 'movie-unsold':
          sound.unsold();
          clearTimeout(overlayTimer.current);
          setOverlay({ type: 'unsold', ...p });
          overlayTimer.current = setTimeout(() => setOverlay(null), 2200);
          break;
        case 'auction-started':
          sound.start();
          toast('🔨 The auction has begun!', 'success');
          break;
        case 'auction-paused':
          if (p.reason === 'host-disconnected') toast('⏸ Host disconnected — auction paused until they return', 'error', 5000);
          else if (p.reason === 'unsold-review') toast('All movies auctioned — host is reviewing unsold movies', 'info', 4000);
          else toast('⏸ Auction paused by host', 'info');
          break;
        case 'auction-resumed':
          toast('▶ Auction resumed', 'success');
          break;
        case 'player-joined':
          if (!mine) toast(p.reconnected ? `📶 ${p.teamName} is back online` : `👋 ${p.teamName} joined`, 'info', 2200);
          break;
        case 'player-left':
          if (!mine) toast(p.removed ? `${p.teamName} was removed` : `📴 ${p.teamName} went offline`, 'info', 2200);
          break;
        default:
      }
    },
    [toast]
  );

  const { state: room, connected, fatal, offset, placeBid, hostAction } = useAuction(code, session?.token, { onEvent });
  const now = useServerClock(offset, room?.status === 'live');

  useEffect(() => {
    if (!fatal) return;
    clearSession(code);
    toast(fatal === 'kicked' ? 'The host removed your team from the lobby' : 'Your session for this room has expired. Please rejoin.', 'error', 5000);
    navigate(fatal === 'kicked' ? '/' : `/join/${code}`, { replace: true });
  }, [fatal, code, navigate, toast]);

  if (!session) return null;
  if (!room) return <Spinner label="Connecting to the auction…" />;

  const me = room.players.find((p) => p.id === session.playerId);
  const isHost = room.hostId === session.playerId;

  const header = (
    <header className="sticky top-0 z-40 border-b border-white/5 bg-ink/85 backdrop-blur-xl">
      <div className="mx-auto flex max-w-[1500px] items-center justify-between gap-3 px-3 py-2.5 sm:px-5">
        <Brand compact />
        <div className="flex items-center gap-2">
          {me && room.status !== 'lobby' && (
            <div className="hidden items-center gap-2 rounded-full border border-white/10 bg-white/5 py-1 pr-3 pl-1 sm:flex">
              <TeamLogo logo={me.logo} size={26} />
              <span className="text-sm font-semibold">{me.teamName}</span>
              <span className="text-sm font-bold text-gold">{cr(me.purse)}</span>
            </div>
          )}
          <span className={`chip ${connected ? 'border-green-500/30 text-green-300' : 'border-scarlet/50 text-scarlet'}`} title={connected ? 'Connected' : 'Reconnecting'}>
            <span className={`h-1.5 w-1.5 rounded-full ${connected ? 'bg-green-400' : 'animate-ping bg-scarlet'}`} />
            {connected ? 'Live' : 'Reconnecting'}
          </span>
          <span className="chip hidden font-mono sm:inline-flex">#{code}</span>
          <MusicButton music={music} />
          <MuteButton />
        </div>
      </div>
    </header>
  );

  let view;
  if (room.status === 'lobby') {
    view = (
      <div>
        {header}
        <Lobby room={room} me={me} isHost={isHost} hostAction={hostAction} code={code} token={session.token} catalog={catalog} connected={connected} />
        <Footer />
      </div>
    );
  } else if (room.status === 'ended' && room.results) {
    const history = room.history
      .filter((h) => !h.undone)
      .map((h) => ({
        lotNo: h.lotNo,
        title: catalog.get(h.movieId)?.title || h.movieId,
        basePrice: h.basePrice,
        status: h.status,
        price: h.price,
        winnerTeam: room.players.find((p) => p.id === h.winnerId)?.teamName,
        bidCount: h.bids.length,
      }));
    view = (
      <div>
        {header}
        <EndScreen auctionName={room.name} code={code} teams={room.results.teams} weights={room.results.weights} catalog={catalog} history={history} />
        <div className="pb-12 text-center">
          <button onClick={() => navigate('/')} className="btn-ghost">← Back to home</button>
        </div>
        <Footer />
      </div>
    );
  } else {
    view = <AuctionView {...{ room, me, isHost, now, placeBid, hostAction, catalog, header, overlay }} />;
  }

  // The player sits outside the views so a song keeps playing from lobby to results.
  return (
    <>
      {/* on desktop the player floats, so leave room to scroll buttons clear of it */}
      <div className={music.open ? 'lg:pb-[370px]' : ''}>{view}</div>
      {music.open && <MusicPlayer music={music} raised={isHost && !['lobby', 'ended'].includes(room.status)} />}
    </>
  );
}

const TABS = [
  ['mine', 'My Team'],
  ['teams', 'All Teams'],
  ['history', 'History'],
  ['unsold', 'Unsold'],
  ['stats', 'Stats'],
  ['activity', 'Activity', true],
];

function AuctionView({ room, me, isHost, now, placeBid, hostAction, catalog, header, overlay }) {
  const [tab, setTab] = useState(room.status === 'unsold-review' ? 'unsold' : 'mine');
  const [viewTeam, setViewTeam] = useState(null);
  const myMovieCount = me ? soldTo(room, me.id).length : 0;
  const lotsDone = room.history.filter((h) => !h.undone).length;
  const total = lotsDone + room.queueCount + (room.lot?.phase === 'bidding' ? 1 : 0);

  useEffect(() => {
    if (room.status === 'unsold-review') setTab('unsold');
  }, [room.status]);

  return (
    <div className="pb-32 lg:pb-10">
      {header}
      <ResultOverlay overlay={overlay} catalog={catalog} players={room.players} />

      <div className="mx-auto max-w-[1500px] px-3 pt-4 sm:px-5">
        {/* status strip */}
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div className="min-w-0">
            <div className="truncate font-display text-2xl tracking-wide sm:text-3xl">{room.name}</div>
            <div className="text-xs text-white/45">
              Movie {Math.min(lotsDone + 1, total)} of {total} · Round {room.lot?.round || 1}
            </div>
          </div>
          {room.status === 'paused' && (
            <motion.div initial={{ scale: 0.9 }} animate={{ scale: 1 }} className="chip border-gold/50 bg-gold/10 px-3 py-1 text-sm text-gold">
              ⏸ {room.pausedReason === 'host-disconnected' ? 'Paused — waiting for host to reconnect' : 'Paused by host'}
            </motion.div>
          )}
          {room.status === 'live' && <div className="chip border-scarlet/50 bg-scarlet/10 px-3 py-1 text-sm text-scarlet"><span className="h-2 w-2 animate-pulse rounded-full bg-scarlet" /> LIVE AUCTION</div>}
        </div>

        <div className="grid gap-4 lg:grid-cols-[1fr_340px]">
          <div className="min-w-0 space-y-4">
            {room.lot ? (
              <Stage room={room} me={me} now={now} placeBid={placeBid} myMovieCount={myMovieCount} catalog={catalog} />
            ) : (
              <div className="glass flex min-h-[260px] flex-col items-center justify-center rounded-3xl p-8 text-center">
                <div className="text-5xl">{room.status === 'unsold-review' ? '🎞️' : '⏸'}</div>
                <div className="mt-3 font-display text-3xl tracking-wide">
                  {room.status === 'unsold-review' ? 'Main auction complete' : 'Auction paused'}
                </div>
                <div className="mt-1 text-sm text-white/50">
                  {room.status === 'unsold-review'
                    ? isHost ? 'Choose what to do with the unsold movies below.' : 'The host is deciding on the unsold movies.'
                    : isHost ? 'Press Resume to bring up the next movie.' : 'Waiting for the host to resume.'}
                </div>
              </div>
            )}
            {isHost && <div className="hidden lg:block"><HostControls room={room} hostAction={hostAction} /></div>}

            <div className="glass rounded-2xl p-4">
              <div className="-mx-1 mb-4 flex gap-1 overflow-x-auto pb-1">
                {TABS.filter(([, , hostOnly]) => !hostOnly || isHost).map(([k, l]) => (
                  <button key={k} onClick={() => setTab(k)} className={`shrink-0 rounded-lg px-3.5 py-2 text-sm font-semibold transition ${tab === k ? 'bg-scarlet text-white' : 'text-white/55 hover:bg-white/5 hover:text-white'}`}>
                    {l}
                    {k === 'unsold' && room.unsold.length > 0 && <span className="ml-1.5 rounded-full bg-white/15 px-1.5 text-[10px]">{room.unsold.length}</span>}
                  </button>
                ))}
              </div>
              {tab === 'mine' && me && <TeamDashboard room={room} playerId={me.id} catalog={catalog} standings={room.standings} />}
              {tab === 'teams' && (
                <div className="grid gap-3 sm:grid-cols-2">
                  {room.standings.teams.map((t) => (
                    <button key={t.playerId} onClick={() => setViewTeam(t.playerId)} className="flex items-center gap-3 rounded-xl border border-white/5 bg-black/40 p-3 text-left hover:border-gold/40">
                      <div className="w-6 text-center font-display text-2xl text-white/40">{t.rank}</div>
                      <TeamLogo logo={t.logo} size={42} />
                      <div className="min-w-0 flex-1">
                        <div className="truncate font-semibold">{t.teamName}</div>
                        <div className="text-xs text-white/45">{t.movieCount} movies · {cr(t.spent)} spent · ★ {t.avgRating || '—'}</div>
                      </div>
                      <div className="text-right">
                        <div className="font-display text-2xl text-gold">{t.totalScore}</div>
                        <div className="text-[9px] tracking-widest text-white/35 uppercase">live score</div>
                      </div>
                    </button>
                  ))}
                </div>
              )}
              {tab === 'history' && <HistoryPanel room={room} catalog={catalog} />}
              {tab === 'unsold' && <UnsoldPanel room={room} catalog={catalog} isHost={isHost} hostAction={hostAction} />}
              {tab === 'stats' && <StatsPanel room={room} catalog={catalog} />}
              {tab === 'activity' && isHost && <ActivityPanel room={room} />}
            </div>
          </div>

          <aside className="space-y-4">
            <div className="glass rounded-2xl p-4">
              <div className="mb-3 flex items-center justify-between">
                <h3 className="font-display text-xl tracking-wide">Team Purses</h3>
                <span className="text-xs text-white/40">{room.players.filter((p) => p.online).length}/{room.players.length} online</span>
              </div>
              <TeamsPanel room={room} me={me} onSelect={setViewTeam} />
            </div>
            <div className="glass rounded-2xl p-4">
              <h3 className="mb-3 flex items-center gap-2 font-display text-xl tracking-wide">
                <span className="h-2 w-2 animate-pulse rounded-full bg-scarlet" /> Live Bids
              </h3>
              <BidFeed room={room} />
            </div>
          </aside>
        </div>
      </div>

      {isHost && (
        <div className="fixed inset-x-0 bottom-0 z-30 p-2 pb-[max(0.5rem,env(safe-area-inset-bottom))] lg:hidden">
          <HostControls room={room} hostAction={hostAction} />
        </div>
      )}

      <Modal open={!!viewTeam} onClose={() => setViewTeam(null)} title="Team Dashboard" wide>
        {viewTeam && <TeamDashboard room={room} playerId={viewTeam} catalog={catalog} standings={room.standings} />}
      </Modal>
    </div>
  );
}
