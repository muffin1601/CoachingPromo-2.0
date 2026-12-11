import React, { lazy, Suspense, useState } from "react";
import { ChevronRight, MessageCircle, ArrowRight, Palette, Truck, Boxes } from "lucide-react";
import "./CategoryBanner.jsx.css";

const EnquiryModal = lazy(() => import("../EnquiryModal"));

// Listing page header: breadcrumb, title, intro and the two primary actions.
// The category photo is shown as a framed image rather than a dark overlay,
// so long titles and descriptions stay readable on every screen size.
const CategoryBanner = ({ name, image, subtitle, breadcrumbs = [] }) => {
  const [quoteOpen, setQuoteOpen] = useState(false);
  return (
    <header className="ds-page-head">
      <div className="ds-container ds-page-head__inner">
        <div className="ds-page-head__copy">
          {breadcrumbs.length > 0 && (
            <nav className="ds-breadcrumb" aria-label="Breadcrumb">
              <ol>
                {breadcrumbs.map((crumb, index) => (
                  <li key={`${crumb.label}-${index}`}>
                    {crumb.href ? <a href={crumb.href}>{crumb.label}</a> : <span aria-current="page">{crumb.label}</span>}
                    {index !== breadcrumbs.length - 1 && <ChevronRight aria-hidden="true" />}
                  </li>
                ))}
              </ol>
            </nav>
          )}
          <h1 className="ds-page-head__title">{name}</h1>
          {subtitle && <p className="ds-page-head__lead">{subtitle}</p>}
          <div className="ds-page-head__actions">
            <button type="button" className="ds-btn ds-btn--primary" onClick={() => setQuoteOpen(true)}>Get a bulk quote <ArrowRight aria-hidden="true" /></button>
            <a className="ds-btn ds-btn--outline" href="https://wa.me/918750708222" target="_blank" rel="noopener noreferrer"><MessageCircle aria-hidden="true" /> WhatsApp us</a>
          </div>
          <ul className="ds-page-head__points">
            <li><Palette aria-hidden="true" /> Custom logo branding</li>
            <li><Boxes aria-hidden="true" /> Bulk pricing on request</li>
            <li><Truck aria-hidden="true" /> Pan-India delivery</li>
          </ul>
        </div>
        {image && <div className="ds-page-head__media"><img src={image} alt="" width="640" height="420" loading="eager" decoding="async" /></div>}
      </div>
      <Suspense fallback={null}>{quoteOpen && <EnquiryModal isOpen onClose={() => setQuoteOpen(false)} image="/assets/enquiry.webp" productName={name} />}</Suspense>
    </header>
  );
};

export default CategoryBanner;
