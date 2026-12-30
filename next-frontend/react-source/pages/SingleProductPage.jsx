import React, { useEffect, useState, lazy, Suspense } from "react";
import { useNavigate, useParams } from "@/lib/react-router";
import "../styles/SingleProductPage.css";
import SubcategoryStaticContent from "../components/Category/SubcategoryStaticContent";
// Not lazy: the form and what is above it must stay in place while the page loads.
import RelatedProducts from "../components/RelatedProducts";
import WhyChooseUsProduct from "../components/Category/WhyChooseUsProduct";
import ProductFAQ from "../components/Category/ProductFAQ";
import CatalogueCTA from "../components/CatalogueCTA";
import { useCart } from "../context/CartContext";
import { dashboardHref } from "../utils/enquiryApi";
import { useFavorites } from "../context/FavoritesContext";

import {
  Heart,
  ShoppingCart,
  Minus,
  Plus,
  Sparkles,
  Play,
  ChevronRight,
  MessageSquareQuote,
  MessageCircle,
  Phone,
  Palette,
  Boxes,
  Truck,
  BadgeCheck,
} from "lucide-react";


const EnquiryModal = lazy(() => import("../components/EnquiryModal"));
const RecentlyViewedProducts = lazy(() => import("../components/RecentlyViewedProducts"));
const CTASection = lazy(() => import("../components/CTASection"));


import SEO from "../components/Category/SEO";

