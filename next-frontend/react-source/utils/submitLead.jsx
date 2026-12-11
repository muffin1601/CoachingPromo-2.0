import axios from "axios";

const apiPath = process.env.NEXT_PUBLIC_API_PATH || "/api";

// Labels for extra answers some forms collect (e.g. the chatbot), so they reach
// the sales team as readable notes rather than being dropped.
const EXTRA_FIELDS = [
  ["requirement", "Requirement"], ["productType", "Product"], ["quantity", "Quantity"],
  ["budgetRange", "Budget"], ["branding", "Branding"], ["targetDate", "Required by"],
];

// Every website lead goes through here.
// 1. It is saved to CoachingPromo's database first (Admin → Enquiries), and the
//    sales team is emailed from there. If this fails, the error is thrown so
//    the form can tell the visitor; nothing is silently lost.
// 2. The external CRM is then notified. A CRM outage never blocks the visitor:
//    the lead is already saved.
// Pass `notify: false` when the caller sends its own email (e.g. with a PDF).
export async function submitLead(data, { notify = true } = {}) {
  const phone = String(data.phone || data.mobile || "").trim();
  const email = String(data.email || "").trim();
  const extras = EXTRA_FIELDS.filter(([key]) => data[key]).map(([key, label]) => `${label}: ${data[key]}`);
  const message = [data.message, ...extras].filter(Boolean).join("\n");
  const name = String(data.name || "").trim() || String(data.companyname || "").trim() || `${data.source || "Website"} visitor`;

  await axios.post(`${apiPath}/leads`, {
    name, email, mobile: phone,
    companyname: data.companyname || "",
    location: data.location || "",
    message,
    productInterest: data.productInterest || data.requirement || data.productType || data.source || "Website enquiry",
    source: data.source || "Website",
    items: data.items,
    notify,
  });

  // Same payload shape the CRM has always received.
  const crmPayload = { name, email, phone, companyname: data.companyname || "", location: data.location || "", message, source: data.source || "Website" };
  await Promise.allSettled([axios.post("/api/crm", crmPayload, { headers: { "Content-Type": "application/json" } })]);
}

export const leadErrorMessage = (error) => error?.response?.data?.message || "Something went wrong. Please try again, or call us on +91 87507 08222.";
