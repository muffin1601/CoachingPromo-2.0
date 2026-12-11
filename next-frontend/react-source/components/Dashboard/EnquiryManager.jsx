import React, { useEffect, useMemo, useState } from "react";
import axios from "./adminHttp";
import { Search, Phone, Mail, MessageCircle, RefreshCw, Inbox, AlertCircle } from "lucide-react";
import { apiPath, authConfig, formatDate } from "./adminApi";
import { notify, errorMessage } from "@/components/ui/admin";

const STATUSES = ["All", "New", "Contacted", "Closed"];

// Leads captured by the website's enquiry forms (GET /api/leads). Admins set the
// follow-up status per lead (PATCH /api/leads/:id/status).
const EnquiryManager = () => {
  const [leads, setLeads] = useState([]);
  const [state, setState] = useState("loading");
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState("All");

  const load = () => {
    setState("loading");
    axios.get(`${apiPath}/leads`, authConfig())
      .then((res) => { setLeads(Array.isArray(res.data) ? res.data : []); setState("ready"); })
      .catch(() => setState("error"));
  };
  useEffect(load, []);

  const [saving, setSaving] = useState(null);
  const updateStatus = async (lead, next) => {
    const previous = lead.status || "New";
    if (next === previous) return;
    setSaving(lead._id);
    setLeads((list) => list.map((item) => item._id === lead._id ? { ...item, status: next } : item));
    try {
      await axios.patch(`${apiPath}/leads/${lead._id}/status`, { status: next }, authConfig());
      notify.success(`${lead.name || "Enquiry"} marked as ${next.toLowerCase()}`);
    } catch (err) {
      setLeads((list) => list.map((item) => item._id === lead._id ? { ...item, status: previous } : item));
      notify.error(`Status not saved: ${errorMessage(err)}`);
    } finally {
      setSaving(null);
    }
  };

  const visible = useMemo(() => {
    const term = query.trim().toLowerCase();
    return leads.filter((lead) => (status === "All" || (lead.status || "New") === status)
      && (!term || [lead.name, lead.email, lead.mobile, lead.productInterest, lead.companyname, lead.location, ...(lead.items || []).map((item) => item.name)].some((value) => String(value || "").toLowerCase().includes(term))));
  }, [leads, query, status]);

  const counts = useMemo(() => Object.fromEntries(STATUSES.map((value) => [value, value === "All" ? leads.length : leads.filter((lead) => (lead.status || "New") === value).length])), [leads]);

  return (
    <section className="admin-card admin-panel">
      <div className="admin-toolbar">
        <div className="admin-tabs" role="tablist" aria-label="Filter by status">
          {STATUSES.map((value) => <button key={value} type="button" role="tab" aria-selected={status === value} className={`admin-tab${status === value ? " is-active" : ""}`} onClick={() => setStatus(value)}>{value}<span>{counts[value]}</span></button>)}
        </div>
        <div className="admin-toolbar__right">
          <label className="admin-search">
            <Search size={16} aria-hidden="true" />
            <span className="ds-sr-only">Search enquiries</span>
            <input type="search" placeholder="Search name, phone, email or product" value={query} onChange={(event) => setQuery(event.target.value)} />
          </label>
          <button type="button" className="admin-btn admin-btn--ghost" onClick={load} aria-label="Refresh enquiries"><RefreshCw size={16} aria-hidden="true" /></button>
        </div>
      </div>

      {state === "loading" && <p className="admin-muted admin-state">Loading enquiries…</p>}
      {state === "error" && <div className="admin-alert" role="alert"><AlertCircle size={18} aria-hidden="true" /> Enquiries could not be loaded. <button type="button" className="admin-link" onClick={load}>Try again</button></div>}
      {state === "ready" && visible.length === 0 && <div className="admin-empty"><Inbox size={32} aria-hidden="true" /><p>{leads.length ? "No enquiries match these filters." : "No enquiries yet."}</p></div>}
      {state === "ready" && visible.length > 0 && (
        <div className="admin-table-wrap">
          <table className="admin-table">
            <thead><tr><th>Contact</th><th>Product interest</th><th>Received</th><th>Status</th><th><span className="ds-sr-only">Actions</span></th></tr></thead>
            <tbody>
              {visible.map((lead) => (
                <tr key={lead._id}>
                  <td><strong>{lead.name}</strong><span className="admin-sub">{lead.email}</span><span className="admin-sub">{lead.mobile}</span></td>
                  <td>
                    {lead.productInterest || "—"}
                    {(lead.companyname || lead.location) && <span className="admin-sub">{[lead.companyname, lead.location].filter(Boolean).join(" · ")}</span>}
                    {lead.items?.length > 0 && <ul className="admin-sub enquiry-items">{lead.items.map((item, index) => <li key={index}>{item.qty} × {item.name}{[item.color, item.size].filter((value) => value && value !== "Default").length ? ` (${[item.color, item.size].filter((value) => value && value !== "Default").join(", ")})` : ""}</li>)}</ul>}
                    {lead.message && !lead.items?.length && <span className="admin-sub">{lead.message}</span>}
                  </td>
                  <td>{formatDate(lead.createdAt)}</td>
                  <td>
                    <label className={`admin-status-select admin-status-select--${(lead.status || "New").toLowerCase()}`}>
                      <span className="ds-sr-only">Status for {lead.name}</span>
                      <select value={lead.status || "New"} disabled={saving === lead._id} onChange={(event) => updateStatus(lead, event.target.value)}>
                        {STATUSES.filter((value) => value !== "All").map((value) => <option key={value} value={value}>{value}</option>)}
                      </select>
                    </label>
                  </td>
                  <td>
                    <div className="admin-row-actions">
                      {lead.mobile && <a className="admin-icon-btn" href={`tel:${lead.mobile}`} aria-label={`Call ${lead.name}`}><Phone size={16} /></a>}
                      {lead.mobile && <a className="admin-icon-btn" href={`https://wa.me/${String(lead.mobile).replace(/\D/g, "").replace(/^(\d{10})$/, "91$1")}`} target="_blank" rel="noopener noreferrer" aria-label={`WhatsApp ${lead.name}`}><MessageCircle size={16} /></a>}
                      {lead.email && <a className="admin-icon-btn" href={`mailto:${lead.email}`} aria-label={`Email ${lead.name}`}><Mail size={16} /></a>}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
};

export default EnquiryManager;
