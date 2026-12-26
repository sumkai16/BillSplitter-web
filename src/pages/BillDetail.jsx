import { useState, useEffect, useCallback, useMemo } from "react";
import { useParams, useNavigate } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import PageNavbar, { BrandLogo } from "../components/PageNavbar";
import ModalShell from "../components/ModalShell";
import BalancesTab from "../components/bill/BalancesTab";
import CategoryChart from "../components/bill/CategoryChart";
import ExpensesTab from "../components/bill/ExpensesTab";
import MembersTab from "../components/bill/MembersTab";
import { Spinner } from "../components/bill/ui";
import { clearGuestSession, getGuestToken, isGuestAnywhere, takeGuestLink } from "../lib/guestSession";
import { formatMoney } from "../lib/format";
import { firstNameOf, personKey } from "../lib/people";
import { copyText, shareOrCopy } from "../lib/share";
import { supabase } from "../lib/supabase";
import { motion, AnimatePresence } from "framer-motion";
import { Archive, Check, Pencil, Plus, Share2, UserCircle, X } from "lucide-react";
import toast, { Toaster } from "react-hot-toast";
import { calculateBalances, calculateSettlements } from "../utils/settlement";

const TOAST_STYLE = {
  style: {
    background: "#1e293b",
    color: "#fff",
    border: "1px solid #334155",
    fontSize: "13px",
  },
};

