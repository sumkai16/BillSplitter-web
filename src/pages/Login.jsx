import { useState } from "react";
import { useAuth } from "../context/AuthContext";
import { useNavigate, useLocation, Link } from "react-router-dom";
import { motion } from "framer-motion";
import { User, Lock, ArrowRight } from "lucide-react";
import toast, { Toaster } from "react-hot-toast";
import { afterLoginPath, inviteCode, joinPath, withInvite } from "../lib/invite";
import PageNavbar, { BrandLogo, NavbarLink } from "../components/PageNavbar";

export default function Login() {

  const [login, setLogin] = useState("");
  const [loginError, setLoginError] = useState("");
  const [password, setPassword] = useState("");
  const [passwordError, setPasswordError] = useState("");
  const [loading, setLoading] = useState(false);

  const { signIn } = useAuth();
  const navigate = useNavigate();
  const { search } = useLocation();
  const code = inviteCode(search);

  const handleSubmit = async (e) => {

    e.preventDefault();

    if (!login.trim() || !password) {
      setLoginError(login.trim() ? "" : "Enter your email or username");
      setPasswordError(password ? "" : "Enter your password");
      return;
    }

    setLoading(true);

    try {

      await signIn(login, password);
      navigate(afterLoginPath(search));

    } catch (err) {

      const known = err.code === "P0001" || err.status === 429;
      toast.error(known ? err.message : "Incorrect email, username or password");

    } finally {

      setLoading(false);

    }
  };

  return (

    <div className="relative min-h-screen flex items-center justify-center overflow-hidden bg-gradient-to-br from-black via-slate-900 to-black p-4 text-white">

      {/* Spotify Glow Background */}
      <div className="absolute top-20 left-10 w-72 h-72 bg-emerald-500/20 rounded-full blur-3xl" />
      <div className="absolute bottom-20 right-10 w-96 h-96 bg-emerald-400/10 rounded-full blur-3xl" />

      <Toaster position="top-center" />

      <PageNavbar
        fixed
        maxWidthClass="max-w-6xl"
        className="border-transparent bg-transparent backdrop-blur-0"
        left={<BrandLogo to="/landing" />}
        right={
          <>
            <NavbarLink to="/landing" tone="subtle">Home</NavbarLink>
            <NavbarLink to={withInvite("/register", code)} tone="subtle">Register</NavbarLink>
          </>
        }
      />

      <motion.div
        initial={{ opacity: 0, y: 30 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.7 }}
        className="relative bg-slate-900/80 backdrop-blur-xl border border-slate-800 rounded-3xl shadow-2xl w-full max-w-md p-8"
      >
        <div className="text-center mb-8">
          <h1 className="text-3xl font-bold">
            Welcome Back
          </h1>

          <p className="text-slate-400 mt-1 text-sm">
            {code ? "Sign in to join the bill" : "Sign in to your Splitify account"}
          </p>
        </div>

        <form onSubmit={handleSubmit} noValidate className="space-y-4">

          <div className="relative">

            <User className="absolute left-3 top-3.5 text-slate-400 w-4 h-4" />

            <input
              type="text"
              autoComplete="username"
              autoCapitalize="none"
              spellCheck={false}
              aria-label="Email or username"
              placeholder="Email or username"
              value={login}
              onChange={(e) => {

                const nextValue = e.target.value;

                setLogin(nextValue);
                setLoginError("");

              }}
              className="w-full pl-10 pr-4 py-3 rounded-xl border border-slate-700 bg-slate-800/70 text-white focus:outline-none focus:ring-2 focus:ring-emerald-500 focus:border-emerald-500 text-sm transition"
            />

            {loginError && (
              <p className="mt-1 ml-1 text-xs text-red-400">
                {loginError}
              </p>
            )}

          </div>

          <div className="relative">

            <Lock className="absolute left-3 top-3.5 text-slate-400 w-4 h-4" />

            <input
              type="password"
              autoComplete="current-password"
              aria-label="Password"
              placeholder="Password"
              value={password}
              onChange={(e) => {

                const nextValue = e.target.value;

                setPassword(nextValue);
                setPasswordError("");

              }}
              className="w-full pl-10 pr-4 py-3 rounded-xl border border-slate-700 bg-slate-800/70 text-white focus:outline-none focus:ring-2 focus:ring-emerald-500 focus:border-emerald-500 text-sm transition"
            />

            {passwordError && (
              <p className="mt-1 ml-1 text-xs text-red-400">
                {passwordError}
              </p>
            )}

          </div>

          <p className="text-xs text-slate-400 ml-2">

            <Link
              to="/forgot-password"
              className="inline-flex min-h-11 items-center text-emerald-400 font-semibold hover:text-emerald-300 transition"
            >
              Forgot Password?
            </Link>

          </p>

          <motion.button
            whileTap={{ scale: 0.97 }}
            type="submit"
            disabled={loading}
            className="w-full bg-emerald-500 hover:bg-emerald-400 text-black py-3 rounded-xl font-semibold flex items-center justify-center gap-2 transition"
          >

            {loading ? "Signing in..." : (
              <>
                Sign In <ArrowRight className="w-4 h-4" />
              </>
            )}

          </motion.button>

        </form>

        <p className="text-center text-sm text-slate-400 mt-6">

          Don't have an account?{" "}

          <Link
            to={withInvite("/register", code)}
            className="inline-flex min-h-11 items-center text-emerald-400 font-semibold hover:text-emerald-300 transition"
          >
            Register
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
