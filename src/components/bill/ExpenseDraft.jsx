// What is typed in the expense form, and how it becomes an expense in the database.
import { todayLocal } from "../../lib/date";
import { formatMoney } from "../../lib/format";
import { personKey } from "../../lib/people";
import { distributeEqually, splitByItem, toCents } from "../../lib/split";
import { supabase } from "../../lib/supabase";

const MAX_CENTS = 999_999_999_999; // numeric(12, 2) in the database
const MAX_DETAILS = 60_000; // characters, also a limit in the database

// In a list of people, null means everyone on the bill.
let lastItemId = 0;
export const newItem = () => ({ id: ++lastItemId, name: "", amount: "", people: null });

export const newDraft = (paidBy) => ({
  id: crypto.randomUUID?.(), // so that saving again after a lost reply cannot add it twice
  name: "",
  amount: "",
  paid_by: paidBy || "",
  split_type: "equal",
  category: "other",
  expense_date: todayLocal(),
  notes: "",
  people: null,
  custom: {}, // person -> what was typed; only the people in the split
  items: [newItem()],
  service_pct: "",
  tip: "",
  discount: "",
  receipt: undefined, // undefined: not changed, null: removed, or the new picture
});

/** For "Save and add another": the same people, payer, date and category. */
export const nextDraft = (draft) => ({
  ...newDraft(draft.paid_by),
  split_type: draft.split_type,
  category: draft.category,
  expense_date: draft.expense_date,
  people: draft.people,
  custom: Object.fromEntries(Object.keys(draft.custom).map((key) => [key, ""])),
});

/** Whether there is anything in the form that would be a pity to lose. */
export const hasTyped = (draft) => Boolean(
  draft.name.trim() || draft.amount || draft.notes.trim() || draft.receipt
  || draft.service_pct || draft.tip || draft.discount
  || Object.values(draft.custom).some(Boolean)
  || draft.items.some((item) => item.name.trim() || item.amount),
);

/** Details are free-form in the database, so never trust their shape. */
export function readDetails(details) {
  const items = Array.isArray(details?.items) ? details.items : [];
  return {
    items: items.map((item) => ({
      name: String(item?.name || "Item"),
      amount: Number(item?.amount) || 0,
      people: Array.isArray(item?.people) ? item.people.filter((id) => typeof id === "string") : [],
    })),
    service_pct: Number(details?.service_pct) || 0,
    tip: Number(details?.tip) || 0,
    discount: Number(details?.discount) || 0,
  };
}

export function draftFromExpense(expense) {
  const splits = expense.expense_splits || [];
  const isItems = expense.split_type === "items";
  const details = readDetails(expense.details);
  return {
    ...newDraft(expense.paid_by),
    name: expense.name,
    amount: String(expense.amount),
    split_type: expense.split_type,
    category: expense.category || "other",
    expense_date: expense.expense_date,
    notes: expense.notes || "",
    // Exactly the people already in it: someone who joined later is not added silently.
    people: splits.length ? splits.map((s) => s.user_id) : null,
    custom: expense.split_type === "custom"
      ? Object.fromEntries(splits.map((s) => [s.user_id, String(s.amount)])) : {},
    ...(isItems && {
      items: details.items.length
        ? details.items.map((item) => ({ ...newItem(), ...item, amount: String(item.amount) }))
        : [newItem()],
      service_pct: details.service_pct ? String(details.service_pct) : "",
      tip: details.tip ? String(details.tip) : "",
      discount: details.discount ? String(details.discount) : "",
    }),
  };
}

/** The ids behind a list of people, in the order of the members. */
export const pickPeople = (people, members) =>
  members.map(personKey).filter((key) => people === null || people.includes(key));

export function draftItems(draft, members) {
  return splitByItem({
    items: draft.items.map((item) => ({
      amount: Math.max(toCents(item.amount), 0),
      people: pickPeople(item.people, members),
    })),
    servicePct: Math.max(Number(draft.service_pct) || 0, 0),
    tip: Math.max(toCents(draft.tip), 0),
    discount: Math.max(toCents(draft.discount), 0),
  }, members.map(personKey));
}

