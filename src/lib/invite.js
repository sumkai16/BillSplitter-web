/** The invite code carried through login and register in ?join=, or "". */
export const inviteCode = (search) => new URLSearchParams(search).get("join") || "";

/** Adds an invite to a link, so that it survives going to another page: "/login" -> "/login?join=CODE". */
export const withInvite = (path, code) => (code ? `${path}?join=${encodeURIComponent(code)}` : path);

export const joinPath = (code) => (code ? `/join?code=${encodeURIComponent(code)}` : "/join");

/** Where to go after signing in: back to the invite if there is one in ?join=. */
export function afterLoginPath(search) {
  const code = inviteCode(search);
  return code ? joinPath(code) : "/dashboard";
}
