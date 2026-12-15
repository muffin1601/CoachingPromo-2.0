import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { toast } from "react-toastify";
import { AlertCircle, BadgePercent, Check, CheckCircle2, ExternalLink, LogIn, Minus, PackageSearch, Plus, Search, ShoppingBag, X } from "lucide-react";
import { useCart, MAX_QTY } from "../../context/CartContext";
import { INSTITUTE_TYPE_LABELS, discounted, formatInr, mediaUrl, productHref, publicPrice, requestJson } from "../../utils/enquiryApi";

// The CoachingPromo catalogue: filters, search, product cards and a detail
// view. Registered institutes (canAdd) add items to their enquiry cart;
// everyone else sees the same catalogue with a prompt to sign in.
const PAGE_SIZE = 24;
const EMPTY_FILTERS = { q: "", category: "", sub: "", type: "" };

function readParams() {
  if (typeof window === "undefined") return {};
  const params = new URLSearchParams(window.location.search);
  return { q: params.get("q") || "", category: params.get("category") || "", sub: params.get("sub") || "", type: params.get("for") || "" };
}

// discount: { offer, eligible, pending } where offer is the % on offer,
// eligible = an approved institute (gets it now), pending = signed in but
// awaiting approval. Visitors have neither flag.
export function PriceTag({ pricing, discount = {} }) {
  const { offer = 0, eligible = false, pending = false } = discount;
  const offerText = !offer ? null : eligible ? `Your ${offer}% institute discount applies` : pending ? `${offer}% off once your institute is approved` : `${offer}% off for registered institutes`;
  if (!pricing?.show) return <span className="enq-price enq-price--contact">Contact for pricing{pricing?.note ? <small>{pricing.note}</small> : null}{offerText && <em className="enq-offer"><BadgePercent aria-hidden="true" /> {offerText}</em>}</span>;
  const base = publicPrice(pricing);
  if (eligible && offer) return <span className="enq-price">
    <strong>{formatInr(discounted(base, offer))}</strong> <s>{formatInr(base)}</s>
    <em className="enq-offer"><BadgePercent aria-hidden="true" /> Your {offer}% institute price</em>
    <small>{pricing.note || "Indicative. Final quote after discussion."}</small>
  </span>;
  return <span className="enq-price">
    {pricing.salePrice && Number(pricing.salePrice) < Number(pricing.price) ? <><strong>{formatInr(pricing.salePrice)}</strong> <s>{formatInr(pricing.price)}</s></> : <strong>{formatInr(pricing.price)}</strong>}
    {offer > 0 && <em className="enq-offer"><BadgePercent aria-hidden="true" /> {pending ? `${formatInr(discounted(base, offer))} once approved (${offer}% off)` : `Registered institutes pay ${formatInr(discounted(base, offer))} (${offer}% off)`}</em>}
    <small>{pricing.note || "Indicative price. Final quote after discussion."}</small>
  </span>;
}

// Card action: add, "In cart" (opens the cart) or a sign-in link for visitors.
function CardAction({ product, inCart, onAdd, onViewCart, signInHref }) {
  if (!onAdd) return <a href={signInHref} className="ds-btn ds-btn--outline ds-btn--sm"><LogIn aria-hidden="true" /> Sign in to add</a>;
  if (inCart) return <button type="button" className="ds-btn ds-btn--dark ds-btn--sm enq-card__added" onClick={onViewCart}><Check aria-hidden="true" /> In cart</button>;
  return <button type="button" className="ds-btn ds-btn--primary ds-btn--sm" onClick={() => onAdd(product)}><Plus aria-hidden="true" /> Add to cart</button>;
}

export function CatalogueCard({ product, inCart, onDetails, onAdd, onViewCart, signInHref, discount }) {
  return <article className="enq-card">
    <button type="button" className="enq-card__media" onClick={() => onDetails(product)} aria-label={`View details of ${product.name}`}>
      <img src={mediaUrl(product.image)} alt={product.image?.altText || product.name} width="400" height="400" loading="lazy" decoding="async" />
    </button>
    <div className="enq-card__body">
      <span className="enq-card__cat">{product.subcategory?.name || product.category?.name || "CoachingPromo"}</span>
      <h3 className="enq-card__title"><button type="button" onClick={() => onDetails(product)}>{product.name}</button></h3>
      {product.description?.short && <p className="enq-card__desc">{product.description.short}</p>}
      <PriceTag pricing={product.pricing} discount={discount} />
      <div className="enq-card__actions">
        <button type="button" className="ds-btn ds-btn--outline ds-btn--sm" onClick={() => onDetails(product)}>Details</button>
        <CardAction product={product} inCart={inCart} onAdd={onAdd} onViewCart={onViewCart} signInHref={signInHref} />
      </div>
    </div>
  </article>;
}

