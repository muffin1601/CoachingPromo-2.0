import React, { lazy, Suspense, useMemo, useState } from "react";
import { useNavigate } from "@/lib/react-router";
import { ShoppingCart, Trash2, SearchX } from "lucide-react";
import { useCart } from "../../context/CartContext";
import ProductCard, { productImage, productPath } from "@/components/design/ProductCard";

const EnquiryModal = lazy(() => import("../EnquiryModal"));

const SORTS = {
  recommended: { label: "Recommended", fn: null },
  "name-asc": { label: "Name: A to Z", fn: (a, b) => String(a.name).localeCompare(String(b.name)) },
  "name-desc": { label: "Name: Z to A", fn: (a, b) => String(b.name).localeCompare(String(a.name)) },
  newest: { label: "Newest first", fn: (a, b) => new Date(b.createdAt || 0) - new Date(a.createdAt || 0) },
};

// Listing grid for subcategory, offers and favourites pages. Pricing is quote-led,
// so cards lead with branding and a quick quote instead of a price.
const ProductGrid = ({ products, catSlug, subSlug, onRemove, isFavoritesPage = false, showToolbar = !isFavoritesPage }) => {
  const { addToCart, isInstitute } = useCart();
  const navigate = useNavigate();
  const [sort, setSort] = useState("recommended");
  const [filter, setFilter] = useState("");
  const [quote, setQuote] = useState(null);

  const visible = useMemo(() => {
    const term = filter.trim().toLowerCase();
    const list = (products || []).filter((item) => !term || String(item.name || "").toLowerCase().includes(term));
    const compare = SORTS[sort]?.fn;
    return compare ? [...list].sort(compare) : list;
  }, [products, sort, filter]);

  if (!products?.length) {
    return <div className="ds-container ds-section"><div className="ds-empty"><SearchX aria-hidden="true" /><h2>No products found</h2><p>Try another category, or ask our team. We source many items on request.</p><a className="ds-btn ds-btn--primary" href="/contact">Contact our team</a></div></div>;
  }

  return (
    <div className="ds-container ds-listing">
      {showToolbar && (
        <div className="ds-toolbar" role="region" aria-label="Product list controls">
          <p className="ds-toolbar__count" aria-live="polite"><strong>{visible.length}</strong> {visible.length === 1 ? "product" : "products"}</p>
          <div className="ds-toolbar__controls">
            {products.length > 6 && (
              <label className="ds-toolbar__search">
                <span className="ds-sr-only">Filter products by name</span>
                <input className="ds-input" type="search" placeholder="Filter by name" value={filter} onChange={(event) => setFilter(event.target.value)} />
              </label>
            )}
            <label className="ds-toolbar__sort">
              <span>Sort by</span>
              <select className="ds-input" value={sort} onChange={(event) => setSort(event.target.value)}>
                {Object.entries(SORTS).map(([value, option]) => <option key={value} value={value}>{option.label}</option>)}
              </select>
            </label>
          </div>
        </div>
      )}

      {visible.length === 0 ? (
        <div className="ds-empty"><SearchX aria-hidden="true" /><h2>No products match “{filter}”</h2><button type="button" className="ds-btn ds-btn--outline" onClick={() => setFilter("")}>Clear filter</button></div>
      ) : (
        <div className="ds-grid ds-grid--4">
          {visible.map((item, index) => {
            // Favourites store { product: id, href, image }; API items carry _id and slug.
            const itemId = item._id || item.product;
            const target = item.href || productPath(item, catSlug, subSlug);
            const discount = Number(item.discount) || 0;
            const card = { ...item, image: productImage(item) };
            const favouriteActions = isFavoritesPage ? (
              <span className="ds-card-actions">
                {isInstitute && <button type="button" className="ds-btn ds-btn--dark ds-btn--sm" onClick={() => {
                  addToCart({ _id: itemId, name: item.name, slug: item.slug, images: [{ url: card.image }] }, 1, "Default", "Default");
                  navigate("/institute-dashboard?tab=catalogue&view=cart");
                }}><ShoppingCart aria-hidden="true" /> Add to cart</button>}
                {onRemove && <button type="button" className="ds-btn ds-btn--outline ds-btn--sm" aria-label={`Remove ${item.name} from favourites`} onClick={() => onRemove(itemId)}><Trash2 aria-hidden="true" /></button>}
              </span>
            ) : null;
            return (
              <ProductCard
                key={itemId || index}
                product={card}
                href={target}
                eager={index < 4}
                badge={discount > 0 ? `${discount}% off` : undefined}
                actions={favouriteActions}
                onQuote={(product) => setQuote({ productName: product?.name, image: card.image || "/assets/enquiry.webp" })}
              />
            );
          })}
        </div>
      )}

      <Suspense fallback={null}>
        {quote && <EnquiryModal isOpen onClose={() => setQuote(null)} image={quote.image} productName={quote.productName} />}
      </Suspense>
    </div>
  );
};

export default ProductGrid;
