import { useState } from "react";
import { useAuth } from "../context/AuthContext";
import { Link, useLocation } from "react-router-dom";
import toast from "react-hot-toast";
import { supabase } from "../lib/supabase";
import { inviteCode, joinPath, withInvite } from "../lib/invite";
import { splitName } from "../lib/people";
import AuthShell from "../components/AuthShell";
import InputField from "../components/InputField";
import PasswordField from "../components/PasswordField";
import PasswordRules from "../components/PasswordRules";
import SubmitButton from "../components/SubmitButton";
import { getPasswordError } from "../utils/passwordValidation";

//  Constants 

const FORM_DEFAULT = { name: "", username: "", email: "", password: "" };

//  Validation helpers 

function validateAll({ name, username, email, password }) {
  const errors = {};
  if (!name.trim()) errors.name = "Enter your name";
  if (!username.trim()) errors.username = "Choose a username";
  else if (!/^[^@\s]{1,30}$/.test(username.trim())) errors.username = "Up to 30 characters, no spaces or @";
  if (!email.trim()) errors.email = "Enter your email";
  else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) errors.email = "Enter a valid email, like name@example.com";
  const passwordError = getPasswordError(password);
  if (passwordError) errors.password = passwordError;
  return errors;
}

//  Main Component 

export default function Register() {
  const { signUp, resendConfirmation } = useAuth();
  const code = inviteCode(useLocation().search);
  const loginPath = withInvite("/login", code);

  const [form, setForm] = useState(FORM_DEFAULT);
  const [fieldErrors, setFieldErrors] = useState({});
  const [loading, setLoading] = useState(false);
  const [registered, setRegistered] = useState(false);

  const [resending, setResending] = useState(false);

  const handleChange = (e) => {
    const { name, value } = e.target;
    setForm(prev => ({ ...prev, [name]: value }));
    if (fieldErrors[name]) {
      setFieldErrors(prev => ({ ...prev, [name]: '' }));
    }
  };

  //  Resend confirmation email 

  const handleResend = async () => {
    setResending(true);
    try {
      await resendConfirmation(form.email.trim().toLowerCase(), code);
      toast.success('Confirmation email sent');
    } catch (err) {
      console.error('[handleResend]', err);
      toast.error(err.message || 'Failed to resend confirmation email');
    } finally {
      setResending(false);
    }
  };

  //  Register submit 

  const handleSubmit = async (e) => {
    e.preventDefault();

    const errors = validateAll(form);
    if (Object.keys(errors).length > 0) {
      setFieldErrors(errors);
      return;
    }

    setLoading(true);
    const name = splitName(form.name);
    try {
      const { data: available, error: usernameError } = await supabase
        .rpc('username_available', { p_username: form.username });
      if (usernameError) throw usernameError;
      if (!available) {
        setFieldErrors(prev => ({ ...prev, username: 'This username is already taken' }));
        return;
      }

      const { alreadyRegistered, needsConfirmation } = await signUp(form.email.trim().toLowerCase(), form.password, {
        ...name,
        nickname: name.firstName,
        username: form.username.trim(),
      }, code);
      if (alreadyRegistered) {
        setFieldErrors(prev => ({
          ...prev,
          email: 'This email is already registered. Please log in.'
        }));
        return;
      }
      // When already signed in, the router moves on by itself.
      setRegistered(needsConfirmation);
    } catch (err) {
      console.error('[handleSubmit] signUp error:', err);
      toast.error(err.message || 'Something went wrong');
    } finally {
      setLoading(false);
    }
  };

  const link = { to: loginPath, label: "Sign In" };

  // New registration, when Supabase is set to confirm emails first
  if (registered) {
    return (
      <AuthShell title="Check your email" link={link}>
        <p className="text-slate-300">
          We sent a confirmation link to <strong className="text-white [overflow-wrap:anywhere]">{form.email}</strong>.
          Open it to finish setting up your account.
        </p>
        <div className="mt-6 flex flex-wrap items-center gap-x-6 gap-y-2 text-sm">
          <Link to={loginPath} className="inline-flex min-h-11 items-center font-semibold text-emerald-400 transition hover:text-emerald-300">Go to Login</Link>
          <button
            onClick={handleResend}
            disabled={resending}
            className="min-h-11 text-slate-300 underline underline-offset-4 transition hover:text-white disabled:opacity-60"
          >
            {resending ? 'Sending...' : "Didn't get it? Resend the email"}
          </button>
        </div>
      </AuthShell>
    );
  }

  return (
    <AuthShell title="Create an account" subtitle={code ? "Then you can join the bill." : null} link={link}>
      <form onSubmit={handleSubmit} noValidate className="space-y-5">
        <InputField name="name" label="Name" placeholder="e.g. Ana Cruz" autoComplete="name"
          value={form.name} onChange={handleChange} error={fieldErrors.name} />
        <InputField name="username" label="Username" placeholder="e.g. anacruz"
          autoComplete="username" autoCapitalize="none" spellCheck={false}
          value={form.username} onChange={handleChange} error={fieldErrors.username} />
        <InputField name="email" type="email" label="Email" placeholder="name@example.com" autoComplete="email"
          value={form.email} onChange={handleChange} error={fieldErrors.email} />
        <div>
          <PasswordField name="password" label="Password" placeholder="Make a password" autoComplete="new-password"
            aria-describedby="password-rules"
            value={form.password} onChange={handleChange} error={fieldErrors.password} />
          <div className="mt-3"><PasswordRules id="password-rules" password={form.password} /></div>
        </div>
        <SubmitButton busy={loading} busyLabel="Creating account...">Create Account</SubmitButton>
      </form>

      <p className="mt-5 text-sm text-slate-300">
        Already have an account?{" "}
        <Link to={loginPath} className="inline-flex min-h-11 items-center font-semibold text-emerald-400 transition hover:text-emerald-300">Sign In</Link>
      </p>
      {code && (
        <Link to={joinPath(code)} className="inline-flex min-h-11 items-center text-sm text-slate-300 underline underline-offset-4 hover:text-white">
          Join without an account
        </Link>
      )}
    </AuthShell>
  );
}
