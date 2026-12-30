import Link from "next/link";

export default function CustomizeNotFound() {
  return <section className="ds-container ds-section ds-notfound" aria-labelledby="customize-not-found-title">
    <p className="ds-eyebrow">Product not found</p>
    <h1 id="customize-not-found-title" className="ds-title">We couldn’t find that product to customise</h1>
    <p className="ds-lead">The link may be old or mistyped. Browse our products, or start one of these designs.</p>
    <nav className="ds-audience" aria-label="Products you can customise">
      <Link href="/customize/roundneck">Round-neck T-shirt</Link>
      <Link href="/customize/polotshirt">Polo T-shirt</Link>
      <Link href="/bags/institute-backpacks">Institute backpacks</Link>
    </nav>
    <div className="ds-hero__actions">
      <Link className="ds-btn ds-btn--primary" href="/catalogue">Browse all products</Link>
      <Link className="ds-btn ds-btn--outline" href="/contact">Contact our team</Link>
    </div>
  </section>;
}
