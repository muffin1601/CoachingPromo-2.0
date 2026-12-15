import React, { useEffect, useMemo, useState } from "react";
import { Trash2, Minus, Plus, ArrowRight, ShoppingBag, CheckCircle2, AlertTriangle, LayoutGrid, BadgePercent } from "lucide-react";
import { useCart, MAX_QTY } from "../../context/CartContext";
import { discounted, formatInr, mediaUrl, publicPrice, requestJson, variantText } from "../../utils/enquiryApi";

// The institute's enquiry cart: review selections, then continue to the
// enquiry form. No prices are totalled and no payment is taken.
export default function CartPanel({ onBrowse, onCheckout, discount = null }) {
  const pct = discount?.eligible ? discount.pct : 0;
  const { cartItems, cartReady, removeFromCart, removeProducts, updateQuantity, syncModes, clearCart } = useCart();
  const [unavailable, setUnavailable] = useState([]);
  const [confirmClear, setConfirmClear] = useState(false);

  // Check every product is still offered; flag the ones that are not.
  const ids = useMemo(() => [...new Set(cartItems.map((item) => String(item.product)))].sort().join(","), [cartItems]);
  useEffect(() => {
    if (!cartReady || !ids) { setUnavailable([]); return undefined; }
    const controller = new AbortController();
    requestJson("/enquiries/validate-items", { method: "POST", body: { ids: ids.split(",") }, signal: controller.signal })
      .then((data) => {
        setUnavailable((data.items || []).filter((item) => !item.available).map((item) => item.id));
        syncModes(Object.fromEntries((data.items || []).filter((item) => item.available).map((item) => [item.id, item.quantityMode])));
      })
      .catch(() => { /* the server checks again on submit */ });
    return () => controller.abort();
  }, [cartReady, ids, syncModes]);

  const units = cartItems.reduce((sum, item) => sum + (item.quantityMode === "selection" ? 0 : Number(item.qty || 0)), 0);
  const blocked = unavailable.length > 0;

  if (!cartReady) return <p role="status" className="enq-muted">Loading your cart…</p>;
  if (!cartItems.length) return <section className="commerce-empty-state">
    <ShoppingBag size={32} aria-hidden="true" />
    <h2>Your cart is empty</h2>
    <p>Browse our products and services, add everything your institute needs, then send us one enquiry. No payment is needed.</p>
    <button type="button" className="commerce-primary-button" onClick={onBrowse}>Browse the catalogue <ArrowRight size={17} aria-hidden="true" /></button>
  </section>;

  return (
    <div className="cart-layout">
      <section className="cart-items" aria-label="Selected products and services">
        {blocked && <div className="enq-alert" role="alert"><AlertTriangle aria-hidden="true" /><div><strong>Some items are no longer available.</strong> Remove them to continue with your enquiry. <button type="button" className="enq-link" onClick={() => removeProducts(unavailable)}>Remove unavailable items</button></div></div>}
        {cartItems.map((item) => {
          const gone = unavailable.includes(String(item.product));
          const selectionOnly = item.quantityMode === "selection";
          return (
            <article className={`cart-line-item${gone ? " enq-line--gone" : ""}`} key={`${item.product}-${item.color}-${item.size}`}>
              <img src={mediaUrl(item.image)} alt="" width="120" height="120" />
              <div className="cart-line-copy">
                <p className="editorial-eyebrow">{gone ? "NO LONGER AVAILABLE" : selectionOnly ? "SERVICE" : "PRODUCT"}</p>
                <h2>{item.name}</h2>
                {item.description && <p className="enq-line-desc">{item.description}</p>}
                <p className="cart-variant">{variantText(item) || (selectionOnly ? "Details will be discussed with our team." : "Colours, sizes and branding can be confirmed with our team.")}</p>
                {item.pricing?.show && !gone && <p className="enq-line-price">{pct ? <><strong>{formatInr(discounted(publicPrice(item.pricing), pct))}</strong> <s>{formatInr(publicPrice(item.pricing))}</s> each · {pct}% institute price</> : <><strong>{formatInr(publicPrice(item.pricing))}</strong> each (indicative)</>}</p>}
              </div>
              <div className="cart-line-controls">
                {selectionOnly ? <span className="enq-selected"><CheckCircle2 size={16} aria-hidden="true" /> Selected</span> : (
                  <div className="quantity-control enq-qty" role="group" aria-label={`Quantity for ${item.name}`}>
                    <button type="button" disabled={gone || item.qty <= 1} onClick={() => updateQuantity(item.product, item.color, item.size, item.qty - 1)} aria-label="Decrease quantity"><Minus size={15} /></button>
                    <input type="number" inputMode="numeric" min="1" max={MAX_QTY} value={item.qty} disabled={gone} aria-label={`Quantity for ${item.name}`} onChange={(event) => updateQuantity(item.product, item.color, item.size, event.target.value)} />
                    <button type="button" disabled={gone || item.qty >= MAX_QTY} onClick={() => updateQuantity(item.product, item.color, item.size, item.qty + 1)} aria-label="Increase quantity"><Plus size={15} /></button>
                  </div>
                )}
                <button className="cart-remove-button" type="button" onClick={() => removeFromCart(item.product, item.color, item.size)}><Trash2 size={15} aria-hidden="true" /> Remove</button>
              </div>
            </article>
          );
        })}
        {confirmClear ? (
          <p className="enq-confirm" role="group" aria-label="Confirm clearing the cart">Remove all {cartItems.length} items? <button type="button" className="enq-link enq-link--danger" onClick={() => { clearCart(); setConfirmClear(false); }}>Yes, clear cart</button> <button type="button" className="enq-link" onClick={() => setConfirmClear(false)}>Keep items</button></p>
        ) : <button className="cart-clear-button" type="button" onClick={() => setConfirmClear(true)}>Clear cart</button>}
      </section>
      <aside className="cart-summary">
        <p className="editorial-eyebrow">NEXT STEP</p><h2>Send your enquiry</h2>
        <div className="summary-rule" />
        <p className="summary-count"><span>Products &amp; services</span><strong>{cartItems.length}</strong></p>
        {units > 0 && <p className="summary-count"><span>Approximate units</span><strong>{units.toLocaleString("en-IN")}</strong></p>}
        {pct > 0 && <p className="summary-count enq-summary-discount"><span><BadgePercent size={15} aria-hidden="true" /> Institute discount</span><strong>{pct}% off</strong></p>}
        {!pct && discount?.offerPct > 0 && <p className="enq-muted enq-small">{discount.offerPct}% institute discount once your institute is approved.</p>}
        <p className="summary-note">No payment needed. Send your selection and our team will contact you to discuss pricing, branding and delivery.</p>
        <button className="commerce-primary-button" type="button" disabled={blocked} onClick={onCheckout}>Proceed to enquiry <ArrowRight size={17} aria-hidden="true" /></button>
        {blocked && <p className="enq-muted enq-small">Remove unavailable items to continue.</p>}
        <button type="button" className="commerce-secondary-link enq-link" onClick={onBrowse}><LayoutGrid size={14} aria-hidden="true" /> Continue browsing</button>
      </aside>
    </div>
  );
}
