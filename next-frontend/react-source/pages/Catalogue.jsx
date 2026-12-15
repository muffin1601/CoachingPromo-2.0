import React, { useEffect, useState } from "react";
import { Link } from "@/lib/react-router";
import { BadgePercent, LogIn } from "lucide-react";
import { useCart } from "../context/CartContext";
import CatalogueBrowser from "../components/Enquiry/CatalogueBrowser";
import { REGISTER_HREF, dashboardHref, instituteSignInHref } from "../utils/enquiryApi";

// Public catalogue. Visitors browse and are invited to sign in; signed-in
// institutes are taken to the same catalogue inside their dashboard, where
// they can add to a cart and send one enquiry.
export default function Catalogue() {
  const { cartReady, isInstitute } = useCart();
  const [offer, setOffer] = useState(0); // from the catalogue response (admin setting)
  useEffect(() => {
    if (cartReady && isInstitute) window.location.replace(`${dashboardHref()}${window.location.search.replace(/^\?/, "&")}`);
  }, [cartReady, isInstitute]);

  return <div className="commerce-page enq-page">
    <div className="commerce-container">
      <nav className="commerce-breadcrumb" aria-label="Breadcrumb"><Link to="/">Home</Link><span>/</span><span>Catalogue</span></nav>
      <header className="enq-hero">
        <div>
          <p className="editorial-eyebrow">FOR REGISTERED INSTITUTES</p>
          <h1>Everything CoachingPromo offers, in one place</h1>
          <p>Registered institutes pick the products they need, add them to a cart and send us one enquiry. We call back to discuss pricing, branding and delivery. No online payment.</p>
          {offer > 0 && <p className="enq-discount-banner"><BadgePercent aria-hidden="true" /> <span><strong>Registered institutes get {offer}% off</strong> every product once approved. Registration is free.</span></p>}
          <div className="enq-hero__actions">
            <a className="ds-btn ds-btn--primary" href={instituteSignInHref()}><LogIn aria-hidden="true" /> Institute sign in</a>
            <a className="ds-btn ds-btn--outline" href={REGISTER_HREF}>Register your institute free</a>
          </div>
        </div>
        <ol className="enq-steps" aria-label="How it works">
          <li><span>1</span> Register or sign in</li>
          <li><span>2</span> Add products to your cart</li>
          <li><span>3</span> Send one enquiry</li>
          <li><span>4</span> Our team contacts you</li>
        </ol>
      </header>
      {cartReady && isInstitute ? <p role="status" className="enq-muted">Opening the catalogue in your dashboard…</p> : <CatalogueBrowser signInHref={instituteSignInHref()} onOffer={setOffer} />}
    </div>
  </div>;
}
