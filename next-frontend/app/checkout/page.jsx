import ReactPage from './ReactPage';
import { routeMetadata } from '@/lib/route-metadata';
// Enquiry-based checkout: the cart is sent as one enquiry. No online payment.
export async function generateMetadata({ params }) { return routeMetadata("checkout", await params); }
export default function Page() { return <ReactPage />; }
