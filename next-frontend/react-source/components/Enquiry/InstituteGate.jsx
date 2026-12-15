import React, { useEffect } from "react";
import { Link } from "@/lib/react-router";
import { ArrowRight, GraduationCap, LogIn, MessageSquareQuote } from "lucide-react";
import { useCart } from "../../context/CartContext";
import { REGISTER_HREF, dashboardHref, instituteSignInHref } from "../../utils/enquiryApi";

// /cart and /checkout: the enquiry cart lives in the institute dashboard.
// Signed-in institutes are sent there; everyone else is told how to get it.
export default function InstituteGate({ view = "cart" }) {
  const { cartReady, isInstitute } = useCart();
  useEffect(() => { if (cartReady && isInstitute) window.location.replace(dashboardHref(view)); }, [cartReady, isInstitute, view]);

  return <div className="commerce-page enq-page">
    <div className="commerce-container">
      {!cartReady || isInstitute ? <p role="status" className="enq-muted">Opening your cart…</p> : <section className="commerce-empty-state enq-gate">
        <GraduationCap size={34} aria-hidden="true" />
        <h1>The cart is for registered institutes</h1>
        <p>Registered institutes can add products and services to a cart and send us one enquiry for everything. Registration is free and takes two minutes.</p>
        <div className="enq-gate__actions">
          <a className="ds-btn ds-btn--primary" href={instituteSignInHref(view)}><LogIn aria-hidden="true" /> Institute sign in</a>
          <a className="ds-btn ds-btn--outline" href={REGISTER_HREF}>Register your institute free</a>
        </div>
        <p className="enq-muted enq-small"><MessageSquareQuote size={14} aria-hidden="true" /> Not an institute? <Link to="/contact">Request a quote</Link> or browse the <Link to="/catalogue">catalogue <ArrowRight size={12} aria-hidden="true" /></Link></p>
      </section>}
    </div>
  </div>;
}
