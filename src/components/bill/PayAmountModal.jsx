import { useState } from "react";
import ModalShell from "../ModalShell";
import { ModalHeader } from "./ui";
import { formatMoney } from "../../lib/format";
import { personName } from "../../lib/people";

/** Confirms a payment. The amount starts at the full debt and can be lowered. */
export default function PayAmountModal({ settlement, saving, onSave, onClose }) {
  const owed = settlement.amount;
  const [value, setValue] = useState(owed.toFixed(2));
  const [error, setError] = useState("");

  const amount = Math.round(Number(value) * 100) / 100;
  const isValid = amount > 0 && amount <= owed;
  const left = owed - amount;

  const handleSubmit = (event) => {
    event.preventDefault();
    if (isValid) return onSave(amount);
    setError(amount > owed ? `That is more than the ${formatMoney(owed)} owed.` : "Enter an amount above zero.");
  };

  return (
    <ModalShell label="Mark as paid" onClose={onClose}>
      <ModalHeader title="Mark as paid" onClose={onClose} />
      <form onSubmit={handleSubmit} noValidate>
        <p className="mb-4 text-sm text-slate-300 [overflow-wrap:anywhere]">
          How much did {personName(settlement.from)} pay {personName(settlement.to)}?
        </p>
        <label htmlFor="paid-amount" className="text-sm font-semibold">Amount paid</label>
        <div className="relative mt-2">
          <span className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-400">₱</span>
          <input
            id="paid-amount"
            type="number"
            inputMode="decimal"
            step="0.01"
            value={value}
            onChange={(e) => {
              setValue(e.target.value);
              setError("");
            }}
            aria-invalid={Boolean(error)}
            aria-describedby="paid-amount-help"
            className="min-h-12 w-full rounded-xl border border-slate-700 bg-slate-800 pl-9 pr-4 text-base font-semibold text-white focus:border-emerald-500/50 focus:outline-none"
          />
        </div>
        <p id="paid-amount-help" aria-live="polite" className={`mt-2 text-sm ${error ? "text-rose-300" : "text-slate-400"}`}>
          {error ||
            (isValid && left >= 0.01
              ? `${formatMoney(left)} will be left to pay.`
              : "Paid only part of it? Change the amount.")}
        </p>
        <button
          type="submit"
          disabled={saving}
          className="mt-5 min-h-12 w-full rounded-xl bg-emerald-500 text-sm font-semibold text-slate-950 transition hover:bg-emerald-400 disabled:opacity-60"
        >
          {saving ? "Saving..." : "Save payment"}
        </button>
      </form>
    </ModalShell>
  );
}
