"use client";
import dynamic from 'next/dynamic';
import AdminGate from '@/components/AdminGate';

// Publishing is admin-only: the backend requires an admin token for /blogs/post-blogs.
const Page = dynamic(() => import('@/react-source/pages/BlogForm'), {
  ssr: false, loading: () => <p role="status">Loading…</p>
});
export default function ReactPage() { return <AdminGate><Page /></AdminGate>; }
