"use client";
import CategoryPage from '@/react-source/pages/CategoryPage';

// Imported directly, like the homepage: behind a dynamic boundary the page was
// removed and drawn again while loading, with everything typed in its form.
export default function ReactPage({ initialData }) { return <CategoryPage initialData={initialData} />; }
