import ReactPage from './ReactPage';
import { routeMetadata } from '@/lib/route-metadata';
import { decodeSegment, getSubcategory, productHref, resolveProduct } from '@/lib/api';
import { breadcrumbSchema, jsonLd, productSchema } from '@/lib/seo';
import { notFound, permanentRedirect } from 'next/navigation';
// Status decisions (404 / 308) are made first in generateMetadata via
// routeMetadata; the checks below are kept as a defensive fallback.
export async function generateMetadata({ params }) { return routeMetadata("[category]/[subcategory]/[product]", await params); }
export default async function Page({ params }) {
  const { category, subcategory, product: slug } = await params;
  const [initialData, relatedData] = await Promise.all([
    resolveProduct(slug),
    getSubcategory(category, subcategory).catch(() => null),
  ]);
  const product = initialData?.product;
  if (!product || product.isActive === false || !product.category?.slug || !product.subcategory?.slug) notFound();
  const canonicalPath = productHref(product);
  if (decodeSegment(category) !== product.category.slug || decodeSegment(subcategory) !== product.subcategory.slug
    || decodeSegment(slug) !== product.slug) permanentRedirect(canonicalPath);
  const breadcrumbs = breadcrumbSchema([['Home', '/'], [product.category.name, `/categories/${category}`], [product.subcategory.name, `/${category}/${subcategory}`], [product.name, canonicalPath]]);
  return <>
    <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLd(breadcrumbs) }} />
    <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLd(productSchema(product, canonicalPath)) }} />
    <ReactPage initialData={{
      product,
      category: product.category,
      subcategory: product.subcategory,
      relatedProducts: (relatedData?.products || []).filter(item => item.slug !== product.slug).slice(0, 4),
    }} />
  </>;
}
