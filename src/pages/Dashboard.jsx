import { useEffect, useMemo, useState } from "react";
import { motion } from "framer-motion";
import toast, { Toaster } from "react-hot-toast";
import { useNavigate } from "react-router-dom";
import { Plus, Receipt, Search, User } from "lucide-react";
import { useAuth } from "../context/AuthContext";
import PageNavbar, { BrandLogo, NavbarButton } from "../components/PageNavbar";
import UpgradeModal from "../components/UpgradeModal";
import { useLimits } from "../hooks/useLimits";
import ModalShell from "../components/ModalShell";
import { formatDate, formatMoney } from "../lib/format";
import { supabase } from "../lib/supabase";

const TOAST_STYLE = {
  style: {
    background: "#1e293b",
    color: "#fff",
    border: "1px solid #334155",
    fontSize: "13px",
  },
};

const SEARCH_FROM = 5; // search and sorting only appear once there are this many bills

function generateCode() {
  const chars = "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789";
  return Array.from(
    { length: 8 },
    () => chars[crypto.getRandomValues(new Uint32Array(1))[0] % chars.length],
  ).join("");
}

function Balance({ bill }) {
  if (bill.net <= -0.01)
    return <span className="font-semibold text-rose-300">You owe {formatMoney(-bill.net)}</span>;
  if (bill.net >= 0.01)
    return <span className="font-semibold text-emerald-300">You are owed {formatMoney(bill.net)}</span>;
  return (
    <span className="text-slate-400">{Number(bill.total) === 0 ? "No expenses yet" : "Settled up"}</span>
  );
}

function PlanUsage({ used, limit, onSeePremium }) {
  const atLimit = used >= limit;
  return (
    <section aria-label="Plan usage" className="mt-8 flex flex-wrap items-center gap-x-6 gap-y-3 border-t border-slate-800 pt-5 text-sm">
      <p className={atLimit ? "text-rose-300" : "text-slate-400"}>
        {used} / {limit} bills created this month
      </p>
      <div className="h-2 min-w-24 max-w-56 flex-1 overflow-hidden rounded-full bg-slate-800">
        <div
          className={`h-full rounded-full ${atLimit ? "bg-rose-400" : "bg-emerald-400"}`}
          style={{ width: `${Math.min((used / limit) * 100, 100)}%` }}
        />
      </div>
      <button onClick={onSeePremium} className="min-h-11 font-semibold text-amber-300 transition hover:text-amber-200">
        See Premium
      </button>
    </section>
  );
}

