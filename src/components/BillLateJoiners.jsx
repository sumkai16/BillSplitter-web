import { useState } from "react";
import toast from "react-hot-toast";
import { firstNameOf, personKey, personName, userMessage } from "../lib/people";
import { supabase } from "../lib/supabase";

const leftAloneKey = (member) => `late_joiner_ok_${member.id}`;

/** Equal splits made before someone joined, without them. Same rule as include_member(). */
const missedBy = (member, expenses) =>
  expenses.filter(
    (e) =>
      e.split_type === "equal" &&
      new Date(e.created_at) < new Date(member.joined_at) &&
      !e.expense_splits.some((s) => s.user_id === personKey(member)),
  ).length;

/** Asks the host what to do about people who joined after some expenses were split. */
export default function BillLateJoiners({ members, expenses, refresh }) {
  const [leftAlone, setLeftAlone] = useState(
    () => new Set(members.filter((m) => localStorage.getItem(leftAloneKey(m))).map((m) => m.id)),
  );
  const [adding, setAdding] = useState(null); // member id
  const [showAll, setShowAll] = useState(false);

  const late = members
    .filter((m) => m.role !== "host" && !leftAlone.has(m.id))
    .map((member) => ({ member, count: missedBy(member, expenses) }))
    .filter(({ count }) => count > 0);
  if (late.length === 0) return null;
  const shown = showAll ? late : late.slice(0, 1);

  // The first name is enough, unless two people share it.
  const shortName = (member) =>
    members.filter((m) => firstNameOf(m) === firstNameOf(member)).length > 1 ? personName(member) : firstNameOf(member);

  const include = async (member) => {
    setAdding(member.id);
    const { data: count, error } = await supabase.rpc("include_member", { p_member: member.id });
    if (error) toast.error(userMessage(error));
    else {
      toast.success(`${shortName(member)} added to ${count} ${count === 1 ? "expense" : "expenses"}`);
      await refresh();
    }
    setAdding(null);
  };

  const leaveAsIs = (member) => {
    localStorage.setItem(leftAloneKey(member), "1");
    setLeftAlone(new Set(leftAlone).add(member.id));
  };

  return (
    <section aria-label="People who joined late" className="rounded-2xl border border-amber-500/30 bg-amber-950/20 p-4 sm:px-6">
      <div className="divide-y divide-amber-500/20">
        {shown.map(({ member, count }) => {
          const name = shortName(member);
          const them = count === 1 ? "it" : "them";
          return (
            <div key={member.id} className="flex flex-col gap-3 py-3 first:pt-0 sm:flex-row sm:items-center sm:justify-between sm:gap-6">
              <p className="min-w-0 text-sm font-semibold text-white [overflow-wrap:anywhere]">
                {name} joined after {count} {count === 1 ? "expense" : "expenses"} and isn't in {them}.
              </p>
              <div className="flex shrink-0 flex-wrap gap-2">
                <button
                  onClick={() => include(member)}
                  disabled={adding !== null}
                  className="min-h-11 rounded-xl bg-amber-400 px-4 text-sm font-bold text-black transition hover:bg-amber-300 disabled:opacity-60"
                >
                  {adding === member.id ? "Adding..." : `Add ${name} to ${them}`}
                </button>
                <button
                  onClick={() => leaveAsIs(member)}
                  disabled={adding !== null}
                  className="min-h-11 rounded-xl border border-slate-600 px-4 text-sm font-semibold text-slate-200 transition hover:bg-slate-800 disabled:opacity-60"
                >
                  Leave as is
                </button>
              </div>
            </div>
          );
        })}
      </div>
      <p className="text-sm text-slate-300">
        Adding someone splits those expenses equally again, so what everyone owes will change.
      </p>
      {late.length > 1 && (
        <button
          onClick={() => setShowAll(!showAll)}
          aria-expanded={showAll}
          className="-mb-2 min-h-11 text-sm font-semibold text-amber-300 underline underline-offset-4 transition hover:text-amber-200"
        >
          {showAll ? "Show less" : `Show all ${late.length} who joined late`}
        </button>
      )}
    </section>
  );
}
