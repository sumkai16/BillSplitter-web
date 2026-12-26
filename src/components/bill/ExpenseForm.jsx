import { useEffect } from "react";
import { Check } from "lucide-react";
import { AmountInput, SegmentedControl, TextInput } from "./ui";
import { CATEGORIES } from "../../lib/categories";
import { formatMoney } from "../../lib/format";
import { distributeEqually } from "../../lib/split";

const SPLIT_TOLERANCE = 0.01; // allow ₱0.01 rounding diff in custom splits

//  Custom Split Rows 

function CustomSplitRows({ members, splits, onChange, expenseAmount }) {
  const total = Object.values(splits).reduce((sum, v) => sum + Number(v || 0), 0);
  const remaining = Number(expenseAmount || 0) - total;
  const isBalanced = Math.abs(remaining) <= SPLIT_TOLERANCE;

  // Track which members are included
  const includedKeys = members
    .map(m => m.user_id || m.guest_id)
    .filter(key => splits[key] !== undefined && splits[key] !== null && splits[key] !== '0' && Number(splits[key]) > 0 || splits[key] === '');

  const isIncluded = (key) => {
    // A member is included if they have any entry in splits (even 0 during editing)
    return Object.prototype.hasOwnProperty.call(splits, key);
  };

  const handleToggle = (key) => {
    const newSplits = { ...splits };
    if (isIncluded(key)) {
      // Exclude — remove from splits
      delete newSplits[key];
    } else {
      // Include — add back with 0, then redistribute
      newSplits[key] = '0';
    }
    // Redistribute among remaining included members
    const includedKeys = Object.keys(newSplits);
    if (includedKeys.length > 0 && Number(expenseAmount) > 0) {
      const dist = distributeEqually(expenseAmount, includedKeys);
      includedKeys.forEach(k => { newSplits[k] = dist[k]; });
    }
    onChange(newSplits);
  };

  const handleAmountChange = (key, value) => {
    onChange({ ...splits, [key]: value });
  };

  return (
    <div className="space-y-2 pt-1">
      <div className="flex items-center justify-between">
        <p className="text-xs text-slate-400">Amount per person</p>
        <p className={`text-xs font-semibold ${isBalanced ? 'text-emerald-400' : 'text-amber-400'}`}>
          {isBalanced
            ? '✓ Balanced'
            : remaining > 0
              ? `${formatMoney(remaining)} remaining`
              : `${formatMoney(Math.abs(remaining))} over`
          }
        </p>
      </div>
      {members.map(member => {
        const name = member.member_type === 'guest'
          ? `${member.guests?.first_name} ${member.guests?.last_name}`
          : `${member.profiles?.first_name} ${member.profiles?.last_name}`;
        const key = member.user_id || member.guest_id;
        const included = isIncluded(key);

        return (
          <div key={member.id} className={`flex items-center gap-3 p-2 rounded-lg transition ${!included ? 'opacity-40' : ''}`}>
            {/* Checkbox */}
            <button
              type="button"
              role="checkbox"
              aria-checked={included}
              aria-label={`Include ${name}`}
              onClick={() => handleToggle(key)}
              className={`w-5 h-5 rounded flex items-center justify-center flex-shrink-0 border transition ${included
                ? 'bg-emerald-500 border-emerald-500 text-black'
                : 'border-slate-600 hover:border-slate-400'
                }`}
            >
              {included && <Check className="w-3 h-3" />}
            </button>

            <span className={`text-sm flex-1 truncate ${included ? 'text-slate-300' : 'text-slate-400'}`}>
              {name}
            </span>

            {/* Amount input — only shown if included */}
            {included ? (
              <div className="relative">
                <span className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400 text-xs">₱</span>
                <input
                  type="number"
                  aria-label={`Amount for ${name}`}
                  placeholder="0.00"
                  value={splits[key] || ''}
                  onChange={e => handleAmountChange(key, e.target.value)}
                  className="w-28 pl-7 pr-3 py-2 rounded-lg bg-slate-800 border border-slate-700 text-white placeholder-slate-400 focus:outline-none focus:border-emerald-500/50 text-sm"
                />
              </div>
            ) : (
              <span className="text-xs text-slate-400 w-28 text-right pr-2">excluded</span>
            )}
          </div>
        );
      })}
    </div>
  );
}

//  Expense Form Fields (shared between Add and Edit modals)

