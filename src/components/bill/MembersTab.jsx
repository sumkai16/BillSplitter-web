import { useState } from "react";
import { AnimatePresence } from "framer-motion";
import { UserMinus, UserPlus } from "lucide-react";
import toast from "react-hot-toast";
import BillConfirm from "../BillConfirm";
import UpgradeModal from "../UpgradeModal";
import MemberAdd from "./MemberAdd";
import MemberRow from "./MemberRow";
import { DashedAddButton } from "./ui";
import { useLimits } from "../../hooks/useLimits";
import { personName, userMessage } from "../../lib/people";
import { supabase } from "../../lib/supabase";

/** Who is on the bill, and the pop-ups to add and remove people. */
export default function MembersTab({ bill, members, userId, isHost, isArchived, refresh }) {
  const [showAdd, setShowAdd] = useState(false);
  const [memberToRemove, setMemberToRemove] = useState(null);
  const [removing, setRemoving] = useState(false);
  const [showUpgrade, setShowUpgrade] = useState(false);
  const { canAddMember, memberLimit } = useLimits(userId, members.length);

  const handleRemove = async () => {
    setRemoving(true);
    const { error } = await supabase.rpc("remove_member", { p_member: memberToRemove.id });
    setRemoving(false);
    if (error) {
      console.error("[handleRemove]", error);
      toast.error(userMessage(error));
      return;
    }
    toast.success("Member removed. The bill has a new invite code.");
    setMemberToRemove(null);
    refresh();
  };

  return (
    <div className="space-y-3">
      {isHost && !isArchived && (
        <DashedAddButton
          onClick={() => setShowAdd(true)}
          icon={UserPlus}
          label={`Add Member${canAddMember ? "" : ` (${memberLimit}/${memberLimit})`}`}
          disabled={!canAddMember}
          title={canAddMember ? "Add a member" : "Member limit reached"}
        />
      )}
      {isHost && !isArchived && !canAddMember && (
        <div className="flex items-center justify-between gap-3 rounded-2xl border border-slate-800/70 bg-slate-950/30 px-4 py-1">
          <p className="text-xs text-slate-400">Member limit reached for this plan.</p>
          <button
            type="button"
            onClick={() => setShowUpgrade(true)}
            className="min-h-11 text-xs font-black uppercase tracking-widest text-emerald-400 hover:text-emerald-300 transition"
          >
            See Premium
          </button>
        </div>
      )}

      {members.map((member) => (
        <MemberRow
          key={member.id}
          member={member}
          billId={bill.id}
          isHost={isHost}
          isArchived={isArchived}
          onRemove={setMemberToRemove}
        />
      ))}

      <AnimatePresence>
        {showAdd && (
          <MemberAdd bill={bill} members={members} full={!canAddMember} onClose={() => setShowAdd(false)} refresh={refresh} />
        )}
      </AnimatePresence>

      <AnimatePresence>
        {memberToRemove && (
          <BillConfirm
            title="Remove Member?" icon={UserMinus}
            action="Yes, Remove" busyAction="Removing..." busy={removing}
            onConfirm={handleRemove} onClose={() => setMemberToRemove(null)}
          >
            Are you sure you want to remove <strong className="text-white">{personName(memberToRemove)}</strong> from this bill?
          </BillConfirm>
        )}
      </AnimatePresence>

      <UpgradeModal
        open={showUpgrade}
        onClose={() => setShowUpgrade(false)}
        limitType="members"
        current={members.length}
        limit={memberLimit}
      />
    </div>
  );
}
