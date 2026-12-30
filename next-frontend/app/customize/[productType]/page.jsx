import { notFound } from 'next/navigation';
import ReactPage from './ReactPage';
import { routeMetadata } from '@/lib/route-metadata';
import { GARMENT_TYPES } from '@/react-source/pages/Customize/utils/designRules.mjs';

// An unknown product must not open some other product's designer.
const requireGarment = ({ productType }) => { if (!GARMENT_TYPES.includes(productType)) notFound(); };
export async function generateMetadata({ params }) {
  requireGarment(await params);
  return routeMetadata("customize/[productType]", await params);
}
export default async function Page({ params }) {
  requireGarment(await params);
  return <ReactPage />;
}
