// Browser helpers shared by the catalogue, cart and enquiry checkout.
export const apiPath = process.env.NEXT_PUBLIC_API_PATH || "/api";

// Cart enquiries are for registered institutes only, so only the Institute
// Network session is sent. A store or admin login in the same browser is
// never used here (admin stays separate).
export function authHeaders() {
  try {
    const institute = JSON.parse(localStorage.getItem("cpInstituteSession") || "null");
    if (institute?.token) return { Authorization: `Bearer ${institute.token}` };
  } catch { /* no stored session */ }
  return {};
}

// Where the enquiry journey lives for institutes, and how visitors get there.
export const dashboardHref = (view) => `/institute-dashboard?tab=catalogue${view && view !== "browse" ? `&view=${view}` : ""}`;
export const instituteSignInHref = (view) => `/institutes/login?next=${encodeURIComponent(dashboardHref(view))}`;
export const REGISTER_HREF = "/institutes/register?ref=catalogue";

export async function requestJson(path, { method = "GET", body, headers = {}, signal } = {}) {
  const response = await fetch(`${apiPath}${path}`, {
    method, signal,
    headers: { ...(body === undefined ? {} : { "Content-Type": "application/json" }), ...authHeaders(), ...headers },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  let data = null;
  try { data = await response.json(); } catch { data = null; }
  if (!response.ok) {
    const error = new Error(data?.message || "Something went wrong. Please try again.");
    error.status = response.status; error.body = data;
    throw error;
  }
  return data;
}

export const mediaUrl = (value) => {
  let image = value?.url || value;
  if (Array.isArray(image)) image = image[0]?.url || image[0];
  if (!image || typeof image !== "string") return "/logo.webp";
  if (/^https?:\/\//.test(image) || image.startsWith("/")) return image;
  return `/uploads/${image}`;
};

export const productHref = (item) => (item?.category?.slug && item?.subcategory?.slug && item?.slug
  ? `/${item.category.slug}/${item.subcategory.slug}/${item.slug}`
  : item?.slug ? `/product/${item.slug}` : null);

export const newIdempotencyKey = () => `enq_${(globalThis.crypto?.randomUUID?.() || `${Date.now()}${Math.random()}`).replace(/[^A-Za-z0-9]/g, "").slice(0, 40)}`;

export const INSTITUTE_TYPE_LABELS = {
  "coaching-institute": "Coaching institutes",
  school: "Schools",
  college: "Colleges",
  "training-centre": "Training centres",
  "tuition-centre": "Tuition centres",
  "skill-centre": "Skill centres",
  other: "Other institutes",
};

// Whole rupees without decimals; otherwise always two decimals (₹343.20, not ₹343.2).
export const formatInr = (value) => {
  const amount = Number(value || 0);
  const digits = Number.isInteger(amount) ? 0 : 2;
  return `₹${amount.toLocaleString("en-IN", { minimumFractionDigits: digits, maximumFractionDigits: digits })}`;
};

export const variantText = (item) => [item.color && item.color !== "Default" && `Colour: ${item.color}`, item.size && item.size !== "Default" && `Size: ${item.size}`].filter(Boolean).join(" · ");

// Registered-institute discount (display only; the server recalculates on submit).
// Base = the public price today: sale price if lower, otherwise the regular price.
export const publicPrice = (pricing) => {
  const price = Number(pricing?.price) || 0;
  const sale = Number(pricing?.salePrice) || 0;
  return sale > 0 && sale < price ? sale : price;
};
export const discounted = (amount, pct) => Math.round(Number(amount) * (100 - (Number(pct) || 0))) / 100;
