import { useEffect, useState } from "react";
import { Plus, Search, UserPlus } from "lucide-react";
import toast from "react-hot-toast";
import ModalShell from "../ModalShell";
import { ModalHeader, TextInput } from "./ui";
import { personName, splitName, userMessage } from "../../lib/people";
import { supabase } from "../../lib/supabase";

const LABEL = "mb-2 block text-sm font-medium text-slate-300";

/** Adds people to a bill. Stays open, so that several can be added in a row. */
export default function MemberAdd({ bill, members, full, onClose, refresh }) {
  const [recent, setRecent] = useState([]);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [showEmail, setShowEmail] = useState(false);
  const [adding, setAdding] = useState(false);

  // Runs again when the members change, which drops the ones just added.
  useEffect(() => {
    let cancelled = false;
    supabase.rpc("recent_people", { p_bill: bill.id }).then(({ data, error }) => {
      if (error) console.error("[recentPeople]", error);
      else if (!cancelled) setRecent(data);
    });
    return () => {
      cancelled = true;
    };
  }, [bill.id, members]);

  /** Returns whether it worked. */
  const add = async (label, request) => {
    if (adding || full) return false;
    setAdding(true);
    const { error } = await request;
    if (error) {
      console.error("[addMember]", error);
      toast.error(error.code === "23505" ? `${label} is already on this bill` : userMessage(error));
    } else {
      toast.success(`${label} added`);
      await refresh();
    }
    setAdding(false);
    return !error;
  };

  const addAccount = (person, userId) =>
    add(personName({ profiles: person }), supabase.from("bill_members").insert({
      bill_id: bill.id, user_id: userId, role: "member", member_type: "registered",
    }));

  const addGuest = (firstName, lastName, guestEmail = null) =>
    add([firstName, lastName].filter(Boolean).join(" "), supabase.rpc("add_guest", {
      p_bill: bill.id, p_first_name: firstName, p_last_name: lastName, p_email: guestEmail,
    }));

  const handleAddName = async (event) => {
    event.preventDefault();
    if (!name.trim()) return toast.error("Please enter a name");
    const { firstName, lastName } = splitName(name);
    if (await addGuest(firstName, lastName, email.trim() || null)) {
      setName("");
      setEmail("");
    }
  };

  return (
    <ModalShell label="Add Member" onClose={onClose}>
      <ModalHeader title="Add Member" onClose={onClose} />
      <p role="status" className={`-mt-3 mb-5 text-sm ${full ? "text-amber-300" : "text-slate-400"}`}>
        {full ? `This bill is full (${members.length} people).` : `${members.length} ${members.length === 1 ? "person" : "people"} on this bill`}
      </p>

      <div className="space-y-6">
        {recent.length > 0 && (
          <section aria-labelledby="recent-people">
            <h3 id="recent-people" className={LABEL}>Recent people</h3>
            <div className="flex flex-wrap gap-2">
              {recent.map((person) => (
                <button
                  key={person.user_id || personName({ guests: person })}
                  type="button"
                  onClick={() => person.user_id ? addAccount(person, person.user_id) : addGuest(person.first_name, person.last_name)}
                  disabled={adding || full}
                  className="inline-flex min-h-11 max-w-full items-center gap-2 rounded-xl border border-slate-700 bg-slate-800/60 px-3 text-left text-sm font-medium text-white transition hover:border-emerald-500/50 hover:bg-emerald-500/10 disabled:opacity-50"
                >
                  <Plus aria-hidden="true" className="h-4 w-4 shrink-0 text-emerald-400" />
                  <span className="min-w-0 truncate">{personName({ guests: person })}</span>
                </button>
              ))}
            </div>
          </section>
        )}

        <form onSubmit={handleAddName} noValidate>
          <label htmlFor="member-name" className={LABEL}>Add a friend by name</label>
          <div className="flex gap-2">
            <TextInput
              id="member-name" autoComplete="off" maxLength={100} placeholder="e.g. Ben Cruz"
              className="min-h-11 min-w-0" value={name} onChange={(e) => setName(e.target.value)} disabled={full}
            />
            <button
              type="submit"
              disabled={adding || full}
              className="min-h-11 shrink-0 rounded-xl bg-emerald-500 px-5 text-sm font-semibold text-slate-950 transition hover:bg-emerald-400 disabled:opacity-50"
            >
              Add
            </button>
          </div>
          {showEmail ? (
            <div className="mt-3">
              <label htmlFor="member-email" className={LABEL}>
                Their email <span className="text-slate-400">(optional, helps them get back in)</span>
              </label>
              <TextInput
                id="member-email" type="email" autoComplete="off" autoFocus placeholder="name@example.com"
                className="min-h-11" value={email} onChange={(e) => setEmail(e.target.value)} disabled={full}
              />
            </div>
          ) : (
            <div className="flex flex-wrap items-center justify-between gap-x-3">
              <p className="text-sm text-slate-400">No account needed.</p>
              <button
                type="button"
                onClick={() => setShowEmail(true)}
                className="min-h-11 text-sm text-slate-400 underline underline-offset-4 transition hover:text-white"
              >
                Add their email too
              </button>
            </div>
          )}
        </form>

        <AccountSearch members={members} disabled={adding || full} onPick={(person) => addAccount(person, person.id)} />
      </div>
    </ModalShell>
  );
}