function List({ title, items }) {
  if (!items?.length) return null;
  return <section className="enq-detail__section"><h3>{title}</h3><ul className="enq-checklist">{items.map((item) => <li key={item}><CheckCircle2 aria-hidden="true" /> {item}</li>)}</ul></section>;
}

export function ProductDetail({ product, onClose, onAdd, onViewCart, inCart, signInHref, registerHref = "/institutes/register?ref=catalogue", discount }) {
  const dialog = useRef(null);
  const [image, setImage] = useState(0);
  const colours = product?.attributes?.color || [];
  const sizes = product?.attributes?.size || [];
  const [colour, setColour] = useState(colours[0] || "Default");
  const [size, setSize] = useState(sizes[0] || "Default");
  const [qty, setQty] = useState(1);
  const selectionOnly = product?.quantityMode === "selection";

  useEffect(() => {
    const node = dialog.current;
    if (!node) return undefined;
    if (!node.open) node.showModal();
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { document.body.style.overflow = overflow; };
  }, []);

  const images = product.images?.length ? product.images : [product.image].filter(Boolean);
  const href = productHref(product);
  const keyDetails = product.features?.length ? [] : (product.specifications || []).map((spec) => `${spec.key}: ${spec.value}`);
  return <dialog ref={dialog} className="enq-dialog" aria-labelledby="enq-detail-title" onClose={onClose} onCancel={onClose} onClick={(event) => { if (event.target === event.currentTarget) onClose(); }}>
    <div className="enq-dialog__inner">
      <button type="button" className="enq-dialog__close" onClick={onClose} aria-label="Close details"><X aria-hidden="true" /></button>
      <div className="enq-detail">
        <div className="enq-detail__gallery">
          <img className="enq-detail__main" src={mediaUrl(images[image])} alt={images[image]?.altText || product.name} width="560" height="560" />
          {images.length > 1 && <div className="enq-detail__thumbs">{images.map((item, index) => <button type="button" key={item.url + index} aria-label={`Show image ${index + 1}`} aria-pressed={index === image} onClick={() => setImage(index)}><img src={mediaUrl(item)} alt="" width="64" height="64" loading="lazy" /></button>)}</div>}
        </div>
        <div className="enq-detail__info">
          <span className="enq-card__cat">{[product.category?.name, product.subcategory?.name].filter(Boolean).join(" / ")}</span>
          <h2 id="enq-detail-title">{product.name}</h2>
          <PriceTag pricing={product.pricing} discount={discount} />
          {product.description?.short && <p className="enq-detail__lead">{product.description.short}</p>}
          {product.description?.long && product.description.long !== product.description.short && <details className="enq-detail__more"><summary>Full description</summary><p className="enq-detail__long">{product.description.long}</p></details>}
          <List title="Benefits & features" items={product.features} />
          <List title="What's included" items={product.included} />
          <List title="Key details" items={keyDetails} />
          {product.suitableFor?.length > 0 && <section className="enq-detail__section"><h3>Suitable for</h3><div className="enq-tags">{product.suitableFor.map((type) => <span className="ds-badge ds-badge--navy" key={type}>{INSTITUTE_TYPE_LABELS[type] || type}</span>)}</div></section>}

          {onAdd ? <>
            <div className="enq-detail__buy">
              {colours.length > 1 && <label className="ds-field"><span>Colour</span><select className="ds-input" value={colour} onChange={(event) => setColour(event.target.value)}>{colours.map((value) => <option key={value}>{value}</option>)}</select></label>}
              {sizes.length > 1 && <label className="ds-field"><span>Size</span><select className="ds-input" value={size} onChange={(event) => setSize(event.target.value)}>{sizes.map((value) => <option key={value}>{value}</option>)}</select></label>}
              {!selectionOnly && <div className="ds-field"><span id="enq-qty-label">Approximate quantity</span>
                <div className="enq-qty" role="group" aria-labelledby="enq-qty-label">
                  <button type="button" onClick={() => setQty((value) => Math.max(1, value - 1))} aria-label="Decrease quantity"><Minus aria-hidden="true" /></button>
                  <input type="number" inputMode="numeric" min="1" max={MAX_QTY} value={qty} onChange={(event) => setQty(Math.min(MAX_QTY, Math.max(1, Math.floor(Number(event.target.value) || 1))))} aria-label="Quantity" />
                  <button type="button" onClick={() => setQty((value) => Math.min(MAX_QTY, value + 1))} aria-label="Increase quantity"><Plus aria-hidden="true" /></button>
                </div>
              </div>}
            </div>
            <div className="enq-detail__actions">
              {selectionOnly && inCart
                ? <button type="button" className="ds-btn ds-btn--dark" onClick={() => { onClose(); onViewCart?.(); }}><Check aria-hidden="true" /> Selected. View cart</button>
                : <button type="button" className="ds-btn ds-btn--primary" onClick={() => onAdd(product, qty, colours.length ? colour : "Default", sizes.length ? size : "Default")}><ShoppingBag aria-hidden="true" /> {inCart ? "Add more to cart" : "Add to cart"}</button>}
              {href && <a href={href} target="_blank" rel="noopener noreferrer" className="ds-btn ds-btn--ghost">Full product page <ExternalLink aria-hidden="true" /></a>}
            </div>
            <p className="enq-detail__note">No payment online. Add what you need and send one enquiry. Our team will call you with pricing and options.</p>
          </> : <div className="enq-signin-box">
            <p><strong>Registered institutes can add this to a cart and send one enquiry for everything they need{discount?.offer ? `, and get ${discount.offer}% off` : ""}.</strong> Registration is free.</p>
            <div className="enq-detail__actions">
              <a href={signInHref} className="ds-btn ds-btn--primary"><LogIn aria-hidden="true" /> Institute sign in</a>
              <a href={registerHref} className="ds-btn ds-btn--outline">Register your institute free</a>
              {href && <a href={href} className="ds-btn ds-btn--ghost">Full product page <ExternalLink aria-hidden="true" /></a>}
            </div>
          </div>}
        </div>
      </div>
    </div>
  </dialog>;
}

