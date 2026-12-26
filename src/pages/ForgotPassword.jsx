import { useState } from "react";
import { useAuth } from "../context/AuthContext";
import { Link } from "react-router-dom";
import toast from "react-hot-toast";
import AuthShell from "../components/AuthShell";
import InputField from "../components/InputField";
import SubmitButton from "../components/SubmitButton";

export default function ForgotPassword() {

    const [email, setEmail] = useState("");
    const [loading, setLoading] = useState(false);
    const [emailError, setEmailError] = useState("");
    const [submitted, setSubmitted] = useState(false);

    const { resetPassword } = useAuth();

    const getEmailError = (value) => {
        if (!value || value.trim() === "") return "Enter your email";
        if (/\s/.test(value)) return "Email cannot contain spaces";
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value))
            return "Enter a valid email, like name@example.com";
        return "";
    };

    const handleSubmit = async (e) => {

        e.preventDefault();

        const emailValidation = getEmailError(email);
        if (emailValidation) {
            return setEmailError(emailValidation);
        }

        setLoading(true);

        try {

            await resetPassword(email.trim().toLowerCase());

            setSubmitted(true);

        } catch {

            toast.error("Failed to send reset link. Please try again.");

        } finally {

            setLoading(false);

        }

    };

    const link = { to: "/login", label: "Sign In" };

    if (submitted) {
        return (
            <AuthShell title="Check your email" link={link}>
                <p className="text-slate-300">
                    If there is an account for <strong className="text-white [overflow-wrap:anywhere]">{email}</strong>,
                    we sent it a link to reset your password.
                </p>
                <Link to="/login" className="mt-4 inline-flex min-h-11 items-center font-semibold text-emerald-400 transition hover:text-emerald-300">Back to Login</Link>
            </AuthShell>
        );
    }

    return (
        <AuthShell title="Forgot your password?" subtitle="Enter your email and we'll send you a link to set a new one." link={link}>
            <form onSubmit={handleSubmit} noValidate className="space-y-5">
                <InputField
                    name="email"
                    type="email"
                    label="Email address"
                    autoComplete="email"
                    value={email}
                    onChange={(e) => {
                        setEmail(e.target.value);
                        setEmailError("");
                    }}
                    error={emailError}
                />
                <SubmitButton busy={loading} busyLabel="Sending...">Send Reset Link</SubmitButton>
            </form>
            <Link to="/login" className="mt-4 text-sm inline-flex min-h-11 items-center font-semibold text-emerald-400 transition hover:text-emerald-300">Back to Login</Link>
        </AuthShell>
    );
}
