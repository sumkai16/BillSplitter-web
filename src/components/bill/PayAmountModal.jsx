import { useState } from "react";
import ModalShell from "../ModalShell";
import SentFrom from "./SentFrom";
import { Field, INPUT, ModalHeader, SegmentedControl } from "./ui";
import { formatMoney } from "../../lib/format";
import { personKey, personName } from "../../lib/people";

const MODES = [
  { value: "full", label: "Paid in full" },
  { value: "partial", label: "Paid partially" },
];

/** Records a payment: who was paid, all of the debt or a part, and from whose account. */
export default function PayAmountModal({ from, to, debt, payees, senders, covering, viewerId, saving, onSave, onClose }) {
  const [payeeKey, setPayeeKey] = useState(personKey(to));
  const [mode, setMode] = useState("full");
  const [value, setValue] = useState("");
  // Someone else's account that sent the money: { id, method, owed }. owed = not paid back yet.
  const startVia = covering ? { id: viewerId, method: "maya", owed: true } : null;
  const [via, setVia] = useState(startVia);
  const [error, setError] = useState("");

  const nameOf = (person) => (personKey(person) === viewerId ? "You" : personName(person));
  const payee = payees.find((p) => p.key === payeeKey);
  const isPartial = mode === "partial";
  const amount = isPartial ? Math.round(Number(value) * 100) / 100 : payee.full;
  const isValid = amount > 0 && amount <= payee.max;
  const left = Math.round((debt - amount) * 100) / 100;

  const handleSubmit = (event) => {
    event.preventDefault();
    if (isValid) return onSave({ toId: payeeKey, amount, via });
    if (!(amount > payee.max)) return setError("Enter an amount above zero.");
    setError(
      payee.max < debt
        ? `That is more than the ${formatMoney(payee.max)} this person is still owed.`
        : `That is more than the ${formatMoney(payee.max)} owed.`,
    );
  };

  let help = "How much was paid?";
  if (isValid) help = left > 0 ? `${formatMoney(left)} will be left to pay.` : "Nothing will be left to pay.";
  if (isValid && via?.owed) help = ""; // what is owed afterwards is under "Sent from"

  return (
    <ModalShell label="Record payment" onClose={onClose}>
      <ModalHeader title="Record payment" onClose={onClose} />
      <form onSubmit={handleSubmit} noValidate className="space-y-4">
        <p className="text-sm text-slate-300 [overflow-wrap:anywhere]">
          {nameOf(from)} {personKey(from) === viewerId ? "owe" : "owes"}{" "}
          <strong className="text-white">{formatMoney(debt)}</strong> on this bill.
        </p>

        {payees.length > 1 ? (
          <Field label="Paid to">
            <select
              value={payeeKey}
              onChange={(e) => {
                setPayeeKey(e.target.value);
                if (via?.id === e.target.value) setVia(startVia); // nobody sends money to themselves
                setError("");
              }}
              className={`w-full ${INPUT}`}
            >
              {payees.map((p) => (
                <option key={p.key} value={p.key}>{nameOf(p.member)}</option>
              ))}
            </select>
          </Field>
        ) : (
          <p className="text-sm text-slate-300 [overflow-wrap:anywhere]">
            Paid to <strong className="text-white">{payee.key === viewerId ? "you" : personName(payee.member)}</strong>
          </p>
        )}

        <SegmentedControl
          options={MODES}
          value={mode}
          onChange={(next) => {
            setMode(next);
            setError("");
          }}
        />

        <div>
          {isPartial ? (
            <>
              <label htmlFor="paid-amount" className="text-sm font-semibold">Amount paid</label>
              <div className="relative mt-2">
                <span className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-400">₱</span>
                <input
                  id="paid-amount"
                  type="number"
                  inputMode="decimal"
                  step="0.01"
                  placeholder="0.00"
                  autoFocus
                  value={value}
                  onChange={(e) => {
                    setValue(e.target.value);
                    setError("");
                  }}
                  aria-invalid={Boolean(error)}
                  aria-describedby="paid-amount-help"
                  className="min-h-12 w-full rounded-xl border border-slate-700 bg-slate-800 pl-9 pr-4 text-base font-semibold text-white placeholder-slate-400 focus:border-emerald-500/50 focus:outline-none"
                />
              </div>
            </>
          ) : (
            <p className="text-2xl font-bold text-white">{formatMoney(payee.full)}</p>
          )}
          <p id="paid-amount-help" aria-live="polite" className={`mt-2 text-sm ${error ? "text-rose-300" : "text-slate-400"}`}>
            {error || help}
          </p>
        </div>

        <SentFrom
          from={from}
          to={payee.member}
          amount={isValid ? amount : 0}
          senders={senders}
          viewerId={viewerId}
          covering={covering}
          via={via}
          onChange={setVia}
        />

        <button
          type="submit"
          disabled={saving}
          className="min-h-12 w-full rounded-xl bg-emerald-500 text-sm font-semibold text-slate-950 transition hover:bg-emerald-400 disabled:opacity-60"
        >
          {saving ? "Saving..." : "Save payment"}
        </button>
      </form>
    </ModalShell>
  );
}
