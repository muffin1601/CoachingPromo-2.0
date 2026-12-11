import { notFound } from 'next/navigation';
import Directory from '@/components/network/Directory';
import { getDirectory, listInstitutes, TYPE_PLURALS } from '@/lib/network';

export const revalidate = 120;

async function load(type, page) {
  if (!TYPE_PLURALS[type]) notFound();
  const [directory, list] = await Promise.all([getDirectory(), listInstitutes({ type, page })]);
  if (!list?.total) notFound();
  return { directory, list };
}

export async function generateMetadata({ params, searchParams }) {
  const { type } = await params;
  const { page } = await searchParams;
  const { list } = await load(type, Number(page) || 1);
  const label = TYPE_PLURALS[type];
  const title = `${label} in India | CoachingPromo Institute Directory`;
  const description = `Browse ${list.total} ${label.toLowerCase()} across India on CoachingPromo. Compare locations, offers and contact institutes directly.`;
  const path = `/institutes/category/${type}`;
  return { title, description, alternates: { canonical: path }, robots: Number(page) > 1 ? { index: false, follow: true } : undefined, openGraph: { title, description, url: path, siteName: 'CoachingPromo', type: 'website' } };
}

export default async function Page({ params, searchParams }) {
  const { type } = await params;
  const { page } = await searchParams;
  const { directory, list } = await load(type, Number(page) || 1);
  const label = TYPE_PLURALS[type];
  const path = `/institutes/category/${type}`;
  return <Directory title={label} lead={`${label} from across India that are part of the CoachingPromo Education Partner network.`} path={path} crumbs={[['Home', '/'], ['Institutes', '/institutes'], [label, path]]} list={list} directory={directory} activeType={type} />;
}
