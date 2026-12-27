import { Field, INPUT, SegmentedControl } from "./ui";
import { formatMoney, PAY_METHODS } from "../../lib/format";
import { firstNameOf, personKey, personName } from "../../lib/people";

const REPAID = [
  { value: true, label: "Not yet" },
  { value: false, label: "Yes" },
];

/** Whose account sent the money. One line until it is changed to someone else's. */
export default function SentFrom({ from, to, amount, senders, viewerId, covering, via, onChange }) {
  const isMe = (person) => personKey(person) === viewerId;
  const others = senders.filter((m) => personKey(m) !== personKey(to));
  const sender = via && others.find((m) => personKey(m) === via.id);

  if (!sender) {
    if (others.length === 0) return null;
    return (
      <div className="flex items-center justify-between gap-3 text-sm text-slate-300">
        <p className="min-w-0 [overflow-wrap:anywhere]">
          Sent from {isMe(from) ? "your" : `${firstNameOf(from)}'s`} own account
        </p>
        <button
          type="button"
          onClick={() => onChange({ id: personKey(others.find(isMe) || others[0]), method: "maya", owed: true })}
          aria-label="Change whose account sent the money"
          className="min-h-11 shrink-0 rounded-xl px-3 font-semibold text-emerald-300 transition hover:bg-slate-800"
        >
          Change
        </button>
      </div>
    );
  }

  const payer = isMe(from) ? "You" : firstNameOf(from);
  const receiver = isMe(to) ? "You get" : `${firstNameOf(to)} gets`;
  const lender = isMe(sender) ? "you" : firstNameOf(sender);

  return (
    <div className="space-y-3 rounded-xl border border-slate-700 p-3">
      <div className="grid grid-cols-2 gap-3">
        <Field label="Sent from">
          <select
            value={via.id}
            onChange={(e) => onChange(e.target.value ? { ...via, id: e.target.value } : null)}
            className={`w-full ${INPUT}`}
          >
            {!covering && <option value="">{isMe(from) ? "You" : personName(from)}</option>}
            {others.map((m) => (
              <option key={m.id} value={personKey(m)}>{isMe(m) ? "You" : personName(m)}</option>
            ))}
          </select>
        </Field>
        <Field label="Using">
          <select
            value={via.method}
            onChange={(e) => onChange({ ...via, method: e.target.value })}
            className={`w-full ${INPUT}`}
          >
            {Object.entries(PAY_METHODS).map(([value, label]) => (
              <option key={value} value={value}>{label[0].toUpperCase() + label.slice(1)}</option>
            ))}
          </select>
        </Field>
      </div>
      <div>
        <p className="mb-1 text-sm text-slate-300 [overflow-wrap:anywhere]">
          {isMe(from) ? "Have you" : `Has ${firstNameOf(from)}`} paid {lender} back?
        </p>
        <SegmentedControl options={REPAID} value={via.owed} onChange={(owed) => onChange({ ...via, owed })} />
      </div>
      {amount > 0 && (
        <p aria-live="polite" className="text-sm font-medium text-white [overflow-wrap:anywhere]">
          {receiver} {formatMoney(amount)}. {payer} will owe {lender} {via.owed ? formatMoney(amount) : "nothing for it"}.
        </p>
      )}
    </div>
  );
}
