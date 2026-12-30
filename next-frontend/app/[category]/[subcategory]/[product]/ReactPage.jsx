"use client";
import SingleProductPage from '@/react-source/pages/SingleProductPage';

// Imported directly, like the homepage: behind a dynamic boundary the page was
// removed and drawn again while loading, with everything typed in its form.
export default function ReactPage({ initialData }) { return <SingleProductPage initialData={initialData} />; }
