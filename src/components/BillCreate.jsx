import { useEffect, useState } from "react";
import { Receipt } from "lucide-react";
import toast from "react-hot-toast";
import ModalShell from "./ModalShell";
import { userMessage } from "../lib/people";
import { supabase } from "../lib/supabase";

const FIELD =
  "w-full rounded-xl border border-slate-700 bg-slate-800 px-4 py-3 text-base text-white placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-500";

function generateCode() {
  const chars = "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789";
  return Array.from(
    { length: 8 },
    () => chars[crypto.getRandomValues(new Uint32Array(1))[0] % chars.length],
  ).join("");
}

/** The New Bill pop-up. A bill can start with the people of an earlier one. */
export default function BillCreate({ userId, onClose, onCreated }) {
  const [name, setName] = useState("");
  const [pastBills, setPastBills] = useState([]);
  const [copyFrom, setCopyFrom] = useState("");
  const [creating, setCreating] = useState(false);

  useEffect(() => {
    let cancelled = false;
    supabase
      .from("bills")
      .select("id, name, bill_members(count)")
      .eq("host_id", userId)
      .order("created_at", { ascending: false })
      .then(({ data, error }) => {
        if (error) console.error("[BillCreate] past bills error:", error);
        else if (!cancelled) setPastBills(data.filter((bill) => bill.bill_members[0].count > 1));
      });
    return () => {
      cancelled = true;
    };
  }, [userId]);

  const handleCreate = async (event) => {
    event.preventDefault();
    if (creating) return;
    if (!name.trim()) return toast.error("Bill name is required");

    setCreating(true);
    const { data: billId, error } = copyFrom
      ? await supabase.rpc("copy_bill", { p_bill: copyFrom, p_name: name.trim() })
      : await supabase
          .from("bills")
          .insert({ name: name.trim(), code: generateCode(), host_id: userId, status: "active" })
          .select("id")
          .single()
          .then(({ data, error }) => ({ data: data?.id, error }));
    setCreating(false);

    if (error) {
      console.error("[BillCreate]", error);
      toast.error(userMessage(error));
      return;
    }
    toast.success("Bill created");
    onCreated(billId);
  };

  return (
    <ModalShell label="Create New Bill" className="p-5 sm:p-8" onClose={onClose}>
      <h2 className="mb-6 flex items-center gap-2 text-xl font-semibold">
        <Receipt className="h-5 w-5 text-emerald-400" />
        New Bill
      </h2>
      <form onSubmit={handleCreate}>
        <label htmlFor="bill-name" className="mb-2 block text-sm font-medium text-slate-300">Bill name</label>
        <input
          id="bill-name"
          autoFocus
          maxLength={200}
          type="text"
          placeholder="e.g. Dinner at Jollibee"
          value={name}
          onChange={(event) => setName(event.target.value)}
          className={FIELD}
        />

        {pastBills.length > 0 && (
          <>
            <label htmlFor="copy-from" className="mb-2 mt-5 block text-sm font-medium text-slate-300">
              Same people as... <span className="text-slate-400">(optional)</span>
            </label>
            <select id="copy-from" value={copyFrom} onChange={(event) => setCopyFrom(event.target.value)} className={FIELD}>
              <option value="">Start with just me</option>
              {pastBills.map((bill) => (
                <option key={bill.id} value={bill.id}>
                  {bill.name} ({bill.bill_members[0].count} people)
                </option>
              ))}
            </select>
          </>
        )}

        <div className="mt-8 flex gap-3">
          <button
            type="button"
            onClick={onClose}
            className="min-h-12 flex-1 rounded-xl border border-slate-700 text-sm font-semibold text-slate-300 transition hover:bg-slate-800"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={creating}
            className="min-h-12 flex-1 rounded-xl bg-emerald-500 text-sm font-semibold text-slate-950 transition hover:bg-emerald-400 disabled:opacity-70"
          >
            {creating ? "Creating..." : "Create Bill"}
          </button>
        </div>
      </form>
    </ModalShell>
  );
}
