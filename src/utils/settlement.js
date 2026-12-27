import { personKey } from "../lib/people";

/**
 * Calculates the net balances for each member in a bill.
 * @param {Array} members - Array of bill members
 * @param {Array} expenses - Array of expenses, each containing an `expense_splits` array
 * @param {Array} payments - Debts already paid: { from_id, to_id, amount, via_id, via_owed }
 * @returns {Array} Array of member balance objects
 */
export function calculateBalances(members, expenses, payments = []) {
  const balances = {};

  // 1. Initialize balances map
  members.forEach((m) => {
    const key = m.user_id || m.guest_id;
    if (key) {
      balances[key] = {
        key,
        member: m,
        paid: 0,
        owed: 0,
        net: 0,
      };
    }
  });

  // 2. Sum up what each person paid and what each person owes
  expenses.forEach((expense) => {
    const payerKey = expense.paid_by;
    // Add to paid
    if (balances[payerKey]) {
      balances[payerKey].paid += Number(expense.amount);
    }

    // Add to owed from splits
    const splits = expense.expense_splits || [];
    splits.forEach((split) => {
      const debtorKey = split.user_id;
      if (balances[debtorKey]) {
        balances[debtorKey].owed += Number(split.amount);
      }
    });
  });

  // 3. A payment settles part of the payer's debt and of what the receiver is owed
  payments.forEach((payment) => {
    // Money someone else covered counts for them, so the payer owes them instead.
    const sender = payment.via_owed ? payment.via_id : payment.from_id;
    if (balances[sender]) balances[sender].paid += Number(payment.amount);
    if (balances[payment.to_id]) balances[payment.to_id].owed += Number(payment.amount);
  });

  // 4. Compute net, dropping floating point dust
  Object.values(balances).forEach((b) => {
    b.net = Math.round((b.paid - b.owed) * 100) / 100;
  });

  return Object.values(balances);
}

const cents = (value) => Math.round(Number(value) * 100);

/** Pairs who owes with who is owed, largest first, and empties `nets` (centavos per person). */
function matchDebts(nets, addRow) {
  const byAmount = (sign) =>
    [...nets.keys()].filter((key) => nets.get(key) * sign > 0).sort((a, b) => (nets.get(b) - nets.get(a)) * sign);
  const debtors = byAmount(-1);
  const creditors = byAmount(1);
  while (debtors.length && creditors.length) {
    const [from] = debtors;
    const [to] = creditors;
    const amount = Math.min(-nets.get(from), nets.get(to));
    addRow(from, to, amount);
    nets.set(from, nets.get(from) + amount);
    nets.set(to, nets.get(to) - amount);
    if (nets.get(from) === 0) debtors.shift();
    if (nets.get(to) === 0) creditors.shift();
  }
}

/**
 * Who pays whom. The rows come from the balances before any payment, so paying a part of one
 * leaves the rest with the same person.
 * @param {Array} balances - Array returned by calculateBalances
 * @param {Array} payments - The payments counted in those balances
 * @returns {Array} Array of settlement transactions: { from: member, to: member, amount: number }
 */
export function calculateSettlements(balances, payments = []) {
  const members = new Map(balances.map((b) => [b.key, b.member]));
  const nets = new Map(balances.map((b) => [b.key, cents(b.net)]));

  // 1. The plan as it was before any payment
  const before = new Map(nets);
  const plan = new Map(); // "from>to" -> { from, to, amount }
  const addTo = (rows) => (from, to, amount) => {
    const row = rows.get(`${from}>${to}`) || { from, to, amount: 0 };
    rows.set(`${from}>${to}`, { ...row, amount: row.amount + amount });
  };
  payments.forEach((p) => {
    const sender = p.via_owed ? p.via_id : p.from_id;
    before.set(sender, before.get(sender) - cents(p.amount));
    before.set(p.to_id, before.get(p.to_id) + cents(p.amount));
  });
  matchDebts(before, addTo(plan));

  // 2. Payments shrink their own row. A covered one adds a debt to the person who covered it.
  payments.forEach((p) => {
    addTo(plan)(p.from_id, p.to_id, -cents(p.amount));
    if (p.via_owed) addTo(plan)(p.from_id, p.via_id, cents(p.amount));
  });

  // 3. Keep what is left of each row, as far as both people still owe and are owed it
  const rows = new Map();
  plan.forEach(({ from, to, amount: planned }) => {
    const amount = Math.min(planned, -nets.get(from), nets.get(to));
    if (amount <= 0) return;
    addTo(rows)(from, to, amount);
    nets.set(from, nets.get(from) + amount);
    nets.set(to, nets.get(to) - amount);
  });

  // 4. Match anything the plan did not cover
  matchDebts(nets, addTo(rows));

  return [...rows.values()].map(({ from, to, amount }) => ({
    from: members.get(from), to: members.get(to), amount: amount / 100,
  }));
}

/** Separates the viewer's own debts and credits from everybody else's. */
export function splitByViewer(settlements, viewerId) {
  const isMine = (s) => [personKey(s.from), personKey(s.to)].includes(viewerId);
  return { mine: settlements.filter(isMine), others: settlements.filter((s) => !isMine(s)) };
}

/**
 * Everyone a person could have paid, not only the people the app suggests.
 * `full` is what the app suggests paying them, `max` is the most the database accepts.
 */
export function payeesFor(balances, settlements, fromId) {
  const debt = Math.max(0, -(balances.find((b) => b.key === fromId)?.net ?? 0));
  const payees = balances
    .filter((b) => b.net >= 0.01)
    .map(({ key, member, net }) => {
      const max = Math.min(debt, net);
      const suggested = settlements.find((s) => personKey(s.from) === fromId && personKey(s.to) === key);
      return { key, member, max, full: suggested?.amount ?? max };
    });
  return { debt, payees };
}

/** How much one person has already paid another on this bill. */
export const totalPaid = (payments, fromId, toId) =>
  payments
    .filter((p) => p.from_id === fromId && p.to_id === toId)
    .reduce((sum, p) => sum + Number(p.amount), 0);
