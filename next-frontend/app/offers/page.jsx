import ReactPage from './ReactPage';
import { routeMetadata } from '@/lib/route-metadata';
import { getOffers } from '@/lib/api';
export async function generateMetadata({ params }) { return routeMetadata("offers", await params); }
export default async function Page() { return <ReactPage initialProducts={await getOffers()} />; }
