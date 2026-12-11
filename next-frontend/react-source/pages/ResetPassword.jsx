import React, { useState } from "react";
import { Link, useNavigate, useParams } from "@/lib/react-router";
import axios from "axios";
import { Alert, AuthShell, Field, PasswordInput, SubmitButton } from "@/components/ui";

const MIN_PASSWORD = 8;

const ResetPassword = () => {
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState(false);
  const [checked, setChecked] = useState(false);

  const { token } = useParams();
  const navigate = useNavigate();
  const lengthError = checked && password.length < MIN_PASSWORD ? `Use at least ${MIN_PASSWORD} characters.` : "";
  const matchError = checked && confirmPassword && password !== confirmPassword ? "The passwords do not match." : "";

  const handleSubmit = async (e) => {
    e.preventDefault();
    setChecked(true);
    setError("");
    if (password.length < MIN_PASSWORD || password !== confirmPassword) return;

    setLoading(true);
    try {
      await axios.post(
        `${process.env.NEXT_PUBLIC_API_BASE_URL || ""}/api/users/resetpassword/${token}`,
        { password }
      );
      setSuccess(true);
      setTimeout(() => navigate("/login"), 3000);
    } catch (err) {
      const message = err.response?.data?.message;
      setError(message === "Invalid token" ? "This reset link is invalid or has expired. Request a new one." : message || "We could not reset your password. Please try again.");
    }
    setLoading(false);
  };

  return (
    <AuthShell
      eyebrow="Customer account"
      title="Choose a new password"
      subtitle="Your new password replaces the old one straight away."
      footer={<p><Link to="/forgot-password">Request a new link</Link> · <Link to="/login">Back to sign in</Link></p>}
    >
      {success ? (
        <Alert tone="success" title="Password updated">
          Taking you to the sign-in page… <Link to="/login">Sign in now</Link>
        </Alert>
      ) : (
        <form className="ui-form" onSubmit={handleSubmit}>
          {error && <Alert tone="error">{error}</Alert>}
          <Field label="New password" required hint={`At least ${MIN_PASSWORD} characters.`} error={lengthError}>
            {(props) => <PasswordInput {...props} autoComplete="new-password" value={password} required minLength={MIN_PASSWORD} onChange={(e) => setPassword(e.target.value)} disabled={loading} />}
          </Field>
          <Field label="Confirm new password" required error={matchError}>
            {(props) => <PasswordInput {...props} autoComplete="new-password" value={confirmPassword} required onChange={(e) => setConfirmPassword(e.target.value)} disabled={loading} />}
          </Field>
          <SubmitButton busy={loading} busyLabel="Saving…">Update password</SubmitButton>
        </form>
      )}
    </AuthShell>
  );
};

export default ResetPassword;
