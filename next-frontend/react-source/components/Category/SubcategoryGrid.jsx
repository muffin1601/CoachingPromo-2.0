import { ArrowRight } from "lucide-react";
import { Link } from "@/lib/react-router";
import "./SubcategoryGrid.jsx.css";

// Product lines inside a category. Microdata is kept from the original markup.
const SubcategoryGrid = ({ subcategories = [], catSlug }) => (
  <section className="ds-container ds-listing" aria-label="Product lines">
    <div className="ds-toolbar">
      <p className="ds-toolbar__count"><strong>{subcategories.length}</strong> product {subcategories.length === 1 ? "line" : "lines"}</p>
    </div>
    <div className="ds-grid ds-grid--4">
      {subcategories.map((sub, index) => (
        <article key={sub.slug} className="ds-card ds-card--hover ds-product-card" itemScope itemType="https://schema.org/CollectionPage">
          <div className="ds-product-card__media">
            <img src={sub.image} alt={`Customized ${sub.name} for institutes`} loading={index < 4 ? "eager" : "lazy"} decoding="async" itemProp="image" width={400} height={400} />
          </div>
          <div className="ds-product-card__body">
            <h2 className="ds-product-card__title" itemProp="name">
              <Link to={`/${catSlug}/${sub.slug}`} aria-label={`View ${sub.name} products`}>{sub.name}</Link>
            </h2>
            <p className="ds-product-card__meta">Custom {sub.name.toLowerCase()} for branding, events, onboarding kits and promotions.</p>
            <div className="ds-product-card__foot"><span className="ds-product-card__more" aria-hidden="true">View products <ArrowRight size={15} /></span></div>
          </div>
        </article>
      ))}
    </div>
  </section>
);

export default SubcategoryGrid;
