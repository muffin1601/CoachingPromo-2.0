import { notFound } from 'next/navigation';
import Directory from '@/components/network/Directory';
import { getDirectory, listInstitutes } from '@/lib/network';

export const revalidate = 120;

async function load(citySlug, page) {
  const [directory, list] = await Promise.all([getDirectory(), listInstitutes({ city: citySlug, page })]);
  const city = directory?.cities?.find(item => item.citySlug === citySlug);
  // Only cities with at least one listed institute get a page (no thin pages).
  if (!city || !list?.total) notFound();
  return { directory, list, city };
}

export async function generateMetadata({ params, searchParams }) {
  const { city: citySlug } = await params;
  const { page } = await searchParams;
  const { city, list } = await load(citySlug, Number(page) || 1);
  const title = `Coaching Institutes & Educational Institutes in ${city.city} | CoachingPromo`;
  const description = `Browse ${list.total} coaching institute${list.total === 1 ? '' : 's'}, schools and training centres in ${city.city}, ${city.state}. View courses, offers and contact details.`;
  const path = `/institutes/city/${citySlug}`;
  return { title, description, alternates: { canonical: path }, robots: Number(page) > 1 ? { index: false, follow: true } : undefined, openGraph: { title, description, url: path, siteName: 'CoachingPromo', type: 'website' } };
}

export default async function Page({ params, searchParams }) {
  const { city: citySlug } = await params;
  const { page } = await searchParams;
  const { directory, list, city } = await load(citySlug, Number(page) || 1);
  const path = `/institutes/city/${citySlug}`;
  return <Directory title={`Institutes in ${city.city}`} lead={`Coaching institutes, schools, colleges and training centres in ${city.city}, ${city.state} that are part of the CoachingPromo Education Partner network.`} path={path} crumbs={[['Home', '/'], ['Institutes', '/institutes'], [city.city, path]]} list={list} directory={directory} activeCity={citySlug} />;
}
