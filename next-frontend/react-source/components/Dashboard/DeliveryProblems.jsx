import React, { useCallback, useEffect, useState } from "react";
import axios from "./adminHttp";
import { AlertTriangle, RefreshCw, Send, X } from "lucide-react";
import { apiPath } from "./adminApi";
import { notify, errorMessage } from "@/components/ui/admin";

// Enquiry messages that have not reached the CRM or the sales inbox
// (GET /api/deliveries). Shown only while there are any, or settings are missing.
const formatTime = (value) => (value ? new Date(value).toLocaleString("en-IN", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" }) : "—");
const KIND = { crm: "CRM copy", email: "Email" };
const describe = (item) => ({
  failed: "Failed. It will not be tried again automatically.",
  uncertain: "May already have arrived. Check the inbox before sending it again.",
  sending: "Sending now.",
}[item.status] || `Trying again automatically, next at ${formatTime(item.nextAttemptAt)}.`);

const DeliveryProblems = ({ onOpen }) => {
  const [data, setData] = useState(null);
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState("");

  const load = useCallback(() => axios.get(`${apiPath}/deliveries`)
    .then(({ data: result }) => { setData(result); setFailed(false); })
    .catch(() => setFailed(true)), []);
  useEffect(() => {
    load();
    const timer = setInterval(load, 60000);
    return () => clearInterval(timer);
  }, [load]);

  const act = async (item, action) => {
    const confirmed = action === "retry" && item.status === "uncertain";
    if (confirmed && !window.confirm("This email may already have arrived. Have you checked the inbox? Sending it again can deliver it twice.")) return;
    if (action === "dismiss" && !window.confirm("Close this message without sending it? Do this only if it has arrived or is no longer needed. The enquiry itself stays saved.")) return;
    setBusy(item._id);
    try {
      const { data: result } = await axios.post(`${apiPath}/deliveries/${item._id}/${action}`, { confirmed });
      if (action === "dismiss") notify.success("Message closed");
      else if (result.delivery.status === "sent") notify.success("Message sent");
      else notify.error(`Not sent: ${result.delivery.lastError || result.delivery.status}`);
    } catch (error) { notify.error(errorMessage(error)); }
    await load();
    setBusy("");
  };

  if (failed) return <div className="admin-alert" role="alert"><AlertTriangle size={18} aria-hidden="true" /> Delivery status could not be loaded. <button type="button" className="admin-link" onClick={load}>Try again</button></div>;
  const missing = data ? [!data.crmConfigured && "CRM", !data.emailConfigured && "email"].filter(Boolean).join(" and ") : "";
  const alert = missing && <div className="admin-alert" role="alert"><AlertTriangle size={18} aria-hidden="true" /> The {missing} settings are missing on the backend. Enquiries are saved and these messages wait until the settings are added.</div>;
  if (!data?.total) return alert || null;
  return (
    <>
    {alert}
    <section className="admin-card admin-panel" aria-labelledby="delivery-problems-title">
      <h2 id="delivery-problems-title" className="enq-warn"><AlertTriangle size={18} aria-hidden="true" /> {data.total} message{data.total === 1 ? " has" : "s have"} not been delivered</h2>
      <p className="admin-muted">The enquiries themselves are saved below. These copies have not reached the CRM or the inbox yet.</p>
      <div className="admin-table-wrap">
        <table className="admin-table">
          <thead><tr><th>Enquiry</th><th>Message</th><th>Status</th><th><span className="ds-sr-only">Actions</span></th></tr></thead>
          <tbody>{data.items.map((item) => <tr key={item._id}>
            <td>{item.lead ? <button type="button" className="admin-link" onClick={() => onOpen(item.lead._id)}>{item.lead.companyname || item.lead.name}</button> : item.reference || "—"}<span className="admin-sub">{formatTime(item.createdAt)}</span></td>
            <td>{KIND[item.kind]}{item.label && <span className="admin-sub">{item.label}</span>}</td>
            <td>{describe(item)}<span className="admin-sub">{item.attempts} attempt{item.attempts === 1 ? "" : "s"}{item.lastError ? ` · ${item.lastError}` : ""}</span></td>
            <td><div className="admin-row-actions">
              <button type="button" className="admin-btn admin-btn--ghost" disabled={busy === item._id || item.status === "sending"} onClick={() => act(item, "retry")}>{busy === item._id ? <RefreshCw size={15} aria-hidden="true" /> : <Send size={15} aria-hidden="true" />} Send now</button>
              <button type="button" className="admin-icon-btn" disabled={busy === item._id || item.status === "sending"} onClick={() => act(item, "dismiss")} aria-label="Close without sending"><X size={16} /></button>
            </div></td>
          </tr>)}</tbody>
        </table>
      </div>
    </section>
    </>
  );
};

export default DeliveryProblems;