export function ExpenseFormFields({
  form,
  onChange,
  members,
  customSplits,
  onCustomSplitsChange,
}) {
  const isCustomDisabled = members.length < 3;

  useEffect(() => {
    if (isCustomDisabled && form.split_type === "custom") {
      onChange({ ...form, split_type: "equal" });
      onCustomSplitsChange({});
    }
  }, [isCustomDisabled, form.split_type, form, onChange, onCustomSplitsChange]);

  const SPLIT_OPTIONS = [
    { value: "equal", label: "Split equally" },
    {
      value: "custom",
      label: "Custom split",
      disabled: isCustomDisabled,
      disabledReason: "Custom split needs at least 3 members",
    },
  ];

  return (
    <div className="space-y-3">
      <TextInput
        value={form.name}
        onChange={(e) => onChange({ ...form, name: e.target.value })}
        placeholder="Expense name"
      />
      <div className="grid grid-cols-2 gap-3">
        <AmountInput
          value={form.amount}
          onChange={(e) => onChange({ ...form, amount: e.target.value })}
        />
        <input
          type="date"
          aria-label="Date"
          value={form.expense_date}
          onChange={(e) => onChange({ ...form, expense_date: e.target.value })}
          className="w-full px-3 py-2.5 rounded-xl bg-slate-800 border border-slate-700 text-white focus:outline-none focus:border-emerald-500/50 text-sm"
        />
      </div>
      <div className="grid grid-cols-2 gap-3">
        <select
          aria-label="Who paid?"
          value={form.paid_by}
          onChange={(e) => onChange({ ...form, paid_by: e.target.value })}
          className="w-full px-3 py-2.5 rounded-xl bg-slate-800 border border-slate-700 text-white focus:outline-none focus:border-emerald-500/50 text-sm"
        >
          <option value="">Who paid?</option>
          {members.map((member) => {
            const name =
              member.member_type === "guest"
                ? `${member.guests?.first_name} ${member.guests?.last_name} (guest)`
                : `${member.profiles?.first_name} ${member.profiles?.last_name}`;
            const value =
              member.member_type === "guest" ? member.guest_id : member.user_id;
            return (
              <option key={member.id} value={value}>
                {name}
              </option>
            );
          })}
        </select>
        <select
          aria-label="Category"
          value={form.category}
          onChange={(e) => onChange({ ...form, category: e.target.value })}
          className="w-full px-3 py-2.5 rounded-xl bg-slate-800 border border-slate-700 text-white focus:outline-none focus:border-emerald-500/50 text-sm"
        >
          {Object.entries(CATEGORIES).map(([key, cat]) => (
            <option key={key} value={key}>{cat.icon} {cat.label}</option>
          ))}
        </select>
      </div>
      <SegmentedControl
        options={SPLIT_OPTIONS}
        value={form.split_type}
        onChange={val => {
          onChange({ ...form, split_type: val });
          if (val === 'custom' && Number(form.amount) > 0) {
            // Auto-fill equal amounts for all members, perfectly distributed
            const keys = members.map(m => m.user_id || m.guest_id);
            const filled = distributeEqually(form.amount, keys);
            onCustomSplitsChange(filled);
          }
          if (val === 'equal') {
            onCustomSplitsChange({});
          }
        }}
      />
      <textarea
        placeholder="Notes (optional)"
        value={form.notes}
        onChange={(e) => onChange({ ...form, notes: e.target.value })}
        className="w-full px-4 py-2.5 rounded-xl bg-slate-800 border border-slate-700 text-white placeholder-slate-400 focus:outline-none focus:border-emerald-500/50 text-sm min-h-[80px] resize-none"
      />
      {isCustomDisabled && (
        <p className="text-[11px] text-slate-400">
          Custom split is available once the bill has at least 3 members.
        </p>
      )}
      {form.split_type === "custom" && (
        <CustomSplitRows
          members={members}
          splits={customSplits}
          onChange={onCustomSplitsChange}
          expenseAmount={form.amount}
        />
      )}
    </div>
  );
}

//  Validation helpers

export function validateExpenseForm(form, customSplits) {
  if (!form.name.trim()) return 'Expense name is required';
  if (!form.amount || isNaN(form.amount) || Number(form.amount) <= 0) return 'Enter a valid amount';
  if (!form.paid_by) return 'Select who paid';
  if (form.split_type === 'custom') {
    const included = Object.keys(customSplits);
    if (included.length === 0) return 'Include at least one member in the split';
    const total = Object.values(customSplits).reduce((sum, v) => sum + Number(v || 0), 0);
    const diff = Math.abs(total - Number(form.amount));
    if (diff > SPLIT_TOLERANCE)
      return `Split total ${formatMoney(total)} must equal ${formatMoney(form.amount)}`;
  }
  return null;
}
