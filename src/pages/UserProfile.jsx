import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { AnimatePresence } from "framer-motion";
import toast, { Toaster } from "react-hot-toast";
import { useAuth } from "../context/AuthContext";
import { supabase } from "../lib/supabase";
import { TOAST_STYLE } from "../lib/toast";
import PageNavbar, { BrandLogo, NavbarButton } from "../components/PageNavbar";
import InputField from "../components/InputField";
import ModalShell from "../components/ModalShell";
import PasswordField from "../components/PasswordField";
import PasswordRules from "../components/PasswordRules";
import ProfilePayments from "../components/ProfilePayments";
import SubmitButton from "../components/SubmitButton";
import { ModalHeader } from "../components/bill/ui";
import { getConfirmPasswordError, getPasswordError } from "../utils/passwordValidation";

const ACCOUNT_LABELS = { standard: "Free plan", premium: "Premium" };
const JOINED = new Intl.DateTimeFormat("en-US", { month: "long", year: "numeric" });

const emptyForm = {
  firstName: "",
  lastName: "",
  username: "",
  nickname: "",
  email: "",
};

export default function UserProfile() {
  const { user, signOut } = useAuth();
  const navigate = useNavigate();
  const [profile, setProfile] = useState(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState(emptyForm);
  const [pwModalOpen, setPwModalOpen] = useState(false);

  useEffect(() => {
    const fetchProfile = async () => {
      const { data, error } = await supabase
        .from("profiles")
        .select("*")
        .eq("id", user.id)
        .single();

      if (error) {
        toast.error("Failed to load profile");
      } else {
        setProfile(data);
        setForm({
          firstName: data?.first_name ?? "",
          lastName: data?.last_name ?? "",
          username: data?.username ?? "",
          nickname: data?.nickname ?? "",
          email: data?.email ?? "",
        });
      }
      setLoading(false);
    };

    if (user?.id) fetchProfile();
  }, [user?.id]);

  const isDirty = useMemo(() => {
    if (!profile) return false;
    return (
      form.firstName !== (profile.first_name ?? "") ||
      form.lastName !== (profile.last_name ?? "") ||
      form.username !== (profile.username ?? "") ||
      form.nickname !== (profile.nickname ?? "") ||
      form.email !== (profile.email ?? "")
    );
  }, [form, profile]);

  const handleChange = (field) => (event) => {
    setForm((prev) => ({ ...prev, [field]: event.target.value }));
  };

  const getEmailError = (value) => {
    if (!value || value.trim() === "") return "Email is required";
    if (/\s/.test(value)) return "Email cannot contain spaces";
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value))
      return "Please enter a valid email address";
    return "";
  };

  const handleReset = () => {
    if (!profile) return;
    setForm({
      firstName: profile.first_name ?? "",
      lastName: profile.last_name ?? "",
      username: profile.username ?? "",
      nickname: profile.nickname ?? "",
      email: profile.email ?? "",
    });
  };

  const handleSave = async () => {
    if (!profile) return;
    if (!form.firstName.trim() || !form.username.trim())
      return toast.error("Please complete all required fields");

    const emailError = getEmailError(form.email);
    if (emailError) return toast.error(emailError);

    setSaving(true);
    try {
      const emailChanged = form.email.trim().toLowerCase() !== (profile.email ?? "");
      if (emailChanged) {
        const { error: emailErrorUpdate } = await supabase.auth.updateUser({
          email: form.email.trim(),
        });
        if (emailErrorUpdate) throw emailErrorUpdate;
      }

      const updates = {
        first_name: form.firstName.trim(),
        last_name: form.lastName.trim(),
        username: form.username.trim(),
        nickname: form.nickname.trim(),
      };

      const { data, error } = await supabase
        .from("profiles")
        .update(updates)
        .eq("id", profile.id)
        .select()
        .single();

      if (error) throw error;

      setProfile(data);
      setForm({
        firstName: data?.first_name ?? "",
        lastName: data?.last_name ?? "",
        username: data?.username ?? "",
        nickname: data?.nickname ?? "",
        email: data?.email ?? "",
      });
      toast.success(
        emailChanged
          ? "Profile updated. Your email changes once you open the links we sent."
          : "Profile updated",
      );
    } catch {
      toast.error("Failed to update profile");
    } finally {
      setSaving(false);
    }
  };
  const handleLogout = async () => {
    await signOut();
    navigate("/login");
  };
  if (!user) return null;

  return (
    <div className="min-h-screen bg-page text-white">
      <Toaster position="top-center" toastOptions={TOAST_STYLE} />

      <PageNavbar
        sticky
        maxWidthClass="max-w-6xl"
        left={<BrandLogo to="/dashboard" />}
        right={
          <>
            <NavbarButton onClick={() => navigate("/dashboard")}>Dashboard</NavbarButton>
            <NavbarButton onClick={handleLogout}>
              Sign out
            </NavbarButton>
          </>
        }
      />

      <main className="mx-auto max-w-3xl space-y-6 px-4 py-8 sm:px-8">
        {loading ? (
          <div className="flex justify-center py-20">
            <div className="w-8 h-8 border-4 border-emerald-400 border-t-transparent rounded-full animate-spin" />
          </div>
        ) : (
          <>
            <div>
              <h1 className="text-3xl font-bold tracking-tight [overflow-wrap:anywhere]">
                {profile?.first_name} {profile?.last_name}
              </h1>
              <p className="mt-1 text-slate-300">
                {[
                  profile?.username && `@${profile.username}`,
                  ACCOUNT_LABELS[profile?.account_type],
                  profile?.created_at && `Joined ${JOINED.format(new Date(profile.created_at))}`,
                ].filter(Boolean).join(" · ")}
              </p>
            </div>

            <form
              noValidate
              onSubmit={(e) => {
                e.preventDefault();
                handleSave();
              }}
              aria-labelledby="your-details"
              className="rounded-2xl border border-slate-800 bg-slate-900 p-5 sm:p-8"
            >
              <h2 id="your-details" className="mb-6 text-lg font-semibold">Your details</h2>
              <div className="grid gap-5 sm:grid-cols-2">
                <InputField name="firstName" label="First name" autoComplete="given-name" value={form.firstName} onChange={handleChange("firstName")} />
                <InputField name="lastName" label="Last name (optional)" autoComplete="family-name" value={form.lastName} onChange={handleChange("lastName")} />
                <InputField name="username" label="Username" autoComplete="username" autoCapitalize="none" spellCheck={false} value={form.username} onChange={handleChange("username")} />
                <InputField name="nickname" label="Nickname (optional)" autoComplete="nickname" value={form.nickname} onChange={handleChange("nickname")} />
                <div className="sm:col-span-2">
                  <InputField name="email" type="email" label="Email" autoComplete="email" value={form.email} onChange={handleChange("email")} />
                </div>
              </div>
              <div className="mt-6 flex flex-wrap gap-3">
                <button
                  type="submit"
                  disabled={!isDirty || saving}
                  className="min-h-12 rounded-xl bg-emerald-500 px-6 font-semibold text-slate-950 transition hover:bg-emerald-400 disabled:opacity-50"
                >
                  {saving ? "Saving..." : "Save changes"}
                </button>
                {isDirty && (
                  <button
                    type="button"
                    onClick={handleReset}
                    disabled={saving}
                    className="min-h-12 rounded-xl px-4 font-semibold text-slate-300 transition hover:text-white"
                  >
                    Undo changes
                  </button>
                )}
              </div>
            </form>

            {profile && <ProfilePayments profile={profile} onSaved={setProfile} />}

            <section aria-labelledby="your-password" className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-slate-800 bg-slate-900 p-5 sm:px-8 sm:py-6">
              <h2 id="your-password" className="text-lg font-semibold">Password</h2>
              <button
                type="button"
                onClick={() => setPwModalOpen(true)}
                className="min-h-11 rounded-xl border border-slate-600 px-4 text-sm font-semibold transition hover:border-slate-400 hover:bg-slate-800"
              >
                Change password
              </button>
            </section>
          </>
        )}
      </main>

      <AnimatePresence>
        {pwModalOpen && <ChangePasswordModal onClose={() => setPwModalOpen(false)} />}
      </AnimatePresence>
    </div>
  );
}

