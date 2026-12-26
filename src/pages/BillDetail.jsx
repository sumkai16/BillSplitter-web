import { useState, useEffect, useCallback, useMemo, useRef } from "react";
import { useParams, useNavigate } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import PageNavbar, { BrandLogo } from "../components/PageNavbar";
import BillConfirm from "../components/BillConfirm";
import BillLateJoiners from "../components/BillLateJoiners";
import BillMenu from "../components/BillMenu";
import BalancesTab from "../components/bill/BalancesTab";
import CategoryChart from "../components/bill/CategoryChart";
import ExpensesTab from "../components/bill/ExpensesTab";
import MembersTab from "../components/bill/MembersTab";
import { Spinner } from "../components/bill/ui";
import { clearGuestSession, getGuestToken, guestLink, isGuestAnywhere, takeGuestLink } from "../lib/guestSession";
import { formatMoney } from "../lib/format";
import { firstNameOf, personKey, userMessage } from "../lib/people";
import { copyText, shareOrCopy } from "../lib/share";
import { supabase } from "../lib/supabase";
import { motion, AnimatePresence } from "framer-motion";
import { Archive, Check, Link2, LogOut, Pencil, Plus, Share2, Trash2, UserCircle, X } from "lucide-react";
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
  const [confirming, setConfirming] = useState(null); // "archive", "delete" or "leave"
  const [working, setWorking] = useState(false); // on what was just confirmed

  //  Inline bill
  const [editingBillName, setEditingBillName] = useState(false);
  const [billNameInput, setBillNameInput] = useState("");
  const [savingBillName, setSavingBillName] = useState(false);

  //  Fetch bill data

  const userId = user?.id;
  const loadedRef = useRef(null); // the bill now on screen
  const fetchBillData = useCallback(async () => {
    const linkToken = takeGuestLink(id);
    if (linkToken) await supabase.rpc("open_guest_link", { p_token: linkToken });
    const token = getGuestToken(id);
    if (!userId && !token) {
      navigate(isGuestAnywhere() ? "/join" : "/login");
      return;
    }

    const { data, error } = await supabase.rpc("get_bill", {
      p_bill: id,
      p_token: token,
    });

    if (error) {
      console.error("[fetchBillData]", error);
      // A weak signal must not throw anybody off a bill they are looking at.
      if (loadedRef.current === id) return;
    }
    if (error || !data) {
      if (!error && token) clearGuestSession(id); // removed from the bill, or expired
      toast.error(error ? "Couldn't load the bill. Check your internet and try again." : "Bill not found");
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
    loadedRef.current = id;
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

  const handleArchiveBill = async () => {
    setWorking(true);
    const { error } = await supabase
      .from("bills")
      .update({ status: "archived" })
      .eq("id", id);
    setWorking(false);
    if (error) {
      console.error("[handleArchiveBill]", error);
      return toast.error("Failed to archive");
    }
    toast.success("Bill archived");
    navigate("/dashboard");
  };

  const handleDeleteBill = async () => {
    setWorking(true);
    const { error } = await supabase.rpc("delete_bill", { p_bill: id });
    setWorking(false);
    if (error) {
      console.error("[handleDeleteBill]", error);
      return toast.error(userMessage(error));
    }
    toast.success("Bill deleted");
    navigate(bill.status === "archived" ? "/archive" : "/dashboard", { replace: true });
  };

  const handleLeaveBill = async () => {
    setWorking(true);
    const { error } = await supabase.rpc("leave_bill", { p_bill: id, p_token: guestToken });
    setWorking(false);
    if (error) {
      console.error("[handleLeaveBill]", error);
      setConfirming(null);
      return toast.error(userMessage(error), { duration: 6000 });
    }
    if (guestToken) clearGuestSession(id);
    toast.success("You left the bill");
    navigate(userId ? "/dashboard" : "/join", { replace: true });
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
  const startRename = () => {
    setBillNameInput(bill.name);
    setEditingBillName(true);
  };
  const menuItems = isHost
    ? [
        !isArchived && { label: "Rename bill", icon: Pencil, onSelect: startRename },
        !isArchived && { label: "Archive bill", icon: Archive, onSelect: () => setConfirming("archive") },
        { label: "Delete bill", icon: Trash2, danger: true, onSelect: () => setConfirming("delete") },
      ].filter(Boolean)
    : [{ label: "Leave bill", icon: LogOut, danger: true, onSelect: () => setConfirming("leave") }];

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
            <BrandLogo to={userId ? "/dashboard" : "/landing"} className={editingBillName ? "max-sm:hidden" : ""} />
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
                    if (isHost && !isArchived) startRename();
                  }}
                >
                  <h1 className="text-lg font-black text-white tracking-tight truncate transition-colors group-hover:text-emerald-50">
                    {bill.name}
                  </h1>
                  {isHost && !isArchived && (
                    <button type="button" aria-label="Rename bill" className="w-8 h-8 hidden sm:flex items-center justify-center rounded-md bg-transparent text-slate-400 transition-all sm:opacity-0 focus-visible:opacity-100 group-hover:opacity-100 group-hover:bg-slate-800/80 group-hover:text-emerald-400 flex-shrink-0">
                      <Pencil className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              )}
              
              {!editingBillName && (
                <div className="flex items-center gap-2.5 text-xs text-slate-400 font-medium">
                  <div className="flex items-center gap-1">
                    <UserCircle className="w-3 h-3 text-slate-400" />
                    <span className="whitespace-nowrap">
                      {members.length} {members.length === 1 ? "person" : "people"}{isArchived && " · Archived"}
                    </span>
                  </div>
                </div>
              )}
            </div>
          </div>
        }
        right={!editingBillName && <BillMenu items={menuItems} />}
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
                  className="-my-2 min-h-11 font-mono text-base font-bold tracking-widest text-white hover:text-emerald-300"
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

        {isHost && !isArchived && (
          <BillLateJoiners members={members} expenses={expenses} refresh={fetchBillData} />
        )}

        {guestToken && (
          <section aria-label="Your private link" className="flex flex-col gap-3 rounded-2xl border border-slate-800 bg-slate-900/60 p-4 sm:flex-row sm:items-center sm:justify-between sm:gap-6 sm:px-6">
            <p className="text-sm text-slate-300">
              Save your private link so you can open this bill on another phone. Don't share it: anyone who has it can use the bill as you.
            </p>
            <button
              onClick={() => copyText(guestLink(id, guestToken), "Private link copied. Keep it to yourself.")}
              className="inline-flex min-h-11 shrink-0 items-center justify-center gap-2 rounded-xl border border-slate-600 px-4 text-sm font-semibold text-white transition hover:border-slate-400 hover:bg-slate-800"
            >
              <Link2 className="h-4 w-4" />
              Copy my private link
            </button>
          </section>
        )}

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

            <motion.div
              key={activeTab}
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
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
        {confirming === "archive" && (
          <BillConfirm
            key="archive" title="Archive Bill?" icon={Archive} tone="amber"
            action="Yes, Archive" busyAction="Archiving..." busy={working}
            onConfirm={handleArchiveBill} onClose={() => setConfirming(null)}
          >
            Mark this bill as done? You can find it again under Archive.
          </BillConfirm>
        )}
        {confirming === "delete" && (
          <BillConfirm
            key="delete" title="Delete Bill?" icon={Trash2}
            action="Yes, Delete" busyAction="Deleting..." busy={working}
            onConfirm={handleDeleteBill} onClose={() => setConfirming(null)}
          >
            {expenses.length === 0
              ? "This bill has no expenses. "
              : <><strong className="text-white">{expenses.length} {expenses.length === 1 ? "expense" : "expenses"}</strong> will be lost for everyone on this bill. </>}
            This can't be undone.
          </BillConfirm>
        )}
        {confirming === "leave" && (
          <BillConfirm
            key="leave" title="Leave Bill?" icon={LogOut}
            action="Yes, Leave" busyAction="Leaving..." busy={working}
            onConfirm={handleLeaveBill} onClose={() => setConfirming(null)}
          >
            You won't see <strong className="text-white">{bill.name}</strong> anymore. To come back, you need a new invite.
          </BillConfirm>
        )}
      </AnimatePresence>

    </div>
  );
}
