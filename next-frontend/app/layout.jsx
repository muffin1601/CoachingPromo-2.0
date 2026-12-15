import ReactShell from '@/components/ReactShell';
import Script from 'next/script';
import '@/react-source/styles/global.css';
import '@/react-source/styles/experience.css';
import '@/styles/storefront.css';
import '@/styles/square.css';
import '@/styles/design-system.css';
import '@/styles/admin.css';
import '@/styles/network.css';
import '@/styles/ui.css';
import '@/styles/enquiry.css';
import { Inter, Plus_Jakarta_Sans } from 'next/font/google';
import { siteUrl } from '@/lib/api';
// Self-hosted at build time: no runtime Google request and size-adjusted fallbacks (no CLS).
const body = Inter({ subsets: ['latin'], variable: '--ds-font-body', display: 'swap' });
const display = Plus_Jakarta_Sans({ subsets: ['latin'], weight: ['500', '600', '700', '800'], variable: '--ds-font-display', display: 'swap' });
export const dynamic = 'force-dynamic';
export const metadata = { metadataBase: new URL(siteUrl), title: 'CoachingPromo', icons: { icon: '/favicon-32.png' } };
export default function Layout({ children }) {
  return <html lang="en" className={`${body.variable} ${display.variable}`}><head>
    <link rel="ai-catalog" href="/.well-known/ai-catalog.json" type="application/json" />
    <Script async src="https://www.googletagmanager.com/gtag/js?id=G-S1QFD31EER" />
    <Script id="google-analytics">
      {`window.dataLayer = window.dataLayer || [];
function gtag(){dataLayer.push(arguments);}
gtag('js', new Date());
gtag('config', 'G-S1QFD31EER');`}
    </Script>
  </head><body><ReactShell>{children}</ReactShell></body></html>;
}
