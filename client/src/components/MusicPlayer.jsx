import { useEffect, useMemo, useRef, useState } from 'react';
import { motion, useDragControls } from 'framer-motion';
import { SONGS } from '../lib/songs';
import { sound } from '../lib/sound';

let apiPromise = null;
function loadYouTube() {
  apiPromise ??= new Promise((resolve, reject) => {
    if (window.YT?.Player) return resolve(window.YT);
    window.onYouTubeIframeAPIReady = () => resolve(window.YT);
    const s = document.createElement('script');
    s.src = 'https://www.youtube.com/iframe_api';
    s.onerror = () => {
      apiPromise = null; // allow another try later
      s.remove();
      reject(new Error('YouTube unavailable'));
    };
    document.head.append(s);
  });
  return apiPromise;
}

const shuffle = (list) => {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
};

export function useMusic() {
  const [open, setOpen] = useState(false);
  return { open, toggle: () => setOpen((o) => !o), close: () => setOpen(false) };
}

export function MusicButton({ music }) {
  return (
    <button
      onClick={music.toggle}
      className={`flex items-center gap-1.5 rounded-full border px-2.5 py-2 text-sm font-semibold transition ${music.open ? 'border-gold/50 bg-gold/15 text-gold' : 'border-white/10 bg-white/5 hover:bg-white/10'}`}
      title={music.open ? 'Stop the music' : 'Play Telugu songs on this device'}
      aria-label={music.open ? 'Stop music' : 'Play music'}
    >
      🎵<span className="hidden sm:inline">{music.open ? 'Stop' : 'Songs'}</span>
    </button>
  );
}

// YouTube requires its player to stay visible (at least 200×200) while playing,
// so closing the box stops the song rather than hiding it.
export default function MusicPlayer({ music, raised }) {
  // The first song is always the headline track; the rest are shuffled.
  const list = useMemo(() => [SONGS[0], ...shuffle(SONGS.slice(1))], []);
  const [index, setIndex] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [note, setNote] = useState('Loading…');
  const [volume, setVolume] = useState(() => Number(localStorage.getItem('tal:music-volume') ?? 60));
  const [desktop] = useState(() => window.matchMedia('(min-width: 1024px)').matches);
  const drag = useDragControls();
  const box = useRef(null);
  const mount = useRef(null);
  const player = useRef(null);
  const failures = useRef(0);
  const indexRef = useRef(0);
  const volumeRef = useRef(volume);

  const go = (i) => {
    const next = (i + list.length) % list.length;
    indexRef.current = next;
    setIndex(next);
    setNote('Loading…');
    player.current?.loadVideoById?.(list[next].id);
  };

  useEffect(() => {
    let dead = false;
    let yt = null;
    let hint;
    const host = mount.current;
    const el = document.createElement('div'); // YouTube replaces this node, so React must not own it
    host.append(el);
    if (!desktop) box.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });

    loadYouTube()
      .then((YT) => {
        if (dead) return;
        yt = new YT.Player(el, {
          width: '100%',
          height: '200',
          videoId: list[0].id,
          playerVars: { autoplay: 1, playsinline: 1, rel: 0 },
          events: {
            onReady: (e) => {
              if (dead) return;
              player.current = e.target;
              e.target.setVolume(volumeRef.current);
              if (sound.isMuted()) e.target.mute();
              e.target.playVideo();
              // Some phones insist on a tap inside the video itself.
              hint = setTimeout(() => setNote((n) => (n ? '👆 Tap the video to start' : n)), 3000);
            },
            onStateChange: (e) => {
              if (dead) return;
              setPlaying(e.data === YT.PlayerState.PLAYING);
              if (e.data === YT.PlayerState.PLAYING) {
                failures.current = 0;
                setNote('');
              }
              if (e.data === YT.PlayerState.ENDED) go(indexRef.current + 1);
            },
            onError: () => {
              if (dead) return;
              failures.current += 1;
              if (failures.current < 5) go(indexRef.current + 1);
              else setNote('YouTube is not playing here. Try again later.');
            },
          },
        });
      })
      .catch(() => !dead && setNote('Could not load YouTube. Check your internet or ad blocker.'));

    return () => {
      dead = true;
      clearTimeout(hint);
      player.current = null;
      yt?.destroy?.();
      host.replaceChildren();
    };
    // The player is created once per opening.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => sound.subscribe((m) => (m ? player.current?.mute() : player.current?.unMute())), []);

  // Dip the music under the gavel, countdown and results.
  useEffect(() => {
    let t;
    const off = sound.onDuck((ms) => {
      player.current?.setVolume(volumeRef.current * 0.3);
      clearTimeout(t);
      t = setTimeout(() => player.current?.setVolume(volumeRef.current), ms);
    });
    return () => {
      off();
      clearTimeout(t);
    };
  }, []);

  const changeVolume = (v) => {
    volumeRef.current = v;
    setVolume(v);
    localStorage.setItem('tal:music-volume', String(v));
    player.current?.setVolume(v);
  };

  const song = list[index];
  const btn = 'rounded-lg border border-white/10 bg-white/5 px-3 py-1.5 text-sm hover:bg-white/15';
  return (
    <motion.section
      ref={box}
      aria-label="Music player"
      drag={desktop}
      dragControls={drag}
      dragListener={false}
      dragMomentum={false}
      className={`mx-3 mt-4 overflow-hidden rounded-2xl border border-gold/30 bg-ink shadow-2xl lg:fixed lg:right-4 lg:bottom-4 lg:z-30 lg:m-0 lg:w-[320px] ${raised ? 'mb-36' : 'mb-6'}`}
    >
      <div
        onPointerDown={(e) => desktop && !e.target.closest('button') && drag.start(e)}
        className="flex items-center justify-between gap-2 px-3 py-2 lg:cursor-move lg:touch-none lg:select-none"
      >
        <div className="min-w-0">
          <div className="truncate text-sm font-bold text-gold">🎵 {song.title}</div>
          <div className="truncate text-xs text-white/50">{note || song.film}</div>
        </div>
        <button onClick={music.close} className="rounded-lg px-2 py-1 text-white/60 hover:bg-white/10 hover:text-white" aria-label="Close music player">✕</button>
      </div>
      <div ref={mount} className="h-[200px] w-full bg-black" />
      <div className="flex items-center gap-2 p-2.5">
        <button className={btn} onClick={() => go(index - 1)} aria-label="Previous song">⏮</button>
        <button className={btn} onClick={() => (playing ? player.current?.pauseVideo() : player.current?.playVideo())} aria-label={playing ? 'Pause song' : 'Play song'}>
          {playing ? '⏸' : '▶'}
        </button>
        <button className={btn} onClick={() => go(index + 1)} aria-label="Next song">⏭</button>
        <input type="range" min="0" max="100" value={volume} onChange={(e) => changeVolume(Number(e.target.value))} className="min-w-0 flex-1 accent-[#FFD700]" aria-label="Music volume" />
      </div>
    </motion.section>
  );
}
