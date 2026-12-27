const MONEY = new Intl.NumberFormat("en-PH", { style: "currency", currency: "PHP" });
const DAY = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric" });
const DATE = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", year: "numeric" });

/** 1050 -> "₱1,050.00" */
export const formatMoney = (value) => MONEY.format(Number(value) || 0);

/** "Dec 26", with the year only when it is not this year. */
export const formatDate = (value) => {
  const date = new Date(value);
  return (date.getFullYear() === new Date().getFullYear() ? DAY : DATE).format(date);
};

/** How money was sent, as in "using Axcee's Maya". */
export const PAY_METHODS = { maya: "Maya", gcash: "GCash", bank: "bank account", cash: "cash" };
