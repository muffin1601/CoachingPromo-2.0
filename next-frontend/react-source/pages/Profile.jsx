import React, { useState } from "react";
import axios from "axios";
import { Heart, KeyRound, LayoutDashboard, LogOut, MessageSquareText, ShoppingBag, UserRound } from "lucide-react";
import { useAuth } from "../context/AuthContext";
import { Link, useNavigate } from "@/lib/react-router";
import { Alert, EmptyState } from "@/components/ui";

// Account overview for shop customers and admins. The API has no profile-update
// endpoint, so password changes go through the existing emailed reset link.
const Profile = () => {
  const { user, loading, logoutUser } = useAuth();
  const navigate = useNavigate();
  const [reset, setReset] = useState({ state: "idle", message: "" });

  const handleLogout = () => {
    logoutUser();
    navigate("/login");
  };

  const sendResetLink = async () => {
    setReset({ state: "busy", message: "" });
    try {
      await axios.post(`${process.env.NEXT_PUBLIC_API_BASE_URL || ""}/api/users/forgotpassword`, { email: user.email });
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
          <h2 id="account-details">Account details</h2>
          <p>To change your name or email, contact our team at <a href="mailto:sales@coachingpromo.in">sales@coachingpromo.in</a>.</p>
          <dl className="ui-dl">
            <div><dt>Name</dt><dd>{user.name}</dd></div>
            <div><dt>Email</dt><dd>{user.email}</dd></div>
            <div><dt>Account type</dt><dd>{isAdmin ? <span className="ui-status ui-status--info">Administrator</span> : "Customer"}</dd></div>
          </dl>
        </section>

        <section className="ui-panel" aria-labelledby="account-password">
          <h2 id="account-password">Password</h2>
          <p>We will email a secure link to {user.email} so you can choose a new password.</p>
          {reset.state === "sent" ? (
            <Alert tone="success" title="Reset link sent">Check your inbox and follow the link to set a new password.</Alert>
          ) : (
            <>
              {reset.state === "error" && <Alert tone="error" className="ui-mb">{reset.message}</Alert>}
              <button type="button" className="ui-btn ui-btn--secondary" onClick={sendResetLink} disabled={reset.state === "busy"}>
                <KeyRound aria-hidden="true" /> {reset.state === "busy" ? "Sending…" : "Email me a reset link"}
              </button>
            </>
          )}
        </section>
      </div>
    </div>
  );
};

export default Profile;
