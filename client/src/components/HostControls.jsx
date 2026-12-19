import { useState } from 'react';
import { useToast, useConfirm } from './ui';

export default function HostControls({ room, hostAction }) {
  const toast = useToast();
  const ask = useConfirm();
  const [busy, setBusy] = useState(null);
  const run = async (action, confirmText) => {
    if (confirmText && !(await ask(confirmText))) return;
    setBusy(action);
    const r = await hostAction(action);
    setBusy(null);
    if (!r.ok) toast(r.error, 'error');
  };
  const live = room.status === 'live';
  const paused = room.status === 'paused';
  const bidding = room.lot?.phase === 'bidding';
  const hasHistory = room.history.some((h) => !h.undone);

  const btn = (action, label, { disabled, tone = 'ghost', confirmText, title } = {}) => (
    <button
      key={action}
      title={title}
      disabled={disabled || busy === action}
      onClick={() => run(action, confirmText)}
      className={`${tone === 'primary' ? 'btn-primary' : tone === 'gold' ? 'btn-gold' : 'btn-ghost'} min-w-0 flex-1 px-2 py-2.5 text-xs whitespace-nowrap sm:px-4 sm:text-sm`}
    >
      {label}
    </button>
  );

  return (
    <div className="glass rounded-2xl p-2.5">
      <div className="mb-1.5 flex items-center justify-between px-1">
        <span className="text-[10px] font-bold tracking-[0.3em] text-gold uppercase">🎛️ Host Controls</span>
        <span className="text-[10px] text-white/40">{room.queueCount} in queue · {room.unsold.length} unsold</span>
      </div>
      <div className="flex gap-1.5">
        {paused ? btn('resume', '▶ Resume', { tone: 'gold' }) : btn('pause', '⏸ Pause', { disabled: !live })}
        {btn('next', bidding ? '🔨 Sell / Next' : '⏭ Next', { disabled: !live, tone: 'primary', title: bidding ? 'Close bidding now and move on' : 'Skip to the next movie' })}
        {btn('unsold', '🚫 Unsold', { disabled: !bidding || !(live || paused), title: 'Mark this movie unsold' })}
        {btn('undo', '↩ Undo', { disabled: !hasHistory, title: 'Undo last result', confirmText: 'Undo the last auction result? The movie will be re-auctioned next and any purse refunded.' })}
        {btn('end', '🏁 End', { title: 'End auction', confirmText: 'End the auction now and calculate the final leaderboard?' })}
      </div>
    </div>
  );
}
