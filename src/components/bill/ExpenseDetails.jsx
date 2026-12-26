import { useCallback, useEffect, useState } from "react";
import { Pencil, Trash2 } from "lucide-react";
import toast from "react-hot-toast";
import ModalShell from "../ModalShell";
import { buildExpense, callRpc, draftFromExpense, errorText, readDetails } from "./ExpenseDraft";
import ExpenseForm from "./ExpenseForm";
import { ReceiptRetry, ReceiptThumb } from "./ReceiptPhoto";
import { ModalHeader } from "./ui";
import { CATEGORIES } from "../../lib/categories";
import { formatMoney } from "../../lib/format";
import { personKey, personName } from "../../lib/people";
import { toCents } from "../../lib/split";

const TITLES = { view: "Expense Details", edit: "Edit Expense", delete: "Delete Expense" };
const SPLIT_TEXT = { equal: "Split equally", custom: "Custom split", items: "Split by item" };
const LONG_DATE = new Intl.DateTimeFormat("en-US", { month: "long", day: "numeric", year: "numeric" });

function OrderedItems({ details, nameOf, memberCount }) {
  const { items, service_pct, tip, discount } = readDetails(details);
  const subtotal = items.reduce((sum, item) => sum + toCents(item.amount), 0);
  const extras = [
    [`Service charge (${service_pct}%)`, Math.round((subtotal * service_pct) / 100) / 100],
    ["Tip and fees", tip],
    ["Discount", -discount],
  ].filter(([, amount]) => amount !== 0);

  return (
    <div>
      <p className="mb-2 text-xs text-slate-400">Items</p>
      <ul aria-label="Items" className="space-y-2 text-sm">
        {items.map((item, i) => (
          <li key={i} className="flex justify-between gap-3">
            <span className="min-w-0 [overflow-wrap:anywhere]">
              <span className="block text-slate-200">{item.name}</span>
              <span className="block text-xs text-slate-400">
                {item.people.length === memberCount ? "Everyone" : item.people.map(nameOf).join(", ")}
              </span>
            </span>
            <span className="shrink-0 text-white">{formatMoney(item.amount)}</span>
          </li>
        ))}
        {extras.map(([label, amount]) => (
          <li key={label} className="flex justify-between gap-3 text-slate-400">
            <span>{label}</span>
            <span className="shrink-0">{formatMoney(amount)}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** The pop-up of one expense: see it, change it or delete it. */
export default function ExpenseDetails({ expense, bill, members, viewerId, isHost, isArchived, guestToken, refresh, onClose }) {
  const [mode, setMode] = useState("view"); // 'view' | 'edit' | 'delete'
  const [draft, setDraft] = useState(null);
  const [saving, setSaving] = useState(false);
  const [photoFailed, setPhotoFailed] = useState(null); // { image }
  const [receipt, setReceipt] = useState(undefined); // undefined while loading, null when it failed

  const canEdit = !isArchived && (isHost || expense.created_by === viewerId);
  const nameOf = (id) => personName(members.find((m) => personKey(m) === id));
  const addedBy = expense.created_by !== expense.paid_by
    && members.find((m) => personKey(m) === expense.created_by);
  const category = CATEGORIES[expense.category] || CATEGORIES.other;

  const loadReceipt = useCallback(async () => {
    try {
      setReceipt(await callRpc("get_receipt", { p_expense: expense.id, p_token: guestToken }));
    } catch (error) {
      console.error("[expenses] receipt", error);
      setReceipt(null);
    }
  }, [expense.id, guestToken]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- it is only set after the request
    if (expense.has_receipt) loadReceipt();
  }, [expense.has_receipt, loadReceipt]);

  const change = (patch) =>
    setDraft((d) => ({ ...d, ...(typeof patch === "function" ? patch(d) : patch) }));

  const save = async () => {
    const { error, expense: changed } = buildExpense(draft, members);
    if (error) return toast.error(error);

    setSaving(true);
    try {
      await callRpc("save_expense", {
        p_bill: bill.id, p_expense: changed, p_id: expense.id, p_token: guestToken,
      });
    } catch (err) {
      toast.error(errorText(err, "Couldn't save the changes. Check your internet and try again."));
      setSaving(false);
      return;
    }

    toast.success("Expense updated");
    try {
      if (draft.receipt !== undefined) {
        await callRpc("set_receipt", { p_expense: expense.id, p_image: draft.receipt, p_token: guestToken });
      }
      onClose();
    } catch (err) {
      console.error("[expenses] receipt", err);
      setPhotoFailed({ image: draft.receipt });
      setSaving(false);
    }
    refresh();
  };

  const remove = async () => {
    setSaving(true);
    try {
      await callRpc("delete_expense", { p_id: expense.id, p_token: guestToken });
      toast.success("Expense deleted");
      onClose();
      refresh();
    } catch (err) {
      toast.error(errorText(err, "Couldn't delete the expense. Check your internet and try again."));
      setSaving(false);
    }
  };

  const close = () => {
    if (!saving) onClose();
  };

  const headerButton =
    "flex min-h-11 min-w-11 items-center justify-center gap-1.5 rounded-lg border border-slate-700 px-3 text-xs font-medium text-slate-400 transition";

  return (
    <ModalShell label="Expense" onClose={close}>
      <ModalHeader title={TITLES[mode]} onClose={close}>
        {mode === "view" && canEdit && (
          <>
            <button
              type="button"
              onClick={() => {
                setDraft(draftFromExpense(expense));
                setMode("edit");
              }}
              className={`${headerButton} hover:border-emerald-500/50 hover:text-emerald-400`}
            >
              <Pencil className="h-3.5 w-3.5" />
              Edit
            </button>
            <button
              type="button"
              onClick={() => setMode("delete")}
              aria-label="Delete expense"
              className={`${headerButton} hover:border-rose-500/50 hover:text-rose-400`}
            >
              <Trash2 className="h-3.5 w-3.5" />
            </button>
          </>
        )}
        {mode === "edit" && !photoFailed && (
          <button
            type="button"
            onClick={() => setMode("view")}
            disabled={saving}
            className="min-h-11 px-2 text-xs text-slate-400 transition hover:text-slate-300"
          >
            Cancel
          </button>
        )}
      </ModalHeader>

      {mode === "view" && (
        <div className="space-y-4">
          <div className="rounded-xl border border-slate-700/40 bg-slate-800/60 p-4">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <div className="mb-1 flex items-center gap-2">
                  <span className="text-lg" title={category.label}>{category.icon}</span>
                  <p className="min-w-0 font-semibold text-white [overflow-wrap:anywhere]">{expense.name}</p>
                </div>
                <p className="mt-1 text-xs text-slate-400">
                  {LONG_DATE.format(new Date(`${expense.expense_date}T00:00`))}
                </p>
                <p className="mt-1 text-xs text-slate-400">
                  Paid by {nameOf(expense.paid_by)} • {SPLIT_TEXT[expense.split_type]}
                </p>
                {addedBy && <p className="mt-1 text-xs text-slate-400">Added by {personName(addedBy)}</p>}
              </div>
              <span className="shrink-0 text-xl font-bold text-emerald-400">{formatMoney(expense.amount)}</span>
            </div>
            {expense.notes && (
              <div className="mt-4 whitespace-pre-line border-t border-slate-700/40 pt-3 text-sm text-slate-300 [overflow-wrap:anywhere]">
                <p className="mb-1 text-xs font-semibold uppercase tracking-wider text-slate-400">Notes</p>
                {expense.notes}
              </div>
            )}
          </div>

          {expense.has_receipt && (
            <div className="flex items-center gap-3 text-sm text-slate-400">
              {receipt ? (
                <>
                  <ReceiptThumb image={receipt} />
                  Receipt (tap to see it large)
                </>
              ) : receipt === undefined ? (
                "Loading the receipt..."
              ) : (
                <>
                  Couldn&apos;t load the receipt.
                  <button
                    type="button"
                    onClick={() => {
                      setReceipt(undefined);
                      loadReceipt();
                    }}
                    className="min-h-11 px-2 font-semibold text-emerald-400"
                  >
                    Try again
                  </button>
                </>
              )}
            </div>
          )}

          {expense.split_type === "items" && (
            <OrderedItems details={expense.details} nameOf={nameOf} memberCount={members.length} />
          )}

          <div>
            <p className="mb-2 text-xs text-slate-400">Split breakdown</p>
            <div className="space-y-2">
              {expense.expense_splits.length === 0 && (
                <p className="py-3 text-center text-xs text-slate-400">No split data</p>
              )}
              {expense.expense_splits.map((split) => (
                <div key={split.id} className="flex items-center gap-3">
                  <div className="flex h-7 w-7 flex-shrink-0 items-center justify-center rounded-lg bg-gradient-to-br from-emerald-600 to-teal-600 text-xs font-bold text-white">
                    {nameOf(split.user_id).charAt(0).toUpperCase()}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="mb-1 flex items-center justify-between gap-3">
                      <span className="truncate text-xs text-slate-300">{nameOf(split.user_id)}</span>
                      <span className="text-xs font-semibold text-white">{formatMoney(split.amount)}</span>
                    </div>
                    <div className="h-1 overflow-hidden rounded-full bg-slate-800">
                      <div
                        className="h-full rounded-full bg-emerald-500"
                        style={{ width: `${Math.round((split.amount / expense.amount) * 100)}%` }}
                      />
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {mode === "edit" && (photoFailed ? (
        <ReceiptRetry
          expenseId={expense.id}
          image={photoFailed.image}
          guestToken={guestToken}
          onDone={() => {
            onClose();
            refresh();
          }}
        />
      ) : (
        <ExpenseForm
          draft={draft}
          onChange={change}
          members={members}
          saving={saving}
          onSubmit={save}
          submitLabel="Save Changes"
          savedReceipt={receipt}
          hasReceipt={expense.has_receipt}
        />
      ))}

      {mode === "delete" && (
        <div className="space-y-4">
          <div className="rounded-xl border border-rose-500/20 bg-rose-950/30 p-5 text-center">
            <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-2xl border border-rose-500/30 bg-rose-950">
              <Trash2 className="h-5 w-5 text-rose-400" />
            </div>
            <p className="text-sm font-semibold text-white">Are you sure?</p>
            <p className="mt-2 text-xs leading-relaxed text-slate-400 [overflow-wrap:anywhere]">
              <span className="font-medium text-white">{expense.name}</span>
              {" — "}
              <span className="font-semibold text-rose-300">{formatMoney(expense.amount)}</span>
              <br />This will permanently remove this expense and all its splits.
            </p>
          </div>
          <div className="flex gap-3">
            <button
              type="button"
              onClick={() => setMode("view")}
              disabled={saving}
              className="min-h-11 flex-1 rounded-xl border border-slate-700 text-sm font-semibold text-slate-300 transition hover:bg-slate-800"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={remove}
              disabled={saving}
              className="flex min-h-11 flex-1 items-center justify-center gap-2 rounded-xl bg-rose-500 text-sm font-semibold text-white transition hover:bg-rose-400 disabled:opacity-50"
            >
              <Trash2 className="h-3.5 w-3.5" />
              {saving ? "Deleting..." : "Yes, Delete"}
            </button>
          </div>
        </div>
      )}
    </ModalShell>
  );
}
