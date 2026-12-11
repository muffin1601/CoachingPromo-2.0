import React, { useState } from "react";
import { useCart } from "../context/CartContext";
import { Link } from "@/lib/react-router";
import { Trash2, Minus, Plus, ArrowRight, ShoppingBag } from "lucide-react";
import PageMeta from "../components/PageMeta";
import CartQuoteForm, { CartQuoteSuccess } from "../components/CartQuoteForm";

const getImageUrl = (imagePath) => {
  let image = imagePath?.url || imagePath;
  if (Array.isArray(image)) image = image[0]?.url || image[0];
  if (!image || typeof image !== "string") return "/logo.webp";
  if (image.startsWith("http")) return image;
  if (image.startsWith("/uploads")) return `${(process.env.NEXT_PUBLIC_API_BASE_URL || "") || ""}${image}`;
  return image;
};

const Cart = () => {
  const { cartItems, removeFromCart, updateQuantity, clearCart } = useCart();
  const [sent, setSent] = useState(null);
  const itemCount = cartItems.reduce((count, item) => count + item.qty, 0);

  return (
    <div className="commerce-page cart-page">
      <PageMeta title="Your Quote List | CoachingPromo" description="Review selected merchandise and request a quotation." robots="noindex,follow" />
      <div className="commerce-container">
        <nav className="commerce-breadcrumb"><Link to="/">Home</Link><span>/</span><span>Quote list</span></nav>
        <header className="commerce-page-heading"><div><p className="editorial-eyebrow">YOUR SELECTION</p><h1>Your quote list</h1></div><span>{itemCount} {itemCount === 1 ? "item" : "items"}</span></header>
        {sent ? <CartQuoteSuccess firstName={sent.firstName} /> : !cartItems.length ? (
          <section className="commerce-empty-state"><ShoppingBag size={32} /><h2>Your quote list is empty</h2><p>Add the products you want priced together, then send one request for a quotation.</p><Link className="commerce-primary-button" to="/categories/apparel-accessories">Explore products <ArrowRight size={17} /></Link></section>
        ) : (
          <div className="cart-layout">
            <section className="cart-items" aria-label="Products in your quote list">
              {cartItems.map((item, index) => (
                <article className="cart-line-item" key={`${item.product}-${item.color}-${item.size}-${index}`}>
                  <img src={getImageUrl(item.image)} alt={item.name} width="120" height="120" />
                  <div className="cart-line-copy"><p className="editorial-eyebrow">SELECTED PRODUCT</p><h2>{item.name}</h2><p className="cart-variant">{[item.color !== "Default" && `Color: ${item.color}`, item.size !== "Default" && `Size: ${item.size}`].filter(Boolean).join(" · ") || "Customization details can be confirmed with our team."}</p></div>
                  <div className="cart-line-controls">
                    <div className="quantity-control" aria-label={`Quantity for ${item.name}`}>
                      <button type="button" onClick={() => item.qty > 1 && updateQuantity(item.product, item.color, item.size, item.qty - 1)} aria-label="Decrease quantity"><Minus size={15} /></button><span>{item.qty}</span><button type="button" onClick={() => updateQuantity(item.product, item.color, item.size, item.qty + 1)} aria-label="Increase quantity"><Plus size={15} /></button>
                    </div>
                    <button className="cart-remove-button" type="button" onClick={() => removeFromCart(item.product, item.color, item.size)}><Trash2 size={15} /> Remove</button>
                  </div>
                </article>
              ))}
              <button className="cart-clear-button" type="button" onClick={clearCart}>Clear cart</button>
            </section>
            <aside className="cart-summary">
              <p className="editorial-eyebrow">NEXT STEP</p><h2>Quote summary</h2>
              <div className="summary-rule" /><p className="summary-count"><span>Items selected</span><strong>{itemCount}</strong></p>
              <p className="summary-note">Set approximate quantities, then request a quote. Pricing depends on quantity and branding, so our team confirms it with you. No payment is taken online.</p>
              <button className="commerce-primary-button" type="button" onClick={() => { document.getElementById("cart-quote")?.scrollIntoView({ behavior: "smooth" }); document.querySelector("#cart-quote input")?.focus({ preventScroll: true }); }}>Request a quote <ArrowRight size={17} /></button>
              <Link className="commerce-secondary-link" to="/categories/apparel-accessories">Continue browsing</Link>
            </aside>
            <div id="cart-quote" className="cart-quote-wrap"><CartQuoteForm items={cartItems} onSubmitted={(info) => { setSent(info); clearCart(); window.scrollTo({ top: 0, behavior: "smooth" }); }} /></div>
          </div>
        )}
      </div>
    </div>
  );
};

export default Cart;