function AccountSearch({ members, disabled, onPick }) {
  const [query, setQuery] = useState("");
  const [found, setFound] = useState({ query: "", people: [] });
  const typed = query.trim().replace(/^@/, "");

  useEffect(() => {
    if (typed.length < 2) return;
    let cancelled = false;
    const timeout = setTimeout(async () => {
      const { data, error } = await supabase.rpc("search_users", { p_query: typed });
      if (error) console.error("[memberSearch]", error);
      if (!cancelled) setFound({ query: typed, people: data || [] });
    }, 400);
    return () => {
      cancelled = true;
      clearTimeout(timeout);
    };
  }, [typed]);

  const searching = typed.length >= 2 && found.query !== typed;
  const people = typed.length >= 2 && !searching ? found.people : [];
  const isOnBill = (person) => members.some((m) => m.user_id === person.id);

  return (
    <section>
      <label htmlFor="member-search" className={LABEL}>Find someone with an account</label>
      <div className="relative">
        <Search aria-hidden="true" className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 w-4 h-4" />
        <TextInput
          id="member-search" autoComplete="off" autoCapitalize="none" spellCheck={false}
          placeholder="Search by username..." className="min-h-11 pl-10"
          value={query} onChange={(e) => setQuery(e.target.value)}
        />
      </div>
      <div aria-live="polite" className="mt-2 space-y-1.5">
        {searching && <p className="py-2 text-center text-sm text-slate-400">Searching...</p>}
        {typed.length >= 2 && !searching && people.length === 0 && (
          <p className="py-2 text-center text-sm text-slate-400">No one found with that username</p>
        )}
        {people.map((person) => (
          <button
            key={person.id}
            type="button"
            onClick={() => onPick(person)}
            disabled={disabled || isOnBill(person)}
            className="flex w-full items-center justify-between gap-3 rounded-xl border border-slate-700/40 bg-slate-800/60 p-3 text-left transition hover:border-emerald-500/40 hover:bg-emerald-500/5 disabled:cursor-not-allowed disabled:opacity-60"
          >
            <span className="min-w-0">
              <span className="block truncate text-sm font-medium text-white">{personName({ profiles: person })}</span>
              <span className="block truncate text-xs text-slate-400">@{person.username}</span>
            </span>
            {isOnBill(person)
              ? <span className="shrink-0 text-xs text-emerald-400">On this bill</span>
              : <UserPlus aria-hidden="true" className="h-4 w-4 shrink-0 text-emerald-400" />}
          </button>
        ))}
      </div>
    </section>
  );
}
