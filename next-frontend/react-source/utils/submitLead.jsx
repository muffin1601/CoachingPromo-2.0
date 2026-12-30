import axios from "axios";
import { newIdempotencyKey } from "./enquiryApi";

const apiPath = process.env.NEXT_PUBLIC_API_PATH || "/api";

// Labels for extra answers some forms collect (e.g. the chatbot), so they reach
// the sales team as readable notes rather than being dropped.
const EXTRA_FIELDS = [
  ["requirement", "Requirement"], ["productType", "Product"], ["quantity", "Quantity"],
  ["budgetRange", "Budget"], ["branding", "Branding"], ["targetDate", "Required by"],
];

// Every website lead goes through here.
// 1. It is saved to CoachingPromo's database (Admin → Enquiries). The backend
//    then emails the sales team and copies it to the central CRM (source
//    "CoachingPromo"), and keeps trying if either is down.
// 2. If the backend cannot save it, or does not send CRM copies itself, it is
//    sent to the CRM from here. The form only reports failure when neither
//    stored it.
// Every attempt at the same enquiry uses the same key, so trying again after a
// lost answer never creates a second lead, here or in the CRM.
// Pass `notify: false` when the caller sends its own email (e.g. with a PDF),
// and `key` to link that email to the lead.
const unfinished = new Map();
const TIMEOUT = 25000;

export async function submitLead(data, { notify = true, key: givenKey } = {}) {
  const content = JSON.stringify(data);
  const key = givenKey || unfinished.get(content) || newIdempotencyKey();
  if (!givenKey) unfinished.set(content, key);
  const pageUrl = typeof window !== "undefined" ? window.location.href : undefined;
  const phone = String(data.phone || data.mobile || "").trim();
  const email = String(data.email || "").trim();
  const extras = EXTRA_FIELDS.filter(([key]) => data[key]).map(([key, label]) => `${label}: ${data[key]}`);
  const message = [data.message, ...extras].filter(Boolean).join("\n");
  const name = String(data.name || "").trim() || String(data.companyname || "").trim() || `${data.source || "Website"} visitor`;

  const source = data.source || "Website";
  let saved = null;
  let saveError = null;
  try {
    const { data: result } = await axios.post(`${apiPath}/leads`, {
      name, email, mobile: phone,
      companyname: data.companyname || "",
      location: data.location || "",
      message,
      productInterest: data.productInterest || data.requirement || data.productType || data.source || "Website enquiry",
      source,
      items: data.items,
      quantity: data.quantity || undefined,
      pageUrl,
      notify,
    }, { headers: { "Idempotency-Key": key }, timeout: TIMEOUT });
    saved = result;
  } catch (error) {
    saveError = error;
  }
  // A validation error from our own backend is the visitor's to fix: show it and send nothing.
  const status = saveError?.response?.status;
  if (saveError && status && status < 500 && status !== 429) throw saveError;

  if (saved?.crm === "queued") {
    unfinished.delete(content);
    return;
  }

  const crmPayload = {
    name, email, phone, companyname: data.companyname || "", location: data.location || "", message, source,
    formName: source,
    productName: data.productInterest || data.productType || undefined,
    quantity: data.quantity || undefined,
    pageUrl,
    externalId: `web-${key}`, // the backend uses the same id
  };
  let crmOk = false;
  try {
    const res = await axios.post("/api/crm", crmPayload, { headers: { "Content-Type": "application/json" }, timeout: 40000 });
    crmOk = res.status >= 200 && res.status < 300;
  } catch (error) {
    console.error("CRM lead submission failed", error?.response?.status ?? error?.message);
  }
  // Only fail the form if the lead reached neither our database nor the CRM.
  if (saveError && !crmOk) throw saveError;
  unfinished.delete(content);
}

export const leadErrorMessage = (error) => error?.response?.data?.message || "We could not send your details. Please check your connection and try again, or call us on +91 87507 08222.";
