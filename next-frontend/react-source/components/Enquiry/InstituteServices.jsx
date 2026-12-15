import React, { useCallback, useEffect, useState } from "react";
import { BadgePercent, Clock } from "lucide-react";
import { requestJson } from "../../utils/enquiryApi";
import { useCart } from "../../context/CartContext";
import CatalogueBrowser from "./CatalogueBrowser";
import CartPanel from "./CartPanel";
import EnquiryForm from "./EnquiryForm";

// Institute dashboard tab: browse the catalogue, review the cart and send
// one enquiry. The step is kept in the address bar (?tab=catalogue&view=…)
// so refreshing or sharing a link returns to the same step.
const VIEWS = ["browse", "cart", "checkout"];
const STEPS = [["browse", "Browse & add"], ["cart", "Review cart"], ["checkout", "Send enquiry"]];

export default function InstituteServices({ readOnly = false, onViewRequests }) {
  const { cartCount } = useCart();
  const [view, setViewState] = useState("browse");
  // The institute's discount as the server sees it (approved = eligible).
  const [discount, setDiscount] = useState(null);
  useEffect(() => { requestJson("/enquiries/account").then((data) => setDiscount(data.discount || null)).catch(() => setDiscount(null)); }, []);

  useEffect(() => {
    const initial = new URLSearchParams(window.location.search).get("view");
    if (VIEWS.includes(initial)) setViewState(initial);
  }, []);
  const setView = useCallback((next) => {
    setViewState(next);
    const url = new URL(window.location.href);
    if (next === "browse") url.searchParams.delete("view"); else url.searchParams.set("view", next);
    window.history.replaceState(window.history.state, "", url);
    window.scrollTo({ top: 0, behavior: "smooth" });
  }, []);

  return <section aria-labelledby="svc-title" className="enq-services">
    <header className="nw-dash__head enq-services__head">
      <div>
        <h1 id="svc-title">CoachingPromo catalogue</h1>
        <p className="nw-muted">Choose the products and services your institute needs and send us one enquiry. We'll call you about pricing, branding and delivery. No online payment.</p>
      </div>
    </header>
    {discount?.eligible && <p className="enq-discount-banner"><BadgePercent aria-hidden="true" /> <span><strong>Your institute gets {discount.pct}% off</strong> the current price of everything in this catalogue. It's applied to your quotation.</span></p>}
    {discount && !discount.eligible && discount.offerPct > 0 && <p className="enq-discount-banner enq-discount-banner--pending"><Clock aria-hidden="true" /> <span><strong>{discount.offerPct}% off once your institute is approved.</strong> You can send enquiries now; our team will confirm your discount after approval.</span></p>}
    <ol className="enq-stepper" aria-label="Steps">
      {STEPS.map(([key, label], index) => <li key={key} className={view === key ? "is-current" : VIEWS.indexOf(view) > index ? "is-done" : ""}>
        <button type="button" onClick={() => setView(key)} aria-current={view === key ? "step" : undefined}><span>{index + 1}</span> {label}{key === "cart" && cartCount ? ` (${cartCount})` : ""}</button>
      </li>)}
    </ol>
    {view === "browse" && <CatalogueBrowser canAdd discount={discount} onViewCart={() => setView("cart")} />}
    {view === "cart" && <CartPanel discount={discount} onBrowse={() => setView("browse")} onCheckout={() => setView("checkout")} />}
    {view === "checkout" && <EnquiryForm discount={discount} readOnly={readOnly} onEditCart={() => setView("cart")} onBrowse={() => setView("browse")} onViewRequests={onViewRequests} />}
  </section>;
}
