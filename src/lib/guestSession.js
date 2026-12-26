// A guest has no account. Their browser keeps one token per bill they joined.
const KEY = "guest_sessions";

function readAll() {
  try {
    const sessions = JSON.parse(localStorage.getItem(KEY)) || {};
    return Object.fromEntries(
      Object.entries(sessions).filter(([, s]) => s?.token && new Date(s.expiresAt) > new Date()),
    );
  } catch {
    return {}; // Unreadable data is treated the same as no session.
  }
}

export function saveGuestSession({ billId, token, expiresAt }) {
  localStorage.setItem(KEY, JSON.stringify({ ...readAll(), [billId]: { token, expiresAt } }));
}

export function clearGuestSession(billId) {
  const sessions = readAll();
  delete sessions[billId];
  localStorage.setItem(KEY, JSON.stringify(sessions));
}

/** The token for a bill, or null when this browser has none or it has expired. */
export const getGuestToken = (billId) => readAll()[billId]?.token || null;

export const isGuestAnywhere = () => Object.keys(readAll()).length > 0;

/** A guest's way back in from any device. After "#", so it is never sent to a server. */
export const guestLink = (billId, token) => `${window.location.origin}/bills/${billId}#guest=${token}`;

/** Opens a personal link: keeps its token and takes it out of the address bar. Returns it. */
export function takeGuestLink(billId) {
  const token = new URLSearchParams(window.location.hash.slice(1)).get("guest");
  if (!token) return null;
  saveGuestSession({ billId, token, expiresAt: new Date(Date.now() + 90 * 86_400_000).toISOString() });
  window.history.replaceState(window.history.state, "", window.location.pathname + window.location.search);
  return token;
}
