import { useState } from "react";
import { Link } from "react-router-dom";
import { AnimatePresence } from "framer-motion";
import { Share2, Wallet } from "lucide-react";
import toast from "react-hot-toast";
import Avatar from "./Avatar";
import PayAmountModal from "./PayAmountModal";
import PayQrModal from "./PayQrModal";
import PaySettlement from "./PaySettlement";
import { formatDate, formatMoney, PAY_METHODS } from "../../lib/format";
import { firstNameOf, personKey, personName } from "../../lib/people";
import { reminderText, shareOrCopy, summaryText } from "../../lib/share";
import { supabase } from "../../lib/supabase";
import { payeesFor, splitByViewer, totalPaid } from "../../utils/settlement";

/** Who should pay whom, everyone's balance, and the payments made so far. */
export default function BalancesTab({
  bill, members, expenses, payments, balances, settlements,
  viewerId, userId, guestToken, isHost, isArchived, refresh,
}) {
  const [savingPayment, setSavingPayment] = useState(false);
  const [paying, setPaying] = useState(null); // what the open payment form is about
  const [showingQr, setShowingQr] = useState(null); // the settlement whose QR code is open

  const memberById = (id) => members.find((m) => personKey(m) === id);
  const viewer = memberById(viewerId);
  const { mine, others } = splitByViewer(settlements, viewerId);
  const isOwed = mine.some((s) => personKey(s.to) === viewerId);
  const sortedBalances = [...balances].sort((a, b) => (b.key === viewerId) - (a.key === viewerId));

  // Same rule as the database: the people involved, or the host on behalf of a guest.
  // viaId is whose account sent the money, when it was not the payer's own.
  const canMarkPayment = (fromId, toId, viaId) =>
    Boolean(userId) && !isArchived &&
    ([fromId, toId, viaId].includes(userId) ||
      (isHost && members.some((m) => m.guest_id && [fromId, toId, viaId].includes(m.guest_id))));

  const savePayment = async (request, message) => {
    setSavingPayment(true);
    const { error } = await request;
    if (error) {
      console.error("[savePayment]", error);
      toast.error(error.code === "P0001" ? error.message : "Failed to save. Please try again.");
    } else {
      toast.success(message);
    }
    await refresh();
    setSavingPayment(false);
    return error;
  };

  // Kept as it was when the form opened, so a refresh behind it cannot change the choices.
  // `covering` is for someone outside the debt, who can only record money from their own
  // account, or as the host from a guest's.
  const openPayment = ({ from, to }, covering = false) => {
    const fromId = personKey(from);
    const { debt, payees } = payeesFor(balances, settlements, fromId);
    setPaying({
      from, to, debt, covering,
      payees: payees
        .filter((p) => (covering ? p.key !== viewerId : canMarkPayment(fromId, p.key)))
        .map((p) => ({ ...p, alreadyPaid: totalPaid(payments, fromId, p.key) })),
      senders: members.filter((m) =>
        covering ? canMarkPayment(fromId, personKey(to), personKey(m)) : personKey(m) !== fromId),
    });
  };

  const recordPayment = async ({ toId, amount, via }) => {
    const left = Math.round((paying.debt - amount) * 100) / 100;
    let message = left > 0 ? `Payment saved. ${formatMoney(left)} left.` : "Marked as paid";
    if (via?.owed) {
      const payer = personKey(paying.from) === viewerId ? "You now owe" : `${firstNameOf(paying.from)} now owes`;
      const sender = via.id === viewerId ? "you" : firstNameOf(memberById(via.id));
      message = `Payment saved. ${payer} ${sender} ${formatMoney(amount)}.`;
    }
    const error = await savePayment(
      supabase.rpc("record_payment", {
        p_bill: bill.id, p_from: personKey(paying.from), p_to: toId, p_amount: amount,
        p_already_paid: paying.payees.find((p) => p.key === toId).alreadyPaid,
        ...(via && { p_via: via.id, p_via_method: via.method, p_via_owed: via.owed }),
      }),
      message,
    );
    // P0001 means the balances changed, so the open form is out of date too.
    if (!error || error.code === "P0001") setPaying(null);
  };

  const undoPayment = (payment) =>
    savePayment(supabase.rpc("undo_payment", { p_payment: payment.id }), "Payment undone");

  const remind = (settlement) =>
    shareOrCopy({
      title: bill.name,
      text: reminderText({
        name: firstNameOf(settlement.from), amount: settlement.amount, billName: bill.name, pay: viewer?.pay,
      }),
      // Nobody can join an archived bill, so its link would only show an error.
      url: isArchived ? undefined : `${window.location.origin}/join?code=${bill.code}`,
    }, "Reminder copied. Paste it in your chat.");

  const shareSummary = () =>
    shareOrCopy({
      title: bill.name,
      text: summaryText({
        billName: bill.name,
        total: expenses.reduce((sum, e) => sum + Number(e.amount), 0),
        settlements,
      }),
    }, "Summary copied. Paste it in your chat.");

  const renderSettlement = (s) => {
    const from = personKey(s.from);
    const to = personKey(s.to);
    return (
      <PaySettlement
        key={`${from}-${to}`}
        settlement={s}
        viewerId={viewerId}
        paidSoFar={totalPaid(payments, from, to)}
        isArchived={isArchived}
        disabled={savingPayment}
        onRecordPayment={canMarkPayment(from, to) ? () => openPayment(s) : undefined}
        onCover={!canMarkPayment(from, to) && canMarkPayment(from, to, viewerId) ? () => openPayment(s, true) : undefined}
        onRemind={() => remind(s)}
        onShowQr={() => setShowingQr(s)}
      />
    );
  };

  return (
    <div className="space-y-6">
      <section>
        <div className="mb-3 flex items-center justify-between gap-3">
          <h3 className="font-semibold text-white">How to Settle Up</h3>
          {expenses.length > 0 && (
            <button
              onClick={shareSummary}
              className="inline-flex min-h-11 items-center gap-2 rounded-xl px-3 text-sm font-semibold text-emerald-300 transition hover:bg-slate-800"
            >
              <Share2 className="h-4 w-4" />
              Share summary
            </button>
          )}
        </div>
        {settlements.length === 0 ? (
          <div className="rounded-2xl border border-slate-800 bg-slate-900 p-8 text-center text-slate-300">
            Everyone is settled up.
          </div>
        ) : (
          <div className="space-y-3">
            {mine.length > 0 && <ul className="space-y-3">{mine.map(renderSettlement)}</ul>}
            {isOwed && userId && !viewer?.pay && (
              <Link
                to="/profile#payment-details"
                className="flex min-h-11 items-center gap-3 rounded-2xl border border-slate-700 bg-slate-900 p-4 text-sm text-slate-300 transition hover:border-slate-500"
              >
                <Wallet className="h-5 w-5 shrink-0 text-emerald-300" />
                <span>
                  <span className="font-semibold text-emerald-300 underline">Add your GCash or Maya number</span>{" "}
                  so people know where to pay you.
                </span>
              </Link>
            )}
            {isOwed && userId && viewer?.pay && !viewer.shares_pay && !isArchived && (
              <div className="flex flex-col gap-3 rounded-2xl border border-slate-700 bg-slate-900 p-4 text-sm text-slate-300 sm:flex-row sm:items-center sm:justify-between">
                <span>Your GCash or Maya details are hidden here, because someone else added you to this bill.</span>
                <button
                  onClick={() => savePayment(supabase.rpc("share_pay", { p_bill: bill.id }), "People who owe you here can now see them")}
                  disabled={savingPayment}
                  className="min-h-11 shrink-0 rounded-xl border border-slate-600 px-4 font-semibold text-white transition hover:border-slate-400 hover:bg-slate-800 disabled:opacity-50"
                >
                  Show my details
                </button>
              </div>
            )}
            {mine.length > 0 && others.length > 0 && (
              <h4 className="pt-2 text-sm font-medium text-slate-300">Between other people</h4>
            )}
            {others.length > 0 && <ul className="space-y-3">{others.map(renderSettlement)}</ul>}
          </div>
        )}
      </section>

      <section>
        <h3 className="mb-3 font-semibold text-white">Balances</h3>
        <ul className="divide-y divide-slate-800 rounded-2xl border border-slate-800 bg-slate-900">
          {sortedBalances.map((b) => (
            <li key={b.key} className="flex items-center gap-3 p-4 sm:px-5">
              <Avatar member={b.member} />
              <p className="min-w-0 flex-1 truncate font-medium text-white">
                {b.key === viewerId && <span className="text-slate-400">You · </span>}
                {personName(b.member)}
              </p>
              <p
                className={`shrink-0 font-semibold ${
                  b.net > 0 ? "text-emerald-400" : b.net < 0 ? "text-rose-300" : "text-slate-400"
                }`}
              >
                {b.net === 0 ? "Settled" : `${b.net > 0 ? "+" : "-"}${formatMoney(Math.abs(b.net))}`}
              </p>
            </li>
          ))}
        </ul>
      </section>

      {payments.length > 0 && (
        <section>
          <h3 className="mb-3 font-semibold text-white">Payments</h3>
          <ul className="divide-y divide-slate-800 rounded-2xl border border-slate-800 bg-slate-900">
            {payments.map((payment) => (
              <li key={payment.id} className="flex items-center justify-between gap-3 p-4">
                <div className="min-w-0 text-sm">
                  <p className="text-slate-200 [overflow-wrap:anywhere]">
                    {personName(memberById(payment.from_id))} paid {personName(memberById(payment.to_id))}{" "}
                    <strong className="text-white">{formatMoney(payment.amount)}</strong>
                    {payment.via_id && ` using ${personName(memberById(payment.via_id))}'s ${PAY_METHODS[payment.via_method]}`}
                  </p>
                  <p className="mt-0.5 text-xs text-slate-400">
                    {formatDate(payment.created_at)}
                    {payment.via_owed && ` · Covered by ${firstNameOf(memberById(payment.via_id))}`}
                  </p>
                </div>
                {canMarkPayment(payment.from_id, payment.to_id, payment.via_id) && (
                  <button
                    onClick={() => undoPayment(payment)}
                    disabled={savingPayment}
                    className="min-h-11 shrink-0 rounded-xl px-3 text-sm font-semibold text-slate-300 transition hover:bg-slate-800 hover:text-white disabled:opacity-60"
                  >
                    Undo
                  </button>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}

      <AnimatePresence>
        {paying && (
          <PayAmountModal
            key="amount"
            {...paying}
            viewerId={viewerId}
            saving={savingPayment}
            onSave={recordPayment}
            onClose={() => setPaying(null)}
          />
        )}
        {showingQr && (
          <PayQrModal
            key="qr"
            billId={bill.id}
            guestToken={guestToken}
            person={showingQr.to}
            amount={showingQr.amount}
            onClose={() => setShowingQr(null)}
          />
        )}
      </AnimatePresence>
    </div>
  );
}
