import { useState } from "react";
import { AnimatePresence } from "framer-motion";
import CategoryIcon from "../CategoryIcon";
import ExpenseAddModal from "./ExpenseAddModal";
import ExpenseDetails from "./ExpenseDetails";
import { categoryOf } from "../../lib/categories";
import { formatDate, formatMoney } from "../../lib/format";
import { personKey, personName } from "../../lib/people";

// Equal is the usual way, so only the others are named.
const SPLIT_LABELS = { custom: "Custom split", items: "Split by item" };

/** The list of expenses, and the pop-ups to add, view, edit and delete one. */
export default function ExpensesTab({ canAddExpense, adding, onAddingChange, ...shared }) {
  const { members, expenses } = shared;
  const [openId, setOpenId] = useState(null);
  const openExpense = expenses.find((e) => e.id === openId);

  const getPayerName = (id) => personName(members.find((m) => personKey(m) === id));

  return (
    <div className="space-y-3">
      {expenses.length === 0 ? (
        <div className="rounded-2xl border border-slate-800 bg-slate-900 px-6 py-14 text-center">
          <p className="font-semibold text-white">No expenses yet</p>
          <p className="mt-1 text-sm text-slate-300">
            {canAddExpense ? "Add the first one to see who owes what." : "This bill is archived."}
          </p>
        </div>
      ) : (
        <ul className="divide-y divide-slate-800 overflow-hidden rounded-2xl border border-slate-800 bg-slate-900">
          {expenses.map((expense) => (
            <li
              key={expense.id}
              onClick={() => setOpenId(expense.id)}
              className="flex cursor-pointer items-center gap-3 p-4 transition-colors hover:bg-slate-800/60 sm:gap-4 sm:px-5"
            >
              <CategoryIcon category={categoryOf(expense)} className="h-11 w-11" />
              <div className="min-w-0 flex-1">
                <h3>
                  {/* Keyboard way in. The click itself is handled by the row. */}
                  <button type="button" className="block max-w-full truncate text-left font-semibold text-white">{expense.name}</button>
                </h3>
                <p className="mt-0.5 text-sm text-slate-400">
                  {[
                    `${getPayerName(expense.paid_by)} paid`,
                    formatDate(`${expense.expense_date}T00:00`),
                    SPLIT_LABELS[expense.split_type],
                  ].filter(Boolean).join(" · ")}
                </p>
              </div>
              <p className="shrink-0 text-lg font-semibold text-white">{formatMoney(expense.amount)}</p>
            </li>
          ))}
        </ul>
      )}

      <AnimatePresence>
        {adding && canAddExpense && <ExpenseAddModal {...shared} onClose={() => onAddingChange(false)} />}
      </AnimatePresence>
      <AnimatePresence>
        {openExpense && (
          <ExpenseDetails key={openId} {...shared} expense={openExpense} onClose={() => setOpenId(null)} />
        )}
      </AnimatePresence>
    </div>
  );
}
