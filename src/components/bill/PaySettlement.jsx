import { Bell } from "lucide-react";
import PayDetails from "./PayDetails";
import { formatMoney } from "../../lib/format";
import { firstNameOf, personKey, personName } from "../../lib/people";

/** One "who pays whom" row. The viewer's own rows stand out and carry the actions. */
export default function PaySettlement({ settlement, viewerId, paidSoFar, isArchived, disabled, onRecordPayment, onCover, onRemind, onShowQr }) {
  const { from, to, amount } = settlement;
  const isDebt = personKey(from) === viewerId;
  const isCredit = personKey(to) === viewerId;

  return (
    <li
      className={`rounded-2xl border p-4 ${
        isDebt || isCredit ? "border-slate-600 bg-slate-800" : "border-slate-800 bg-slate-900"
      }`}
    >
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0">
          <p className="text-sm text-slate-300 [overflow-wrap:anywhere]">
            <strong className="font-semibold text-white">{isDebt ? "You" : personName(from)}</strong>{" "}
            {isDebt ? "pay" : "pays"}{" "}
            <strong className="font-semibold text-white">{isCredit ? "you" : personName(to)}</strong>
          </p>
          <p className={`mt-0.5 text-lg font-bold ${isDebt ? "text-rose-300" : isCredit ? "text-emerald-300" : "text-white"}`}>
            {formatMoney(amount)}
            {paidSoFar > 0 && (
              <span className="ml-2 text-xs font-medium text-slate-400">left, {formatMoney(paidSoFar)} already paid</span>
            )}
          </p>
        </div>
        {(isCredit || onRecordPayment || onCover) && (
          <div className="flex shrink-0 flex-wrap gap-2">
            {isCredit && (
              <button
                onClick={onRemind}
                aria-label={`Remind ${personName(from)}`}
                className="inline-flex min-h-11 flex-1 items-center justify-center gap-2 rounded-xl border border-slate-600 px-4 text-sm font-semibold text-white transition hover:border-slate-400 hover:bg-slate-700"
              >
                <Bell className="h-4 w-4" />
                Remind
              </button>
            )}
            {onRecordPayment && (
              <button
                onClick={onRecordPayment}
                disabled={disabled}
                className={`min-h-11 flex-1 whitespace-nowrap rounded-xl px-4 text-sm font-semibold transition disabled:opacity-60 ${
                  isDebt || isCredit
                    ? "bg-emerald-500 text-slate-950 hover:bg-emerald-400"
                    : "border border-slate-600 text-white hover:border-slate-400 hover:bg-slate-800"
                }`}
              >
                Record payment
              </button>
            )}
            {onCover && (
              <button
                onClick={onCover}
                disabled={disabled}
                className="min-h-11 flex-1 whitespace-nowrap rounded-xl border border-slate-600 px-4 text-sm font-semibold text-white transition hover:border-slate-400 hover:bg-slate-800 disabled:opacity-60"
              >
                I paid for {firstNameOf(from)}
              </button>
            )}
          </div>
        )}
      </div>
      {isDebt && to.pay && <PayDetails pay={to.pay} onShowQr={onShowQr} />}
      {isDebt && !onRecordPayment && !isArchived && (
        <p className="mt-3 text-xs text-slate-400">Already paid? Ask the host to record it.</p>
      )}
    </li>
  );
}
