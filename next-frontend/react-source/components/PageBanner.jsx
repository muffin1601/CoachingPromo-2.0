import React from "react";
import "../styles/PageBanner.css";
import { ChevronRight } from "lucide-react";
import { Link } from "@/lib/react-router";

// Light page header shared by About, Blog, Offers, Favourites, Profile and
// Checkout. `background` is accepted for compatibility; the photo is no longer
// placed behind the title, where it reduced contrast.
const PageBanner = ({ title, breadcrumb = [], subtitle }) => {
  return (
    <header className="ds-page-head page-banner">
      <div className="ds-container ds-page-head__inner ds-page-head--compact">
        <div className="ds-page-head__copy">
          <nav className="ds-breadcrumb" aria-label="Breadcrumb">
            <ol>
              <li><Link to="/">Home</Link>{breadcrumb.length > 0 && <ChevronRight aria-hidden="true" />}</li>
              {breadcrumb.map((item, index) => (
                <li key={`${item.label}-${index}`}>
                  {item.link ? <Link to={item.link}>{item.label}</Link> : <span aria-current="page">{item.label}</span>}
                  {index !== breadcrumb.length - 1 && <ChevronRight aria-hidden="true" />}
                </li>
              ))}
            </ol>
          </nav>
          <h1 className="ds-page-head__title">{title}</h1>
          {subtitle && <p className="ds-page-head__lead">{subtitle}</p>}
        </div>
      </div>
    </header>
  );
};

export default PageBanner;
