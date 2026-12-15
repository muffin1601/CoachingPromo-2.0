import React, { useState } from "react";
import { CheckCircle2 } from "lucide-react";
import { useAuth } from "../context/AuthContext";
import { Link, useNavigate } from "@/lib/react-router";
import { Alert, AuthShell, Field, PasswordInput, SubmitButton } from "@/components/ui";

const MIN_PASSWORD = 8;

const Register = () => {
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [touched, setTouched] = useState(false);

  const { registerUser } = useAuth();
  const navigate = useNavigate();
  const passwordError = touched && password.length > 0 && password.length < MIN_PASSWORD ? `Use at least ${MIN_PASSWORD} characters.` : "";

  const handleSubmit = async (e) => {
    e.preventDefault();
    setTouched(true);
    setError("");
    if (password.length < MIN_PASSWORD) return;
    setLoading(true);

    const res = await registerUser(name.trim(), email.trim(), password);
    if (res.success) {
      navigate("/");
    } else {
      setError(res.message || "We could not create your account. Please try again.");
    }
    setLoading(false);
  };

  return (
    <AuthShell
      eyebrow="Customer account"
      title="Create your account"
      subtitle="Save products you like and request quotes in one place."
      aside={<>
        <h2>Order branded merchandise with less back-and-forth</h2>
        <p>An account is free and optional. You can always request a quotation without one.</p>
        <ul className="ui-auth__benefits">
          <li><CheckCircle2 aria-hidden="true" />Save products to your favourites while you compare</li>
          <li><CheckCircle2 aria-hidden="true" />Request quotes for the products you need</li>
          <li><CheckCircle2 aria-hidden="true" />Faster enquiries with your details remembered</li>
        </ul>
      </>}
      footer={<p>Already have an account? <Link to="/login">Sign in</Link></p>}
    >
      <form className="ui-form" onSubmit={handleSubmit}>
        {error && <Alert tone="error">{error}</Alert>}
        <Field label="Full name" required>
          {(props) => <input {...props} className="ui-input" type="text" autoComplete="name" value={name} required maxLength={100} onChange={(e) => setName(e.target.value)} disabled={loading} />}
        </Field>
        <Field label="Email address" required>
          {(props) => <input {...props} className="ui-input" type="email" autoComplete="email" inputMode="email" value={email} required onChange={(e) => setEmail(e.target.value)} disabled={loading} />}
        </Field>
        <Field label="Password" required hint={`At least ${MIN_PASSWORD} characters.`} error={passwordError}>
          {(props) => <PasswordInput {...props} autoComplete="new-password" value={password} required minLength={MIN_PASSWORD} onBlur={() => setTouched(true)} onChange={(e) => setPassword(e.target.value)} disabled={loading} />}
        </Field>
        <SubmitButton busy={loading} busyLabel="Creating account…">Create account</SubmitButton>
      </form>
    </AuthShell>
  );
};

export default Register;