export default function BillDetail() {
  const { id } = useParams();
  const { user } = useAuth();
  const navigate = useNavigate();

  //  Bill & member
  const [bill, setBill] = useState(null);
  const [members, setMembers] = useState([]);
  const [expenses, setExpenses] = useState([]);
  const [payments, setPayments] = useState([]);
  const [viewerId, setViewerId] = useState(null); // profile id, or guest id for guests
  const [guestToken, setGuestToken] = useState(null); // only when viewing as a guest
  const [loading, setLoading] = useState(true);
  const [isHost, setIsHost] = useState(false);

  //  UI
  const [activeTab, setActiveTab] = useState("expenses");
  const [addingExpense, setAddingExpense] = useState(false); // the Add Expense pop-up
  const [archiving, setArchiving] = useState(false);

  //  Inline bill
  const [editingBillName, setEditingBillName] = useState(false);
  const [billNameInput, setBillNameInput] = useState("");
  const [savingBillName, setSavingBillName] = useState(false);

  const [showArchiveConfirm, setShowArchiveConfirm] = useState(false);

  //  Fetch bill data

  const userId = user?.id;
  const fetchBillData = useCallback(async () => {
    takeGuestLink(id);
    const token = getGuestToken(id);
    if (!userId && !token) {
      navigate(isGuestAnywhere() ? "/join" : "/login");
      return;
    }

    const { data, error } = await supabase.rpc("get_bill", {
      p_bill: id,
      p_token: token,
    });

    if (error || !data) {
      if (error) console.error("[fetchBillData]", error);
      else if (token) clearGuestSession(id); // removed from the bill, or expired
      toast.error("Bill not found");
      navigate(userId ? "/dashboard" : "/join");
      return;
    }

    setBill(data.bill);
    setIsHost(data.bill.host_id === userId);
    setMembers(data.members);
    setExpenses(data.expenses);
    setPayments(data.payments);
    setViewerId(data.viewer_id);
    setGuestToken(data.viewer_id === userId ? null : token);
    setLoading(false);
  }, [id, userId, navigate]);

  useEffect(() => {
    fetchBillData();
    // Other people change the bill too, so refresh when coming back to this tab.
    const refresh = () => {
      if (document.visibilityState === "visible") fetchBillData();
    };
    document.addEventListener("visibilitychange", refresh);
    return () => document.removeEventListener("visibilitychange", refresh);
  }, [fetchBillData]);

  //  Derived values

  const totalExpenses = expenses.reduce((sum, e) => sum + Number(e.amount), 0);

  const balances = useMemo(() => calculateBalances(members, expenses, payments), [members, expenses, payments]);
  const settlements = useMemo(() => calculateSettlements(balances), [balances]);

  //  Handlers

  const confirmArchiveBill = () => {
    setShowArchiveConfirm(true);
  };

  const handleArchiveBill = async () => {
    setArchiving(true);
    const { error } = await supabase
      .from("bills")
      .update({ status: "archived" })
      .eq("id", id);
    if (error) {
      console.error("[handleArchiveBill]", error);
      toast.error("Failed to archive");
      setArchiving(false);
    } else {
      toast.success("Bill archived");
      setShowArchiveConfirm(false);
      setTimeout(() => navigate("/dashboard"), 1000);
    }
  };

  const handleSaveBillName = async () => {
    if (!billNameInput.trim()) return toast.error("Bill name is required");
    setSavingBillName(true);
    const { error } = await supabase
      .from("bills")
      .update({ name: billNameInput.trim() })
      .eq("id", id);
    if (error) {
      console.error("[handleSaveBillName]", error);
      toast.error("Failed to rename bill");
    } else {
      setBill((prev) => ({ ...prev, name: billNameInput.trim() }));
      setEditingBillName(false);
      toast.success("Bill renamed");
    }
    setSavingBillName(false);
  };

  const shareInvite = () => {
    const url = `${window.location.origin}/join?code=${bill.code}`;
    return shareOrCopy(
      { title: bill.name, text: `Join "${bill.name}" on Splitify`, url, copy: url },
      "Invite link copied",
    );
  };

  // ─── Render ───────────────────────────────────────────────────────────────

  if (loading) return <Spinner />;

  const isArchived = bill.status === "archived";
  const debts = settlements.filter((s) => personKey(s.from) === viewerId);
  const credits = settlements.filter((s) => personKey(s.to) === viewerId);
  const mine = debts.length ? debts : credits;
  const mineTotal = mine.reduce((sum, s) => sum + s.amount, 0);
  let headline = "You're all settled up";
  if (expenses.length === 0) headline = "No expenses yet";
  else if (debts.length === 1) headline = `You owe ${firstNameOf(debts[0].to)} ${formatMoney(mineTotal)}`;
  else if (debts.length > 1) headline = `You owe ${formatMoney(mineTotal)}`;
  else if (credits.length === 1) headline = `${firstNameOf(credits[0].from)} owes you ${formatMoney(mineTotal)}`;
  else if (credits.length > 1) headline = `You are owed ${formatMoney(mineTotal)}`;

  const canAddExpense = !isArchived;
  const openAddExpense = () => {
    setActiveTab("expenses");
    setAddingExpense(true);
  };
  // What every tab gets. refresh() reloads the bill from the server.
  const shared = {
    bill, members, expenses, payments, viewerId, guestToken, isHost, isArchived,
    userId: guestToken ? null : userId, // null for guests
    refresh: fetchBillData,
  };

  return (
    <div className="min-h-screen bg-[#050816] text-white">
      <Toaster position="top-center" toastOptions={TOAST_STYLE} />

      {/* Ambient Neon Blobs */}
      <div className="pointer-events-none fixed inset-0 overflow-hidden">
        <div className="absolute left-0 top-0 h-[28rem] w-[28rem] bg-emerald-500/12 blur-[140px]" />
        <div className="absolute right-0 top-16 h-[24rem] w-[24rem] bg-cyan-500/10 blur-[120px]" />
        <div className="absolute bottom-0 left-1/3 h-[20rem] w-[20rem] bg-emerald-300/8 blur-[120px]" />
      </div>

      <PageNavbar
        sticky
        left={
          <div className="flex items-center gap-3 min-w-0 sm:gap-4">
            <BrandLogo to="/dashboard" className={editingBillName ? "max-sm:hidden" : ""} />
            <span className="hidden sm:block w-px h-8 bg-slate-800/80" />
            {/* Bill Info */}
            <div className="min-w-0 flex flex-col justify-center">
              {/* Bill name — seamless inline edit */}
              {editingBillName ? (
                <div className="flex items-center gap-2 mt-0.5">
                  <input
                    type="text"
                    value={billNameInput}
                    onChange={(e) => setBillNameInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") handleSaveBillName();
                      if (e.key === "Escape") setEditingBillName(false);
                    }}
                    autoFocus
                    className="bg-slate-900/80 border border-emerald-500/50 rounded-xl px-3 py-1.5 text-lg font-bold text-white tracking-tight focus:outline-none focus:ring-2 focus:ring-emerald-500/20 w-full min-w-0 shadow-inner sm:w-64"
                    aria-label="Bill name"
                  />
                  <button
                    onClick={handleSaveBillName}
                    disabled={savingBillName}
                    aria-label="Save name"
                    className="w-10 h-10 shrink-0 flex items-center justify-center rounded-lg bg-emerald-500 hover:bg-emerald-400 text-black transition shadow-sm disabled:opacity-50"
                  >
                    <Check className="w-4 h-4" />
                  </button>
                  <button
                    onClick={() => setEditingBillName(false)}
                    aria-label="Cancel rename"
                    className="w-10 h-10 shrink-0 flex items-center justify-center rounded-lg border border-slate-800 hover:bg-slate-800/50 text-slate-400 hover:text-white transition"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              ) : (
                <div 
                  className={`flex items-center gap-2 min-w-0 group mt-0.5 ${isHost && !isArchived ? "cursor-pointer" : ""}`}
                  onClick={() => {
                    if (isHost && !isArchived) {
                      setBillNameInput(bill.name);
                      setEditingBillName(true);
                    }
                  }}
                >
                  <h1 className="text-lg font-black text-white tracking-tight truncate transition-colors group-hover:text-emerald-50">
                    {bill.name}
                  </h1>
                  {isHost && !isArchived && (
                    <button type="button" aria-label="Rename bill" className="w-8 h-8 flex items-center justify-center rounded-md bg-transparent text-slate-400 transition-all sm:opacity-0 focus-visible:opacity-100 group-hover:opacity-100 group-hover:bg-slate-800/80 group-hover:text-emerald-400 flex-shrink-0">
                      <Pencil className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              )}
              
              {!editingBillName && (
                <div className="flex items-center gap-2.5 text-xs text-slate-400 font-medium">
                  <div className="flex items-center gap-1">
                    <UserCircle className="w-3 h-3 text-slate-400" />
                    <span>{members.length} {members.length === 1 ? "person" : "people"}</span>
                  </div>
                </div>
              )}
            </div>
          </div>
        }
        right={
          <div className="flex items-center gap-3">
            {isHost && !isArchived && (
              <button
                onClick={confirmArchiveBill}
                disabled={archiving}
                aria-label="Archive"
                className="group flex h-10 items-center gap-2 px-3 sm:px-3.5 rounded-xl bg-slate-900/50 border border-slate-800 text-slate-400 hover:border-amber-500/40 hover:bg-amber-500/10 hover:text-amber-400 text-sm font-semibold transition-all shadow-sm disabled:opacity-40"
              >
                <Archive className="w-4 h-4 group-hover:-translate-y-0.5 transition-transform" />
                <span className="hidden sm:inline">{archiving ? "..." : "Archive"}</span>
              </button>
            )}
            
            {isArchived && (
              <span className="rounded-full border border-slate-700 px-3 py-1.5 text-xs font-semibold text-slate-300">
                Archived
              </span>
            )}
          </div>
        }
      />
      {/* Page content */}
      <div className="relative max-w-6xl mx-auto px-4 pt-5 pb-28 space-y-4 sm:px-6 sm:py-8 sm:space-y-6">
        {/* Where the viewer stands, then how to invite people */}
        <section className="flex flex-col gap-5 rounded-3xl border border-slate-800 bg-slate-900/70 p-5 sm:p-8 lg:flex-row lg:items-center lg:justify-between">
          <div className="min-w-0">
            <h2
              className={`text-2xl font-bold tracking-tight text-balance [overflow-wrap:anywhere] sm:text-3xl ${
                debts.length ? "text-rose-300" : credits.length ? "text-emerald-300" : "text-white"
              }`}
            >
              {headline}
            </h2>
            {mine.length > 1 && (
              <p className="mt-2 text-sm text-slate-200">
                {mine.map((s) => `${firstNameOf(debts.length ? s.to : s.from)} ${formatMoney(s.amount)}`).join(" · ")}
              </p>
            )}
            <p className="mt-2 text-sm text-slate-400">
              Total spent {formatMoney(totalExpenses)} · {expenses.length} {expenses.length === 1 ? "expense" : "expenses"}
            </p>
            {mine.length > 0 && activeTab !== "balances" && (
              <button
                onClick={() => setActiveTab("balances")}
                className="mt-4 min-h-11 rounded-xl border border-slate-600 px-4 text-sm font-semibold text-white transition hover:border-slate-400 hover:bg-slate-800"
              >
                Settle up
              </button>
            )}
          </div>

          {!isArchived && (
            <div className="flex shrink-0 items-center justify-between gap-3 rounded-2xl bg-slate-950/60 p-3 pl-4">
              <div>
                <p className="text-xs text-slate-400">Invite code</p>
                <button
                  onClick={() => copyText(bill.code, "Code copied")}
                  title="Copy code"
                  className="font-mono text-base font-bold tracking-widest text-white hover:text-emerald-300"
                >
                  {bill.code}
                </button>
              </div>
              <button
                onClick={shareInvite}
                className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-slate-800 px-4 text-sm font-semibold text-white transition hover:bg-slate-700"
              >
                <Share2 className="h-4 w-4" />
                Share link
              </button>
            </div>
          )}
        </section>

        <div className={`grid grid-cols-[minmax(0,1fr)] gap-6 ${expenses.length > 0 ? "lg:grid-cols-[minmax(0,1fr)_320px]" : ""}`}>
          {/* Main column */}
          <div className="space-y-4">
            <div className="flex items-center justify-between gap-4">
              <div className="grid w-full grid-cols-3 items-center gap-1 rounded-2xl border border-slate-800 bg-slate-950/60 p-1.5 sm:flex sm:w-auto">
                {["expenses", "members", "balances"].map((tab) => (
                  <button
                    key={tab}
                    onClick={() => setActiveTab(tab)}
                    className={`min-h-11 whitespace-nowrap px-1 rounded-[14px] text-[13px] font-semibold transition-colors sm:px-5 sm:text-sm duration-300 ${activeTab === tab
                      ? "bg-slate-800 text-emerald-400 shadow-[0_0_15px_rgba(0,0,0,0.3)] border border-slate-700/50"
                      : "text-slate-400 hover:text-white hover:bg-slate-800/30"
                      }`}
                  >
                    {tab === "expenses"
                      ? `Expenses (${expenses.length})`
                      : tab === "members"
                        ? `Members (${members.length})`
                        : "Balances"}
                  </button>
                ))}
              </div>
              {canAddExpense && (
                <button
                  onClick={openAddExpense}
                  className="hidden min-h-12 items-center gap-2 rounded-2xl bg-emerald-500 px-5 text-sm font-bold text-black transition hover:bg-emerald-400 sm:inline-flex"
                >
                  <Plus className="h-4 w-4" />
                  Add Expense
                </button>
              )}
            </div>

            <AnimatePresence mode="wait">
              <motion.div
                key={activeTab}
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -8 }}
                transition={{ duration: 0.15 }}
              >
                {activeTab === "expenses" && (
                  <ExpensesTab {...shared} canAddExpense={canAddExpense} adding={addingExpense} onAddingChange={setAddingExpense} />
                )}
                {activeTab === "members" && <MembersTab {...shared} />}
                {activeTab === "balances" && (
                  <BalancesTab {...shared} balances={balances} settlements={settlements} />
                )}
              </motion.div>
            </AnimatePresence>
          </div>

          {/* Side column */}
          <div className="space-y-4">
            {/* Category Analytics */}
            {expenses.length > 0 && <CategoryChart expenses={expenses} totalExpenses={totalExpenses} />}
          </div>
        </div>
      </div>
      {/* On phones the main action stays within reach of the thumb */}
      {canAddExpense && activeTab === "expenses" && (
        <div className="fixed inset-x-0 bottom-0 z-40 border-t border-slate-800 bg-[#050816] px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:hidden">
          <button
            onClick={openAddExpense}
            className="flex min-h-12 w-full items-center justify-center gap-2 rounded-2xl bg-emerald-500 text-base font-bold text-black active:bg-emerald-400"
          >
            <Plus className="h-5 w-5" />
            Add Expense
          </button>
        </div>
      )}

      <AnimatePresence>
        {showArchiveConfirm && (
          <ModalShell label="Archive bill" onClose={() => setShowArchiveConfirm(false)}>
            <div className="rounded-xl bg-amber-950/30 border border-amber-500/20 p-5 text-center mb-6">
              <div className="w-12 h-12 rounded-2xl bg-amber-950 border border-amber-500/30 flex items-center justify-center mx-auto mb-3">
                <Archive className="w-5 h-5 text-amber-400" />
              </div>
              <h2 className="text-xl font-semibold text-white mb-2">Archive Bill?</h2>
              <p className="text-sm text-slate-400 leading-relaxed">
                Mark this bill as done and archive it? <br />
                It will be hidden from the active workspace.
              </p>
            </div>
            <div className="flex gap-3">
              <button
                onClick={() => setShowArchiveConfirm(false)}
                disabled={archiving}
                className="flex-1 py-2.5 rounded-xl border border-slate-700 text-slate-300 text-sm font-semibold hover:bg-slate-800 transition disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                onClick={handleArchiveBill}
                disabled={archiving}
                className="flex-1 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-black text-sm font-semibold transition disabled:opacity-50 flex items-center justify-center gap-2"
              >
                {archiving ? "Archiving..." : "Yes, Archive"}
              </button>
            </div>
          </ModalShell>
        )}
      </AnimatePresence>

    </div>
  );
}
