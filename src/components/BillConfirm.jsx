import ModalShell from "./ModalShell";

const BUTTONS = {
  amber: "bg-amber-500 hover:bg-amber-400 text-slate-950",
  rose: "bg-rose-600 hover:bg-rose-500 text-white",
};

/** "Are you sure?" pop-up. children explains what will happen. */
export default function BillConfirm({ title, tone = "rose", action, busyAction, busy, onConfirm, onClose, children }) {
  return (
    <ModalShell label={title} onClose={onClose}>
      <h2 className="text-xl font-semibold text-white">{title}</h2>
      <div className="mb-6 mt-2 leading-relaxed text-slate-300 [overflow-wrap:anywhere]">{children}</div>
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
          className={`flex-1 min-h-11 rounded-xl text-sm font-semibold transition disabled:opacity-50 ${BUTTONS[tone]}`}
        >
          {busy ? busyAction : action}
        </button>
      </div>
    </ModalShell>
  );
}
