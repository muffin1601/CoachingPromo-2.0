"use client";
import dynamic from 'next/dynamic';

const DashboardApp = dynamic(() => import('@/components/network/dashboard/DashboardApp'), { ssr: false, loading: () => <p role="status" className="nw-loading">Loading your dashboard…</p> });
export default function Page() { return <DashboardApp />; }