const SingleProductPage = ({ initialData = null }) => {
  const { categorySlug, subSlug, prodSlug } = useParams();

  const [product, setProduct] = useState(initialData?.product || null);
  const [category, setCategory] = useState(initialData?.category || null);
  const [subcategory, setSubcategory] = useState(initialData?.subcategory || null);
  const [activeMedia, setActiveMedia] = useState(initialData?.product?.images?.[0] || null);
  const [qty, setQty] = useState(1);
  const [isEnquiryOpen, setIsEnquiryOpen] = useState(false);
  const { addToCart, isInstitute } = useCart();
  const { addToFavorites, isFavorite } = useFavorites();

  const navigate = useNavigate();

  useEffect(() => {
    if (initialData?.product) return undefined;
    const controller = new AbortController();
    const apiPath = process.env.NEXT_PUBLIC_API_PATH || "/api";
    Promise.all([
      fetch(`${apiPath}/products/${encodeURIComponent(prodSlug)}`, { signal: controller.signal }).then((response) => response.json()),
      fetch(`${apiPath}/categories/${encodeURIComponent(categorySlug)}`, { signal: controller.signal }).then((response) => response.json()),
      fetch(`${apiPath}/subcategories/${encodeURIComponent(categorySlug)}/${encodeURIComponent(subSlug)}`, { signal: controller.signal }).then((response) => response.json()),
    ]).then(([productData, categoryData, subcategoryData]) => {
      setProduct(productData.product);
      setActiveMedia(productData.product?.images?.[0]);
      setCategory(categoryData.category);
      setSubcategory(subcategoryData.subcategory);
    }).catch((error) => {
      if (error.name !== "AbortError") console.error("Unable to load product", error);
    });
    return () => controller.abort();
  }, [initialData?.product, categorySlug, subSlug, prodSlug]);

  useEffect(() => {
    if (product) {
      const trackRecentlyViewed = () => {
        const stored = localStorage.getItem("recentlyViewed");
        let viewed = [];
        if (stored) {
          try {
            viewed = JSON.parse(stored);
          } catch (e) {
            console.error("Error parsing recently viewed", e);
          }
        }

        // Remove if already exists to move to top
        viewed = viewed.filter(p => p.slug !== product.slug);

        // Add current product with minimal required data
        const productData = {
          id: product._id || product.id,
          name: product.name,
          slug: product.slug,
          images: product.images,
          price: product.price,
          categorySlug,
          subSlug
        };

        viewed.unshift(productData);

        // Keep only top 10
        const limited = viewed.slice(0, 10);
        localStorage.setItem("recentlyViewed", JSON.stringify(limited));
      };

      trackRecentlyViewed();
    }
  }, [product, categorySlug, subSlug]);

  if (!product) return <div className="ds-container ds-section" role="status"><p className="ds-loading">Loading product…</p></div>;

const {
  name,
  description,
  images,
  subImages,
  tags,
  sku,
  attributes,
  specifications,
  additionalInfo,
} = product;

  const shortDescription = typeof description === "string" ? description : description?.short;
  const longDescription = typeof description === "object" ? description?.long : null;
  const cleanDescription = (value) => String(value || "").replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim();
  const shortCopy = cleanDescription(shortDescription);
  const longCopy = cleanDescription(longDescription);
  // Keep the paragraph breaks authored in the admin panel (blank-line separated).
  const longParagraphs = String(longDescription || "").replace(/<\/p>|<br\s*\/?>/gi, "\n\n")
    .split(/\n\s*\n/).map(cleanDescription).filter(Boolean);

  const enquiryImage = images?.[0]?.url || "";

  const shouldShowCustomize =
    subSlug === "polo-t-shirts" ||
    subSlug === "round-neck-t-shirts" ||
    subSlug === "institute-backpacks";

  const favourite = isFavorite(product._id || product.id);
  const media = (subImages?.length ? subImages : images) || [];
  const specRows = [
    attributes?.material && ["Material", attributes.material],
    attributes?.size?.length && ["Available sizes", attributes.size.join(", ")],
    attributes?.color?.length && ["Available colours", attributes.color.join(", ")],
    ...(specifications || []).map((spec) => [spec.key, spec.value]),
    ...(additionalInfo || []).map((info) => [info.label, info.value]),
  ].filter((row) => row && row[0] && row[1]);

  const photos = (items) => (items || []).filter((i) => i.url && i.type !== "video");
  const openCustomizer = () => {
    if (subSlug === "polo-t-shirts") return (window.location.href = `/customize/polotshirt?product=${encodeURIComponent(name)}`);
    if (subSlug === "round-neck-t-shirts") return (window.location.href = `/customize/roundneck?product=${encodeURIComponent(name)}`);
    navigate("/customize/all", {
      state: {
        // An empty gallery falls back to the main image; videos cannot be designed on.
        productImages: (photos(subImages).length ? photos(subImages) : photos(images)).map((i) => i.url),
        productName: name,
        // 1 is the untouched default, not a requested quantity.
        quantity: qty > 1 ? qty : 0,
        subcategory: subSlug,
      },
    });
  };

  return (
    <div className="product-detail-page ds-pdp">
      {/* SEO (Not Lazy Loaded) */}
      <SEO
        title={
          product?.seo?.metaTitle ||
          `${product?.name} | Custom Merchandise for Coaching Institutes`
        }
        description={
          product?.seo?.metaDescription ||
          `Order ${product?.name} for Coaching institutes, schools and colleges. Custom printing and bulk pricing available.`
        }
        keywords={
          product?.seo?.keywords?.join(",") ||
          `${product?.name}, ${subcategory?.name}, ${category?.name}`
        }
        canonical={`${(process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3000")}/${categorySlug}/${subSlug}/${prodSlug}`}
      />

      <div className="ds-container">
        <nav className="ds-breadcrumb ds-pdp__crumbs" aria-label="Breadcrumb">
          <ol>
            <li><a href="/">Home</a><ChevronRight aria-hidden="true" /></li>
            <li><a href={`/categories/${categorySlug}`}>{category?.name}</a><ChevronRight aria-hidden="true" /></li>
            <li><a href={`/${categorySlug}/${subSlug}`}>{subcategory?.name}</a><ChevronRight aria-hidden="true" /></li>
            <li><span aria-current="page">{product?.name}</span></li>
          </ol>
        </nav>

        <div className="ds-pdp__main">
          {/* GALLERY */}
          <div className="ds-pdp__gallery">
            <div className="ds-pdp__stage">
              {activeMedia?.type === "video" ? (
                <video src={activeMedia.url} autoPlay loop muted playsInline className="product-main-img" />
              ) : (
                <img
                  src={activeMedia?.url}
                  loading="eager"
                  alt={activeMedia?.altText || `${name} - main product`}
                  className="product-main-img"
                  width={800}
                  height={800}
                  decoding="async"
                  fetchPriority="high"
                />
              )}
            </div>
            {media.length > 1 && (
              <div className="ds-pdp__thumbs" role="group" aria-label="Product images">
                {media.map((img, i) => (
                  <button
                    type="button"
                    key={i}
                    className={`ds-pdp__thumb${activeMedia?.url === img.url ? " is-active" : ""}`}
                    onClick={() => setActiveMedia(img)}
                    aria-label={`View ${name} media ${i + 1}`}
                    aria-pressed={activeMedia?.url === img.url}
                  >
                    {img.type === "video" ? (
                      <span className="ds-pdp__thumb-video">
                        <video src={img.url} muted preload="metadata" />
                        <Play size={14} fill="white" aria-hidden="true" />
                      </span>
                    ) : (
                      <img src={img.url} alt="" loading="lazy" decoding="async" width={96} height={96} />
                    )}
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* DETAILS */}
          <div className="ds-pdp__info">
            <div className="ds-pdp__chips">
              {subcategory?.name && <a className="ds-badge ds-badge--navy" href={`/${categorySlug}/${subSlug}`}>{subcategory.name}</a>}
              {tags?.slice(0, 4).map((tag) => <span key={tag} className="ds-badge">{tag}</span>)}
            </div>

            <h1 className="ds-pdp__title">{name}</h1>

            <p className="ds-pdp__summary">
              {shortCopy || longCopy || cleanDescription(product?.seo?.metaDescription)}
            </p>

            <section className="ds-card ds-pdp__buy" aria-labelledby="pdp-order-heading">
              <h2 id="pdp-order-heading" className="ds-pdp__buy-title">Bulk & custom orders</h2>
              <dl className="ds-pdp__facts">
                <div><dt><Boxes aria-hidden="true" /> Pricing</dt><dd>Quoted on quantity and branding</dd></div>
                <div><dt><Palette aria-hidden="true" /> Branding</dt><dd>Your logo, printed or embroidered</dd></div>
                <div><dt><BadgeCheck aria-hidden="true" /> Minimum order</dt><dd>Confirmed in your quotation</dd></div>
                <div><dt><Truck aria-hidden="true" /> Delivery</dt><dd>Across India, usually 5–12 working days</dd></div>
              </dl>

              <div className={`ds-pdp__actions${isInstitute ? "" : " ds-pdp__actions--no-cart"}`}>
                <div className="ds-qty" role="group" aria-label="Quantity">
                  <button type="button" aria-label="Decrease quantity" onClick={() => qty > 1 && setQty(qty - 1)} disabled={qty <= 1}>
                    <Minus size={16} />
                  </button>
                  <span aria-live="polite">{qty}</span>
                  <button type="button" aria-label="Increase quantity" onClick={() => setQty(qty + 1)}>
                    <Plus size={16} />
                  </button>
                </div>
                <button className="ds-btn ds-btn--primary ds-btn--lg ds-pdp__quote" onClick={() => setIsEnquiryOpen(true)} type="button">
                  <MessageSquareQuote aria-hidden="true" /> Request a quote
                </button>
                {/* Cart enquiries are for registered institutes; visitors request a quote. */}
                {isInstitute && <button
                  type="button"
                  onClick={() => {
                    addToCart(product, qty, attributes?.color?.[0] || "Default", attributes?.size?.[0] || "Default");
                    navigate(dashboardHref("cart"));
                  }}
                  className="ds-btn ds-btn--outline ds-btn--lg ds-pdp__cart"
                >
                  <ShoppingCart aria-hidden="true" /> Add to cart
                </button>}
                <button
                  className={`ds-icon-btn ds-pdp__fav${favourite ? " is-active" : ""}`}
                  type="button"
                  aria-label={favourite ? "Remove from favorites" : "Add to favorites"}
                  aria-pressed={favourite}
                  onClick={() => addToFavorites({ ...product, href: `/${categorySlug}/${subSlug}/${prodSlug}` })}
                >
                  <Heart size={20} fill={favourite ? "currentColor" : "none"} aria-hidden="true" />
                </button>
              </div>

              {shouldShowCustomize && (
                <button type="button" className="ds-btn ds-btn--dark ds-btn--block ds-pdp__customize" onClick={openCustomizer}>
                  <Sparkles aria-hidden="true" /> Customise with your logo
                </button>
              )}

              <p className="ds-pdp__help">
                Need help choosing? <a href="tel:+918750708222"><Phone aria-hidden="true" /> +91 87507 08222</a>
                <a href={`https://wa.me/918750708222?text=${encodeURIComponent(`Hi, I'd like a quote for ${name}`)}`} target="_blank" rel="noopener noreferrer"><MessageCircle aria-hidden="true" /> WhatsApp</a>
              </p>
            </section>

            {(specRows.length > 0 || sku) && (
              <section className="ds-pdp__specs" aria-labelledby="pdp-spec-heading">
                <h2 id="pdp-spec-heading">Specifications</h2>
                <table>
                  <tbody>
                    {specRows.map(([label, value], index) => (
                      <tr key={`${label}-${index}`}><th scope="row">{label}</th><td>{value}</td></tr>
                    ))}
                    {sku && <tr><th scope="row">SKU</th><td>{sku}</td></tr>}
                  </tbody>
                </table>
              </section>
            )}
          </div>
        </div>
      </div>

      {longCopy && longCopy !== shortCopy && (
        <section className="ds-pdp__about" aria-labelledby="product-description-heading">
          <div className="ds-container ds-pdp__prose">
            <h2 id="product-description-heading">About {name}</h2>
            {longParagraphs.map((paragraph, index) => <p key={index}>{paragraph}</p>)}
          </div>
        </section>
      )}

      {/* Mobile: keep the primary actions in reach while reading. */}
      <div className="ds-pdp__sticky">
        <button type="button" className="ds-btn ds-btn--primary" onClick={() => setIsEnquiryOpen(true)}><MessageSquareQuote aria-hidden="true" /> Request a quote</button>
        <a className="ds-btn ds-btn--outline" href={`https://wa.me/918750708222?text=${encodeURIComponent(`Hi, I'd like a quote for ${name}`)}`} target="_blank" rel="noopener noreferrer" aria-label="Ask about this product on WhatsApp"><MessageCircle aria-hidden="true" /></a>
      </div>

      <RelatedProducts 
        categorySlug={categorySlug} 
        subSlug={subSlug} 
        currentProdSlug={prodSlug} 
        onEnquiryClick={() => setIsEnquiryOpen(true)}
        initialProducts={initialData?.relatedProducts || []}
      />

      <SubcategoryStaticContent subSlug={subSlug} productName={product?.name} />

      <WhyChooseUsProduct
        productName={name}
        subcategoryName={subcategory?.name}
        categoryName={category?.name}
      />

      <ProductFAQ productName={name} subcategoryName={subcategory?.name} />

      <CatalogueCTA />

      {/* ========= Lazy Loaded Page Extras ========= */}

      <Suspense fallback={null}>
        <RecentlyViewedProducts 
          currentProdSlug={prodSlug} 
          onEnquiryClick={() => setIsEnquiryOpen(true)}
        />
        <CTASection />

        {/* Modal */}
        <EnquiryModal
          isOpen={isEnquiryOpen}
          onClose={() => setIsEnquiryOpen(false)}
          image={enquiryImage}
          productName={name}
        />
      </Suspense>
    </div>
  );
};

export default SingleProductPage;
