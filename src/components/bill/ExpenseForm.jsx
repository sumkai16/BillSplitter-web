import { useState } from "react";
import { Check, StickyNote } from "lucide-react";
import toast from "react-hot-toast";
import { pickPeople } from "./ExpenseDraft";
import ExpenseItems from "./ExpenseItems";
import ExpensePeople from "./ExpensePeople";
import { ReceiptPicker } from "./ReceiptPhoto";
import { AmountInput, Field, INPUT, SegmentedControl, TextInput } from "./ui";
import { CATEGORIES } from "../../lib/categories";
import { formatMoney } from "../../lib/format";
import { shrinkImage } from "../../lib/image";
import { personKey, personName } from "../../lib/people";
import { distributeEqually, toCents } from "../../lib/split";

const SPLIT_OPTIONS = [
  { value: "equal", label: "Equally" },
  { value: "custom", label: "Custom split" },
  { value: "items", label: "By item" },
];

function EqualSplit({ draft, onChange, members }) {
  const people = pickPeople(draft.people, members);
  const amounts = [...new Set(Object.values(distributeEqually(draft.amount, people)))];
  const count = `${people.length} ${people.length === 1 ? "person" : "people"}`;
  let each = "";
  if (people.length > 0) {
    // Two amounts when it cannot be divided exactly: ₱33.34 or ₱33.33.
    each = amounts.length ? `${amounts.map(formatMoney).join(" or ")} each, ${count}` : count;
  }
  return (
    <div className="space-y-2">
      <ExpensePeople
        label="Split with (tap to leave someone out)"
        members={members}
        people={draft.people}
        onChange={(value) => onChange({ people: value })}
      />
      <p aria-live="polite" className="text-sm font-semibold text-emerald-300">{each}</p>
    </div>
  );
}

const evenly = (amount, keys) => {
  const amounts = distributeEqually(amount, keys);
  return Object.fromEntries(keys.map((key) => [key, amounts[key] || ""]));
};

