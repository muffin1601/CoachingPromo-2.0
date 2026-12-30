import React, { useEffect, useRef, useState } from "react";
import { AlertCircle, ArrowLeft, ArrowRight, BadgePercent, CheckCircle2, ClipboardList, Copy, Loader2, Mail, MessageCircle, Pencil, Phone, ShoppingBag } from "lucide-react";
import { useCart } from "../../context/CartContext";
import { discounted, formatInr, mediaUrl, newIdempotencyKey, publicPrice, requestJson, variantText } from "../../utils/enquiryApi";

// Enquiry checkout for registered institutes: confirm contact details and
// send the cart as one enquiry. Nothing is charged; the CoachingPromo team
// follows up. Shown inside the institute dashboard.
const FIELDS = ["instituteName", "contactName", "email", "mobile", "city"];
const EMPTY = { instituteName: "", contactName: "", email: "", mobile: "", city: "", message: "", preferredContact: "", website: "" };
const CONTACT_OPTIONS = [["", "No preference"], ["phone", "Phone call"], ["whatsapp", "WhatsApp"], ["email", "Email"]];

function validate(form) {
  const errors = {};
  if (form.instituteName.trim().length < 2) errors.instituteName = "Please enter your institute name";
  if (form.contactName.trim().length < 2) errors.contactName = "Please enter the contact person's name";
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(form.email.trim())) errors.email = "Please enter a valid email address";
  let digits = form.mobile.replace(/\D/g, "");
  if (digits.length === 12 && digits.startsWith("91")) digits = digits.slice(2);
  if (digits.length === 11 && digits.startsWith("0")) digits = digits.slice(1);
  if (!/^[6-9]\d{9}$/.test(digits)) errors.mobile = "Please enter a valid 10-digit mobile number";
  if (form.city.trim().length < 2) errors.city = "Please enter your city or location";
  return errors;
}

function Field({ name, label, error, children, hint }) {
  return <label className={`ds-field enq-field${error ? " has-error" : ""}`} htmlFor={`enq-${name}`}>
    <span>{label}</span>
    {children}
    {hint && !error && <small className="enq-muted">{hint}</small>}
    {error && <small className="enq-field__error" id={`enq-${name}-error`}>{error}</small>}
  </label>;
}

function Success({ result, onBrowse, onViewRequests }) {
  const [copied, setCopied] = useState(false);
  const copy = () => navigator.clipboard?.writeText(result.referenceNo).then(() => { setCopied(true); setTimeout(() => setCopied(false), 2000); }).catch(() => {});
  const wa = `https://wa.me/918750708222?text=${encodeURIComponent(`Hi, I just sent enquiry ${result.referenceNo} on CoachingPromo.`)}`;
  return <section className="enq-success" role="status" aria-live="polite">
    <CheckCircle2 size={44} aria-hidden="true" />
    <p className="editorial-eyebrow">ENQUIRY SUBMITTED</p>
    <h2>Thank you for your interest in CoachingPromo!</h2>
    <p>Your enquiry has been successfully submitted. Our team will contact you shortly to understand your requirements and help you get started.</p>
    {result.discountPct > 0 && <p className="enq-discount-banner enq-discount-banner--center"><BadgePercent aria-hidden="true" /> <span>Your <strong>{result.discountPct}% institute discount</strong> is recorded on this enquiry and will be applied to your quotation.</span></p>}
    <div className="enq-ref">
      <span>Your enquiry reference</span>
      <strong>{result.referenceNo}</strong>
      <button type="button" className="ds-btn ds-btn--ghost ds-btn--sm" onClick={copy}><Copy aria-hidden="true" /> {copied ? "Copied" : "Copy"}</button>
    </div>
    <p className="enq-muted">
      {result.emails?.institute === "sent" ? <>A confirmation has been emailed to <strong>{result.email}</strong>.</> : <>Please note this reference. Our team has your details and will reach you at <strong>{result.email}</strong> or your mobile number.</>}
    </p>
    <div className="enq-success__actions">
      <a className="ds-btn ds-btn--primary" href={wa} target="_blank" rel="noopener noreferrer"><MessageCircle aria-hidden="true" /> WhatsApp us for a faster reply</a>
      <a className="ds-btn ds-btn--outline" href="tel:+918750708222"><Phone aria-hidden="true" /> +91 87507 08222</a>
      {onViewRequests && <button type="button" className="ds-btn ds-btn--dark" onClick={onViewRequests}><ClipboardList aria-hidden="true" /> Track this request</button>}
      {onBrowse && <button type="button" className="ds-btn ds-btn--ghost" onClick={onBrowse}>Back to catalogue</button>}
    </div>
  </section>;
}

