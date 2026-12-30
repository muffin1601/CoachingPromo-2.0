"use client";
import AboutUsPage from '@/react-source/pages/AboutUsPage';

// Imported directly, like the homepage: behind a dynamic boundary the page was
// removed and drawn again while loading, with everything typed in its form.
export default function ReactPage() { return <AboutUsPage />; }
