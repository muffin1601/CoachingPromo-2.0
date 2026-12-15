import React, { useCallback, useEffect, useState } from "react";
import { AlertCircle, BadgePercent, ClipboardList, RefreshCw } from "lucide-react";
import { formatInr, mediaUrl, requestJson, variantText } from "../../utils/enquiryApi";

// An institute's own enquiries to CoachingPromo, with their current status.
// Read-only: notes, assignment and history stay in the admin panel.
const STATUS_HELP = {
  New: "Received. Our team will contact you shortly.",
  Contacted: "Our team has been in touch with you.",
  "Discussion in Progress": "We're discussing your requirements.",
  "Quotation Shared": "We've shared a quotation. Please check your email or WhatsApp.",
  Converted: "Confirmed. Thank you for choosing CoachingPromo.",
  "Not Interested": "Closed at your request.",
  Closed: "This request is closed.",
};
const statusClass = (status) => `enq-badge enq-badge--${String(status || "New").toLowerCase().replace(/\s+/g, "-")}`;
const formatDate = (value) => (value ? new Date(value).toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" }) : "—");

export default function MyRequests({ onBrowse }) {
  const [items, setItems] = useState(null);
  const [error, setError] = useState("");

  const load = useCallback(() => {
    setError("");
    requestJson("/enquiries/mine").then((data) => setItems(data.items || [])).catch((err) => { setError(err.message); setItems((current) => current || []); });
  }, []);
  useEffect(load, [load]);

  if (items === null) return <p role="status" className="enq-muted">Loading your requests…</p>;
  return <div className="enq-requests">
    {error && <div className="enq-alert" role="alert"><AlertCircle aria-hidden="true" /><div>{error} <button type="button" className="enq-link" onClick={load}>Try again</button></div></div>}
    {!items.length && !error ? <section className="commerce-empty-state">
      <ClipboardList size={32} aria-hidden="true" />
      <h2>No requests yet</h2>
      <p>When you send an enquiry from your cart, it appears here with its reference number and status.</p>
      {onBrowse && <button type="button" className="commerce-primary-button" onClick={onBrowse}>Browse the catalogue</button>}
    </section> : <>
      <div className="enq-requests__bar"><span className="enq-muted">{items.length} request{items.length === 1 ? "" : "s"}</span><button type="button" className="ds-btn ds-btn--ghost ds-btn--sm" onClick={load}><RefreshCw aria-hidden="true" /> Refresh</button></div>
      <ul className="enq-requests__list">
        {items.map((request) => <li key={request._id} className="enq-panel enq-request">
          <div className="enq-request__head">
            <div><strong className="enq-request__ref">{request.referenceNo}</strong><span className="enq-muted">Sent {formatDate(request.createdAt)}</span></div>
            <span className={statusClass(request.status)}>{request.status}</span>
          </div>
          <p className="enq-request__help">{STATUS_HELP[request.status] || ""}</p>
          {request.discountPct > 0 && <p className="enq-offer enq-offer--block"><BadgePercent aria-hidden="true" /> {request.discountPct}% institute discount applies to this request</p>}
          <ul className="enq-mini-list">
            {request.items.map((item, index) => <li key={index}>
              <img src={mediaUrl(item.image)} alt="" width="52" height="52" loading="lazy" />
              <div><strong>{item.name}</strong>{variantText(item) && <small>{variantText(item)}</small>}</div>
              <span>{item.quantityMode === "selection" ? "Selected" : `× ${Number(item.qty).toLocaleString("en-IN")}`}{item.unitPrice !== undefined && <small>{formatInr(item.unitPrice)} each{item.basePrice > item.unitPrice ? ` (was ${formatInr(item.basePrice)})` : ""}</small>}</span>
            </li>)}
          </ul>
          {request.message && <details className="enq-detail__more"><summary>Your message</summary><p className="enq-detail__long">{request.message}</p></details>}
        </li>)}
      </ul>
      <p className="enq-muted enq-small">Questions about a request? Call <a href="tel:+918750708222">+91 87507 08222</a> or <a href="https://wa.me/918750708222" target="_blank" rel="noopener noreferrer">WhatsApp us</a> with your reference number.</p>
    </>}
  </div>;
}
