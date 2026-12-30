"use client";
import ContactPage from '@/react-source/pages/ContactPage';

// Imported directly, like the homepage: behind a dynamic boundary the page was
// removed and drawn again while loading, with everything typed in its form.
export default function ReactPage() { return <ContactPage />; }
