const KEY = "guest_session";

export function saveGuestSession({ billId, token, expiresAt }) {
  localStorage.setItem(KEY, JSON.stringify({ billId, token, expiresAt }));
}

export function clearGuestSession() {
  localStorage.removeItem(KEY);
}

/** The stored guest session, or null when there is none or it has expired. */
export function getGuestSession() {
  try {
    const session = JSON.parse(localStorage.getItem(KEY));
    if (session?.token && new Date(session.expiresAt) > new Date()) return session;
  } catch {
    // Unreadable data is treated the same as no session.
  }
  clearGuestSession();
  return null;
}
