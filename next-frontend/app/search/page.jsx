import ReactPage from './ReactPage';
import { routeMetadata } from '@/lib/route-metadata';
import { searchProducts } from '@/lib/api';
export async function generateMetadata({ params }) { return routeMetadata("search", await params); }
export default async function Page({ searchParams }) {
  const { q } = await searchParams;
  const query = String((Array.isArray(q) ? q[0] : q) || '').trim();
  return <ReactPage initialData={{ query, products: query ? await searchProducts(query) : null }} />;
}
