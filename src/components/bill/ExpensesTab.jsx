import { useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { ChevronRight, Clock, Receipt, User } from "lucide-react";
import ExpenseAddModal from "./ExpenseAddModal";
import ExpenseDetails from "./ExpenseDetails";
import { CATEGORIES } from "../../lib/categories";
import { formatDate, formatMoney } from "../../lib/format";
import { personKey, personName } from "../../lib/people";

const SPLIT_BADGES = {
  equal: { label: "Equal", color: "bg-cyan-500/10 text-cyan-400" },
  custom: { label: "Custom", color: "bg-purple-500/10 text-purple-400" },
  items: { label: "By item", color: "bg-amber-500/10 text-amber-400" },
};

/** The list of expenses, and the pop-ups to add, view, edit and delete one. */
export default function ExpensesTab({ canAddExpense, adding, onAddingChange, ...shared }) {
  const { members, expenses } = shared;
  const [openId, setOpenId] = useState(null);
  const openExpense = expenses.find((e) => e.id === openId);

  const getPayerName = (id) => personName(members.find((m) => personKey(m) === id));

  return (
    <div className="space-y-3">
        {expenses.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-slate-800/70 bg-slate-950/40 py-16 text-center">
            <div className="w-12 h-12 rounded-2xl bg-slate-900 border border-slate-800 flex items-center justify-center mx-auto mb-3">
              <Receipt className="w-5 h-5 text-slate-400" />
            </div>
            <p className="text-slate-400 text-sm">No expenses yet</p>
            <p className="text-slate-400 text-xs mt-1">
              {canAddExpense ? "Add the first one to see who owes what." : "This bill is archived."}
            </p>
          </div>
        ) : (
          <div className="space-y-3">
            {expenses.map((expense, i) => (
              <motion.div
                key={expense.id}
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: i * 0.04 }}
                onClick={() => setOpenId(expense.id)}
                className="group flex items-center gap-3 rounded-[26px] border border-slate-800/80 bg-slate-900/40 p-4 sm:gap-4 sm:p-5 transition-all duration-300 hover:border-emerald-500/40 hover:bg-slate-900/80 hover:shadow-[0_0_20px_rgba(16,185,129,0.05)] cursor-pointer"
              >
                <div className="flex h-11 w-11 flex-shrink-0 sm:h-14 sm:w-14 items-center justify-center rounded-2xl bg-slate-950 border border-slate-800 text-2xl group-hover:border-emerald-500/30 transition-colors" title={CATEGORIES[expense.category || 'other']?.label}>
                  {CATEGORIES[expense.category || 'other']?.icon}
                </div>
                
                <div className="flex-1 min-w-0">
                  <h4 className="text-base font-bold text-white group-hover:text-emerald-50 transition-colors">
                    {/* Keyboard way in. The click itself is handled by the card. */}
                    <button type="button" className="block max-w-full truncate text-left">{expense.name}</button>
                  </h4>
                  <div className="mt-1.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] font-semibold uppercase tracking-wider">
                      <span className="flex items-center gap-1.5 text-slate-400">
                         <Clock className="w-3.5 h-3.5" />
                         {formatDate(`${expense.expense_date}T00:00`)}
                      </span>
                      <span className="flex items-center gap-1.5 text-slate-400">
                         <User className="w-3.5 h-3.5" />
                         {getPayerName(expense.paid_by)}
                      </span>
                      <span className={`px-2 py-0.5 rounded-full ${SPLIT_BADGES[expense.split_type]?.color}`}>
                         {SPLIT_BADGES[expense.split_type]?.label}
                      </span>
                  </div>
                </div>

                <div className="flex items-center gap-3 flex-shrink-0 pl-2">
                  <div className="text-right">
                     <p className="text-lg font-black tracking-tight text-white group-hover:text-emerald-400 transition-colors">
                       {formatMoney(expense.amount)}
                     </p>
                  </div>
                  <div className="hidden h-8 w-8 items-center justify-center rounded-lg bg-slate-800/50 sm:flex text-slate-400 group-hover:bg-emerald-500/20 group-hover:text-emerald-400 transition-all">
                     <ChevronRight className="w-4 h-4" />
                  </div>
                </div>
              </motion.div>
            ))}
          </div>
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