// discount (dashboard only): the institute's discount from the server
// ({ pct, offerPct, eligible }). Visitors see the offer from the catalogue.
export default function CatalogueBrowser({ canAdd = false, onViewCart, syncUrl = true, signInHref = "/institutes/login?next=%2Finstitute-dashboard%3Ftab%3Dcatalogue", discount: institute = null, onOffer }) {
  const { addToCart, isInCart, cartCount } = useCart();
  const [state, setState] = useState("loading");
  const [items, setItems] = useState([]);
  const [filters, setFilters] = useState(EMPTY_FILTERS);
  const [shown, setShown] = useState(PAGE_SIZE);
  const [detail, setDetail] = useState(null);
  const [offer, setOffer] = useState(0);

  const load = useCallback(() => {
    setState("loading");
    requestJson("/products/catalogue")
      .then((data) => { setItems(data.items || []); setOffer(Number(data.instituteDiscountPct) || 0); onOffer?.(Number(data.instituteDiscountPct) || 0); setState("ready"); })
      .catch(() => setState("error"));
  }, [onOffer]);
  // Filters start from the address bar (read on the client only, after hydration).
  const paramsLoaded = useRef(false);
  useEffect(() => {
    if (syncUrl) { const initial = readParams(); setFilters((current) => ({ ...current, ...initial })); }
    load();
  }, [load, syncUrl]);

  // Keep filters in the address bar so a filtered view can be shared or refreshed.
  useEffect(() => {
    setShown(PAGE_SIZE);
    if (!syncUrl) return;
    if (!paramsLoaded.current) { paramsLoaded.current = true; return; } // first run: filters not loaded yet
    const params = new URLSearchParams(window.location.search);
    for (const [key, name] of [["q", "q"], ["category", "category"], ["sub", "sub"], ["type", "for"]]) {
      if (filters[key]) params.set(name, filters[key]); else params.delete(name);
    }
    const next = `${window.location.pathname}${params.toString() ? `?${params}` : ""}`;
    if (next !== `${window.location.pathname}${window.location.search}`) window.history.replaceState(window.history.state, "", next);
  }, [filters, syncUrl]);

  const categories = useMemo(() => {
    const map = new Map();
    for (const item of items) if (item.category) map.set(item.category.slug, { ...item.category, count: (map.get(item.category.slug)?.count || 0) + 1 });
    return [...map.values()].sort((a, b) => a.name.localeCompare(b.name));
  }, [items]);
  const subcategories = useMemo(() => {
    const map = new Map();
    for (const item of items) if (item.subcategory && item.category?.slug === filters.category) map.set(item.subcategory.slug, item.subcategory);
    return [...map.values()].sort((a, b) => a.name.localeCompare(b.name));
  }, [items, filters.category]);
  const types = useMemo(() => [...new Set(items.flatMap((item) => item.suitableFor || []))], [items]);

  const visible = useMemo(() => {
    const words = filters.q.trim().toLowerCase().split(/\s+/).filter(Boolean);
    return items.filter((item) => (!filters.category || item.category?.slug === filters.category)
      && (!filters.sub || item.subcategory?.slug === filters.sub)
      && (!filters.type || item.suitableFor?.includes(filters.type))
      && (!words.length || words.every((word) => [item.name, item.description?.short, item.category?.name, item.subcategory?.name, ...(item.tags || []), ...(item.features || [])].join(" ").toLowerCase().includes(word))));
  }, [items, filters]);

  const setFilter = (key, value) => setFilters((current) => ({ ...current, [key]: value, ...(key === "category" ? { sub: "" } : {}) }));
  const add = canAdd ? (product, qty = 1, colour, size) => {
    const colours = product.attributes?.color || [];
    const sizes = product.attributes?.size || [];
    addToCart(product, qty, colour || (colours.length === 1 ? colours[0] : "Default"), size || (sizes.length === 1 ? sizes[0] : "Default"));
    toast.success(<span>{product.name} added. {onViewCart && <button type="button" className="enq-link" onClick={onViewCart}>View cart</button>}</span>, { autoClose: 2500 });
  } : null;
  const filtered = filters.q || filters.category || filters.type;
  // Signed-in institutes: the server's answer (approved or pending). Visitors: the public offer.
  const discount = institute
    ? { offer: institute.offerPct || 0, eligible: Boolean(institute.eligible), pending: !institute.eligible }
    : { offer };
  const cardProps = { onDetails: setDetail, onAdd: add, onViewCart, signInHref, discount };

  return <div className="enq-browser">
    <div className="enq-toolbar" role="search">
      <label className="enq-search">
        <Search aria-hidden="true" />
        <span className="ds-sr-only">Search products and services</span>
        <input type="search" value={filters.q} onChange={(event) => setFilter("q", event.target.value)} placeholder="Search hoodies, bags, diaries…" />
      </label>
      {subcategories.length > 1 && <label className="enq-select"><span className="ds-sr-only">Product type</span><select value={filters.sub} onChange={(event) => setFilter("sub", event.target.value)}><option value="">All types</option>{subcategories.map((sub) => <option key={sub.slug} value={sub.slug}>{sub.name}</option>)}</select></label>}
      {types.length > 0 && <label className="enq-select"><span className="ds-sr-only">Suitable for</span><select value={filters.type} onChange={(event) => setFilter("type", event.target.value)}><option value="">All institute types</option>{types.map((type) => <option key={type} value={type}>{INSTITUTE_TYPE_LABELS[type] || type}</option>)}</select></label>}
      {canAdd && onViewCart && <button type="button" className="ds-btn ds-btn--dark enq-toolbar__cart" onClick={onViewCart}><ShoppingBag aria-hidden="true" /> Cart{cartCount ? ` (${cartCount})` : ""}</button>}
    </div>
    <div className="enq-chips" role="group" aria-label="Filter by category">
      <button type="button" aria-pressed={!filters.category} onClick={() => setFilter("category", "")}>All <span>{items.length}</span></button>
      {categories.map((category) => <button type="button" key={category.slug} aria-pressed={filters.category === category.slug} onClick={() => setFilter("category", category.slug)}>{category.name} <span>{category.count}</span></button>)}
    </div>

    {state === "loading" && <div className="enq-grid" aria-busy="true" aria-label="Loading catalogue">{Array.from({ length: 8 }, (_, index) => <div className="enq-card enq-card--skeleton" key={index}><div /><p /><p /></div>)}</div>}
    {state === "error" && <section className="commerce-empty-state" role="alert"><AlertCircle size={32} aria-hidden="true" /><h2>The catalogue could not be loaded</h2><p>Please check your connection and try again.</p><button type="button" className="commerce-primary-button" onClick={load}>Try again</button></section>}
    {state === "ready" && visible.length === 0 && <section className="commerce-empty-state"><PackageSearch size={32} aria-hidden="true" /><h2>{items.length ? "Nothing matches your search" : "The catalogue is being updated"}</h2><p>{items.length ? "Try another word or clear the filters." : "Please check back soon."}</p>{filtered && <button type="button" className="commerce-primary-button" onClick={() => setFilters(EMPTY_FILTERS)}>Clear filters</button>}</section>}
    {state === "ready" && visible.length > 0 && <>
      <p className="enq-count" aria-live="polite">{visible.length} {visible.length === 1 ? "item" : "items"}</p>
      <div className="enq-grid">{visible.slice(0, shown).map((product) => <CatalogueCard key={product._id} product={product} inCart={canAdd && isInCart(product._id)} {...cardProps} />)}</div>
      {shown < visible.length && <div className="enq-more"><button type="button" className="ds-btn ds-btn--outline" onClick={() => setShown((value) => value + PAGE_SIZE)}>Show more ({visible.length - shown} more)</button></div>}
    </>}
    {detail && <ProductDetail key={detail._id} product={detail} inCart={canAdd && isInCart(detail._id)} onClose={() => setDetail(null)} onAdd={add} onViewCart={onViewCart} signInHref={signInHref} discount={discount} />}
  </div>;
}
