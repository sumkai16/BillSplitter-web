import { useState } from "react";
import { Plus, X } from "lucide-react";
import { newItem, draftItems, pickPeople } from "./ExpenseDraft";
import { AmountInput, Field, INPUT, TextInput } from "./ui";
import ExpensePeople from "./ExpensePeople";
import { formatMoney } from "../../lib/format";
import { personKey, personName } from "../../lib/people";

const CHIPS_ALWAYS_SHOWN = 5; // bigger groups would make every item very long

function ItemRow({ item, label, members, autoFocus, onChange, onRemove, onEnter }) {
  const [choosing, setChoosing] = useState(members.length <= CHIPS_ALWAYS_SHOWN);
  const picked = pickPeople(item.people, members);
  const everyone = picked.length === members.length;
  const names = members.filter((m) => picked.includes(personKey(m))).map(personName).join(", ");

  return (
    <li className="space-y-2 rounded-xl border border-slate-800 bg-slate-950/40 p-2.5">
      <div
        className="flex items-center gap-2"
        onKeyDown={(e) => {
          if (e.key !== "Enter" || e.target.tagName !== "INPUT") return;
          e.preventDefault(); // Enter would save the whole expense
          onEnter();
        }}
      >
        <div className="min-w-0 flex-1">
          <TextInput
            value={item.name}
            onChange={(e) => onChange({ name: e.target.value })}
            placeholder={label}
            aria-label={`${label} name`}
            maxLength={100}
            autoFocus={autoFocus}
          />
        </div>
        <div className="w-26 shrink-0">
          <AmountInput label={`${label} price`} value={item.amount} onChange={(e) => onChange({ amount: e.target.value })} />
        </div>
        <button
          type="button"
          onClick={onRemove}
          aria-label={`Remove ${item.name.trim() || label}`}
          className="-mx-1.5 flex h-11 w-11 shrink-0 items-center justify-center rounded-lg text-slate-400 transition hover:bg-slate-800 hover:text-rose-300"
        >
          <X className="h-4 w-4" />
        </button>
      </div>
      {choosing ? (
        <ExpensePeople
          label={`Who shared ${item.name.trim() || label}?`}
          members={members}
          people={item.people}
          onChange={(people) => onChange({ people })}
        />
      ) : (
        <button
          type="button"
          onClick={() => setChoosing(true)}
          className="flex min-h-11 w-full items-center justify-between gap-3 text-left text-sm text-slate-300"
        >
          <span className="min-w-0 truncate">{everyone ? "Shared by everyone" : names || "No one picked yet"}</span>
          <span className="shrink-0 font-semibold text-emerald-400">Change</span>
        </button>
      )}
    </li>
  );
}

/** "By item": what was ordered, who shared it, and the extras on the receipt. */
export default function ExpenseItems({ draft, onChange, members }) {
  const [addedId, setAddedId] = useState(null); // the row to put the cursor in
  const { subtotal, service, total, shares } = draftItems(draft, members);

  const changeItem = (id, patch) => onChange((d) => ({
    items: d.items.map((item) => (item.id === id ? { ...item, ...patch } : item)),
  }));
  const addItem = () => {
    const item = newItem();
    setAddedId(item.id);
    onChange((d) => ({ items: [...d.items, item] }));
  };
  const removeItem = (id) => onChange((d) => {
    const items = d.items.filter((item) => item.id !== id);
    return { items: items.length ? items : [newItem()] };
  });

  const extra = (field, label) => (
    <Field label={label}>
      <input
        type="number"
        inputMode="decimal"
        min="0"
        step="any"
        placeholder="0"
        value={draft[field]}
        onChange={(e) => onChange({ [field]: e.target.value })}
        className={`w-full ${INPUT}`}
      />
    </Field>
  );

  return (
    <div className="space-y-3">
      <ul className="space-y-2">
        {draft.items.map((item, i) => (
          <ItemRow
            key={item.id}
            item={item}
            label={`Item ${i + 1}`}
            members={members}
            autoFocus={item.id === addedId}
            onChange={(patch) => changeItem(item.id, patch)}
            onRemove={() => removeItem(item.id)}
            onEnter={addItem}
          />
        ))}
      </ul>
      <button
        type="button"
        onClick={addItem}
        className="flex min-h-11 w-full items-center justify-center gap-2 rounded-xl border border-dashed border-slate-700 text-sm font-semibold text-slate-300 transition hover:border-emerald-500/40 hover:text-emerald-400"
      >
        <Plus className="h-4 w-4" />
        Add item
      </button>
      <div className="grid grid-cols-3 gap-2">
        {extra("service_pct", "Service (%)")}
        {extra("tip", "Tip, fees (₱)")}
        {extra("discount", "Discount (₱)")}
      </div>

      <div className="rounded-xl bg-slate-800/60 p-3 text-sm">
        {service > 0 && (
          <div className="mb-2 flex justify-between gap-3 text-xs text-slate-400">
            <span>Items {formatMoney(subtotal / 100)}</span>
            <span>Service charge {formatMoney(service / 100)}</span>
          </div>
        )}
        <div className="flex justify-between gap-3 font-semibold text-white">
          <span>Total</span>
          <span data-testid="items-total">{formatMoney(Math.max(total, 0) / 100)}</span>
        </div>
        {total > 0 && Object.keys(shares).length > 0 && (
          <ul aria-label="Each person's total" className="mt-2 space-y-1 border-t border-slate-700/60 pt-2 text-slate-300">
            {members.filter((m) => personKey(m) in shares).map((m) => (
              <li key={m.id} className="flex justify-between gap-3">
                <span className="min-w-0 truncate">{personName(m)}</span>
                <span>{formatMoney(shares[personKey(m)] / 100)}</span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
