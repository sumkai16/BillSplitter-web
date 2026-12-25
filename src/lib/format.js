const MONEY = new Intl.NumberFormat("en-PH", { style: "currency", currency: "PHP" });
const DATE = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", year: "numeric" });

/** 1050 -> "₱1,050.00" */
export const formatMoney = (value) => MONEY.format(Number(value) || 0);
export const formatDate = (value) => DATE.format(new Date(value));
