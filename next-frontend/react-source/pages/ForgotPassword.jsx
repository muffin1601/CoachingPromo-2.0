import React, { useState } from "react";
import { Link } from "@/lib/react-router";
import axios from "axios";
import { Alert, AuthShell, Field, SubmitButton } from "@/components/ui";

const ForgotPassword = () => {
  const [email, setEmail] = useState("");
  const [loading, setLoading] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState("");

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError("");
    setLoading(true);

    try {
      await axios.post(
        `${process.env.NEXT_PUBLIC_API_BASE_URL || ""}/api/users/forgotpassword`,
        { email: email.trim() }
      );
      setSent(true);
    } catch (err) {
      setError(err.response?.data?.message || "We could not send the reset link. Please try again.");
    }
    setLoading(false);
  };

  return (
    <AuthShell
      eyebrow="Customer account"
      title="Reset your password"
      subtitle="Enter the email you signed up with and we will send you a link to choose a new password."
      footer={<p>Remembered it? <Link to="/login">Back to sign in</Link></p>}
    >
      {sent ? (
        <Alert tone="success" title="Check your inbox">
          If an account exists for {email.trim()}, a reset link is on its way. The link expires after a short time, so use it soon.
        </Alert>
      ) : (
        <form className="ui-form" onSubmit={handleSubmit}>
          {error && <Alert tone="error">{error}</Alert>}
          <Field label="Email address" required>
            {(props) => <input {...props} className="ui-input" type="email" autoComplete="email" inputMode="email" value={email} required onChange={(e) => setEmail(e.target.value)} disabled={loading} />}
          </Field>
          <SubmitButton busy={loading} busyLabel="Sending…">Send reset link</SubmitButton>
        </form>
      )}
    </AuthShell>
  );
};

export default ForgotPassword;
