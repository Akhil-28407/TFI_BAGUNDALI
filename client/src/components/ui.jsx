import { useEffect, useState, createContext, useContext, useCallback } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Link } from 'react-router-dom';
import { sound } from '../lib/sound';

// ---------------------------------------------------------------- Poster
const PALETTES = [
  ['#3b0a0d', '#e50914'],
  ['#2b1d00', '#ffd700'],
  ['#0d1b2a', '#3a86ff'],
  ['#1b0d2a', '#9d4edd'],
  ['#0b2216', '#2ec4b6'],
  ['#2a1305', '#fb8500'],
];
const hash = (s) => [...s].reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 7);

export function Poster({ movie, className = '', rounded = 'rounded-xl', showTitle = false, hidden = false }) {
  const [failed, setFailed] = useState(false);
  useEffect(() => setFailed(false), [movie?.posterUrl]);
  if (hidden || !movie) {
    return (
      <div className={`relative flex aspect-[2/3] items-center justify-center overflow-hidden bg-gradient-to-br from-[#1a0003] via-black to-[#2b2100] ${rounded} ${className}`}>
        <div className="absolute inset-0 spotlight opacity-80" />
        <div className="relative text-center">
          <div className="font-display text-5xl text-gold drop-shadow-[0_0_25px_rgba(255,215,0,0.6)] sm:text-7xl">?</div>
          <div className="font-display text-sm tracking-widest text-white/80 sm:text-xl">Surprise Movie</div>
        </div>
      </div>
    );
  }
  const [dark, accent] = PALETTES[hash(movie.title) % PALETTES.length];
  const showImg = movie.posterUrl && !failed;
  return (
    <div className={`relative aspect-[2/3] overflow-hidden bg-coal-2 ${rounded} ${className}`}>
      {showImg ? (
        <img
          src={movie.posterUrl}
          alt={`${movie.title} poster`}
          loading="lazy"
          referrerPolicy="no-referrer"
          onError={() => setFailed(true)}
          className="h-full w-full object-cover"
        />
      ) : (
        // Generated fallback poster
        <div className="flex h-full w-full flex-col justify-between p-[8%]" style={{ background: `linear-gradient(160deg, ${accent}55 0%, ${dark} 45%, #050505 100%)` }}>
          <div className="text-[10px] font-semibold tracking-[0.3em] text-white/60 uppercase">Telugu · {movie.year}</div>
          <div>
            <div className="font-display text-[clamp(0.9rem,2.6vw,2.2rem)] leading-[0.95] text-white" style={{ textShadow: `0 0 22px ${accent}` }}>
              {movie.title}
            </div>
            <div className="mt-1.5 line-clamp-2 text-[10px] text-white/60">{movie.leadActors?.slice(0, 2).join(' · ')}</div>
          </div>
        </div>
      )}
      {showTitle && (
        <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black via-black/70 to-transparent p-2 pt-8">
          <div className="line-clamp-2 text-xs font-semibold leading-tight">{movie.title}</div>
          <div className="text-[10px] text-white/50">{movie.year}</div>
        </div>
      )}
    </div>
  );
}

// ---------------------------------------------------------------- Team logo
export function TeamLogo({ logo, size = 40, className = '' }) {
  const isImg = logo?.startsWith?.('data:image');
  return (
    <div
      className={`flex shrink-0 items-center justify-center overflow-hidden rounded-full border border-gold/30 bg-gradient-to-br from-coal-3 to-black ${className}`}
      style={{ width: size, height: size, fontSize: size * 0.52 }}
    >
      {isImg ? <img src={logo} alt="" className="h-full w-full object-cover" /> : <span>{logo || '🎬'}</span>}
    </div>
  );
}

// ---------------------------------------------------------------- Brand
export function Brand({ compact = false }) {
  return (
    <Link to="/" className="group flex items-center gap-2.5">
      <svg viewBox="0 0 64 64" className="h-9 w-9 shrink-0 drop-shadow-[0_0_12px_rgba(229,9,20,0.6)]">
        <rect width="64" height="64" rx="14" fill="#0e0e0e" stroke="#2a2a2a" />
        <path d="M14 46 L32 12 L50 46 Z" fill="none" stroke="#FFD700" strokeWidth="4" strokeLinejoin="round" />
        <circle cx="32" cy="36" r="7" fill="#E50914" />
      </svg>
      <div className="leading-none">
        <div className="font-display text-xl tracking-wider text-white sm:text-2xl">
          Tollywood <span className="text-scarlet">Auction</span> <span className="gold-text">League</span>
        </div>
        {!compact && <div className="hidden text-[10px] tracking-[0.35em] text-white/40 uppercase sm:block">Real-time movie auction</div>}
      </div>
    </Link>
  );
}

