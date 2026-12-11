import Link from 'next/link';
import { BadgeCheck, MapPin, Search, Sparkles, Building2 } from 'lucide-react';
import { jsonLd, breadcrumbSchema } from '@/lib/seo';
import { siteUrl } from '@/lib/api';
import { TYPE_PLURALS } from '@/lib/network';

export function InstituteCard({ item }) {
  return <Link href={`/institute/${item.slug}?ref=directory`} className="nw-card nw-dir-card">
    <span className="nw-logo">{item.logo ? <img src={item.logo} alt="" width="64" height="64" loading="lazy" /> : <span aria-hidden="true">{item.name.slice(0, 1)}</span>}</span>
    <span className="nw-dir-card__body">
      <strong>{item.name}</strong>
      <small><MapPin aria-hidden="true" /> {item.city}, {item.state} · {item.typeLabel}</small>
      {item.description && <span className="nw-dir-card__text">{item.description}</span>}
      <span className="nw-dir-card__badges">
        {item.featured && <span className="nw-badge nw-badge--featured">Featured</span>}
        {item.foundingPartner && <span className="nw-badge nw-badge--founding"><Sparkles aria-hidden="true" /> Founding Partner</span>}
        {item.partnerBadge && <span className="nw-badge nw-badge--partner"><BadgeCheck aria-hidden="true" /> Partner</span>}
      </span>
    </span>
  </Link>;
}

function pageHref(basePath, query, page) {
  const params = new URLSearchParams();
  if (query) params.set('q', query);
  if (page > 1) params.set('page', String(page));
  const text = params.toString();
  return text ? `${basePath}?${text}` : basePath;
}

export default function Directory({ title, lead, path, crumbs, list, directory, query, activeCity, activeType }) {
  const items = list?.items || [];
  const itemList = {
    '@context': 'https://schema.org', '@type': 'ItemList', name: title, url: `${siteUrl}${path}`,
    itemListElement: items.map((item, index) => ({ '@type': 'ListItem', position: index + 1, url: `${siteUrl}/institute/${item.slug}`, name: item.name })),
  };
  return <div className="nw-page">
    <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLd(breadcrumbSchema(crumbs)) }} />
    {items.length > 0 && <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLd(itemList) }} />}
    <section className="ds-page-head">
      <div className="ds-container nw-dir-head">
        <nav className="nw-crumbs" aria-label="Breadcrumb">{crumbs.map(([label, href], index) => <span key={href}>{index > 0 && <span aria-hidden="true">/ </span>}{index < crumbs.length - 1 ? <Link href={href}>{label}</Link> : <span aria-current="page">{label}</span>}</span>)}</nav>
        <h1 className="ds-page-head__title">{title}</h1>
        <p className="ds-page-head__lead">{lead}</p>
        <form className="nw-dir-search" action="/institutes" role="search">
          <label className="ds-sr-only" htmlFor="dir-q">Search institutes</label>
          <Search aria-hidden="true" />
          <input id="dir-q" name="q" type="search" defaultValue={query || ''} placeholder="Search by institute, city or exam (JEE, NEET…)" maxLength={80} />
          <button type="submit" className="ds-btn ds-btn--dark ds-btn--sm">Search</button>
        </form>
      </div>
    </section>

    <div className="ds-container nw-dir">
      <aside className="nw-dir__filters" aria-label="Browse">
        {directory?.types?.length > 0 && <div><h2>By category</h2><ul>{directory.types.map(type => <li key={type.type}><Link href={`/institutes/category/${type.type}`} aria-current={activeType === type.type ? 'page' : undefined}>{TYPE_PLURALS[type.type] || type.label}<span>{type.count}</span></Link></li>)}</ul></div>}
        {directory?.cities?.length > 0 && <div><h2>By city</h2><ul>{directory.cities.slice(0, 40).map(city => <li key={city.citySlug}><Link href={`/institutes/city/${city.citySlug}`} aria-current={activeCity === city.citySlug ? 'page' : undefined}>{city.city}<span>{city.count}</span></Link></li>)}</ul></div>}
        <div className="nw-dir__cta"><Building2 aria-hidden="true" /><p><strong>Run an institute?</strong> Get your free page, QR code and enquiries.</p><Link href="/institutes/register?ref=directory" className="ds-btn ds-btn--primary ds-btn--sm ds-btn--block">Register free</Link></div>
      </aside>
      <section aria-label="Institutes">
        <p className="nw-muted nw-dir__count">{list?.total ? `${list.total} institute${list.total === 1 ? '' : 's'}` : 'No institutes found yet'}</p>
        {items.length > 0 ? <div className="nw-dir__grid">{items.map(item => <InstituteCard key={item.slug} item={item} />)}</div>
          : <div className="nw-card nw-empty"><p>No listed institutes match this search yet.</p><Link href="/institutes/register" className="ds-btn ds-btn--primary">Be the first to register</Link></div>}
        {list?.pages > 1 && <nav className="nw-pager" aria-label="Pages">
          {list.page > 1 && <Link rel="prev" href={pageHref(path, query, list.page - 1)} className="ds-btn ds-btn--outline ds-btn--sm">Previous</Link>}
          <span>Page {list.page} of {list.pages}</span>
          {list.page < list.pages && <Link rel="next" href={pageHref(path, query, list.page + 1)} className="ds-btn ds-btn--outline ds-btn--sm">Next</Link>}
        </nav>}
      </section>
    </div>
  </div>;
}
