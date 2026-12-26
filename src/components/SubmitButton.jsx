export default function SubmitButton({ busy, busyLabel, children }) {
  return (
    <button
      type="submit"
      disabled={busy}
      className="min-h-12 w-full rounded-xl bg-emerald-500 px-4 font-semibold text-slate-950 transition hover:bg-emerald-400 active:bg-emerald-600 disabled:opacity-60"
    >
      {busy ? busyLabel : children}
    </button>
  );
}
