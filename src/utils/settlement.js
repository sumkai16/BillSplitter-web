import { personKey } from "../lib/people";

/**
 * Calculates the net balances for each member in a bill.
 * @param {Array} members - Array of bill members
 * @param {Array} expenses - Array of expenses, each containing an `expense_splits` array
 * @param {Array} payments - Debts already paid: { from_id, to_id, amount }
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
    if (balances[payment.from_id]) balances[payment.from_id].paid += Number(payment.amount);
    if (balances[payment.to_id]) balances[payment.to_id].owed += Number(payment.amount);
  });

  // 4. Compute net, dropping floating point dust
  Object.values(balances).forEach((b) => {
    b.net = Math.round((b.paid - b.owed) * 100) / 100;
  });

  return Object.values(balances);
}

/**
 * Generates minimum transactions needed to settle all debts (Greedy algorithm).
 * @param {Array} balancesArray - Array returned by calculateBalances
 * @returns {Array} Array of settlement transactions: { from: member, to: member, amount: number }
 */
export function calculateSettlements(balancesArray) {
  // Debtors: net < 0. Convert net to positive amount they owe.
  const debtors = balancesArray
    .filter((b) => b.net <= -0.01)
    .map((b) => ({ ...b, amount: Math.abs(b.net) }))
    .sort((a, b) => b.amount - a.amount);

  // Creditors: net > 0.
  const creditors = balancesArray
    .filter((b) => b.net >= 0.01)
    .map((b) => ({ ...b, amount: b.net }))
    .sort((a, b) => b.amount - a.amount);

  const settlements = [];

  let i = 0; // debtors index
  let j = 0; // creditors index

  while (i < debtors.length && j < creditors.length) {
    const debtor = debtors[i];
    const creditor = creditors[j];

    const amount = Math.min(debtor.amount, creditor.amount);

    if (amount > 0.005) {
      settlements.push({
        from: debtor.member,
        to: creditor.member,
        amount: Math.round(amount * 100) / 100,
      });
    }

    // Update remaining amounts
    debtor.amount -= amount;
    creditor.amount -= amount;

    // Move pointers if settled
    if (debtor.amount < 0.01) i++;
    if (creditor.amount < 0.01) j++;
  }

  return settlements;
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
