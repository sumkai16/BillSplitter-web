import { useState } from "react";
import { useNavigate } from "react-router-dom";
import toast from "react-hot-toast";
import { supabase } from "../lib/supabase";
import AuthShell from "../components/AuthShell";
import PasswordField from "../components/PasswordField";
import PasswordRules from "../components/PasswordRules";
import SubmitButton from "../components/SubmitButton";
import {
    getPasswordError,
    getConfirmPasswordError,
} from "../utils/passwordValidation";

export default function ResetPassword() {

    const [password, setPassword] = useState("");
    const [confirmPassword, setConfirmPassword] = useState("");
    const [loading, setLoading] = useState(false);

    const navigate = useNavigate();

    const validate = () => {

        if (!password || !confirmPassword) return "All fields are required";

        const passwordError = getPasswordError(password);
        if (passwordError) return passwordError;

        const confirmError = getConfirmPasswordError(password, confirmPassword);
        if (confirmError) return confirmError;

        return null;

    };

    const handleSubmit = async (e) => {

        e.preventDefault();

        const errorMessage = validate();

        if (errorMessage) return toast.error(errorMessage);

        setLoading(true);

        try {

            const { error } = await supabase.auth.updateUser({ password });

            if (error) throw error;

            toast.success("Password updated successfully!");

            setTimeout(() => navigate("/login"), 2000);

        } catch {

            toast.error("Failed to update password. Please try again.");

        } finally {

            setLoading(false);

        }

    };

    return (
        <AuthShell title="Set a new password" link={{ to: "/login", label: "Sign In" }}>
            <form onSubmit={handleSubmit} className="space-y-5">
                <div>
                    <PasswordField
                        name="password"
                        label="New password"
                        autoComplete="new-password"
                        aria-describedby="password-rules"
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
                />
                <SubmitButton busy={loading} busyLabel="Updating...">Update Password</SubmitButton>
            </form>
        </AuthShell>
    );
}
