import { useState } from "react";
import { useAuth } from "../context/AuthContext";
import { Link, useLocation } from "react-router-dom";
import { motion } from "framer-motion";
import { User, Mail, Lock, AtSign, ArrowRight, Eye, EyeOff } from "lucide-react";
import toast, { Toaster } from "react-hot-toast";
import { supabase } from "../lib/supabase";
import { inviteCode, joinPath, withInvite } from "../lib/invite";
import { splitName } from "../lib/people";
import PageNavbar, { BrandLogo, NavbarLink } from "../components/PageNavbar";
import PasswordRules from "../components/PasswordRules";
import { getPasswordError } from "../utils/passwordValidation";

//  Constants 

const TOAST_STYLE = {
  style: { background: '#1e293b', color: '#fff', border: '1px solid #334155', fontSize: '13px' }
};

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

//  Sub-components 

function InputField({ icon: Icon, label, error, children, className = "", ...props }) {
  const errorId = `${props.name}-error`;
  return (
    <div>
      <label htmlFor={props.name} className="mb-1.5 ml-1 block text-sm font-medium text-slate-300">{label}</label>
      <div className="relative">
        <Icon aria-hidden="true" className="absolute left-3 top-3.5 text-slate-400 w-4 h-4" />
        <input
          id={props.name}
          aria-invalid={Boolean(error)}
          {...props}
          aria-describedby={[error && errorId, props["aria-describedby"]].filter(Boolean).join(" ") || undefined}
          className={`w-full pl-10 pr-4 py-3 rounded-xl border border-slate-700 bg-slate-800/70 text-white placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-500 focus:border-emerald-500 text-sm transition ${className}`}
        />
        {children}
      </div>
      {error && <p id={errorId} className="mt-1 ml-1 text-xs text-red-400">{error}</p>}
    </div>
  );
}

function BackgroundBlobs() {
  return (
    <div className="pointer-events-none absolute inset-0 overflow-hidden">
      <div className="absolute top-20 left-10 w-72 h-72 bg-emerald-500/20 rounded-full blur-3xl" />
      <div className="absolute bottom-20 right-10 w-96 h-96 bg-emerald-400/10 rounded-full blur-3xl" />
    </div>
  );
}

