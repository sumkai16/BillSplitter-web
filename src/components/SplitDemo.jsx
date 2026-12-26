import { useState } from "react";
import { Check } from "lucide-react";
import { formatMoney } from "../lib/format";
import { distributeEqually } from "../lib/split";

const PEOPLE = ["Ana", "Ben", "Carla", "Dan"];
const PAYER = "Ana";
const ITEMS = [["Samgyup set for 4", 1996], ["Iced tea pitcher", 240], ["Service charge 10%", 223.6]];
const TOTAL = 2459.6;

/** A receipt that can really be split, with the same maths as the app. */
export default function SplitDemo() {
  const [sharing, setSharing] = useState(PEOPLE);
  const shares = distributeEqually(TOTAL, sharing);
  const owing = PEOPLE.filter((name) => name !== PAYER);

  const toggle = (name) => {
    const next = PEOPLE.filter((p) => (p === name ? !sharing.includes(p) : sharing.includes(p)));
    if (next.length > 0) setSharing(next);
  };

  return (
    <section aria-label="Try it: split a receipt" className="receipt mx-auto w-full lg:mr-0 max-w-sm bg-slate-100 px-6 pb-10 pt-7 text-slate-900 sm:px-7">
      <h2 className="text-xl font-bold tracking-tight">Samgyup night</h2>
      <p className="text-sm text-slate-600">Paid by {PAYER}</p>

      <dl className="mt-5 space-y-1.5 text-sm">
        {ITEMS.map(([name, amount]) => (
          <div key={name} className="flex justify-between gap-4">
            <dt>{name}</dt>
            <dd>{formatMoney(amount)}</dd>
          </div>
        ))}
        <div className="flex justify-between gap-4 mt-3 border-t border-dashed border-slate-400 pt-3 text-lg font-bold">
          <dt>Total</dt>
          <dd>{formatMoney(TOTAL)}</dd>
        </div>
      </dl>

      <p id="demo-people" className="mt-6 text-sm font-medium">Who shared it? Tap to leave someone out.</p>
      <div role="group" aria-labelledby="demo-people" className="mt-2.5 grid grid-cols-4 gap-2">
        {PEOPLE.map((name) => {
          const isIn = sharing.includes(name);
          return (
            <button
              key={name}
              type="button"
              aria-pressed={isIn}
              onClick={() => toggle(name)}
              className={`flex min-h-11 items-center justify-center gap-1 rounded-lg border text-sm font-semibold transition focus-visible:outline-emerald-700 ${
                isIn ? "border-emerald-700 bg-emerald-700 text-white" : "border-slate-400 text-slate-600 hover:border-slate-600"
              }`}
            >
              {isIn && <Check aria-hidden="true" className="h-3.5 w-3.5 max-[379px]:hidden" strokeWidth={3} />}
              {name}
            </button>
          );
        })}
      </div>

      <ul aria-live="polite" className="mt-6 space-y-2 border-t border-dashed border-slate-400 pt-4">
        {owing.map((name) => (
          <li key={name} className={`flex justify-between gap-4 ${sharing.includes(name) ? "" : "text-slate-500"}`}>
            <span>{sharing.includes(name) ? <><strong>{name}</strong> owes {PAYER}</> : `${name} owes nothing`}</span>
            {sharing.includes(name) && <strong>{formatMoney(shares[name])}</strong>}
          </li>
        ))}
      </ul>
    </section>
  );
}
