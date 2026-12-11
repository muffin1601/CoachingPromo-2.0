import { redirect } from 'next/navigation';
// Ordering is enquiry-based for now: the cart sends a quote request instead of
// taking payment. The original checkout (./ReactPage, react-source/pages/Checkout)
// is kept unchanged so it can be restored by reverting this file.
// redirect() is a temporary (307) redirect, so search engines keep no record of it.
export default function Page() { redirect('/cart'); }
