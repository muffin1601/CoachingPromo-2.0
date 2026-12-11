import ReactPage from './ReactPage';
import { routeMetadata } from '@/lib/route-metadata';
import { jsonLd, organizationSchema, websiteSchema } from '@/lib/seo';
import { getHomeCatalogue } from '@/lib/api';
import { getHomepagePartners } from '@/lib/network';
export async function generateMetadata({ params }) { return routeMetadata("", await params); }
export default async function Page() {
  // A catalogue outage must not take the homepage down: render without product rails.
  // The partner section is optional too: an Institute Network outage renders the CTA only.
  const [catalogue, partners] = await Promise.all([
    getHomeCatalogue().catch(() => ({ featured: [], offers: [], productCount: 0 })),
    getHomepagePartners(),
  ]);
  return <>
  <link rel="preload" as="image" href="/assets/category/apparel.webp" fetchPriority="high" />
  <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLd(organizationSchema()) }} />
  <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLd(websiteSchema()) }} />
  <ReactPage catalogue={catalogue} partners={partners} />
</>; }
