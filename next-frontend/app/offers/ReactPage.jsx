"use client";
import OffersPage from '@/react-source/pages/OffersPage';

// Imported directly, like the homepage: behind a dynamic boundary the page was
// removed and drawn again while loading, with everything typed in its form.
export default function ReactPage({ initialProducts }) { return <OffersPage initialProducts={initialProducts} />; }
