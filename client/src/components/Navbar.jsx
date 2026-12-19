import { useState } from 'react';
import { Link, NavLink } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import { Brand, MuteButton } from './ui';

const links = [
  { to: '/#how', label: 'How to Play' },
  { to: '/#results', label: 'Results' },
  { to: '/join', label: 'Join' },
];

export default function Navbar({ right }) {
  const [open, setOpen] = useState(false);
  return (
    <header className="sticky top-0 z-50 border-b border-white/5 bg-ink/80 backdrop-blur-xl">
      <div className="mx-auto flex max-w-7xl items-center justify-between gap-3 px-4 py-3 sm:px-6">
        <Brand />
        {right ?? (
          <>
            <nav className="hidden items-center gap-1 md:flex">
              {links.map((l) =>
                l.to.includes('#') ? (
                  <a key={l.to} href={l.to} className="rounded-lg px-3 py-2 text-sm text-white/70 hover:text-white">
                    {l.label}
                  </a>
                ) : (
                  <NavLink key={l.to} to={l.to} className="rounded-lg px-3 py-2 text-sm text-white/70 hover:text-white">
                    {l.label}
                  </NavLink>
                )
              )}
              <MuteButton />
              <Link to="/create" className="btn-primary ml-2 px-4 py-2 text-sm">
                Create Auction
              </Link>
            </nav>
            <div className="flex items-center gap-2 md:hidden">
              <MuteButton />
              <button onClick={() => setOpen(!open)} className="rounded-lg border border-white/10 p-2" aria-label="Menu">
                <div className="space-y-1">
                  <span className={`block h-0.5 w-5 bg-white transition ${open ? 'translate-y-1.5 rotate-45' : ''}`} />
                  <span className={`block h-0.5 w-5 bg-white transition ${open ? 'opacity-0' : ''}`} />
                  <span className={`block h-0.5 w-5 bg-white transition ${open ? '-translate-y-1.5 -rotate-45' : ''}`} />
                </div>
              </button>
            </div>
          </>
        )}
      </div>
      <AnimatePresence>
        {open && !right && (
          <motion.nav initial={{ height: 0 }} animate={{ height: 'auto' }} exit={{ height: 0 }} className="overflow-hidden border-t border-white/5 md:hidden">
            <div className="flex flex-col gap-1 p-4">
              {links.map((l) => (
                <a key={l.to} href={l.to} onClick={() => setOpen(false)} className="rounded-lg px-3 py-3 text-white/80 hover:bg-white/5">
                  {l.label}
                </a>
              ))}
              <Link to="/create" onClick={() => setOpen(false)} className="btn-primary mt-2">
                Create Auction
              </Link>
            </div>
          </motion.nav>
        )}
      </AnimatePresence>
    </header>
  );
}
