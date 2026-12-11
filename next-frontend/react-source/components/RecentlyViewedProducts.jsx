import React, { useEffect, useState } from "react";
import ProductCard from "@/components/design/ProductCard";
import { History } from "lucide-react";
import "../styles/RecentlyViewedProducts.css";

const RecentlyViewedProducts = ({ currentProdSlug, onEnquiryClick }) => {
  const [products, setProducts] = useState([]);

  useEffect(() => {
    const getRecentlyViewed = () => {
      const stored = localStorage.getItem("recentlyViewed");
      if (stored) {
        try {
          const parsed = JSON.parse(stored);
          // Filter out current product and return items
          const filtered = parsed.filter(p => p.slug !== currentProdSlug).slice(0, 4);
          setProducts(filtered);
        } catch (e) {
          console.error("Error parsing recently viewed", e);
        }
      }
    };

    getRecentlyViewed();
    
    // Listen for storage changes in case other tabs update it
    window.addEventListener('storage', getRecentlyViewed);
    return () => window.removeEventListener('storage', getRecentlyViewed);
  }, [currentProdSlug]);

  if (products.length === 0) return null;

  return (
    <section className="ds-section ds-section--line ds-recent" aria-labelledby="recently-viewed-title">
      <div className="ds-container">
        <div className="ds-section-head">
          <div>
            <p className="ds-eyebrow"><History size={15} aria-hidden="true" /> Recently viewed</p>
            <h2 id="recently-viewed-title" className="ds-title">Pick up where you left off</h2>
          </div>
        </div>
        <div className="ds-grid ds-grid--4">
          {products.map((product) => (
            <ProductCard
              key={product._id || product.id || product.slug}
              product={product}
              href={`/${product.categorySlug}/${product.subSlug}/${product.slug}`}
              onQuote={() => onEnquiryClick?.()}
            />
          ))}
        </div>
      </div>
    </section>
  );
};

export default RecentlyViewedProducts;
