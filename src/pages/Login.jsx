import { useState } from "react";
import { useAuth } from "../context/AuthContext";
import { useNavigate, useLocation, Link } from "react-router-dom";
import toast from "react-hot-toast";
import { afterLoginPath, inviteCode, joinPath, withInvite } from "../lib/invite";
import AuthShell from "../components/AuthShell";
import InputField from "../components/InputField";
import PasswordField from "../components/PasswordField";
import SubmitButton from "../components/SubmitButton";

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
    <AuthShell
      title="Sign in"
      subtitle={code ? "Then you can join the bill." : null}
      link={{ to: withInvite("/register", code), label: "Register" }}
    >
      <form onSubmit={handleSubmit} noValidate className="space-y-5">
        <InputField
          name="login"
          label="Email or username"
          type="text"
          autoComplete="username"
          autoCapitalize="none"
          spellCheck={false}
          value={login}
          onChange={(e) => {
            setLogin(e.target.value);
            setLoginError("");
          }}
          error={loginError}
        />
        <PasswordField
          name="password"
          label="Password"
          autoComplete="current-password"
          value={password}
          onChange={(e) => {
            setPassword(e.target.value);
            setPasswordError("");
          }}
          error={passwordError}
        />
        <SubmitButton busy={loading} busyLabel="Signing in...">Sign In</SubmitButton>
      </form>

      <div className="mt-5 flex flex-wrap items-center justify-between gap-x-6 text-sm text-slate-300">
        <Link to="/forgot-password" className="inline-flex min-h-11 items-center font-semibold text-emerald-400 transition hover:text-emerald-300">Forgot password?</Link>
        <p>
          New here?{" "}
          <Link to={withInvite("/register", code)} className="inline-flex min-h-11 items-center font-semibold text-emerald-400 transition hover:text-emerald-300">Create an account</Link>
        </p>
      </div>
      {code && (
        <Link to={joinPath(code)} className="mt-2 inline-flex min-h-11 items-center text-sm text-slate-300 underline underline-offset-4 hover:text-white">
          Join without an account
        </Link>
      )}
    </AuthShell>
  );
}
