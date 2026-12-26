import { useEffect, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { Search, UserMinus, UserPlus, X } from "lucide-react";
import toast from "react-hot-toast";
import ModalShell from "../ModalShell";
import UpgradeModal from "../UpgradeModal";
import { DashedAddButton, ModalHeader, SegmentedControl, TextInput } from "./ui";
import { useLimits } from "../../hooks/useLimits";
import { personName } from "../../lib/people";
import { supabase } from "../../lib/supabase";

const GUEST_FORM_DEFAULT = { firstName: "", lastName: "", email: "" };
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** Who is on the bill, and the pop-ups to add and remove people. */
export default function MembersTab({ bill, members, userId, isHost, isArchived, refresh }) {
  // Add member modal
  const [showAddMember, setShowAddMember] = useState(false);
  const [memberType, setMemberType] = useState("registered");
  const [searchQuery, setSearchQuery] = useState("");
  const [searchResults, setSearchResults] = useState([]);
  const [searching, setSearching] = useState(false);
  const [addingMember, setAddingMember] = useState(false);
  const [guestForm, setGuestForm] = useState(GUEST_FORM_DEFAULT);

  const [memberToRemove, setMemberToRemove] = useState(null);
  const [removingMember, setRemovingMember] = useState(false);

  // Limits
  const { canAddMember, memberLimit } = useLimits(userId, members.length);
  const [showUpgradeModal, setShowUpgradeModal] = useState(false);
  //  Member search

  useEffect(() => {
    if (memberType !== "registered" || searchQuery.trim().length < 2) {
      setSearchResults([]);
      return;
    }
    const timeout = setTimeout(async () => {
      setSearching(true);
      const { data, error } = await supabase
        .rpc("search_users", { p_query: searchQuery });

      if (error) console.error("[memberSearch] error:", error);

      const existingIds = members
        .filter((m) => m.member_type === "registered")
        .map((m) => m.user_id);
      setSearchResults((data || []).filter((u) => !existingIds.includes(u.id)));
      setSearching(false);
    }, 400);
    return () => clearTimeout(timeout);
  }, [searchQuery, memberType, members]);

  const getMemberName = personName;
  const memberAddLocked = isHost && !isArchived && !canAddMember;

  const handleAddRegistered = async (profile) => {
    setAddingMember(true);
    const { error } = await supabase.from("bill_members").insert({
      bill_id: bill.id,
      user_id: profile.id,
      role: "member",
      member_type: "registered",
    });
    if (error) {
      console.error("[handleAddRegistered]", error);
      toast.error(error.message);
    } else {
      toast.success(`${profile.first_name} added`);
      setSearchQuery("");
      setSearchResults([]);
      refresh();
    }
    setAddingMember(false);
  };

  const handleAddGuest = async () => {
    const { firstName, lastName, email } = guestForm;
    if (!firstName.trim() || !lastName.trim() || !email.trim())
      return toast.error("All fields are required");
    if (!EMAIL_REGEX.test(email)) return toast.error("Invalid email");

    setAddingMember(true);
    try {
      const { error } = await supabase.rpc("add_guest", {
        p_bill: bill.id,
        p_first_name: firstName,
        p_last_name: lastName,
        p_email: email,
      });
      if (error) throw error;

      toast.success("Guest added");
      setGuestForm(GUEST_FORM_DEFAULT);
      setShowAddMember(false);
      refresh();
    } catch (err) {
      console.error("[handleAddGuest]", err);
      toast.error(err.message);
    } finally {
      setAddingMember(false);
    }
  };

  const confirmRemoveMember = (member) => {
    setMemberToRemove(member);
  };

  const handleRemoveMember = async () => {
    if (!memberToRemove) return;
    setRemovingMember(true);
    const { error } = await supabase.rpc("remove_member", {
      p_member: memberToRemove.id,
    });
    if (error) {
      console.error("[handleRemoveMember]", error);
      toast.error(error.message);
      setRemovingMember(false);
      return;
    }
    toast.success("Member removed. The bill has a new invite code.");
    setMemberToRemove(null);
    setRemovingMember(false);
    refresh();
  };

  const closeAddMember = () => {
    setShowAddMember(false);
    setSearchQuery("");
    setSearchResults([]);
    setGuestForm(GUEST_FORM_DEFAULT);
  };

  const MEMBER_TYPE_OPTIONS = [
    { value: "registered", label: "Registered User" },
    { value: "guest", label: "Guest" },
  ];

  return (
    <div className="space-y-3">
        {isHost && !isArchived && (
          <DashedAddButton
            onClick={() => {
              if (!canAddMember) return;
              setShowAddMember(true);
            }}
            icon={UserPlus}
            label={`Add Member${!canAddMember ? ` (${memberLimit}/${memberLimit})` : ""}`}
            disabled={!canAddMember}
            title={!canAddMember ? "Member limit reached" : "Add a member"}
          />
        )}
        {memberAddLocked && (
          <div className="flex items-center justify-between gap-3 rounded-2xl border border-slate-800/70 bg-slate-950/30 px-4 py-3">
            <p className="text-xs text-slate-400">
              Member limit reached for this plan.
            </p>
            <button
              type="button"
              onClick={() => setShowUpgradeModal(true)}
              className="text-xs font-black uppercase tracking-widest text-emerald-400 hover:text-emerald-300 transition"
            >
              See Premium
            </button>
          </div>
        )}

        <div className="space-y-3">
          {members.map((member, i) => {
            const name = getMemberName(member);
            const contact =
              member.member_type === "guest"
                ? member.guests?.email
                : `@${member.profiles?.username}`;
            const initials = name
              ?.split(" ")
              .map((n) => n[0])
              .join("")
              .toUpperCase()
              .slice(0, 2);

            return (
              <motion.div
                key={member.id}
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: i * 0.04 }}
                className="flex items-center gap-3 rounded-2xl border border-slate-800/70 bg-slate-900/60 p-4 transition hover:border-slate-700"
              >
                <div className="w-10 h-10 rounded-2xl bg-gradient-to-br from-emerald-600 to-teal-600 flex items-center justify-center text-white font-bold text-xs flex-shrink-0">
                  {initials}
                </div>
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-semibold text-white truncate">
                    {name}
                  </p>
                  <p className="text-xs text-slate-400 truncate">
                    {contact}
                  </p>
                </div>
                <div className="flex items-center gap-2 flex-shrink-0">
                  <span
                    className={`text-xs px-2 py-0.5 rounded-full font-medium ${member.role === "host"
                      ? "bg-emerald-950 text-emerald-400"
                      : member.member_type === "guest"
                        ? "bg-slate-800 text-slate-400"
                        : "bg-teal-950 text-teal-400"
                      }`}
                  >
                    {member.role === "host"
                      ? "host"
                      : member.member_type === "guest"
                        ? "guest"
                        : "member"}
                  </span>
                  {isHost && member.role !== "host" && !isArchived && (
                    <button
                      onClick={() => confirmRemoveMember(member)}
                      aria-label={`Remove ${name}`}
                      className="w-10 h-10 flex items-center justify-center rounded-lg hover:bg-red-950 text-slate-400 hover:text-red-400 transition"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </motion.div>
            );
          })}
        </div>

      {/* ── Add Member Modal ── */}
      <AnimatePresence>
        {showAddMember && (
          <ModalShell label="Add Member" onClose={closeAddMember}>
            <ModalHeader title="Add Member" onClose={closeAddMember} />

            <div className="mb-5">
              <SegmentedControl
                options={MEMBER_TYPE_OPTIONS}
                value={memberType}
                onChange={setMemberType}
              />
            </div>

            {memberType === "registered" && (
              <div className="space-y-3">
                {memberAddLocked && (
                  <p className="text-xs text-amber-400 text-center py-2">
                    Member limit reached for this plan.
                  </p>
                )}
                <div className="relative">
                  <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 w-4 h-4" />
                  <input
                    type="text"
                    placeholder="Search by username..."
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    disabled={memberAddLocked}
                    className="w-full pl-10 pr-4 py-2.5 rounded-xl bg-slate-800 border border-slate-700 text-white placeholder-slate-400 focus:outline-none focus:border-emerald-500/50 text-sm"
                  />
                </div>
                {searching && (
                  <p className="text-xs text-slate-400 text-center py-2">
                    Searching...
                  </p>
                )}
                {searchResults.length > 0 && (
                  <div className="space-y-1.5">
                    {searchResults.map((profile) => (
                      <button
                        key={profile.id}
                        onClick={() => handleAddRegistered(profile)}
                        disabled={addingMember || memberAddLocked}
                        className="flex items-center justify-between w-full p-3 rounded-xl bg-slate-800/60 border border-slate-700/40 hover:border-emerald-500/40 hover:bg-emerald-500/5 transition cursor-pointer text-left disabled:opacity-50 disabled:cursor-not-allowed"
                      >
                        <div>
                          <p className="text-sm font-medium text-white">
                            {profile.first_name} {profile.last_name}
                          </p>
                          <p className="text-xs text-slate-400">
                            @{profile.username}
                          </p>
                        </div>
                        <div className="w-8 h-8 flex items-center justify-center rounded-lg bg-emerald-950 text-emerald-400 transition">
                          <UserPlus className="w-4 h-4" />
                        </div>
                      </button>
                    ))}
                  </div>
                )}
                {searchQuery.length >= 2 &&
                  !searching &&
                  searchResults.length === 0 && (
                    <p className="text-xs text-slate-400 text-center py-4">
                      No users found
                    </p>
                  )}
              </div>
            )}

            {memberType === "guest" && (
              <div className="space-y-3">
                {memberAddLocked && (
                  <p className="text-xs text-amber-400 text-center py-2">
                    Member limit reached for this plan.
                  </p>
                )}
                <div className="grid grid-cols-2 gap-2.5">
                  <TextInput
                    placeholder="First Name"
                    value={guestForm.firstName}
                    onChange={(e) =>
                      setGuestForm({ ...guestForm, firstName: e.target.value })
                    }
                    disabled={memberAddLocked}
                  />
                  <TextInput
                    placeholder="Last Name"
                    value={guestForm.lastName}
                    onChange={(e) =>
                      setGuestForm({ ...guestForm, lastName: e.target.value })
                    }
                    disabled={memberAddLocked}
                  />
                </div>
                <TextInput
                  type="email"
                  placeholder="Email address"
                  value={guestForm.email}
                  onChange={(e) =>
                    setGuestForm({ ...guestForm, email: e.target.value })
                  }
                  disabled={memberAddLocked}
                />
                <button
                  onClick={handleAddGuest}
                  disabled={addingMember || memberAddLocked}
                  className="w-full py-2.5 bg-emerald-500 hover:bg-emerald-400 text-black rounded-xl font-semibold text-sm transition disabled:opacity-50"
                >
                  {addingMember ? "Adding..." : "Add Guest"}
                </button>
              </div>
            )}
          </ModalShell>
        )}
      </AnimatePresence>

      <AnimatePresence>
        {memberToRemove && (
          <ModalShell label="Remove member" onClose={() => setMemberToRemove(null)}>
            <div className="rounded-xl bg-rose-950/30 border border-rose-500/20 p-5 text-center mb-6">
              <div className="w-12 h-12 rounded-2xl bg-rose-950 border border-rose-500/30 flex items-center justify-center mx-auto mb-3">
                <UserMinus className="w-5 h-5 text-rose-400" />
              </div>
              <h2 className="text-xl font-semibold text-white mb-2">Remove Member?</h2>
              <p className="text-sm text-slate-400 leading-relaxed">
                Are you sure you want to remove <span className="text-white font-medium">{getMemberName(memberToRemove)}</span> from this bill?
              </p>
            </div>
            <div className="flex gap-3">
              <button
                onClick={() => setMemberToRemove(null)}
                disabled={removingMember}
                className="flex-1 py-2.5 rounded-xl border border-slate-700 text-slate-300 text-sm font-semibold hover:bg-slate-800 transition disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                onClick={handleRemoveMember}
                disabled={removingMember}
                className="flex-1 py-2.5 rounded-xl bg-rose-500 hover:bg-rose-400 text-white text-sm font-semibold transition disabled:opacity-50 flex items-center justify-center gap-2"
              >
                {removingMember ? "Removing..." : "Yes, Remove"}
              </button>
            </div>
          </ModalShell>
        )}
      </AnimatePresence>

      <UpgradeModal
        open={showUpgradeModal}
        onClose={() => setShowUpgradeModal(false)}
        limitType="members"
        current={members.length}
        limit={memberLimit}
      />
    </div>
  );
}
