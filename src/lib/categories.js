import { BedDouble, Car, ShoppingBag, ShoppingCart, Tag, Ticket, Utensils } from "lucide-react";

export const CATEGORIES = {
  food: { label: "Food & Drink", icon: Utensils, color: "#fb923c" },
  transport: { label: "Transport", icon: Car, color: "#38bdf8" },
  accommodation: { label: "Accommodation", icon: BedDouble, color: "#a78bfa" },
  activities: { label: "Activities", icon: Ticket, color: "#f472b6" },
  shopping: { label: "Shopping", icon: ShoppingBag, color: "#facc15" },
  groceries: { label: "Groceries", icon: ShoppingCart, color: "#34d399" },
  other: { label: "Other", icon: Tag, color: "#9ca8a1" },
};

/** Expenses saved with a category we don't know count as "other". */
export const categoryOf = (expense) => CATEGORIES[expense.category] || CATEGORIES.other;