export default function EnquiryForm({ onEditCart, onBrowse, onViewRequests, onDone, readOnly = false, discount = null }) {
  const pct = discount?.eligible ? discount.pct : 0;
  const { cartItems, cartReady, clearCart, removeProducts } = useCart();
  const [form, setForm] = useState(EMPTY);
  const [account, setAccount] = useState(undefined); // undefined = loading, null = unavailable
  const [editing, setEditing] = useState(true);
  const [errors, setErrors] = useState({});
  const [state, setState] = useState("idle");
  const [problem, setProblem] = useState(null);
  const [result, setResult] = useState(null);
  const attemptKey = useRef(null);
  const inFlight = useRef(false); // synchronous guard: state updates too late to stop a double click
  const summaryRef = useRef(null);

  // Prefill from the institute's profile. Only blank fields are filled, so
  // nothing typed is overwritten.
  useEffect(() => {
    let cancelled = false;
    requestJson("/enquiries/account").then(({ account: profile }) => {
      if (cancelled) return;
      setAccount(profile || null);
      if (!profile) return;
      setForm((current) => {
        const next = { ...current };
        for (const key of FIELDS) if (!next[key] && profile[key]) next[key] = profile[key];
        // Everything already on file: show a summary instead of the form.
        if (!Object.keys(validate(next)).length) setEditing(false);
        return next;
      });
    }).catch(() => { if (!cancelled) setAccount(null); });
    return () => { cancelled = true; };
  }, []);

  const change = ({ target }) => {
    setForm((current) => ({ ...current, [target.name]: target.value }));
    if (errors[target.name]) setErrors((current) => ({ ...current, [target.name]: undefined }));
    attemptKey.current = null; // edited details are a new submission
  };

  const submit = async (event) => {
    event.preventDefault();
    if (inFlight.current) return;
    setProblem(null);
    const found = validate(form);
    setErrors(found);
    if (Object.keys(found).length) {
      setEditing(true);
      setTimeout(() => document.getElementById(`enq-${Object.keys(found)[0]}`)?.focus(), 0);
      return;
    }
    // One key per attempt: a double click or network retry returns the same enquiry.
    if (!attemptKey.current) attemptKey.current = newIdempotencyKey();
    inFlight.current = true;
    setState("sending");
    try {
      const data = await requestJson("/enquiries", {
        method: "POST",
        headers: { "Idempotency-Key": attemptKey.current },
        body: { ...form, items: cartItems.map(({ product, qty, color, size }) => ({ product, qty, color, size })) },
      });
      setResult({ ...data, email: form.email.trim() });
      // The backend normally sends the CRM copy; otherwise send it from here.
      const message = [`Enquiry ${data.referenceNo}`, ...cartItems.map((item) => `- ${item.quantityMode === "selection" ? "Selected" : `${item.qty} x`} ${item.name}${variantText(item) ? ` (${variantText(item)})` : ""}`), form.message && `Notes: ${form.message}`].filter(Boolean).join("\n");
      if (data.crm !== "queued") fetch("/api/crm", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name: form.contactName, email: form.email, phone: form.mobile, companyname: form.instituteName, location: form.city, message, formName: "Institute cart enquiry", pageUrl: window.location.href, externalId: data.referenceNo ? `enquiry-${data.referenceNo}` : undefined }), keepalive: true })
        .then((res) => { if (!res.ok) console.error("CRM enquiry copy failed", res.status); })
        .catch((err) => console.error("CRM enquiry copy failed", err?.message));
      window.gtag?.("event", "generate_lead", { source: "cart-enquiry", items: cartItems.length });
      clearCart(); // only after the enquiry is saved
      attemptKey.current = null;
      window.scrollTo({ top: 0, behavior: "smooth" });
      onDone?.();
    } catch (error) {
      if (error.status === 409 && error.body?.unavailable?.length) {
        const names = cartItems.filter((item) => error.body.unavailable.includes(String(item.product))).map((item) => item.name);
        setProblem({ message: `${names.join(", ") || "Some items"} ${names.length === 1 ? "is" : "are"} no longer available.`, unavailable: error.body.unavailable });
      } else if (error.status === 400 && error.body?.errors) {
        setErrors(error.body.errors); setEditing(true);
        setProblem({ message: error.body.message });
      } else if (error.status === 401) {
        setProblem({ message: "Your session has expired. Please sign in again; your cart is saved." });
      } else if (error.status === 403) {
        setProblem({ message: error.message });
      } else {
        setProblem({ message: error.status === 429 ? error.message : `${error.message || "Your enquiry could not be sent."} Your cart is saved, so you can try again.` });
      }
      summaryRef.current?.focus();
    } finally {
      inFlight.current = false;
      setState("idle");
    }
  };

  if (result) return <Success result={result} onBrowse={onBrowse} onViewRequests={onViewRequests} />;

  const busy = state === "sending";
  if (!cartReady) return <p role="status" className="enq-muted">Loading your cart…</p>;
  if (!cartItems.length) return <section className="commerce-empty-state">
    <ShoppingBag size={32} aria-hidden="true" />
    <h2>Your cart is empty</h2>
    <p>Add the products and services you need, then come back here to send one enquiry.</p>
    <button type="button" className="commerce-primary-button" onClick={onBrowse}>Browse the catalogue <ArrowRight size={17} aria-hidden="true" /></button>
  </section>;
  return (
          <form className="enq-checkout" onSubmit={submit} noValidate>
            <div className="enq-checkout__main">
              <section className="enq-panel" aria-labelledby="enq-details-title">
                <div className="enq-panel__head">
                  <h2 id="enq-details-title">Institute details</h2>
                  {!editing && <button type="button" className="ds-btn ds-btn--ghost ds-btn--sm" onClick={() => setEditing(true)}><Pencil aria-hidden="true" /> Edit</button>}
                </div>
                {account && <p className="enq-muted enq-small">Filled in from your institute profile. You can change anything for this enquiry.</p>}
                {editing ? (
                  <div className="enq-form-grid">
                    <Field name="instituteName" label="Institute name" error={errors.instituteName}><input id="enq-instituteName" className="ds-input" name="instituteName" value={form.instituteName} onChange={change} maxLength={160} autoComplete="organization" required aria-invalid={!!errors.instituteName} aria-describedby={errors.instituteName ? "enq-instituteName-error" : undefined} /></Field>
                    <Field name="contactName" label="Contact person" error={errors.contactName}><input id="enq-contactName" className="ds-input" name="contactName" value={form.contactName} onChange={change} maxLength={120} autoComplete="name" required aria-invalid={!!errors.contactName} aria-describedby={errors.contactName ? "enq-contactName-error" : undefined} /></Field>
                    <Field name="email" label="Email address" error={errors.email}><input id="enq-email" className="ds-input" type="email" name="email" value={form.email} onChange={change} maxLength={160} autoComplete="email" required aria-invalid={!!errors.email} aria-describedby={errors.email ? "enq-email-error" : undefined} /></Field>
                    <Field name="mobile" label="Mobile number" error={errors.mobile}><input id="enq-mobile" className="ds-input" type="tel" name="mobile" value={form.mobile} onChange={change} maxLength={16} inputMode="tel" autoComplete="tel" placeholder="10-digit mobile" required aria-invalid={!!errors.mobile} aria-describedby={errors.mobile ? "enq-mobile-error" : undefined} /></Field>
                    <Field name="city" label="City / location" error={errors.city}><input id="enq-city" className="ds-input" name="city" value={form.city} onChange={change} maxLength={120} autoComplete="address-level2" required aria-invalid={!!errors.city} aria-describedby={errors.city ? "enq-city-error" : undefined} /></Field>
                  </div>
                ) : (
                  <dl className="enq-summary-list">
                    <div><dt>Institute</dt><dd>{form.instituteName}</dd></div>
                    <div><dt>Contact person</dt><dd>{form.contactName}</dd></div>
                    <div><dt>Email</dt><dd>{form.email}</dd></div>
                    <div><dt>Mobile</dt><dd>{form.mobile}</dd></div>
                    <div><dt>City</dt><dd>{form.city}</dd></div>
                  </dl>
                )}
              </section>

              <section className="enq-panel" aria-labelledby="enq-more-title">
                <h2 id="enq-more-title">Your requirements</h2>
                <Field name="message" label="Additional requirements or message (optional)" hint="Quantities by size, colours, logo placement, deadlines, budget…">
                  <textarea id="enq-message" className="ds-input" name="message" value={form.message} onChange={change} rows={4} maxLength={2000} />
                </Field>
                <fieldset className="enq-radios">
                  <legend>Preferred way to contact you (optional)</legend>
                  {CONTACT_OPTIONS.map(([value, label]) => <label key={value || "none"}><input type="radio" name="preferredContact" value={value} checked={form.preferredContact === value} onChange={change} /> {label}</label>)}
                </fieldset>
                <input type="text" name="website" value={form.website} onChange={change} tabIndex={-1} autoComplete="off" aria-hidden="true" className="cart-quote__hp" />
              </section>
            </div>

            <aside className="enq-panel enq-checkout__summary" aria-labelledby="enq-items-title" tabIndex={-1} ref={summaryRef}>
              <div className="enq-panel__head"><h2 id="enq-items-title">Selected ({cartItems.length})</h2><button type="button" className="enq-link" onClick={onEditCart}><ArrowLeft size={14} aria-hidden="true" /> Edit cart</button></div>
              <ul className="enq-mini-list">
                {cartItems.map((item) => <li key={`${item.product}-${item.color}-${item.size}`} className={problem?.unavailable?.includes(String(item.product)) ? "is-gone" : ""}>
                  <img src={mediaUrl(item.image)} alt="" width="52" height="52" loading="lazy" />
                  <div><strong>{item.name}</strong>{variantText(item) && <small>{variantText(item)}</small>}</div>
                  <span>{item.quantityMode === "selection" ? "Selected" : `× ${Number(item.qty).toLocaleString("en-IN")}`}{item.pricing?.show && <small>{formatInr(discounted(publicPrice(item.pricing), pct))} each</small>}</span>
                </li>)}
              </ul>
              {pct > 0 && <p className="enq-summary-discount enq-small"><BadgePercent size={15} aria-hidden="true" /> <span><strong>{pct}% institute discount</strong> will be applied to your quotation.</span></p>}
              {!pct && discount?.offerPct > 0 && <p className="enq-muted enq-small">Approved institutes get {discount.offerPct}% off. Our team will confirm your discount once your institute is approved.</p>}
              {problem && <div className="enq-alert" role="alert"><AlertCircle aria-hidden="true" /><div>{problem.message}{problem.unavailable && <> <button type="button" className="enq-link" onClick={() => { removeProducts(problem.unavailable); setProblem(null); }}>Remove and continue</button></>}</div></div>}
              {readOnly && <p className="enq-alert" role="note"><AlertCircle aria-hidden="true" /> Your account is not active, so new enquiries cannot be sent. Please contact CoachingPromo support.</p>}
              <button type="submit" className="commerce-primary-button" disabled={busy || readOnly}>{busy ? <><Loader2 size={17} className="cart-quote__spin" aria-hidden="true" /> Sending…</> : <>Submit enquiry <ArrowRight size={17} aria-hidden="true" /></>}</button>
              <p className="enq-muted enq-small"><Mail size={13} aria-hidden="true" /> You'll get an email with your reference number. No payment is taken; our team will contact you to discuss pricing.</p>
            </aside>
          </form>
  );
}
