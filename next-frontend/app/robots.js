import { siteUrl } from '@/lib/api';
export default function robots() {
  return { rules: { userAgent: '*', allow: '/', disallow: ['/admin', '/api', '/institute-dashboard', '/institutes/login'] }, sitemap: `${siteUrl}/sitemap.xml` };
}