export default function Dashboard() {
  const { user, signOut } = useAuth();
  const navigate = useNavigate();
  const [firstName, setFirstName] = useState("");
  const [bills, setBills] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);

  const [showCreateBill, setShowCreateBill] = useState(false);
  const [billName, setBillName] = useState("");
  const [billCode, setBillCode] = useState(() => generateCode());
  const [billLoading, setBillLoading] = useState(false);

  const [billSearch, setBillSearch] = useState("");
  const [billSort, setBillSort] = useState("newest");

  const { isStandard, billsThisMonth, billLimit, canCreateBill, refetchLimits } = useLimits(user?.id);
  const [showUpgradeModal, setShowUpgradeModal] = useState(false);

  const userId = user?.id;
  useEffect(() => {
    if (!userId) return;
    let cancelled = false;

    const load = async () => {
      const [profile, myBills] = await Promise.all([
        supabase.from("profiles").select("first_name").eq("id", userId).single(),
        supabase.rpc("my_bills"),
      ]);
      if (cancelled) return;
      if (profile.error) console.error("[Dashboard] profile error:", profile.error);
      else setFirstName(profile.data.first_name);
      if (myBills.error) console.error("[Dashboard] bills error:", myBills.error);
      else setBills(myBills.data);
      setLoadError(Boolean(myBills.error));
      setLoading(false);
    };

    load();
    return () => {
      cancelled = true;
    };
  }, [userId]);

  const resetCreateBillForm = () => {
    setBillName("");
    setBillCode(generateCode());
  };

  const handleOpenCreateBill = () => {
    if (canCreateBill) setShowCreateBill(true);
    else setShowUpgradeModal(true);
  };

  const handleCreateBill = async () => {
    if (billLoading) return;
    if (!billName.trim()) return toast.error("Bill name is required");

    setBillLoading(true);
    const { data: bill, error } = await supabase
      .from("bills")
      .insert({ name: billName.trim(), code: billCode, host_id: userId, status: "active" })
      .select("id")
      .single();
    setBillLoading(false);

    if (error) {
      console.error("[Dashboard] create bill error:", error);
      toast.error(error.code === "P0001" ? error.message : "Failed to create bill");
      return;
    }
    toast.success("Bill created");
    navigate(`/bills/${bill.id}`);
  };

  const handleArchiveBill = async (event, billId) => {
    event.stopPropagation();
    const { error } = await supabase.from("bills").update({ status: "archived" }).eq("id", billId);
    if (error) {
      console.error("[Dashboard] archive bill error:", error);
      toast.error("Failed to archive bill");
      return;
    }
    toast.success("Bill archived");
    setBills((prev) => prev.filter((bill) => bill.id !== billId));
    refetchLimits();
  };

  const owe = bills.reduce((sum, bill) => sum + Math.max(-bill.net, 0), 0);
  const owed = bills.reduce((sum, bill) => sum + Math.max(bill.net, 0), 0);

  const visibleBills = useMemo(() => {
    const search = billSearch.trim().toLowerCase();
    return bills
      .filter((bill) => bill.name.toLowerCase().includes(search))
      .sort((a, b) =>
        billSort === "newest"
          ? new Date(b.created_at) - new Date(a.created_at)
          : new Date(a.created_at) - new Date(b.created_at),
      );
  }, [bills, billSearch, billSort]);

  if (!user) return null;

  return (
    <div className="min-h-screen bg-[#050816] text-white">
      <Toaster position="top-center" toastOptions={TOAST_STYLE} />

      <PageNavbar
        left={<BrandLogo to="/dashboard" />}
        right={
          <>
            <NavbarButton onClick={() => navigate("/archive")}>Archive</NavbarButton>
            <NavbarButton onClick={() => navigate("/profile")} aria-label="Profile" title="Profile" className="h-[42px]">
              <User className="h-4 w-4" />
            </NavbarButton>
            <NavbarButton onClick={signOut} tone="danger">
              Sign out
            </NavbarButton>
          </>
        }
      />

      <main className="mx-auto max-w-6xl px-4 py-6 sm:px-8 sm:py-10">
        {loading ? (
          <div className="flex min-h-[50vh] items-center justify-center">
            <div className="h-10 w-10 animate-spin rounded-full border-4 border-emerald-400 border-t-transparent" />
          </div>
        ) : (
          <>
            <div className="flex flex-col gap-5 md:flex-row md:items-end md:justify-between">
              <div>
                <h1 className="text-3xl font-bold tracking-tight sm:text-4xl">Hi, {firstName || "there"}</h1>
                <p className="mt-2 text-base text-slate-300">
                  {owe >= 0.01 && <>You owe <strong className="text-rose-300">{formatMoney(owe)}</strong></>}
                  {owe >= 0.01 && owed >= 0.01 && " and "}
                  {owed >= 0.01 && <>{owe >= 0.01 ? "you" : "You"} are owed <strong className="text-emerald-300">{formatMoney(owed)}</strong></>}
                  {owe < 0.01 && owed < 0.01 && (bills.length ? "You're all settled up." : "Create a bill, or join one with an invite code.")}
                </p>
              </div>
              <div className="grid grid-cols-2 gap-3 md:flex">
                <button
                  onClick={handleOpenCreateBill}
                  className="inline-flex min-h-12 items-center justify-center gap-2 rounded-2xl bg-emerald-500 px-5 text-sm font-bold text-black transition hover:bg-emerald-400"
                >
                  <Plus className="h-4 w-4" />
                  New Bill
                </button>
                <button
                  onClick={() => navigate("/join")}
                  className="min-h-12 rounded-2xl border border-slate-700 px-5 text-sm font-semibold text-slate-200 transition hover:border-slate-500 hover:bg-slate-900"
                >
                  Join a Bill
                </button>
              </div>
            </div>

            <div className="mb-4 mt-8 flex flex-wrap items-center justify-between gap-3">
              <h2 className="text-lg font-semibold">Active Bills</h2>
              {bills.length >= SEARCH_FROM && (
                <div className="flex w-full gap-3 sm:w-auto">
                  <div className="relative min-w-0 flex-1 sm:w-64">
                    <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                    <input
                      type="text"
                      aria-label="Search bills by name"
                      placeholder="Search bills"
                      value={billSearch}
                      onChange={(event) => setBillSearch(event.target.value)}
                      className="h-11 w-full rounded-xl border border-slate-700 bg-slate-950 pl-10 pr-3 text-sm placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                    />
                  </div>
                  <select
                    aria-label="Sort bills"
                    value={billSort}
                    onChange={(event) => setBillSort(event.target.value)}
                    className="h-11 rounded-xl border border-slate-700 bg-slate-950 px-3 text-sm text-slate-200 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                  >
                    <option value="newest">Newest</option>
                    <option value="oldest">Oldest</option>
                  </select>
                </div>
              )}
            </div>

            {visibleBills.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-slate-700 px-6 py-14 text-center">
                <p className="text-lg font-semibold">
                  {loadError ? "Your bills didn't load" : bills.length ? "No bills match your search" : "No bills yet"}
                </p>
                <p className="mt-2 text-sm text-slate-400">
                  {loadError
                    ? "Check your connection and refresh the page."
                    : bills.length
                      ? "Try a different name."
                      : "Start one for your next trip, dinner or shared rent."}
                </p>
              </div>
            ) : (
              <div className="space-y-3">
                {visibleBills.map((bill) => (
                  <div
                    key={bill.id}
                    onClick={() => navigate(`/bills/${bill.id}`)}
                    className="group flex cursor-pointer items-center gap-4 rounded-2xl border border-slate-800 bg-slate-900/60 p-4 transition hover:border-emerald-500/40 hover:bg-slate-900 sm:px-6 sm:py-5"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                        <h3 className="min-w-0 text-lg font-bold tracking-tight">
                          {/* Keyboard way in. The click itself is handled by the card. */}
                          <button type="button" className="text-left [overflow-wrap:anywhere]">{bill.name}</button>
                        </h3>
                        {bill.host_id !== userId && (
                          <span className="rounded-full bg-slate-800 px-2.5 py-0.5 text-xs font-semibold text-slate-300">
                            Shared with you
                          </span>
                        )}
                      </div>
                      <p className="mt-1 text-sm sm:hidden"><Balance bill={bill} /></p>
                      <p className="mt-1 text-sm text-slate-400">
                        {formatMoney(bill.total)} spent · {bill.member_count} {bill.member_count === 1 ? "person" : "people"}
                        <span className="hidden sm:inline"> · {formatDate(bill.created_at)}</span>
                      </p>
                    </div>
                    <p className="hidden text-right text-base sm:block"><Balance bill={bill} /></p>
                    {bill.host_id === userId && (
                      <button
                        onClick={(event) => handleArchiveBill(event, bill.id)}
                        title="Archive bill"
                        className="min-h-11 rounded-xl border border-slate-700 px-3 text-xs font-semibold text-slate-300 transition hover:border-amber-500/50 hover:text-amber-300"
                      >
                        Archive
                      </button>
                    )}
                  </div>
                ))}
              </div>
            )}

            {isStandard && (
              <PlanUsage used={billsThisMonth} limit={billLimit} onSeePremium={() => setShowUpgradeModal(true)} />
            )}
          </>
        )}
      </main>

      {showCreateBill && (
          <ModalShell
            label="Create New Bill"
            className="p-5 sm:p-8"
            onClose={() => {
              setShowCreateBill(false);
              resetCreateBillForm();
            }}
          >
            <h2 className="mb-6 flex items-center gap-2 text-xl font-semibold">
              <Receipt className="h-5 w-5 text-emerald-400" />
              Create New Bill
            </h2>

            <div className="space-y-4">
              <div>
                <label htmlFor="bill-name" className="mb-1 block text-sm font-medium text-slate-400">Bill Name</label>
                <input
                  id="bill-name"
                  autoFocus
                  maxLength={200}
                  type="text"
                  placeholder="e.g. Dinner at Jollibee"
                  value={billName}
                  onChange={(event) => setBillName(event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key === "Enter") handleCreateBill();
                  }}
                  className="w-full rounded-2xl border border-slate-700 bg-slate-800 px-4 py-3 text-sm text-white placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                />
              </div>

              <div>
                <label htmlFor="bill-code" className="mb-1 block text-sm font-medium text-slate-400">Invite Code</label>
                <div className="flex gap-2">
                  <input
                    id="bill-code"
                    type="text"
                    value={billCode}
                    readOnly
                    className="w-full rounded-2xl border border-slate-700 bg-slate-800 px-4 py-3 font-mono text-sm font-semibold tracking-widest text-white"
                  />
                  <button
                    onClick={() => setBillCode(generateCode())}
                    className="whitespace-nowrap rounded-2xl border border-slate-700 bg-slate-800 px-4 py-3 text-sm font-medium text-slate-300 transition hover:border-emerald-500/40 hover:text-emerald-300"
                  >
                    Regenerate
                  </button>
                </div>
                <p className="mt-2 text-xs text-slate-400">
                  You can share an invite link once the bill is created.
                </p>
              </div>
            </div>

            <div className="mt-8 flex gap-3">
              <button
                onClick={() => {
                  setShowCreateBill(false);
                  resetCreateBillForm();
                }}
                className="flex-1 rounded-2xl border border-slate-700 py-3 text-sm font-semibold text-slate-300 transition hover:bg-slate-800"
              >
                Cancel
              </button>
              <motion.button
                whileTap={{ scale: 0.98 }}
                onClick={handleCreateBill}
                disabled={billLoading}
                className="flex-1 rounded-2xl bg-emerald-500 py-3 text-sm font-semibold text-black transition hover:bg-emerald-400 disabled:opacity-70"
              >
                {billLoading ? "Creating..." : "Create Bill"}
              </motion.button>
            </div>
          </ModalShell>
      )}

      <UpgradeModal
        open={showUpgradeModal}
        onClose={() => setShowUpgradeModal(false)}
        limitType={canCreateBill ? "none" : "bills"}
      />
    </div>
  );
}
