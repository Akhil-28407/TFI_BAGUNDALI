import { useCallback, useEffect, useRef, useState } from 'react';
import { io } from 'socket.io-client';
import { SERVER_URL } from '../lib/api';

const EVENTS = [
  'room-created',
  'player-joined',
  'player-left',
  'auction-started',
  'auction-paused',
  'auction-resumed',
  'movie-selected',
  'new-bid',
  'bid-rejected',
  'movie-sold',
  'movie-unsold',
  'next-movie',
  'auction-ended',
];

// Connects to the authoritative room on the server. All auction state comes from
// `auction-state-updated`; discrete events drive notifications and animations.
export function useAuction(code, token, { onEvent } = {}) {
  const [state, setState] = useState(null);
  const [connected, setConnected] = useState(false);
  const [fatal, setFatal] = useState(null);
  const [offset, setOffset] = useState(0); // serverTime - localTime
  const socketRef = useRef(null);
  const onEventRef = useRef(onEvent);
  onEventRef.current = onEvent;

  useEffect(() => {
    if (!token) return undefined;
    const socket = io(SERVER_URL || undefined, {
      auth: { token },
      path: '/api/socket.io',
      transports: ['websocket'], // Vercel does not support Socket.IO's long-polling
      reconnection: true,
      reconnectionDelay: 200,
      reconnectionDelayMax: 4000,
    });
    socketRef.current = socket;

    const sync = () => {
      const t0 = Date.now();
      socket.emit('time:sync', null, (r) => {
        const t1 = Date.now();
        if (r?.serverNow) setOffset(r.serverNow - (t0 + t1) / 2);
      });
    };

    let dropTimer;
    socket.on('connect', () => {
      clearTimeout(dropTimer);
      setConnected(true);
      sync();
      socket.emit('state:request', null, (s) => s && setState(s));
    });
    // The server recycles connections every few minutes; only show gaps people would notice.
    socket.on('disconnect', () => {
      clearTimeout(dropTimer);
      dropTimer = setTimeout(() => setConnected(false), 2000);
    });
    socket.on('connect_error', (err) => {
      if (['unauthorised', 'not-in-room', 'room-not-found'].includes(err.message)) {
        setFatal(err.message);
        socket.close();
      }
    });
    socket.on('kicked', () => {
      setFatal('kicked');
      socket.close();
    });
    socket.on('auction-state-updated', (s) => {
      setState((prev) => (prev && prev.version > s.version && prev.code === s.code ? prev : s));
    });
    EVENTS.forEach((e) => socket.on(e, (payload) => onEventRef.current?.(e, payload)));

    const iv = setInterval(sync, 30000);
    const onVisible = () => {
      if (document.visibilityState === 'visible') {
        if (!socket.connected) socket.connect();
        sync();
      }
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      clearInterval(iv);
      clearTimeout(dropTimer);
      document.removeEventListener('visibilitychange', onVisible);
      socket.close();
    };
  }, [token]);

  const emit = useCallback(
    (event, payload) =>
      new Promise((resolve) => {
        const s = socketRef.current;
        const send = () =>
          s.timeout(8000).emit(event, payload, (err, res) => resolve(err ? { ok: false, error: 'Server did not respond' } : res));
        if (!s) return resolve({ ok: false, error: 'Not connected' });
        if (s.connected) return send();
        // Mid-reconnect: wait briefly instead of losing the bid.
        const onConnect = () => {
          clearTimeout(t);
          send();
        };
        const t = setTimeout(() => {
          s.off('connect', onConnect);
          resolve({ ok: false, error: 'Reconnecting to the server…' });
        }, 3000);
        s.once('connect', onConnect);
      }),
    []
  );

  const placeBid = useCallback(
    (amount) => emit('bid:place', { lotNo: state?.lot?.lotNo, amount }),
    [emit, state?.lot?.lotNo]
  );
  const hostAction = useCallback((action, payload) => emit('host:action', { action, payload }), [emit]);

  return { state, connected, fatal, offset, placeBid, hostAction };
}

export function useServerClock(offset, active = true) {
  const [now, setNow] = useState(() => Date.now() + offset);
  useEffect(() => {
    if (!active) return undefined;
    const iv = setInterval(() => setNow(Date.now() + offset), 100);
    return () => clearInterval(iv);
  }, [offset, active]);
  return now;
}