function buildItems(draft, members) {
  const items = draft.items.filter((item) => item.name.trim() || item.amount);
  if (items.length === 0) return { error: "Add at least one item with a price" };
  const saved = [];
  for (const [i, item] of items.entries()) {
    const name = item.name.trim() || `Item ${i + 1}`;
    if (toCents(item.amount) <= 0) return { error: `Enter a price for ${name}` };
    const people = pickPeople(item.people, members);
    if (people.length === 0) return { error: `Choose who shared ${name}` };
    saved.push({ name, amount: toCents(item.amount) / 100, people });
  }
  if ([draft.service_pct, draft.tip, draft.discount].some((v) => Number(v) < 0)) {
    return { error: "Service charge, tip and discount cannot be negative" };
  }
  const { total, shares } = draftItems({ ...draft, items }, members);
  if (total <= 0) return { error: "The discount is bigger than the total" };
  const details = {
    items: saved,
    service_pct: Number(draft.service_pct) || 0,
    tip: toCents(draft.tip) / 100,
    discount: toCents(draft.discount) / 100,
  };
  // The database counts the spaces it puts after every ":" and ",".
  if (JSON.stringify(details).replace(/[:,]/g, "$& ").length > MAX_DETAILS) {
    return { error: "That's too many items for one expense. Please split them into two expenses." };
  }
  return { total, shares, details };
}

function buildSplit(draft, members) {
  if (draft.split_type === "items") return buildItems(draft, members);

  const total = toCents(draft.amount);
  if (total <= 0) return { error: "Enter a valid amount" };
  if (draft.split_type === "equal") {
    const people = pickPeople(draft.people, members);
    if (people.length === 0) return { error: "Choose at least one person to split with" };
    const amounts = distributeEqually(draft.amount, people);
    return { total, shares: Object.fromEntries(people.map((key) => [key, toCents(amounts[key])])) };
  }

  const people = pickPeople(Object.keys(draft.custom), members);
  if (people.length === 0) return { error: "Include at least one person in the split" };
  if (people.some((key) => Number(draft.custom[key]) < 0)) return { error: "Amounts cannot be negative" };
  const shares = Object.fromEntries(people.map((key) => [key, toCents(draft.custom[key])]));
  const sum = Object.values(shares).reduce((a, b) => a + b, 0);
  if (sum !== total) {
    return { error: `Split total ${formatMoney(sum / 100)} must equal ${formatMoney(total / 100)}` };
  }
  return { total, shares };
}

/** Checks the form. Returns { error } to show, or the { expense } that save_expense takes. */
export function buildExpense(draft, members) {
  if (!draft.name.trim()) return { error: "Expense name is required" };
  const { error, total, shares, details } = buildSplit(draft, members);
  if (error) return { error };
  if (total > MAX_CENTS) return { error: "That amount is too large" };
  if (!members.some((m) => personKey(m) === draft.paid_by)) return { error: "Select who paid" };
  return {
    expense: {
      name: draft.name.trim(),
      amount: total / 100,
      paid_by: draft.paid_by,
      split_type: draft.split_type,
      category: draft.category,
      expense_date: draft.expense_date || todayLocal(),
      notes: draft.notes.trim(),
      details,
      splits: Object.entries(shares).map(([user_id, cents]) => ({ user_id, amount: cents / 100 })),
    },
  };
}

/** Runs a database function and returns its result, or throws. */
export async function callRpc(name, params) {
  const { data, error } = await supabase.rpc(name, params);
  if (error) throw error;
  return data;
}

/** Our own messages from the database are written for users; the others are not. */
export function errorText(error, fallback) {
  console.error("[expenses]", error);
  return error?.code === "P0001" ? error.message : fallback;
}
