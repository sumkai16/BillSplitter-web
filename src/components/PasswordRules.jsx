import { Check, Circle } from "lucide-react";
import { PASSWORD_RULES } from "../utils/passwordValidation";

/** Every password rule at once, ticked off as the user types. */
export default function PasswordRules({ id, password }) {
  return (
    <ul id={id} aria-label="Password requirements" className="space-y-1.5 px-1 text-[13px]">
      {PASSWORD_RULES.map(({ label, test }) => {
        const met = test(password);
        const Icon = met ? Check : Circle;
        return (
          <li key={label} className={`flex items-center gap-2 ${met ? "text-emerald-400" : "text-slate-300"}`}>
            <Icon aria-hidden="true" className="h-3.5 w-3.5 shrink-0" />
            {label}
            <span className="sr-only">{met ? "(done)" : "(still needed)"}</span>
          </li>
        );
      })}
    </ul>
  );
}
