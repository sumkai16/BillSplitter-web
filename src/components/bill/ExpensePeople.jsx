import { Check } from "lucide-react";
import { pickPeople } from "./ExpenseDraft";
import { firstNameOf, personKey, personName } from "../../lib/people";

/** Name chips to tap people in and out. `people` is a list of ids, or null for everyone. */
export default function ExpensePeople({ label, members, people, onChange }) {
  const picked = pickPeople(people, members);
  const everyone = picked.length === members.length;
  const firstNames = members.map((m) => firstNameOf(m).toLowerCase());

  const toggle = (key) =>
    onChange(picked.includes(key) ? picked.filter((k) => k !== key) : [...picked, key]);

  return (
    <div role="group" aria-label={label}>
      <div className="flex items-center justify-between gap-3">
        <p className={`min-w-0 truncate text-xs ${picked.length ? "text-slate-400" : "text-amber-400"}`}>
          {picked.length ? label : "No one picked yet"}
        </p>
        <button
          type="button"
          onClick={() => onChange(everyone ? [] : members.map(personKey))}
          className="-mr-2 min-h-11 min-w-11 shrink-0 rounded-lg px-2 text-xs font-semibold text-emerald-400 hover:text-emerald-300"
        >
          {everyone ? "None" : "All"}
        </button>
      </div>
      <div className="flex flex-wrap gap-2">
        {members.map((m, i) => {
          const key = personKey(m);
          const on = picked.includes(key);
          const sameName = firstNames.filter((n) => n === firstNames[i]).length > 1;
          return (
            <button
              key={m.id}
              type="button"
              aria-pressed={on}
              aria-label={personName(m)}
              onClick={() => toggle(key)}
              className={`inline-flex min-h-11 max-w-full items-center gap-1.5 rounded-full border px-3.5 text-sm font-medium transition ${on
                ? "border-emerald-500/60 bg-emerald-500/15 text-emerald-200"
                : "border-slate-700 text-slate-400 hover:border-slate-500 hover:text-slate-200"
                }`}
            >
              {on && <Check className="h-3.5 w-3.5 shrink-0" />}
              <span className="truncate">{sameName ? personName(m) : firstNameOf(m)}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
