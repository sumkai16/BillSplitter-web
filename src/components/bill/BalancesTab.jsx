import { useState } from "react";
import { ArrowRight, UserCircle } from "lucide-react";
import toast from "react-hot-toast";
import { formatDate, formatMoney } from "../../lib/format";
import { personKey, personName } from "../../lib/people";
import { supabase } from "../../lib/supabase";

/** Everyone's balance, who should pay whom, and the payments made so far. */
export default function BalancesTab({ bill, members, payments, balances, settlements, userId, isHost, refresh }) {
  const [savingPayment, setSavingPayment] = useState(null);

  const getMemberName = personName;
  const memberKey = personKey;
  const getPayerName = (id) => personName(members.find((m) => personKey(m) === id));

  // Same rule as the database: the two people involved, or the host on behalf of a guest.
  const canMarkPayment = (fromId, toId) =>
    Boolean(userId) && bill.status === "active" &&
    ([fromId, toId].includes(userId) ||
      (isHost && members.some((m) => m.guest_id && [fromId, toId].includes(m.guest_id))));

  const savePayment = async (key, request, message) => {
    setSavingPayment(key);
    const { error } = await request;
    if (error) {
      console.error("[savePayment]", error);
      toast.error(error.code === "P0001" ? error.message : "Failed to save. Please try again.");
    } else {
      toast.success(message);
    }
    await refresh();
    setSavingPayment(null);
  };

  const markPaid = (settlement) => {
    const from = memberKey(settlement.from);
    const to = memberKey(settlement.to);
    return savePayment(
      `${from}-${to}`,
      supabase.rpc("record_payment", { p_bill: bill.id, p_from: from, p_to: to, p_amount: settlement.amount }),
      "Marked as paid",
    );
  };

  const undoPayment = (payment) =>
    savePayment(payment.id, supabase.rpc("undo_payment", { p_payment: payment.id }), "Payment undone");

  return (
    <div className="space-y-6">
        {/* Summary of member balances */}
        <div>
          <h3 className="text-sm font-semibold text-white mb-3">Balances</h3>
          <div className="grid gap-3 sm:grid-cols-2">
            {balances.map(b => (
              <div key={b.key} className="flex items-center justify-between p-4 rounded-2xl border border-slate-800/80 bg-slate-900/50">
                <div className="flex items-center gap-3 min-w-0 pr-3">
                  <div className="w-10 h-10 rounded-full bg-slate-800 flex items-center justify-center flex-shrink-0">
                    <UserCircle className="w-5 h-5 text-slate-400" />
                  </div>
                  <p className="text-sm font-medium text-white truncate">
                    {getMemberName(b.member)}
                  </p>
                </div>
                <div className="text-right flex-shrink-0">
                  {b.net > 0.01 ? (
                    <p className="text-sm font-bold text-emerald-400">+{formatMoney(Math.abs(b.net))}</p>
                  ) : b.net < -0.01 ? (
                    <p className="text-sm font-bold text-rose-400">-{formatMoney(Math.abs(b.net))}</p>
                  ) : (
                    <p className="text-sm font-bold text-slate-400">Settled</p>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Settlement Transactions */}
        <div>
          <h3 className="text-sm font-semibold text-white mb-3">How to Settle Up</h3>
          {settlements.length === 0 ? (
            <div className="rounded-2xl border border-slate-800 border-dashed bg-slate-900/30 p-8 text-center text-slate-400 text-sm">
              All balances are settled!
            </div>
          ) : (
            <div className="space-y-3">
              {settlements.map((s, idx) => (
                <div key={idx} className="flex flex-col sm:flex-row sm:items-center justify-between p-4 rounded-2xl border border-emerald-500/20 bg-emerald-950/20">
                  <div className="flex flex-wrap items-center gap-3">
                    <p className="text-sm font-medium text-slate-300">{getMemberName(s.from)}</p>
                    <ArrowRight className="w-4 h-4 text-emerald-500/60 hidden sm:block" />
                    <span className="text-xs uppercase tracking-wider text-emerald-500/80 sm:hidden">pays</span>
                    <p className="text-sm font-medium text-emerald-300">{getMemberName(s.to)}</p>
                  </div>
                  <div className="mt-2 flex items-center justify-between gap-4 sm:mt-0">
                    <p className="text-base font-bold text-white">{formatMoney(s.amount)}</p>
                    {canMarkPayment(memberKey(s.from), memberKey(s.to)) && (
                      <button
                        onClick={() => markPaid(s)}
                        disabled={savingPayment !== null}
                        className="min-h-11 rounded-xl bg-emerald-500 px-4 text-sm font-bold text-black transition hover:bg-emerald-400 disabled:opacity-60"
                      >
                        {savingPayment === `${memberKey(s.from)}-${memberKey(s.to)}` ? "Saving..." : "Mark as paid"}
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {payments.length > 0 && (
          <div>
            <h3 className="text-sm font-semibold text-white mb-3">Payments</h3>
            <ul className="divide-y divide-slate-800 rounded-2xl border border-slate-800">
              {payments.map((payment) => (
                <li key={payment.id} className="flex items-center justify-between gap-3 p-4">
                  <div className="min-w-0 text-sm">
                    <p className="text-slate-200">
                      {getPayerName(payment.from_id)} paid {getPayerName(payment.to_id)}{" "}
                      <strong className="text-white">{formatMoney(payment.amount)}</strong>
                    </p>
                    <p className="mt-0.5 text-xs text-slate-400">{formatDate(payment.created_at)}</p>
                  </div>
                  {canMarkPayment(payment.from_id, payment.to_id) && (
                    <button
                      onClick={() => undoPayment(payment)}
                      disabled={savingPayment !== null}
                      className="min-h-11 shrink-0 rounded-xl px-3 text-sm font-semibold text-slate-300 transition hover:bg-slate-800 hover:text-white disabled:opacity-60"
                    >
                      Undo
                    </button>
                  )}
                </li>
              ))}
            </ul>
          </div>
        )}
    </div>
  );
}
