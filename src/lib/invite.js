/** Where to go after signing in: back to the invite if there is one in ?join=. */
export function afterLoginPath(search) {
  const code = new URLSearchParams(search).get("join");
  return code ? `/join?code=${encodeURIComponent(code)}` : "/dashboard";
}
