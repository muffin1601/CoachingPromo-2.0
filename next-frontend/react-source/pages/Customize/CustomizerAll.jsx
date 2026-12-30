import React, { useEffect, useMemo, useState } from "react";
import { useLocation } from "@/lib/react-router";
import Designer from "./components/Designer";

const MAX_VIEWS = 4;
const isVideo = (url) => /\.(mp4|webm|mov|m4v|ogv)(?:[?#]|$)/i.test(url);

// Designs on a product's own photos. The product page passes them in the
// navigation state, which survives a refresh but not a link opened directly.
const CustomizeAll = () => {
  const { state } = useLocation();
  const { productImages, productName = "", quantity = 0 } = state || {};
  const sources = useMemo(
    () => (productImages || []).filter((url) => url && !isVideo(url)).slice(0, MAX_VIEWS),
    [productImages]
  );
  // The navigation state is read from storage just after the first render.
  const [checked, setChecked] = useState(false);
  useEffect(() => setChecked(true), []);

  if (sources.length) {
    const key = `cp-design:${productName}:${sources.join("|")}`;
    return <Designer key={key} title={productName} productName={productName || "Custom design"} sources={sources} storageKey={key} initialQuantity={quantity} />;
  }
  if (!checked) return <p role="status">Loading…</p>;

  return (
    <div className="customizer-page">
      <div className="customizer-header">
        <h2>Choose a product to customise</h2>
      </div>
      <p>Open a product and select “Customise with your logo”, or start with one of these:</p>
      <ul>
        <li><a href="/customize/roundneck">Design a round-neck T-shirt</a></li>
        <li><a href="/customize/polotshirt">Design a polo T-shirt</a></li>
        <li><a href="/bags/institute-backpacks">Browse institute backpacks</a></li>
      </ul>
    </div>
  );
};

export default CustomizeAll;
