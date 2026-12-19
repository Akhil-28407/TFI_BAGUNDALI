// Player identity per room. The token lives in sessionStorage so it survives a
// refresh of that tab (reconnect without losing the team), while separate tabs can
// act as separate players. The last identity is also kept in localStorage so the
// join page can offer "Continue as <team>" after the tab is closed.
// Auction state itself is never stored in the browser — it always comes from the server.
const key = (code) => `tal:session:${code}`;
const lastKey = (code) => `tal:last:${code}`;

export function getSession(code) {
  try {
    return JSON.parse(sessionStorage.getItem(key(code)) || 'null');
  } catch {
    return null;
  }
}

export function getLastSession(code) {
  try {
    return JSON.parse(localStorage.getItem(lastKey(code)) || 'null');
  } catch {
    return null;
  }
}

export function saveSession(code, session) {
  const s = JSON.stringify(session);
  sessionStorage.setItem(key(code), s);
  localStorage.setItem(lastKey(code), s);
}

export function restoreLastSession(code) {
  const last = getLastSession(code);
  if (last) sessionStorage.setItem(key(code), JSON.stringify(last));
  return last;
}

export function clearSession(code) {
  sessionStorage.removeItem(key(code));
  localStorage.removeItem(lastKey(code));
}
