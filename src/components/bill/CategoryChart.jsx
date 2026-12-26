import CategoryIcon from "../CategoryIcon";
import { CATEGORIES, categoryOf } from "../../lib/categories";
import { formatMoney } from "../../lib/format";

/** What the money went to: one bar cut into categories, and the amount for each. */
export default function CategoryChart({ expenses, totalExpenses }) {
  const spent = Object.values(CATEGORIES)
    .map((category) => ({
      category,
      amount: expenses.filter((e) => categoryOf(e) === category).reduce((sum, e) => sum + Number(e.amount), 0),
    }))
    .filter(({ amount }) => amount > 0)
    .sort((a, b) => b.amount - a.amount);

  if (spent.length === 0) return null;
  return (
    <section aria-labelledby="spending" className="rounded-2xl border border-slate-800 bg-slate-900 p-5">
      <h2 id="spending" className="font-semibold text-white">Spending by category</h2>
      <div aria-hidden="true" className="mt-4 flex h-3 gap-0.5 overflow-hidden rounded-full">
        {spent.map(({ category, amount }) => (
          <span key={category.label} data-slice className="min-w-1" style={{ flexGrow: amount, flexBasis: 0, backgroundColor: category.color }} />
        ))}
      </div>
      <ul className="mt-5 space-y-3">
        {spent.map(({ category, amount }) => (
          <li key={category.label} className="flex items-center gap-3 text-sm">
            <CategoryIcon category={category} className="h-9 w-9" />
            <span className="min-w-0 flex-1">
              <span className="block text-slate-200">{category.label}</span>
              <span className="text-slate-400">{Math.round((amount / totalExpenses) * 100)}%</span>
            </span>
            <span className="font-semibold text-white">{formatMoney(amount)}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}
