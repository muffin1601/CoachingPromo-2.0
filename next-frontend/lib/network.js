// Server-side fetchers for the Institute Network public pages (SSR/SEO).
import { api } from './api';

async function get(path, { revalidate = 60 } = {}) {
  const response = await fetch(api(`/api/network/public${path}`), { next: { revalidate }, signal: AbortSignal.timeout(8000) });
  if ([400, 404].includes(response.status)) return null;
  if (!response.ok) throw new Error(`Network API returned ${response.status} for ${path}`);
  return response.json();
}

export const getInstitute = slug => get(`/institutes/${encodeURIComponent(slug)}`);
export const getDirectory = () => get('/directory', { revalidate: 120 });
export const listInstitutes = ({ city, type, q, page } = {}) => {
  const params = new URLSearchParams();
  if (city) params.set('city', city);
  if (type) params.set('type', type);
  if (q) params.set('q', q);
  if (page && page > 1) params.set('page', String(page));
  params.set('limit', '24');
  return get(`/institutes?${params}`);
};
export const getHomepagePartners = () => get('/homepage-partners', { revalidate: 60 }).catch(() => null);
export const getPublicPlans = () => get('/plans', { revalidate: 300 }).catch(() => []);
export const getNetworkSettings = () => get('/settings', { revalidate: 300 }).catch(() => ({ promoDays: 120, registrationOpen: true }));
// Homepage offer: refreshed every minute so a changed discount shows quickly.
// On failure, return null so the page never advertises figures it could not confirm.
export const getRegistrationOffer = () => get('/settings', { revalidate: 60 }).catch(() => null);

export const TYPE_OPTIONS = [
  ['coaching-institute', 'Coaching Institute'], ['school', 'School'], ['college', 'College / University'],
  ['training-centre', 'Training Centre'], ['tuition-centre', 'Tuition Centre'], ['skill-centre', 'Skill Development Centre'], ['other', 'Other Educational Institute'],
];
export const typeLabel = type => Object.fromEntries(TYPE_OPTIONS)[type] || 'Educational Institute';
export const TYPE_PLURALS = {
  'coaching-institute': 'Coaching Institutes', school: 'Schools', college: 'Colleges & Universities', 'training-centre': 'Training Centres',
  'tuition-centre': 'Tuition Centres', 'skill-centre': 'Skill Development Centres', other: 'Educational Institutes',
};
