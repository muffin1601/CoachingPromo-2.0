import React, { useState } from "react";
import { useAuth } from "../context/AuthContext";
import { Link, useNavigate } from "@/lib/react-router";
import { Alert, AuthShell, Field, PasswordInput, SubmitButton } from "@/components/ui";

const Login = ({ onLoginSuccess }) => {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const { loginUser } = useAuth();
  const navigate = useNavigate();

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError("");
    setLoading(true);

    const res = await loginUser(email.trim(), password);
    if (res.success) {
      const storedUser = JSON.parse(localStorage.getItem("userInfo"));
      // Older screens read the bare token key; keep it in step.
      if (storedUser && storedUser.token) {
        localStorage.setItem("token", storedUser.token);
      }

      if (onLoginSuccess) {
        onLoginSuccess(storedUser);
      } else if (storedUser?.role === "admin") {
        window.location.href = "/admin";
      } else {
        navigate("/");
      }
    } else {
      setError(res.message || "We could not sign you in. Check your email and password.");
    }
    setLoading(false);
  };

  return (
    <AuthShell
      eyebrow="Customer account"
      title="Sign in to CoachingPromo"
      subtitle="Keep your saved products and quote requests in one place."
      footer={<>
        <p>New to CoachingPromo? <Link to="/register">Create an account</Link></p>
        <p>Run an institute? <Link to="/institutes/login">Institute partner sign in</Link></p>
      </>}
    >
      <form className="ui-form" onSubmit={handleSubmit}>
        {error && <Alert tone="error">{error}</Alert>}
        <Field label="Email address" required>
          {(props) => <input {...props} className="ui-input" type="email" autoComplete="email" inputMode="email" value={email} required onChange={(e) => setEmail(e.target.value)} disabled={loading} />}
        </Field>
        <Field label="Password" required>
          {(props) => <PasswordInput {...props} autoComplete="current-password" value={password} required onChange={(e) => setPassword(e.target.value)} disabled={loading} />}
        </Field>
        <div className="ui-auth__row"><span /><Link to="/forgot-password">Forgot password?</Link></div>
        <SubmitButton busy={loading} busyLabel="Signing in…">Sign in</SubmitButton>
      </form>
    </AuthShell>
  );
};

export default Login;
