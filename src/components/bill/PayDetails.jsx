import { Copy, QrCode } from "lucide-react";
import { copyText } from "../../lib/share";

/** Where to send the money: numbers to copy, and a button for the QR code. */
export default function PayDetails({ pay, onShowQr }) {
  const numbers = [["GCash", pay.gcash], ["Maya", pay.maya]].filter(([, number]) => number);
  return (
    <div className="mt-3 flex flex-col gap-2 border-t border-slate-700/60 pt-3 sm:flex-row sm:flex-wrap">
      {numbers.map(([label, number]) => (
        <div key={label} className="flex items-center justify-between gap-2 rounded-xl bg-slate-950/60 pl-3">
          <p className="min-w-0 text-sm text-slate-300">
            {label} <span className="font-semibold text-white">{number}</span>
          </p>
          <button
            onClick={() => copyText(number.replace(/[^\d+]/g, ""), `${label} number copied`)}
            aria-label={`Copy ${label} number`}
            className="inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-xl px-3 text-sm font-semibold text-emerald-300 transition hover:bg-slate-800"
          >
            <Copy className="h-4 w-4" />
            Copy
          </button>
        </div>
      ))}
      {pay.has_qr && (
        <button
          onClick={onShowQr}
          className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-slate-600 px-4 text-sm font-semibold text-white transition hover:border-slate-400 hover:bg-slate-800"
        >
          <QrCode className="h-4 w-4" />
          Show QR
        </button>
      )}
    </div>
  );
}
