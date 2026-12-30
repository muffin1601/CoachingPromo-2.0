// Server-side bridge from every CoachingPromo lead form to the central CRM's
// /api/coachinpromo/capture-lead endpoint (recorded there with source "CoachingPromo").
// The API key is server-only: it is never read from a NEXT_PUBLIC_ variable.
const text = (v, max) => (v === undefined || v === null ? undefined : String(v).trim().slice(0, max) || undefined);

function toCrmLead(body) {
  return {
    name: text(body.name, 200),
    companyname: text(body.companyname, 200),
    email: text(body.email, 254),
    phone: text(body.phone, 30),
    location: text(body.location, 200),
    message: text(body.message, 5000),
    productName: text(body.productName, 300),
    category: text(body.category, 200),
    quantity: text(body.quantity, 50),
    pageUrl: text(body.pageUrl, 1000),
    formName: text(body.formName || body.source, 100),
    externalId: text(body.externalId, 100),
    submittedAt: new Date().toISOString(),
  };
}

// This public route uses our CRM key, so cap how often one visitor can call it.
// In memory is adequate for a single Next process, as in the backend's limiter.
const WINDOW_MS = 10 * 60 * 1000;
const MAX_REQUESTS = 20;
const visitors = new Map();
function isRateLimited(request) {
  const now = Date.now();
  if (visitors.size > 5000) for (const [id, entry] of visitors) if (entry.reset < now) visitors.delete(id);
  // nginx appends the address it saw, so only the last entry can be believed.
  // Without a proxy, Next fills this header with the connection's own address.
  const ip = request.headers.get('x-forwarded-for')?.split(',').pop().trim() || 'unknown';
  let entry = visitors.get(ip);
  if (!entry || entry.reset < now) { entry = { count: 0, reset: now + WINDOW_MS }; visitors.set(ip, entry); }
  entry.count += 1;
  return entry.count > MAX_REQUESTS;
}

export async function POST(request) {
  if (isRateLimited(request)) return Response.json({ message: 'Too many enquiries. Please try again in a few minutes.' }, { status: 429 });
  const url = process.env.CRM_API_URL;
  const key = process.env.CRM_API_KEY;
  if (!url || !key || !new URL(url).pathname.endsWith('/api/coachinpromo/capture-lead')) {
    console.error('crm: CRM_API_URL/CRM_API_KEY missing or not the CoachingPromo endpoint; lead NOT forwarded');
    return Response.json({ message: 'CRM integration is not configured.' }, { status: 503 });
  }
  if (Number(request.headers.get('content-length')) > 100_000) return Response.json({ message: 'Request too large.' }, { status: 413 });
  const raw = await request.text();
  if (raw.length > 100_000) return Response.json({ message: 'Request too large.' }, { status: 413 });
  let body;
  try { body = JSON.parse(raw); } catch { body = null; }
  if (!body || typeof body !== 'object' || Array.isArray(body)) return Response.json({ message: 'Invalid request.' }, { status: 400 });
  const lead = toCrmLead(body);
  if (!lead.phone && !lead.email) return Response.json({ message: 'A phone number or email is required.' }, { status: 400 });

  // One retry on a network error, 429 or 5xx.
  for (let attempt = 1; attempt <= 2; attempt++) {
    try {
      const response = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-api-key': key }, body: JSON.stringify(lead), signal: AbortSignal.timeout(15000) });
      const data = await response.json().catch(() => ({}));
      if (response.ok) return Response.json(data, { status: response.status });
      console.error('crm: CRM rejected lead', { attempt, status: response.status, error: data?.error, form: lead.formName });
      if (attempt === 2 || (response.status !== 429 && response.status < 500)) return Response.json(data, { status: response.status });
    } catch (error) {
      console.error('crm: request to CRM failed', { attempt, error: error?.name });
      if (attempt === 2) return Response.json({ message: 'Unable to send enquiry. Please try again.' }, { status: 502 });
    }
    await new Promise((resolve) => setTimeout(resolve, 750));
  }
}