export function MuteButton() {
  const [muted, setMuted] = useState(sound.isMuted());
  useEffect(() => sound.subscribe(setMuted), []);
  return (
    <button
      onClick={() => sound.setMuted(!muted)}
      className="rounded-full border border-white/10 bg-white/5 p-2 text-sm hover:bg-white/10"
      title={muted ? 'Unmute sound effects' : 'Mute sound effects'}
      aria-label={muted ? 'Unmute' : 'Mute'}
    >
      {muted ? '🔇' : '🔊'}
    </button>
  );
}

// ---------------------------------------------------------------- Toasts
const ToastCtx = createContext(() => {});
export const useToast = () => useContext(ToastCtx);

export function ToastProvider({ children }) {
  const [toasts, setToasts] = useState([]);
  const push = useCallback((msg, tone = 'info', ms = 3200) => {
    const id = Math.random().toString(36).slice(2);
    setToasts((t) => [...t.slice(-3), { id, msg, tone }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), ms);
  }, []);
  const tones = {
    info: 'border-white/15',
    success: 'border-gold/60',
    error: 'border-scarlet/70',
    bid: 'border-scarlet/60',
  };
  return (
    <ToastCtx.Provider value={push}>
      {children}
      <div className="pointer-events-none fixed inset-x-0 top-3 z-[80] flex flex-col items-center gap-2 px-3">
        <AnimatePresence>
          {toasts.map((t) => (
            <motion.div
              key={t.id}
              initial={{ opacity: 0, y: -20, scale: 0.95 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: -10, scale: 0.95 }}
              className={`glass pointer-events-auto max-w-md rounded-xl border px-4 py-2.5 text-sm shadow-2xl ${tones[t.tone]}`}
            >
              {t.msg}
            </motion.div>
          ))}
        </AnimatePresence>
      </div>
    </ToastCtx.Provider>
  );
}

// ---------------------------------------------------------------- Confirm dialog
const ConfirmCtx = createContext(async () => true);
export const useConfirm = () => useContext(ConfirmCtx);

export function ConfirmProvider({ children }) {
  const [req, setReq] = useState(null);
  const ask = useCallback((message, { confirmLabel = 'Confirm', danger = true } = {}) => new Promise((resolve) => setReq({ message, confirmLabel, danger, resolve })), []);
  const close = (v) => {
    req?.resolve(v);
    setReq(null);
  };
  return (
    <ConfirmCtx.Provider value={ask}>
      {children}
      <Modal open={!!req} onClose={() => close(false)} title="Are you sure?">
        <p className="text-white/75">{req?.message}</p>
        <div className="mt-6 flex justify-end gap-2">
          <button className="btn-ghost" onClick={() => close(false)}>Cancel</button>
          <button className={req?.danger ? 'btn-primary' : 'btn-gold'} onClick={() => close(true)} autoFocus>{req?.confirmLabel}</button>
        </div>
      </Modal>
    </ConfirmCtx.Provider>
  );
}

// ---------------------------------------------------------------- Modal
export function Modal({ open, onClose, title, children, wide = false }) {
  return (
    <AnimatePresence>
      {open && (
        <motion.div className="fixed inset-0 z-[70] flex items-end justify-center bg-black/75 p-0 backdrop-blur-sm sm:items-center sm:p-6" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={onClose}>
          <motion.div
            initial={{ y: 40, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            exit={{ y: 40, opacity: 0 }}
            transition={{ type: 'spring', damping: 26, stiffness: 300 }}
            className={`glass max-h-[90vh] w-full overflow-y-auto rounded-t-2xl p-5 sm:rounded-2xl ${wide ? 'sm:max-w-4xl' : 'sm:max-w-lg'}`}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mb-4 flex items-center justify-between">
              <h3 className="font-display text-2xl tracking-wide">{title}</h3>
              <button onClick={onClose} className="rounded-full p-2 text-white/60 hover:bg-white/10 hover:text-white" aria-label="Close">
                ✕
              </button>
            </div>
            {children}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

export function Stat({ label, value, accent = 'text-white', sub }) {
  return (
    <div className="rounded-xl border border-white/5 bg-black/40 px-3 py-2.5">
      <div className="text-[10px] font-semibold tracking-[0.18em] text-white/45 uppercase">{label}</div>
      <div className={`mt-0.5 truncate text-lg font-bold ${accent}`}>{value}</div>
      {sub && <div className="truncate text-[11px] text-white/40">{sub}</div>}
    </div>
  );
}

export function Spinner({ label = 'Loading…' }) {
  return (
    <div className="flex flex-col items-center justify-center gap-3 py-20 text-white/60">
      <div className="h-10 w-10 animate-spin rounded-full border-2 border-white/10 border-t-scarlet" />
      <div className="text-sm">{label}</div>
    </div>
  );
}
