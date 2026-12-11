import React, { useEffect, useState } from "react";
import axios from "axios";
import ProductCard from "@/components/design/ProductCard";
import "../styles/RelatedProducts.css";

const RelatedProducts = ({ categorySlug, subSlug, currentProdSlug, onEnquiryClick, initialProducts = [] }) => {
  const [products, setProducts] = useState(initialProducts);
  const [loading, setLoading] = useState(initialProducts.length === 0);

  useEffect(() => {
    const fetchRelatedProducts = async () => {
      try {
        const res = await axios.get(
          `${(process.env.NEXT_PUBLIC_API_PATH || "/api")}/subcategories/${categorySlug}/${subSlug}`
        );
        if (res.data.success) {
          // Filter out the current product and take only first 4
          const filtered = res.data.products
            .filter((p) => p.slug !== currentProdSlug)
            .slice(0, 4);
          setProducts(filtered);
        }
      } catch (err) {
        console.error("Error fetching related products:", err);
      } finally {
        setLoading(false);
      }
    };

    if (initialProducts.length > 0) return;
    if (categorySlug && subSlug) {
      fetchRelatedProducts();
    }
  }, [categorySlug, subSlug, currentProdSlug, initialProducts]);

  if (loading) return null;
  if (products.length === 0) return null;

  return (
    <section className="ds-section ds-section--line ds-related" aria-labelledby="related-products-title">
      <div className="ds-container">
        <div className="ds-section-head">
          <div>
            <p className="ds-eyebrow">More in this range</p>
            <h2 id="related-products-title" className="ds-title">You might also like</h2>
          </div>
          <a className="ds-link" href={`/${categorySlug}/${subSlug}`}>View the full range</a>
        </div>
        <div className="ds-grid ds-grid--4">
          {products.map((product) => (
            <ProductCard
              key={product._id}
              product={product}
              href={`/${categorySlug}/${subSlug}/${product.slug}`}
              onQuote={() => onEnquiryClick?.()}
            />
          ))}
        </div>
      </div>
    </section>
  );
};

export default RelatedProducts;
