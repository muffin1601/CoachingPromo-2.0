import Link from "next/link";

// Shared 404 page: keeps visitors in the catalogue instead of a dead end.
const popular = [
  ["Polo T-shirts", "/apparel-accessories/polo-t-shirts"],
  ["Hoodies & jackets", "/apparel-accessories/hoodies-jackets"],
  ["Institute backpacks", "/bags/institute-backpacks"],
  ["Diary sets", "/promotional-items/diary-set"],
  ["Trophies", "/promotional-items/trophy"],
  ["Notebooks", "/stationery/notebook"],
];

export default function NotFound() {
  return <section className="ds-container ds-section ds-notfound" aria-labelledby="not-found-title">
    <p className="ds-eyebrow">Error 404</p>
    <h1 id="not-found-title" className="ds-title">This page isn’t available</h1>
    <p className="ds-lead">The product or page may have moved. Search the catalogue or start from a popular product line.</p>
    <form className="ds-search-form" action="/search" role="search">
      <label className="ds-sr-only" htmlFor="not-found-q">Search products</label>
      <input id="not-found-q" className="ds-input" name="q" type="search" placeholder="Search products and categories" />
      <button type="submit" className="ds-btn ds-btn--dark">Search</button>
    </form>
    <nav className="ds-audience" aria-label="Popular product lines">{popular.map(([label, href]) => <Link key={href} href={href}>{label}</Link>)}</nav>
    <div className="ds-hero__actions">
      <Link className="ds-btn ds-btn--primary" href="/">Return home</Link>
      <Link className="ds-btn ds-btn--outline" href="/contact">Contact our team</Link>
    </div>
  </section>;
}
