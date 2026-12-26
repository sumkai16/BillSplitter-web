import ModalShell from "./ModalShell";

const TONES = {
  amber: { box: "bg-amber-950/30 border-amber-500/20", icon: "bg-amber-950 border-amber-500/30 text-amber-400", button: "bg-amber-500 hover:bg-amber-400 text-black" },
  rose: { box: "bg-rose-950/30 border-rose-500/20", icon: "bg-rose-950 border-rose-500/30 text-rose-400", button: "bg-rose-600 hover:bg-rose-500 text-white" },
};

/** "Are you sure?" pop-up. children explains what will happen. */
export default function BillConfirm({ title, icon: Icon, tone = "rose", action, busyAction, busy, onConfirm, onClose, children }) {
  const colors = TONES[tone];
  return (
    <ModalShell label={title} onClose={onClose}>
      <div className={`rounded-xl border p-5 text-center mb-6 ${colors.box}`}>
        <div className={`w-12 h-12 rounded-2xl border flex items-center justify-center mx-auto mb-3 ${colors.icon}`}>
          <Icon aria-hidden="true" className="w-5 h-5" />
        </div>
        <h2 className="text-xl font-semibold text-white mb-2">{title}</h2>
        <div className="text-sm text-slate-300 leading-relaxed [overflow-wrap:anywhere]">{children}</div>
      </div>
      <div className="flex gap-3">
        <button
          onClick={onClose}
          disabled={busy}
          className="flex-1 min-h-11 rounded-xl border border-slate-700 text-slate-300 text-sm font-semibold hover:bg-slate-800 transition disabled:opacity-50"
        >
          Cancel
        </button>
        <button
          onClick={onConfirm}
          disabled={busy}
          className={`flex-1 min-h-11 rounded-xl text-sm font-semibold transition disabled:opacity-50 ${colors.button}`}
        >
          {busy ? busyAction : action}
        </button>
      </div>
    </ModalShell>
  );
}
