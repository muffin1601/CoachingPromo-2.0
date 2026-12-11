import React, { useState } from "react";
import axios from "axios";
import { Heart, KeyRound, LayoutDashboard, LogOut, MessageSquareText, Pencil, ShoppingBag, UserRound } from "lucide-react";
import { useAuth } from "../context/AuthContext";
import { Link, useNavigate } from "@/lib/react-router";
import { Alert, EmptyState, Field, PasswordInput, SubmitButton } from "@/components/ui";

const API = process.env.NEXT_PUBLIC_API_BASE_URL || "";
const MIN_PASSWORD = 8;

// Account overview for shop customers and admins: shortcuts, editable name/email
// (PUT /api/users/profile) and password change (PUT /api/users/password).
const Profile = () => {
  const { user, loading, logoutUser, updateUser } = useAuth();
  const navigate = useNavigate();
  const [reset, setReset] = useState({ state: "idle", message: "" });
  const [editing, setEditing] = useState(false);
  const [details, setDetails] = useState({ name: "", email: "" });
  const [detailsState, setDetailsState] = useState({ busy: false, error: "", saved: false });
  const [pw, setPw] = useState({ current: "", next: "", confirm: "" });
  const [pwState, setPwState] = useState({ busy: false, error: "", saved: false, checked: false });
  const auth = () => ({ headers: { Authorization: `Bearer ${user?.token}` } });

  const startEdit = () => { setDetails({ name: user.name || "", email: user.email || "" }); setDetailsState({ busy: false, error: "", saved: false }); setEditing(true); };
  const saveDetails = async (event) => {
    event.preventDefault();
    setDetailsState({ busy: true, error: "", saved: false });
    try {
      const { data } = await axios.put(`${API}/api/users/profile`, { name: details.name, email: details.email }, auth());
      updateUser(data);
      setEditing(false);
      setDetailsState({ busy: false, error: "", saved: true });
    } catch (err) {
      setDetailsState({ busy: false, error: err.response?.data?.message || "We could not save your details. Please try again.", saved: false });
    }
  };

  const pwLengthError = pwState.checked && pw.next.length < MIN_PASSWORD ? `Use at least ${MIN_PASSWORD} characters.` : "";
  const pwMatchError = pwState.checked && pw.confirm && pw.next !== pw.confirm ? "The passwords do not match." : "";
  const changePassword = async (event) => {
    event.preventDefault();
    setPwState((s) => ({ ...s, checked: true, error: "", saved: false }));
    if (pw.next.length < MIN_PASSWORD || pw.next !== pw.confirm) return;
    setPwState((s) => ({ ...s, busy: true }));
    try {
      await axios.put(`${API}/api/users/password`, { currentPassword: pw.current, newPassword: pw.next }, auth());
      setPw({ current: "", next: "", confirm: "" });
      setPwState({ busy: false, error: "", saved: true, checked: false });
    } catch (err) {
      setPwState({ busy: false, error: err.response?.data?.message || "We could not change your password. Please try again.", saved: false, checked: true });
    }
  };

  const handleLogout = () => {
    logoutUser();
    navigate("/login");
  };

  const sendResetLink = async () => {
    setReset({ state: "busy", message: "" });
    try {
      await axios.post(`${API}/api/users/forgotpassword`, { email: user.email });
      setReset({ state: "sent", message: "" });
    } catch (err) {
      setReset({ state: "error", message: err.response?.data?.message || "We could not send the link. Please try again." });
    }
  };

  if (loading) {
    return <div className="ui-account" aria-busy="true"><div className="ui-account__inner"><span className="ui-skeleton" style={{ width: 240, height: 28 }} /><span className="ui-skeleton" style={{ height: 160 }} /></div></div>;
  }

  if (!user) {
    return (
      <div className="ui-account">
        <div className="ui-account__inner">
          <div className="ui-panel">
            <EmptyState
              icon={UserRound}
              title="Sign in to see your account"
              action={<div style={{ display: "flex", gap: 10, flexWrap: "wrap", justifyContent: "center" }}>
                <Link to="/login" className="ds-btn ds-btn--primary">Sign in</Link>
                <Link to="/register" className="ds-btn ds-btn--outline">Create an account</Link>
              </div>}
            >
              Your account keeps your quote list and saved products together.
            </EmptyState>
          </div>
        </div>
      </div>
    );
  }

  const isAdmin = user.role === "admin";
  const initial = (user.name || user.email || "?").trim().charAt(0).toUpperCase();

  return (
    <div className="ui-account">
      <div className="ui-account__inner">
        <header className="ui-account__head">
          <span className="ui-avatar" aria-hidden="true">{initial}</span>
          <div>
            <h1>{user.name}</h1>
            <p>{user.email}</p>
          </div>
          <button type="button" className="ui-btn ui-btn--secondary" onClick={handleLogout}><LogOut aria-hidden="true" /> Sign out</button>
        </header>

        <section className="ui-panel" aria-labelledby="account-shortcuts">
          <h2 id="account-shortcuts">Shortcuts</h2>
          <p>Pick up where you left off.</p>
          <div className="ui-tiles">
            {isAdmin && <Link to="/admin" className="ui-tile"><LayoutDashboard aria-hidden="true" /><span><strong>Admin panel</strong><small>Catalogue, enquiries and the institute network</small></span></Link>}
            <Link to="/cart" className="ui-tile"><ShoppingBag aria-hidden="true" /><span><strong>Quote list</strong><small>Products you want priced together</small></span></Link>
            <Link to="/favorites" className="ui-tile"><Heart aria-hidden="true" /><span><strong>Favourites</strong><small>Products you saved for later</small></span></Link>
            {!isAdmin && <Link to="/contact" className="ui-tile"><MessageSquareText aria-hidden="true" /><span><strong>Request a quotation</strong><small>Tell us the product, quantity and city</small></span></Link>}
          </div>
        </section>

        <section className="ui-panel" aria-labelledby="account-details">
          <div className="ui-panel__head">
            <div><h2 id="account-details">Account details</h2><p>Your name and the email you sign in with.</p></div>
            {!editing && <button type="button" className="ui-btn ui-btn--secondary ui-btn--sm" onClick={startEdit}><Pencil aria-hidden="true" /> Edit</button>}
          </div>
          {detailsState.saved && !editing && <Alert tone="success" className="ui-mb">Your details have been updated.</Alert>}
          {editing ? (
            <form className="ui-form" onSubmit={saveDetails}>
              {detailsState.error && <Alert tone="error">{detailsState.error}</Alert>}
              <div className="ui-form-row">
                <Field label="Full name" required>
                  {(props) => <input {...props} className="ui-input" autoComplete="name" required maxLength={100} value={details.name} onChange={(e) => setDetails({ ...details, name: e.target.value })} disabled={detailsState.busy} />}
                </Field>
                <Field label="Email address" required hint="You will sign in with this email.">
                  {(props) => <input {...props} className="ui-input" type="email" autoComplete="email" required value={details.email} onChange={(e) => setDetails({ ...details, email: e.target.value })} disabled={detailsState.busy} />}
                </Field>
              </div>
              <div className="ui-form-actions">
                <button type="button" className="ui-btn ui-btn--secondary" onClick={() => setEditing(false)} disabled={detailsState.busy}>Cancel</button>
                <SubmitButton className="ui-btn ui-btn--primary" busy={detailsState.busy} busyLabel="Saving…">Save changes</SubmitButton>
              </div>
            </form>
          ) : (
            <dl className="ui-dl">
              <div><dt>Name</dt><dd>{user.name}</dd></div>
              <div><dt>Email</dt><dd>{user.email}</dd></div>
              <div><dt>Account type</dt><dd>{isAdmin ? <span className="ui-status ui-status--info">Administrator</span> : "Customer"}</dd></div>
            </dl>
          )}
        </section>

        <section className="ui-panel" aria-labelledby="account-password">
          <h2 id="account-password">Change password</h2>
          <p>Enter your current password, then choose a new one.</p>
          <form className="ui-form" onSubmit={changePassword}>
            {pwState.error && <Alert tone="error">{pwState.error}</Alert>}
            {pwState.saved && <Alert tone="success">Your password has been changed.</Alert>}
            <Field label="Current password" required>
              {(props) => <PasswordInput {...props} autoComplete="current-password" required value={pw.current} onChange={(e) => setPw({ ...pw, current: e.target.value })} disabled={pwState.busy} />}
            </Field>
            <div className="ui-form-row">
              <Field label="New password" required hint={`At least ${MIN_PASSWORD} characters.`} error={pwLengthError}>
                {(props) => <PasswordInput {...props} autoComplete="new-password" required minLength={MIN_PASSWORD} value={pw.next} onChange={(e) => setPw({ ...pw, next: e.target.value })} disabled={pwState.busy} />}
              </Field>
              <Field label="Confirm new password" required error={pwMatchError}>
                {(props) => <PasswordInput {...props} autoComplete="new-password" required value={pw.confirm} onChange={(e) => setPw({ ...pw, confirm: e.target.value })} disabled={pwState.busy} />}
              </Field>
            </div>
            <div className="ui-form-actions ui-form-actions--split">
              {reset.state === "sent" ? <span className="ui-field__hint">Reset link sent to {user.email}.</span> : reset.state === "error" ? <span className="ui-field__error">{reset.message}</span> : (
                <button type="button" className="ui-linkbtn" onClick={sendResetLink} disabled={reset.state === "busy"}><KeyRound aria-hidden="true" /> {reset.state === "busy" ? "Sending…" : "Forgot it? Email me a reset link"}</button>
              )}
              <SubmitButton className="ui-btn ui-btn--primary" busy={pwState.busy} busyLabel="Saving…">Change password</SubmitButton>
            </div>
          </form>
        </section>
      </div>
    </div>
  );
};

export default Profile;
