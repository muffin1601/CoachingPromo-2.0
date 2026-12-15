/* eslint-disable react-refresh/only-export-components */
import React, { createContext, useState, useEffect, useContext, useCallback } from "react";

// The enquiry cart, for registered institutes only (Institute Network
// accounts). Stored in the browser per institute so it survives refreshes:
//   cartItems_inst_<instituteId>
// Guests, store customers and admins have no cart: they use the quote forms.
// Items with quantityMode "selection" are picked or not (qty is always 1).

export const CartContext = createContext();
export const useCart = () => useContext(CartContext);

export const MAX_QTY = 100000;
const clampQty = (value) => Math.min(MAX_QTY, Math.max(1, Math.floor(Number(value) || 1)));
const sameLine = (a, b) => a.product === b.product && (a.color || "") === (b.color || "") && (a.size || "") === (b.size || "");

function instituteSessionId() {
  try { return JSON.parse(localStorage.getItem("cpInstituteSession") || "null")?.institute?._id || null; } catch { return null; }
}
function readCart(key) {
  try { const value = JSON.parse(localStorage.getItem(key) || "[]"); return Array.isArray(value) ? value.filter((item) => item && item.product) : []; } catch { return []; }
}
export const CartProvider = ({ children }) => {
  const [cartItems, setCartItems] = useState([]);
  const [loadedStorageKey, setLoadedStorageKey] = useState(null);
  const [instituteId, setInstituteId] = useState(null); // null = not read yet, "" = none

  // The institute session lives in its own storage key; re-check it when
  // another tab signs in or out, and when this tab regains focus.
  useEffect(() => {
    const sync = () => setInstituteId(instituteSessionId() || "");
    sync();
    window.addEventListener("storage", sync);
    window.addEventListener("focus", sync);
    return () => { window.removeEventListener("storage", sync); window.removeEventListener("focus", sync); };
  }, []);

  // null until the session has been read; "" when no institute is signed in.
  const storageKey = instituteId === null ? null : instituteId ? `cartItems_inst_${instituteId}` : "";
  const cartReady = storageKey !== null && loadedStorageKey === storageKey;
  const isInstitute = Boolean(instituteId);

  // Load the signed-in institute's cart (or an empty one).
  useEffect(() => {
    if (storageKey === null) return;
    setCartItems(storageKey ? readCart(storageKey) : []);
    setLoadedStorageKey(storageKey);
  }, [storageKey]);

  // Save on every change once the right cart is loaded.
  useEffect(() => {
    if (!cartReady || !storageKey) return;
    localStorage.setItem(storageKey, JSON.stringify(cartItems));
  }, [cartItems, cartReady, storageKey]);

  // Keep other tabs of the same institute in step.
  useEffect(() => {
    if (!storageKey) return undefined;
    const onStorage = (event) => { if (event.key === storageKey) setCartItems(readCart(storageKey)); };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, [storageKey]);

  const addToCart = useCallback((product, qty = 1, selectedColor = "Default", selectedSize = "Default") => {
    if (!isInstitute) return; // only registered institutes have a cart
    const quantityMode = product.quantityMode || product.catalogue?.quantityMode || "quantity";
    const line = {
      product: product._id,
      name: product.name,
      slug: product.slug || "",
      image: product.image?.url || product.images?.[0]?.url || product.images?.[0] || product.image || "",
      description: product.description?.short || "",
      color: selectedColor,
      size: selectedSize,
      quantityMode,
      qty: quantityMode === "selection" ? 1 : clampQty(qty),
      // Catalogue pricing at the time of adding, for display only (the server prices the enquiry).
      pricing: product.pricing?.show ? { show: true, price: product.pricing.price, salePrice: product.pricing.salePrice || null } : null,
    };
    setCartItems((items) => {
      const existing = items.find((item) => sameLine(item, line));
      if (!existing) return [...items, line];
      if (quantityMode === "selection") return items; // already selected
      return items.map((item) => (item === existing ? { ...item, qty: clampQty(item.qty + line.qty) } : item));
    });
  }, [isInstitute]);

  const removeFromCart = useCallback((productId, color, size) => {
    setCartItems((items) => items.filter((item) => !sameLine(item, { product: productId, color, size })));
  }, []);

  const removeProducts = useCallback((productIds) => {
    const ids = new Set(productIds.map(String));
    setCartItems((items) => items.filter((item) => !ids.has(String(item.product))));
  }, []);

  const updateQuantity = useCallback((productId, color, size, qty) => {
    setCartItems((items) => items.map((item) => (sameLine(item, { product: productId, color, size }) && item.quantityMode !== "selection" ? { ...item, qty: clampQty(qty) } : item)));
  }, []);

  // Applies the latest catalogue settings (e.g. an item became "selection" only).
  const syncModes = useCallback((modes) => {
    setCartItems((items) => items.map((item) => {
      const mode = modes[String(item.product)];
      if (!mode || mode === (item.quantityMode || "quantity")) return item;
      return { ...item, quantityMode: mode, qty: mode === "selection" ? 1 : item.qty };
    }));
  }, []);

  const isInCart = useCallback((productId) => cartItems.some((item) => String(item.product) === String(productId)), [cartItems]);

  const clearCart = useCallback(() => {
    setCartItems([]);
    if (storageKey) localStorage.removeItem(storageKey);
  }, [storageKey]);

  // Header badge: number of distinct products and services selected.
  const cartCount = cartItems.length;

  return (
    <CartContext.Provider value={{ cartItems, cartReady, cartCount, isInstitute, addToCart, removeFromCart, removeProducts, updateQuantity, syncModes, isInCart, clearCart }}>
      {children}
    </CartContext.Provider>
  );
};
