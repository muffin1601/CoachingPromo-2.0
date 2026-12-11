import Directory from '@/components/network/Directory';
import { getDirectory, listInstitutes } from '@/lib/network';

export const revalidate = 60;
const title = 'Coaching Institutes, Schools & Training Centres in India';
const lead = 'Find coaching institutes, schools, colleges and training centres listed on CoachingPromo. Browse by city or category and contact institutes directly.';

export async function generateMetadata({ searchParams }) {
  const { q, page } = await searchParams;
  // Search and paginated variants are useful to visitors but are not separate landing pages.
  const variant = Boolean(q) || Number(page) > 1;
  return {
    title: `${title} | CoachingPromo`, description: lead,
    alternates: { canonical: '/institutes' },
    robots: variant ? { index: false, follow: true } : { index: true, follow: true },
    openGraph: { title, description: lead, url: '/institutes', siteName: 'CoachingPromo', type: 'website' },
  };
}

export default async function Page({ searchParams }) {
  const { q, page } = await searchParams;
  const query = typeof q === 'string' ? q.slice(0, 80) : '';
  const [directory, list] = await Promise.all([
    getDirectory().catch(() => null),
    listInstitutes({ q: query, page: Number(page) || 1 }).catch(() => null),
  ]);
  return <Directory title={query ? `Institutes matching “${query}”` : title} lead={lead} path="/institutes" crumbs={[['Home', '/'], ['Institutes', '/institutes']]} list={list} directory={directory} query={query} />;
}
