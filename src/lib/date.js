/** Today as YYYY-MM-DD on the user's own clock. toISOString() would give yesterday before 8 AM in Manila. */
export function todayLocal(now = new Date()) {
  const pad = (n) => String(n).padStart(2, "0");
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}
