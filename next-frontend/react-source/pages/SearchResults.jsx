import React, { useEffect, useState, lazy, Suspense } from "react";
import { useSearchParams } from "@/lib/react-router";
import axios from "axios";
import { Search, SearchX, ChevronRight } from "lucide-react";
import ProductGrid from "../components/Category/ProductGrid";
import CatalogueCTA from "../components/CatalogueCTA";
/* DO NOT lazy-load SEO for Google */
import SEO from "../components/Category/SEO";

const BlogSection = lazy(() => import("../components/BlogSection"));

const SUGGESTIONS = [
  ["Polo T-shirts", "/apparel-accessories/polo-t-shirts"],
  ["Hoodies", "/apparel-accessories/hoodies-jackets"],
  ["Backpacks", "/bags/institute-backpacks"],
  ["Diaries", "/promotional-items/diary-set"],
  ["Trophies", "/promotional-items/trophy"],
  ["Notebooks", "/stationery/notebook"],
];

// The server supplies the results, so they do not push the form down later.
const SearchPage = ({ initialData = null }) => {
  const [params] = useSearchParams();
  const query = (params.get("q") || "").trim();
  const supplied = initialData?.query === query ? initialData.products : null;
  const [found, setProducts] = useState([]);
  const [progress, setStatus] = useState(query ? "loading" : "idle");
  const products = supplied || found;
  const status = supplied ? "done" : progress;
  const [draft, setDraft] = useState(query);

  useEffect(() => {
    setDraft(query);
    if (!query) { setProducts([]); setStatus("idle"); return undefined; }
    if (supplied) return undefined;
    const controller = new AbortController();
    setStatus("loading");
    axios.get(`${process.env.NEXT_PUBLIC_API_PATH || "/api"}/products-search/search`, { params: { q: query }, signal: controller.signal })
      .then((res) => { setProducts(res.data?.results || []); setStatus("done"); })
      .catch((err) => { if (!axios.isCancel(err)) { console.error("Search error", err); setStatus("error"); } });
    return () => controller.abort();
  }, [query, supplied]);

  return (
    <>
      <SEO title={query ? `Search results for "${query}"` : "Search products"} description={query ? `Search results for ${query}` : "Search the CoachingPromo catalogue"} keywords={query} />

      <header className="ds-page-head">
        <div className="ds-container ds-page-head__inner ds-search-head">
          <div className="ds-page-head__copy">
            <nav className="ds-breadcrumb" aria-label="Breadcrumb"><ol><li><a href="/">Home</a><ChevronRight aria-hidden="true" /></li><li><span aria-current="page">Search</span></li></ol></nav>
            <h1 className="ds-page-head__title">{query ? <>Results for “{query}”</> : "Search the catalogue"}</h1>
            <form className="ds-search-form" action="/search" role="search">
              <label className="ds-sr-only" htmlFor="search-page-q">Search products</label>
              <Search aria-hidden="true" />
              <input id="search-page-q" className="ds-input" name="q" type="search" value={draft} onChange={(event) => setDraft(event.target.value)} placeholder="Try “hoodies”, “diary” or “trophy”" />
              <button type="submit" className="ds-btn ds-btn--dark">Search</button>
            </form>
          </div>
        </div>
      </header>

      {status === "loading" && <div className="ds-container" role="status"><p className="ds-loading">Searching the catalogue…</p></div>}

      {status === "done" && products.length > 0 && <ProductGrid products={products} />}

      {(status === "idle" || status === "error" || (status === "done" && products.length === 0)) && (
        <div className="ds-container ds-section" aria-live="polite">
          <div className="ds-empty">
            <SearchX aria-hidden="true" />
            <h2>{status === "error" ? "Search is unavailable right now" : status === "idle" ? "What are you looking for?" : `We couldn’t find “${query}”`}</h2>
            <p>{status === "error" ? "Please try again in a moment, or browse by category." : "Try a broader product name, or start from a popular product line:"}</p>
            <div className="ds-audience">{SUGGESTIONS.map(([label, href]) => <a key={href} href={href}>{label}</a>)}</div>
          </div>
        </div>
      )}

      <CatalogueCTA />
      <Suspense fallback={null}>
        <BlogSection />
      </Suspense>
    </>
  );
};

export default SearchPage;
