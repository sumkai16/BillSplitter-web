import { useState } from "react";
import { Link2, X } from "lucide-react";
import toast from "react-hot-toast";
import { copyText } from "../../lib/share";
import { guestLink } from "../../lib/guestSession";
import { firstNameOf, personName, userMessage } from "../../lib/people";
import { supabase } from "../../lib/supabase";

/** One person on the bill. The host can also remove them, or send a guest their own link. */
export default function MemberRow({ member, billId, isHost, isArchived, onRemove }) {
  const [link, setLink] = useState("");
  const [copying, setCopying] = useState(false);
  const name = personName(member);
  const isGuest = member.member_type === "guest";
  const initials = name.split(" ").map((n) => n[0]).join("").toUpperCase().slice(0, 2);

  let about = member.profiles?.username ? `@${member.profiles.username}` : "";
  if (isGuest) about = ["Guest", member.guests?.email].filter(Boolean).join(" · ");

  const copyLink = async () => {
    setCopying(true);
    const { data, error } = await supabase.rpc("guest_link", { p_member: member.id });
    setCopying(false);
    if (error) {
      console.error("[guestLink]", error);
      return toast.error(userMessage(error));
    }
    const url = guestLink(billId, data.token);
    try {
      await navigator.clipboard.writeText(url);
      toast.success(`Link copied. Send it only to ${firstNameOf(member)}.`);
    } catch {
      setLink(url); // Safari only lets a page copy right after a tap, so offer a second one.
    }
  };

  return (
    <div className="flex flex-wrap items-center gap-3 rounded-2xl border border-slate-800/70 bg-slate-900/60 p-4 transition hover:border-slate-700">
      <div aria-hidden="true" className="w-10 h-10 rounded-2xl bg-gradient-to-br from-emerald-600 to-teal-600 flex items-center justify-center text-white font-bold text-xs flex-shrink-0">
        {initials}
      </div>
      <div className="flex-1 min-w-0">
        <p className="text-sm font-semibold text-white truncate">{name}</p>
        {about && <p className="text-xs text-slate-400 truncate">{about}</p>}
        {isGuest && !member.opened && <p className="text-xs text-amber-300">Hasn't opened the bill yet</p>}
      </div>
      {member.role === "host" && (
        <span className="text-xs px-2 py-0.5 rounded-full font-medium bg-emerald-950 text-emerald-400">host</span>
      )}
      {isHost && isGuest && (
        <button
          onClick={copyLink}
          disabled={copying}
          aria-label={`Copy link for ${name}`}
          className="order-last inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl border border-slate-700 px-4 text-sm font-semibold text-slate-200 transition hover:border-emerald-500/40 hover:text-emerald-300 disabled:opacity-60 sm:order-none sm:w-auto"
        >
          <Link2 aria-hidden="true" className="w-4 h-4" />
          {copying ? "Copying..." : "Copy link"}
        </button>
      )}
      {isHost && member.role !== "host" && !isArchived && (
        <button
          onClick={() => onRemove(member)}
          aria-label={`Remove ${name}`}
          className="w-11 h-11 flex items-center justify-center rounded-lg hover:bg-red-950 text-slate-400 hover:text-red-400 transition"
        >
          <X className="w-4 h-4" />
        </button>
      )}
      {link && (
        <div className="order-last flex w-full gap-2">
          <input
            readOnly
            aria-label={`Private link for ${name}`}
            value={link}
            onFocus={(e) => e.target.select()}
            className="min-h-11 w-full min-w-0 rounded-xl border border-slate-700 bg-slate-950 px-3 text-sm text-slate-300"
          />
          <button onClick={() => copyText(link, "Link copied")} className="min-h-11 shrink-0 rounded-xl bg-emerald-500 px-4 text-sm font-semibold text-black">
            Copy
          </button>
        </div>
      )}
    </div>
  );
}
