"use client";
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { usePathname } from 'next/navigation';
import { adminApi } from './shared';
import { OverviewModule, InstitutesModule, HomepageModule } from './InstituteModules';
import { ProductSelectionModule, DemandModule, NotificationsModule, TrafficModule, SettingsModule, AuditModule } from './ReportModules';
import { WalletsModule, TransactionsModule, PaymentsModule, AdServicesModule, CampaignsModule, PlansModule, RevenueModule } from './MoneyModules';

// Super Admin: Institute Network modules, one route per module (/admin/network/<module>).
export const MODULES = [
  ['', 'Overview', OverviewModule], ['institutes', 'Institutes', InstitutesModule], ['approvals', 'Approvals', props => <InstitutesModule {...props} preset={{ status: 'pending' }} />],
  ['homepage', 'Homepage promotion', HomepageModule], ['traffic', 'Traffic', TrafficModule], ['products', 'Product selection', ProductSelectionModule], ['demand', 'Future demand', DemandModule],
  ['campaigns', 'Campaigns', CampaignsModule], ['ad-services', 'Ad services', AdServicesModule], ['plans', 'Plans', PlansModule],
  ['wallets', 'Wallets', WalletsModule], ['transactions', 'Ledger', TransactionsModule], ['payments', 'Payments', PaymentsModule], ['revenue', 'Revenue', RevenueModule],
  ['notifications', 'Notifications', NotificationsModule], ['settings', 'Settings', SettingsModule], ['audit', 'Audit log', AuditModule],
];

export default function NetworkAdmin() {
  const pathname = usePathname();
  const key = pathname.replace(/^\/admin\/network\/?/, '').split('/')[0];
  const [me, setMe] = useState(null);
  useEffect(() => { adminApi('/me').then(setMe).catch(() => {}); }, []);
  const found = MODULES.find(([slug]) => slug === key) || MODULES[0];
  const Module = found[2];
  return <div className="nwa">
    <nav className="nwa-nav" aria-label="Institute Network modules">{MODULES.map(([slug, label]) => <Link key={slug || 'overview'} href={`/admin/network${slug ? `/${slug}` : ''}`} className={slug === found[0] ? 'is-active' : ''} aria-current={slug === found[0] ? 'page' : undefined}>{label}</Link>)}</nav>
    <Module key={found[0]} me={me} />
  </div>;
}
