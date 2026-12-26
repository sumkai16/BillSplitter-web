import { useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { ChevronRight, Clock, Pencil, Receipt, Trash2, User } from "lucide-react";
import toast from "react-hot-toast";
import ModalShell from "../ModalShell";
import { ExpenseFormFields, validateExpenseForm } from "./ExpenseForm";
import { ModalHeader } from "./ui";
import { CATEGORIES } from "../../lib/categories";
import { todayLocal } from "../../lib/date";
import { formatMoney } from "../../lib/format";
import { personKey, personName } from "../../lib/people";
import { distributeEqually } from "../../lib/split";
import { supabase } from "../../lib/supabase";

const newExpense = (paidBy = "") => ({
  name: "",
  amount: "",
  paid_by: paidBy,
  split_type: "equal",
  category: "other",
  expense_date: todayLocal(),
  notes: "",
});

/** The list of expenses, and the pop-ups to add, view, edit and delete one. */
export default function ExpensesTab({ bill, members, expenses, viewerId, isHost, isArchived, refresh, canAddExpense, adding, onAddingChange }) {
  //  Add expense modal
  const [expenseForm, setExpenseForm] = useState(() => newExpense(viewerId));
  const [customSplits, setCustomSplits] = useState({});
  const [addingExpense, setAddingExpense] = useState(false);

  //  Expense view/edit modal
  const [selectedExpense, setSelectedExpense] = useState(null);
  const [expenseModalMode, setExpenseModalMode] = useState("view"); // 'view' | 'edit'
  const [editExpenseForm, setEditExpenseForm] = useState(() => newExpense(viewerId));
  const [editCustomSplits, setEditCustomSplits] = useState({});
  const [expenseSplits, setExpenseSplits] = useState([]);
  const [savingExpense, setSavingExpense] = useState(false);
  const [deletingExpense, setDeletingExpense] = useState(false);

  const getPayerName = (id) => personName(members.find((m) => personKey(m) === id));

  //  Shared split insert helper
  const insertSplits = async (expenseId, form, splits) => {
    if (form.split_type === "equal") {
      const keys = members.map((m) => m.user_id || m.guest_id);
      const distributed = distributeEqually(form.amount, keys);

      const rows = members.map((m) => {
        const key = m.user_id || m.guest_id;
        return {
          expense_id: expenseId,
          user_id: key,
          amount: Number(distributed[key]),
        };
      });
      return supabase.from("expense_splits").insert(rows);
    } else {
      const rows = Object.entries(splits).map(([userId, amt]) => ({
        expense_id: expenseId,
        user_id: userId,
        amount: Number(amt),
      }));
      return supabase.from("expense_splits").insert(rows);
    }
  };

  const handleAddExpense = async () => {
    const validationError = validateExpenseForm(
      expenseForm,
      customSplits,
      members.length,
    );
    if (validationError) return toast.error(validationError);

    setAddingExpense(true);
    try {
      const { data: expense, error: expenseError } = await supabase
        .from("expenses")
        .insert({
          bill_id: bill.id,
          name: expenseForm.name.trim(),
          amount: Number(expenseForm.amount),
          paid_by: expenseForm.paid_by,
          split_type: expenseForm.split_type,
          category: expenseForm.category,
          expense_date: expenseForm.expense_date,
          notes: expenseForm.notes.trim()
        })
        .select()
        .single();
      if (expenseError) throw expenseError;

      const { error: splitError } = await insertSplits(
        expense.id,
        expenseForm,
        customSplits,
      );
      if (splitError) throw splitError;

      toast.success("Expense added");
      onAddingChange(false);
      setExpenseForm(newExpense(viewerId));
      setCustomSplits({});
      refresh();
    } catch (err) {
      console.error("[handleAddExpense]", err);
      toast.error(err.message || "Failed to add expense");
    } finally {
      setAddingExpense(false);
    }
  };

  const handleOpenExpense = async (expense) => {
    setSelectedExpense(expense);
    setExpenseModalMode('view');
    setEditExpenseForm({
      name: expense.name,
      amount: String(expense.amount),
      paid_by: expense.paid_by,
      split_type: expense.split_type,
      category: expense.category || "other",
      expense_date: expense.expense_date || new Date(expense.created_at).toISOString().split('T')[0],
      notes: expense.notes || "",
    });

    const { data: splits, error } = await supabase
      .from('expense_splits').select('*').eq('expense_id', expense.id);
    if (error) console.error('[handleOpenExpense] splits error:', error);

    setExpenseSplits(splits || []);

    // Always pre-fill editCustomSplits from DB so edit mode has data ready
    if (splits?.length > 0) {
      const filled = {};
      splits.forEach(s => { filled[s.user_id] = String(s.amount); });
      setEditCustomSplits(filled);
    } else {
      setEditCustomSplits({});
    }
  };
  const handleSaveExpense = async () => {
    const validationError = validateExpenseForm(
      editExpenseForm,
      editCustomSplits,
      members.length,
    );
    if (validationError) return toast.error(validationError);

    setSavingExpense(true);
    try {
      const { error: updateError } = await supabase
        .from("expenses")
        .update({
          name: editExpenseForm.name.trim(),
          amount: Number(editExpenseForm.amount),
          paid_by: editExpenseForm.paid_by,
          split_type: editExpenseForm.split_type,
          category: editExpenseForm.category,
          expense_date: editExpenseForm.expense_date,
          notes: editExpenseForm.notes.trim()
        })
        .eq("id", selectedExpense.id);
      if (updateError) throw updateError;

      const { error: deleteError } = await supabase
        .from("expense_splits")
        .delete()
        .eq("expense_id", selectedExpense.id);
      if (deleteError) throw deleteError;

      const { error: splitError } = await insertSplits(
        selectedExpense.id,
        editExpenseForm,
        editCustomSplits,
      );
      if (splitError) throw splitError;

      toast.success("Expense updated");
      setSelectedExpense(null);
      refresh();
    } catch (err) {
      console.error("[handleSaveExpense]", err);
      toast.error(err.message || "Failed to update expense");
    } finally {
      setSavingExpense(false);
    }
  };

  const handleDeleteExpense = async () => {
    if (!selectedExpense) return;
    setDeletingExpense(true);
    try {
      // Delete splits first (foreign key constraint)
      const { error: splitDeleteError } = await supabase
        .from("expense_splits")
        .delete()
        .eq("expense_id", selectedExpense.id);
      if (splitDeleteError) throw splitDeleteError;

      // Delete the expense itself
      const { error: expenseDeleteError } = await supabase
        .from("expenses")
        .delete()
        .eq("id", selectedExpense.id);
      if (expenseDeleteError) throw expenseDeleteError;

      toast.success("Expense deleted");
      setSelectedExpense(null);
      setExpenseModalMode("view");
      refresh();
    } catch (err) {
      console.error("[handleDeleteExpense]", err);
      toast.error("Failed to delete expense");
    } finally {
      setDeletingExpense(false);
    }
  };

  return (
    <div className="space-y-3">
        {expenses.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-slate-800/70 bg-slate-950/40 py-16 text-center">
            <div className="w-12 h-12 rounded-2xl bg-slate-900 border border-slate-800 flex items-center justify-center mx-auto mb-3">
              <Receipt className="w-5 h-5 text-slate-400" />
            </div>
            <p className="text-slate-400 text-sm">No expenses yet</p>
            <p className="text-slate-400 text-xs mt-1">
              {canAddExpense ? "Add the first one to see who owes what." : "The host can add them."}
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
                onClick={() => handleOpenExpense(expense)}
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
                         {expense.expense_date ? new Date(expense.expense_date).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }) : new Date(expense.created_at).toLocaleDateString()}
                      </span>
                      <span className="flex items-center gap-1.5 text-slate-400">
                         <User className="w-3.5 h-3.5" />
                         {getPayerName(expense.paid_by)}
                      </span>
                      <span className={`px-2 py-0.5 rounded-full ${expense.split_type === "equal" ? "bg-cyan-500/10 text-cyan-400" : "bg-purple-500/10 text-purple-400"}`}>
                         {expense.split_type === "equal" ? "Equal" : "Custom"}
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

      {/* ── Add Expense Modal ── */}
      <AnimatePresence>
        {adding && (
          <ModalShell label="Add Expense" onClose={() => onAddingChange(false)}>
            <ModalHeader
              title="Add Expense"
              onClose={() => onAddingChange(false)}
            />
            <ExpenseFormFields
              form={expenseForm}
              onChange={setExpenseForm}
              members={members}
              customSplits={customSplits}
              onCustomSplitsChange={setCustomSplits}
            />
            <button
              onClick={handleAddExpense}
              disabled={addingExpense}
              className="w-full mt-5 py-2.5 bg-emerald-500 hover:bg-emerald-400 text-black rounded-xl font-semibold text-sm transition disabled:opacity-50"
            >
              {addingExpense ? "Adding..." : "Add Expense"}
            </button>
          </ModalShell>
        )}
      </AnimatePresence>

      {/* ── Expense View / Edit Modal ── */}
      <AnimatePresence>
        {selectedExpense && (
          <ModalShell
            label="Expense"
            onClose={() => {
              setSelectedExpense(null);
              setExpenseModalMode("view");
            }}
          >
            <ModalHeader
              title={
                expenseModalMode === "delete"
                  ? "Delete Expense"
                  : expenseModalMode === "edit"
                    ? "Edit Expense"
                    : "Expense Details"
              }
              onClose={() => {
                setSelectedExpense(null);
                setExpenseModalMode("view");
              }}
            >
              {expenseModalMode === "view" && isHost && !isArchived && (
                <>
                  <button
                    onClick={() => setExpenseModalMode('edit')}
                    className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-700 hover:border-emerald-500/50 text-slate-400 hover:text-emerald-400 text-xs font-medium transition"
                  >
                    <Pencil className="w-3.5 h-3.5" />
                    Edit
                  </button>
                  <button
                    onClick={() => setExpenseModalMode('delete')}
                    aria-label="Delete expense"
                    className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-700 hover:border-rose-500/50 text-slate-400 hover:text-rose-400 text-xs font-medium transition"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </>
              )}
              {expenseModalMode === "edit" && (
                <button
                  onClick={() => setExpenseModalMode("view")}
                  className="text-xs text-slate-400 hover:text-slate-300 transition px-2"
                >
                  Cancel
                </button>
              )}
            </ModalHeader>

            {/* View mode */}
            {expenseModalMode === "view" && (
              <div className="space-y-4">
                <div className="bg-slate-800/60 rounded-xl p-4 border border-slate-700/40">
                  <div className="flex items-start justify-between">
                    <div>
                      <div className="flex items-center gap-2 mb-1">
                        <span className="text-lg" title={CATEGORIES[selectedExpense.category || 'other']?.label}>
                          {CATEGORIES[selectedExpense.category || 'other']?.icon}
                        </span>
                        <p className="font-semibold text-white">
                          {selectedExpense.name}
                        </p>
                      </div>
                      <p className="text-xs text-slate-400 mt-1">
                        {selectedExpense.expense_date ? new Date(selectedExpense.expense_date).toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' }) : new Date(selectedExpense.created_at).toLocaleDateString()}
                      </p>
                      <p className="text-xs text-slate-400 mt-1">
                        Paid by {getPayerName(selectedExpense.paid_by)} •{" "}
                        {selectedExpense.split_type === "equal"
                          ? "Split equally"
                          : "Custom split"}
                      </p>
                    </div>
                    <span className="text-xl font-bold text-emerald-400">
                      {formatMoney(selectedExpense.amount)}
                    </span>
                  </div>
                  {selectedExpense.notes && (
                    <div className="mt-4 pt-3 border-t border-slate-700/40 text-sm text-slate-300">
                      <p className="text-xs text-slate-400 mb-1 font-semibold uppercase tracking-wider">Notes</p>
                      {selectedExpense.notes}
                    </div>
                  )}
                </div>

                <div>
                  <p className="text-xs text-slate-400 mb-2">Split breakdown</p>
                  <div className="space-y-2">
                    {expenseSplits.length === 0 ? (
                      <p className="text-xs text-slate-400 text-center py-3">
                        No split data
                      </p>
                    ) : (
                      expenseSplits.map((split, i) => {
                        const memberName = getPayerName(split.user_id);
                        const percentage = Math.round(
                          (split.amount / selectedExpense.amount) * 100,
                        );
                        return (
                          <div key={i} className="flex items-center gap-3">
                            <div className="w-7 h-7 rounded-lg bg-gradient-to-br from-emerald-600 to-teal-600 flex items-center justify-center text-white font-bold text-xs flex-shrink-0">
                              {memberName?.charAt(0).toUpperCase()}
                            </div>
                            <div className="flex-1">
                              <div className="flex items-center justify-between mb-1">
                                <span className="text-xs text-slate-300">
                                  {memberName}
                                </span>
                                <span className="text-xs font-semibold text-white">
                                  {formatMoney(split.amount)}
                                </span>
                              </div>
                              <div className="h-1 bg-slate-800 rounded-full overflow-hidden">
                                <div
                                  className="h-full bg-emerald-500 rounded-full transition-all"
                                  style={{ width: `${percentage}%` }}
                                />
                              </div>
                            </div>
                          </div>
                        );
                      })
                    )}
                  </div>
                </div>
              </div>
            )}

            {/* Edit mode */}
            {expenseModalMode === "edit" && (
              <>
                <ExpenseFormFields
                  form={editExpenseForm}
                  onChange={setEditExpenseForm}
                  members={members}
                  customSplits={editCustomSplits}
                  onCustomSplitsChange={setEditCustomSplits}
                />
                <button
                  onClick={handleSaveExpense}
                  disabled={savingExpense}
                  className="w-full mt-5 py-2.5 bg-emerald-500 hover:bg-emerald-400 text-black rounded-xl font-semibold text-sm transition disabled:opacity-50"
                >
                  {savingExpense ? "Saving..." : "Save Changes"}
                </button>
              </>
            )}

            {/* Delete confirmation mode */}
            {expenseModalMode === "delete" && (
              <div className="space-y-4">
                <div className="rounded-xl bg-rose-950/30 border border-rose-500/20 p-5 text-center">
                  <div className="w-12 h-12 rounded-2xl bg-rose-950 border border-rose-500/30 flex items-center justify-center mx-auto mb-3">
                    <Trash2 className="w-5 h-5 text-rose-400" />
                  </div>
                  <p className="text-sm font-semibold text-white">Are you sure?</p>
                  <p className="text-xs text-slate-400 mt-2 leading-relaxed">
                    <span className="text-white font-medium">{selectedExpense?.name}</span>
                    {" — "}
                    <span className="text-rose-300 font-semibold">{formatMoney(selectedExpense?.amount)}</span>
                    <br />This will permanently remove this expense and all its splits.
                  </p>
                </div>
                <div className="flex gap-3">
                  <button
                    onClick={() => setExpenseModalMode("view")}
                    className="flex-1 py-2.5 rounded-xl border border-slate-700 text-slate-300 text-sm font-semibold hover:bg-slate-800 transition"
                  >
                    Cancel
                  </button>
                  <button
                    onClick={handleDeleteExpense}
                    disabled={deletingExpense}
                    className="flex-1 py-2.5 rounded-xl bg-rose-500 hover:bg-rose-400 text-white text-sm font-semibold transition disabled:opacity-50 flex items-center justify-center gap-2"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    {deletingExpense ? "Deleting..." : "Yes, Delete"}
                  </button>
                </div>
              </div>
            )}
          </ModalShell>
        )}
      </AnimatePresence>
    </div>
  );
}
