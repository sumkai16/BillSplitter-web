import { personName } from "../../lib/people";

export default function Avatar({ member }) {
  const initials = personName(member).split(" ").map((n) => n[0]).join("").toUpperCase().slice(0, 2);
  return (
    <span aria-hidden="true" className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-slate-700 text-xs font-semibold text-slate-100">
      {initials}
    </span>
  );
}
