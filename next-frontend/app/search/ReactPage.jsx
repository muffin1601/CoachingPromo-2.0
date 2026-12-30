"use client";
import SearchResults from '@/react-source/pages/SearchResults';

// Imported directly, like the homepage: behind a dynamic boundary the page was
// removed and drawn again while loading, with everything typed in its form.
export default function ReactPage({ initialData }) { return <SearchResults initialData={initialData} />; }