function CustomSplit({ draft, onChange, members }) {
  const { custom, amount } = draft;
  const included = pickPeople(Object.keys(custom), members);
  const left = toCents(amount) - included.reduce((sum, key) => sum + toCents(custom[key]), 0);

  const toggle = (key) => {
    const keys = included.includes(key)
      ? included.filter((k) => k !== key)
      : pickPeople([...included, key], members);
    // Share it out again, unless someone already typed their own amounts.
    const even = evenly(amount, included);
    const typed = included.some((k) => toCents(custom[k]) !== toCents(even[k]));
    onChange({
      custom: typed ? Object.fromEntries(keys.map((k) => [k, custom[k] ?? ""])) : evenly(amount, keys),
    });
  };

  return (
    <div>
      <div className="flex min-h-11 items-center justify-between gap-3">
        <p aria-live="polite" className={`text-xs font-semibold ${left === 0 ? "text-emerald-400" : "text-amber-400"}`}>
          {left === 0 ? "✓ Balanced" : `${formatMoney(Math.abs(left) / 100)} ${left > 0 ? "remaining" : "over"}`}
        </p>
        <button
          type="button"
          onClick={() => onChange({ custom: evenly(amount, included) })}
          className="-mr-2 min-h-11 rounded-lg px-2 text-xs font-semibold text-emerald-400 hover:text-emerald-300"
        >
          Make even
        </button>
      </div>
      <div className="space-y-1">
        {members.map((member) => {
          const key = personKey(member);
          const name = personName(member);
          const on = included.includes(key);
          return (
            <div key={member.id} className="flex items-center gap-3">
              <button
                type="button"
                role="checkbox"
                aria-checked={on}
                aria-label={`Include ${name}`}
                onClick={() => toggle(key)}
                className={`flex min-h-11 min-w-0 flex-1 items-center gap-3 text-left text-sm ${on ? "text-slate-200" : "text-slate-400"}`}
              >
                <span
                  className={`flex h-5 w-5 shrink-0 items-center justify-center rounded border ${on
                    ? "border-emerald-500 bg-emerald-500 text-black"
                    : "border-slate-600"
                    }`}
                >
                  {on && <Check className="h-3 w-3" />}
                </span>
                <span className="truncate">{name}</span>
              </button>
              {on ? (
                <div className="w-32 shrink-0">
                  <AmountInput
                    label={`Amount for ${name}`}
                    value={custom[key]}
                    onChange={(e) => onChange({ custom: { ...custom, [key]: e.target.value } })}
                  />
                </div>
              ) : (
                <span className="w-32 shrink-0 pr-2 text-right text-xs text-slate-400">not included</span>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

/**
 * The form to add or edit an expense. onChange takes a patch, or a function of the draft
 * that returns one. onAnother, if given, adds a "Save and add another" button.
 */
export default function ExpenseForm({ draft, onChange, members, saving, onSubmit, submitLabel, nameRef, savedReceipt, hasReceipt, onAnother }) {
  const [showNotes, setShowNotes] = useState(false);
  const [readingPhoto, setReadingPhoto] = useState(false);
  const photoUnchanged = draft.receipt === undefined;
  const hasPhoto = photoUnchanged ? Boolean(hasReceipt) : Boolean(draft.receipt);

  const changeSplitType = (split_type) => {
    if (split_type === draft.split_type) return;
    const patch = { split_type };
    if (split_type === "custom" && !Object.values(draft.custom).some(Boolean)) {
      const people = pickPeople(draft.people, members);
      patch.custom = evenly(draft.amount, people.length ? people : members.map(personKey));
    }
    // Whoever was left out of the custom split stays left out.
    if (draft.split_type === "custom") patch.people = pickPeople(Object.keys(draft.custom), members);
    onChange(patch);
  };

  const pickPhoto = async (file) => {
    setReadingPhoto(true);
    try {
      const receipt = await shrinkImage(file);
      onChange({ receipt });
    } catch (error) {
      toast.error(error.message);
    } finally {
      setReadingPhoto(false);
    }
  };

  return (
    <form
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        if (!saving && !readingPhoto) onSubmit();
      }}
    >
      <fieldset disabled={saving} className="min-w-0 space-y-3">
        <TextInput
          ref={nameRef}
          value={draft.name}
          onChange={(e) => onChange({ name: e.target.value })}
          placeholder="Expense name"
          aria-label="Expense name"
          maxLength={200}
        />
        <div className="grid grid-cols-2 gap-3">
          {draft.split_type === "items" ? (
            <div className="min-w-0">
              <span className="mb-1 block text-xs text-slate-400">Amount</span>
              <p className="flex min-h-11 items-center text-sm text-slate-300">Added up below</p>
            </div>
          ) : (
            <Field label="Amount">
              <AmountInput value={draft.amount} onChange={(e) => onChange({ amount: e.target.value })} />
            </Field>
          )}
          <Field label="Paid by">
            <select
              value={draft.paid_by}
              onChange={(e) => onChange({ paid_by: e.target.value })}
              className={`w-full ${INPUT}`}
            >
              {!members.some((m) => personKey(m) === draft.paid_by) && <option value="">Who paid?</option>}
              {members.map((m) => (
                <option key={m.id} value={personKey(m)}>
                  {personName(m)}{m.member_type === "guest" ? " (guest)" : ""}
                </option>
              ))}
            </select>
          </Field>
        </div>

        <SegmentedControl options={SPLIT_OPTIONS} value={draft.split_type} onChange={changeSplitType} />
        {draft.split_type === "equal" && <EqualSplit draft={draft} onChange={onChange} members={members} />}
        {draft.split_type === "custom" && <CustomSplit draft={draft} onChange={onChange} members={members} />}
        {draft.split_type === "items" && <ExpenseItems draft={draft} onChange={onChange} members={members} />}

        <div className="grid grid-cols-2 gap-3">
          <Field label="Date">
            <input
              type="date"
              value={draft.expense_date}
              onChange={(e) => onChange({ expense_date: e.target.value })}
              className={`w-full min-w-0 ${INPUT}`}
            />
          </Field>
          <Field label="Category">
            <select
              value={draft.category}
              onChange={(e) => onChange({ category: e.target.value })}
              className={`w-full ${INPUT}`}
            >
              {Object.entries(CATEGORIES).map(([key, cat]) => (
                <option key={key} value={key}>{cat.icon} {cat.label}</option>
              ))}
            </select>
          </Field>
        </div>

        <div className="flex flex-wrap gap-2">
          {!showNotes && !draft.notes && (
            <button
              type="button"
              onClick={() => setShowNotes(true)}
              className="inline-flex min-h-11 flex-1 items-center justify-center gap-2 whitespace-nowrap rounded-xl border border-slate-700 px-2 text-sm font-medium text-slate-300 transition hover:border-slate-500"
            >
              <StickyNote className="h-4 w-4 shrink-0" />
              Add note
            </button>
          )}
          <div className={hasPhoto ? "w-full" : "flex-[2] whitespace-nowrap"}>
            <ReceiptPicker
              image={photoUnchanged ? savedReceipt : draft.receipt}
              attached={hasPhoto}
              reading={readingPhoto}
              onPick={pickPhoto}
              onRemove={() => onChange({ receipt: hasReceipt ? null : undefined })}
            />
          </div>
        </div>
        {(showNotes || draft.notes) && (
          <textarea
            aria-label="Notes"
            placeholder="Notes (optional)"
            value={draft.notes}
            onChange={(e) => onChange({ notes: e.target.value })}
            autoFocus={showNotes}
            className={`block min-h-20 w-full resize-none ${INPUT}`}
          />
        )}

        <div className="flex gap-2 pt-2">
          {onAnother && (
            <button
              type="button"
              onClick={onAnother}
              disabled={readingPhoto}
              className="min-h-12 flex-1 rounded-xl border border-slate-700 px-2 text-sm font-semibold text-slate-200 transition hover:bg-slate-800 disabled:opacity-50"
            >
              Save and add another
            </button>
          )}
          <button
            type="submit"
            disabled={readingPhoto}
            className="min-h-12 flex-1 rounded-xl bg-emerald-500 px-2 text-sm font-semibold text-black transition hover:bg-emerald-400 disabled:opacity-50"
          >
            {saving ? "Saving..." : submitLabel}
          </button>
        </div>
      </fieldset>
    </form>
  );
}
