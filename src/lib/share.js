import toast from "react-hot-toast";
import { formatMoney } from "./format";
import { personName } from "./people";

export async function copyText(text, message = "Copied") {
  try {
    await navigator.clipboard.writeText(text);
    toast.success(message);
  } catch {
    toast.error("Couldn't copy. Select the text and copy it by hand.");
  }
}

/** Phones get their own share sheet; computers copy `copy`, by default the text and link. */
export async function shareOrCopy({ title, text, url, copy = [text, url].filter(Boolean).join("\n") }, message) {
  if (navigator.share && window.matchMedia("(pointer: coarse)").matches) {
    try {
      await navigator.share({ title, text, url });
      return;
    } catch (err) {
      if (err.name === "AbortError") return;
    }
  }
  await copyText(copy, message);
}

/** A friendly reminder to share. `pay` is the sender's own payment details, or null. */
export function reminderText({ name, amount, billName, pay }) {
  const numbers = [pay?.gcash && `GCash: ${pay.gcash}`, pay?.maya && `Maya: ${pay.maya}`].filter(Boolean);
  return [
    `Hi ${name}! A friendly reminder: you owe me ${formatMoney(amount)} for "${billName}".`,
    numbers.length > 0 && `You can pay me here:\n${numbers.join("\n")}`,
    "Thank you!",
  ].filter(Boolean).join("\n");
}

/** The whole bill as plain text, for a group chat. */
export function summaryText({ billName, total, settlements }) {
  return [
    billName,
    `Total spent: ${formatMoney(total)}`,
    "",
    ...(settlements.length === 0
      ? ["All settled. Nobody owes anything!"]
      : ["Who pays whom:", ...settlements.map((s) =>
          `- ${personName(s.from)} pays ${personName(s.to)} ${formatMoney(s.amount)}`)]),
  ].join("\n");
}