function ChangePasswordModal({ onClose }) {
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const validate = () => {
    const pwError = getPasswordError(password);
    if (pwError) return pwError;
    const confirmError = getConfirmPasswordError(password, confirmPassword);
    if (confirmError) return confirmError;
    return "";
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    const errorMessage = validate();
    if (errorMessage) return toast.error(errorMessage);

    setSubmitting(true);
    try {
      const { error } = await supabase.auth.updateUser({ password });
      if (error) throw error;
      toast.success("Password updated successfully");
      onClose?.();
    } catch {
      toast.error("Failed to update password. Please try again.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <ModalShell label="Change password" onClose={onClose}>
      <ModalHeader title="Change password" onClose={onClose} />
      <form onSubmit={handleSubmit} className="space-y-5">
        <div>
          <PasswordField
            name="new-password"
            label="New password"
            autoComplete="new-password"
            aria-describedby="password-rules"
            autoFocus
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
          <div className="mt-3"><PasswordRules id="password-rules" password={password} /></div>
        </div>
        <PasswordField
          name="confirm-password"
          label="Confirm new password"
          autoComplete="new-password"
          value={confirmPassword}
          onChange={(e) => setConfirmPassword(e.target.value)}
          error={confirmPassword && getConfirmPasswordError(password, confirmPassword)}
        />
        <SubmitButton busy={submitting} busyLabel="Updating...">Update password</SubmitButton>
      </form>
    </ModalShell>
  );
}
