import { useState } from "react";
import { useAuth } from "../context/AuthContext";
import { Link } from "react-router-dom";
import { motion } from "framer-motion";
import { User, Mail, Lock, AtSign, ArrowRight } from "lucide-react";
import toast, { Toaster } from "react-hot-toast";
import { supabase } from "../lib/supabase";
import PageNavbar, { BrandLogo, NavbarLink } from "../components/PageNavbar";
import {
  getPasswordError,
  getConfirmPasswordError,
} from "../utils/passwordValidation";

//  Constants 

const TOAST_STYLE = {
  style: { background: '#1e293b', color: '#fff', border: '1px solid #334155', fontSize: '13px' }
};

const FORM_DEFAULT = {
  firstName: "",
  lastName: "",
  nickname: "",
  username: "",
  email: "",
  password: "",
  confirmPassword: "",
};

//  Validation helpers 

function getEmailError(value) {
  if (!value?.trim()) return "This field is required";
  if (/\s/.test(value)) return "Email cannot contain spaces";

  const atCount = (value.match(/@/g) || []).length;
  if (atCount === 0) return 'Email must include "@"';
  if (atCount > 1) return 'Email must contain only one "@"';

  const [local, domain] = value.split("@");
  if (!local) return "Email must include a username before @";
  if (!domain) return "Email must include a domain after @";
  if (!domain.includes(".")) return "Email domain must include a dot";
  if (domain.startsWith(".") || domain.endsWith("."))
    return "Email domain cannot start or end with a dot";
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value))
    return "Please enter a valid email address";

  return "";
}

function getFieldError(name, value, form) {
  const trimmed = value?.trim?.() ?? value;

  if (["firstName", "lastName", "nickname", "username"].includes(name)) {
    if (!trimmed) return "This field is required";
  }
  if (name === "email") return getEmailError(value);
  if (name === "password") {
    return getPasswordError(value);
  }
  if (name === "confirmPassword") {
    return getConfirmPasswordError(form.password, value);
  }

  return "";
}

function validateAll(form) {
  const errors = {};
  Object.entries(form).forEach(([name, value]) => {
    const message = getFieldError(name, value, form);
    if (message) errors[name] = message;
  });
  return errors;
}

//  Sub-components 

function InputField({ icon: Icon, error, ...props }) {
  return (
    <div>
      <div className="relative">
        <Icon className="absolute left-3 top-3.5 text-slate-400 w-4 h-4" />
        <input
          {...props}
          className="w-full pl-10 pr-4 py-3 rounded-xl border border-slate-700 bg-slate-800/70 text-white placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-500 focus:border-emerald-500 text-sm transition"
        />
      </div>
      {error && <p className="mt-1 ml-1 text-xs text-red-400">{error}</p>}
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
function InfoScreen({ emoji, title, children }) {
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
            <NavbarLink to="/login" tone="subtle">Sign In</NavbarLink>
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
      await resendConfirmation(form.email.trim().toLowerCase());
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

    const allEmpty = Object.values(form).every(v => !v || v.trim() === "");
    if (allEmpty) {
      setFieldErrors(validateAll(form));
      return;
    }

    const errors = validateAll(form);
    if (Object.keys(errors).length > 0) {
      setFieldErrors(errors);
      return;
    }

    setLoading(true);
    try {
      const { data: available, error: usernameError } = await supabase
        .rpc('username_available', { p_username: form.username });
      if (usernameError) throw usernameError;
      if (!available) {
        setFieldErrors(prev => ({ ...prev, username: 'This username is already taken' }));
        return;
      }

      const { alreadyRegistered } = await signUp(form.email.trim().toLowerCase(), form.password, {
        firstName: form.firstName,
        lastName: form.lastName,
        nickname: form.nickname,
        username: form.username.trim(),
      });
      if (alreadyRegistered) {
        setFieldErrors(prev => ({
          ...prev,
          email: 'This email is already registered. Please log in.'
        }));
        return;
      }
      setRegistered(true);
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
      <InfoScreen emoji="📬" title="Check your email">
        <p className="text-slate-400 text-sm mb-6">
          We sent a confirmation link to{" "}
          <span className="text-emerald-400 font-semibold">
            {form.email}
          </span>.
          Please check your inbox and confirm your email address to finish setting up your account.
        </p>
        <Link
          to="/login"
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
    <div className="relative min-h-screen flex items-center justify-center bg-gradient-to-br from-black via-slate-900 to-black text-white p-6">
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
            <NavbarLink to="/login" tone="subtle">Sign In</NavbarLink>
          </>
        }
      />

      <motion.div
        initial={{ opacity: 0, y: 24 }}
        animate={{ opacity: 1, y: 0 }}
        className="relative bg-slate-900/80 backdrop-blur-xl border border-slate-800 rounded-3xl shadow-2xl w-full max-w-2xl p-5 sm:p-10"
      >
        <div className="text-center mb-8">
          <h1 className="text-3xl font-bold">Create Account</h1>
          <p className="text-slate-400 text-sm mt-1">Join Splitify and split bills with ease</p>
        </div>

        <form onSubmit={handleSubmit} noValidate className="space-y-4">
          <div className="grid md:grid-cols-2 gap-4">
            <InputField icon={User} name="firstName" placeholder="First Name"
              value={form.firstName} onChange={handleChange} error={fieldErrors.firstName} />
            <InputField icon={User} name="lastName" placeholder="Last Name"
              value={form.lastName} onChange={handleChange} error={fieldErrors.lastName} />
          </div>

          <div className="grid md:grid-cols-2 gap-4">
            <InputField icon={AtSign} name="nickname" placeholder="Nickname"
              value={form.nickname} onChange={handleChange} error={fieldErrors.nickname} />
            <InputField icon={AtSign} name="username" placeholder="Username"
              value={form.username} onChange={handleChange} error={fieldErrors.username} />
          </div>

          <InputField icon={Mail} name="email" type="email" placeholder="Email address"
            value={form.email} onChange={handleChange} error={fieldErrors.email} />

          <div className="grid md:grid-cols-2 gap-4">
            <InputField icon={Lock} name="password" type="password" placeholder="Password"
              value={form.password} onChange={handleChange} error={fieldErrors.password} />
            <InputField icon={Lock} name="confirmPassword" type="password" placeholder="Confirm Password"
              value={form.confirmPassword} onChange={handleChange} error={fieldErrors.confirmPassword} />
          </div>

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
          <Link to="/login" className="text-emerald-400 font-semibold hover:text-emerald-300 transition">
            Sign In
          </Link>
        </p>
      </motion.div>
    </div>
  );
}
