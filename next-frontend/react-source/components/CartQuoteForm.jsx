import React, { useState } from "react";
import axios from "axios";
import { CheckCircle2, Loader2, MessageCircle } from "lucide-react";
import { useAuth } from "../context/AuthContext";

// Quote request for everything in the cart (enquiry-based ordering, no payment).
// The lead is saved to CoachingPromo first, so it always appears in
// Admin → Enquiries; the CRM and sales email are then notified best-effort.
const apiPath = process.env.NEXT_PUBLIC_API_PATH || "/api";
const variant = (item) => [item.color && item.color !== "Default" && item.color, item.size && item.size !== "Default" && item.size].filter(Boolean).join(", ");

export default function CartQuoteForm({ items, onSubmitted }) {
  const { user } = useAuth() || {};
  const billing = user?.billingDetails || {};
  const [form, setForm] = useState({
    name: billing.fullName || user?.name || "", companyname: billing.institutionName || "",
    email: user?.email || "", phone: billing.mobile || "", location: billing.city || "",
    branding: "", targetDate: "", notes: "",
  });
  const [state, setState] = useState("idle");
  const [error, setError] = useState("");
  const change = ({ target }) => setForm((current) => ({ ...current, [target.name]: target.value }));

  const submit = async (event) => {
    event.preventDefault();
    if (form.website_url) return; // honeypot
    setState("sending"); setError("");
    const units = items.reduce((sum, item) => sum + item.qty, 0);
    const productLines = items.map((item) => `- ${item.qty} x ${item.name}${variant(item) ? ` (${variant(item)})` : ""}`).join("\n");
    const message = [
      "Quote request from cart:", productLines,
      form.branding && `Branding: ${form.branding}`,
      form.targetDate && `Required by: ${form.targetDate}`,
      form.notes && `Notes: ${form.notes}`,
    ].filter(Boolean).join("\n");
    try {
      await axios.post(`${apiPath}/leads`, {
        name: form.name, email: form.email, mobile: form.phone,
        productInterest: `Cart quote: ${items.length} product${items.length === 1 ? "" : "s"}, ${units} units`,
        companyname: form.companyname, location: form.location, message, source: "cart",
        items: items.map(({ product, name, qty, color, size }) => ({ product, name, qty, color, size })),
      });
    } catch (submitError) {
      setError(submitError.response?.data?.message || "Could not send your request. Please try again or call us.");
      setState("idle");
      return;
    }
    // Already captured above; the CRM and email copies must not block the visitor.
    const payload = { name: form.name, email: form.email, phone: form.phone, companyname: form.companyname, location: form.location, message };
    await Promise.allSettled([
      axios.post("/api/crm", payload, { headers: { "Content-Type": "application/json" } }),
      axios.post(`${apiPath}/send-email`, payload),
    ]);
    window.gtag?.("event", "generate_lead", { source: "cart", items: items.length });
    setState("idle");
    onSubmitted?.({ firstName: form.name.split(" ")[0] });
  };

  return (
    <form className="cart-quote" onSubmit={submit}>
      <p className="editorial-eyebrow">REQUEST A QUOTE</p>
      <h2>Get pricing for these products</h2>
      <p className="summary-note">No payment needed. Share your details and our team will send a quotation with branding options and delivery timelines.</p>
      <div className="cart-quote__grid">
        <label>Full name<input name="name" value={form.name} onChange={change} required maxLength={120} autoComplete="name" /></label>
        <label>Institute / company<input name="companyname" value={form.companyname} onChange={change} required maxLength={160} autoComplete="organization" /></label>
        <label>Mobile number<input name="phone" type="tel" value={form.phone} onChange={change} required inputMode="tel" pattern="[0-9+ \-]{10,15}" autoComplete="tel" /></label>
        <label>Email<input name="email" type="email" value={form.email} onChange={change} required maxLength={160} autoComplete="email" /></label>
        <label>Delivery city<input name="location" value={form.location} onChange={change} required maxLength={120} autoComplete="address-level2" /></label>
        <label>Branding<select name="branding" value={form.branding} onChange={change}><option value="">Not sure yet</option><option>Logo printing</option><option>Embroidery</option><option>Custom packaging</option><option>No branding</option></select></label>
        <label>Needed by <small>(optional)</small><input name="targetDate" type="date" value={form.targetDate} onChange={change} min={new Date().toISOString().slice(0, 10)} /></label>
        <label className="cart-quote__wide">Anything else? <small>(optional)</small><textarea name="notes" value={form.notes} onChange={change} rows={3} maxLength={1500} placeholder="Sizes split, colours, logo placement, delivery address…" /></label>
      </div>
      <input type="text" name="website_url" value={form.website_url || ""} onChange={change} tabIndex={-1} autoComplete="off" aria-hidden="true" className="cart-quote__hp" />
      {error && <p className="cart-quote__error" role="alert">{error}</p>}
      <button className="commerce-primary-button" type="submit" disabled={state === "sending"}>{state === "sending" ? <><Loader2 size={17} className="cart-quote__spin" aria-hidden="true" /> Sending…</> : "Request quote"}</button>
    </form>
  );
}

export function CartQuoteSuccess({ firstName }) {
  return (
    <section className="cart-quote cart-quote--done" role="status">
      <CheckCircle2 size={36} aria-hidden="true" />
      <h2>Quote request sent</h2>
      <p>Thank you{firstName ? `, ${firstName}` : ""}. Our team will send pricing, MOQ and delivery timelines shortly, usually within one working day.</p>
      <a className="commerce-secondary-link" href="https://wa.me/918750708222?text=Hi%2C%20I%20just%20sent%20a%20quote%20request%20on%20CoachingPromo." target="_blank" rel="noopener noreferrer"><MessageCircle size={16} aria-hidden="true" /> Chat on WhatsApp for a faster reply</a>
    </section>
  );
}