// Shared wrapper for post-submit screens (success, resend)
function InfoScreen({ emoji, title, loginPath, children }) {
  return (
    <div className="relative min-h-screen flex items-center justify-center bg-gradient-to-br from-black via-slate-900 to-black text-white">
      <BackgroundBlobs />
      <PageNavbar
        fixed
        maxWidthClass="max-w-6xl"
        className="border-transparent bg-transparent backdrop-blur-0"
        left={<BrandLogo to="/landing" />}
        right={
          <>
            <NavbarLink to="/landing" tone="subtle">Home</NavbarLink>
            <NavbarLink to={loginPath} tone="subtle">Sign In</NavbarLink>
          </>
        }
      />
      <motion.div
        initial={{ opacity: 0, y: 24 }}
        animate={{ opacity: 1, y: 0 }}
        className="relative bg-slate-900/80 backdrop-blur-xl border border-slate-800 rounded-3xl shadow-2xl w-full max-w-md p-10 text-center"
      >
        <div className="text-5xl mb-4">{emoji}</div>
        <h2 className="text-2xl font-semibold mb-4">{title}</h2>
        {children}
      </motion.div>
    </div>
  );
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
  const [showPassword, setShowPassword] = useState(false);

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

  //  Post-submit screens 

  // New registration — confirmation email sent
  if (registered) {
    return (
      <InfoScreen emoji="📬" title="Check your email" loginPath={loginPath}>
        <p className="text-slate-400 text-sm mb-6">
          We sent a confirmation link to{" "}
          <span className="text-emerald-400 font-semibold">
            {form.email}
          </span>.
          Please check your inbox and confirm your email address to finish setting up your account.
        </p>
        <Link
          to={loginPath}
          className="inline-block bg-emerald-500 hover:bg-emerald-400 text-black px-6 py-3 rounded-xl font-semibold transition"
        >
          Go to Login
        </Link>
        <button
          onClick={handleResend}
          disabled={resending}
          className="mt-5 block w-full text-sm text-slate-400 hover:text-white transition disabled:opacity-70"
        >
          {resending ? 'Sending...' : "Didn't get it? Resend the email"}
        </button>
      </InfoScreen>
    );
  }

  //  Register form 

  return (
    <div className="relative min-h-screen flex items-center justify-center bg-gradient-to-br from-black via-slate-900 to-black text-white px-6 pt-24 pb-6">
      <BackgroundBlobs />
      <Toaster position="top-center" toastOptions={TOAST_STYLE} />
      <PageNavbar
        fixed
        maxWidthClass="max-w-6xl"
        className="border-transparent bg-transparent backdrop-blur-0"
        left={<BrandLogo to="/landing" />}
        right={
          <>
            <NavbarLink to="/landing" tone="subtle">Home</NavbarLink>
            <NavbarLink to={loginPath} tone="subtle">Sign In</NavbarLink>
          </>
        }
      />

      <motion.div
        initial={{ opacity: 0, y: 24 }}
        animate={{ opacity: 1, y: 0 }}
        className="relative bg-slate-900/80 backdrop-blur-xl border border-slate-800 rounded-3xl shadow-2xl w-full max-w-md p-5 sm:p-8"
      >
        <div className="text-center mb-8">
          <h1 className="text-3xl font-bold">Create Account</h1>
          <p className="text-slate-400 text-sm mt-1">{code ? "Then you can join the bill" : "Join Splitify and split bills with ease"}</p>
        </div>

        <form onSubmit={handleSubmit} noValidate className="space-y-4">
          <InputField icon={User} name="name" label="Name" placeholder="e.g. Ana Cruz" autoComplete="name"
            value={form.name} onChange={handleChange} error={fieldErrors.name} />
          <InputField icon={AtSign} name="username" label="Username" placeholder="e.g. anacruz"
            autoComplete="username" autoCapitalize="none" spellCheck={false}
            value={form.username} onChange={handleChange} error={fieldErrors.username} />
          <InputField icon={Mail} name="email" type="email" label="Email" placeholder="name@example.com"
            autoComplete="email"
            value={form.email} onChange={handleChange} error={fieldErrors.email} />
          <InputField icon={Lock} name="password" type={showPassword ? "text" : "password"} label="Password"
            placeholder="Make a password" autoComplete="new-password" autoCapitalize="none" spellCheck={false}
            aria-describedby="password-rules" className="pr-12"
            value={form.password} onChange={handleChange} error={fieldErrors.password}>
            <button
              type="button"
              onClick={() => setShowPassword((shown) => !shown)}
              aria-label={showPassword ? "Hide password" : "Show password"}
              className="absolute right-0 top-0 flex h-full w-11 items-center justify-center rounded-xl text-slate-400 transition hover:text-white"
            >
              {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
            </button>
          </InputField>
          <PasswordRules id="password-rules" password={form.password} />

          <motion.button
            whileTap={{ scale: 0.98 }}
            type="submit"
            disabled={loading}
            className="w-full bg-emerald-500 hover:bg-emerald-400 text-black py-3 rounded-xl font-semibold flex items-center justify-center gap-2 transition disabled:opacity-70 mt-2"
          >
            {loading
              ? "Creating account..."
              : <> Create Account <ArrowRight className="w-4 h-4" /></>
            }
          </motion.button>
        </form>

        <p className="text-center text-sm text-slate-400 mt-8">
          Already have an account?{" "}
          <Link to={loginPath} className="inline-flex min-h-11 items-center text-emerald-400 font-semibold hover:text-emerald-300 transition">
            Sign In
          </Link>
        </p>
        {code && (
          <Link
            to={joinPath(code)}
            className="mt-2 flex min-h-11 items-center justify-center text-sm text-slate-300 underline underline-offset-4 hover:text-white"
          >
            Join without an account
          </Link>
        )}
      </motion.div>
    </div>
  );
}
