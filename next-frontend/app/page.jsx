import ReactPage from './ReactPage';
import { routeMetadata } from '@/lib/route-metadata';
import { jsonLd, organizationSchema, websiteSchema } from '@/lib/seo';
import { getHomeCatalogue, getHeroSlides } from '@/lib/api';
import { getHomepagePartners, getRegistrationOffer } from '@/lib/network';
export async function generateMetadata({ params }) { return routeMetadata("", await params); }
export default async function Page() {
  // A catalogue outage must not take the homepage down: render without product rails.
  // The partner section is optional too: an Institute Network outage renders the CTA only.
  // The registration offer is optional as well: without it the announcement is hidden.
  // Hero slides (Admin → Hero banners) are optional too: none means the built-in hero.
  const [catalogue, partners, offer, slides] = await Promise.all([
    getHomeCatalogue().catch(() => ({ featured: [], offers: [], productCount: 0 })),
    getHomepagePartners(),
    getRegistrationOffer(),
    getHeroSlides(),
  ]);
  const heroImage = slides[0]?.type === 'video' ? null : slides[0]?.src || '/assets/category/apparel.webp';
  return <>
  {heroImage && <link rel="preload" as="image" href={heroImage} fetchPriority="high" />}
  <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLd(organizationSchema()) }} />
  <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLd(websiteSchema()) }} />
  <ReactPage catalogue={catalogue} partners={partners} offer={offer} slides={slides} />
</>; }
