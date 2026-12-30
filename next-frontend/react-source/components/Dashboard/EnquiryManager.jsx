import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import axios from "./adminHttp";
import { Search, Phone, Mail, MessageCircle, RefreshCw, Inbox, AlertCircle, X, ExternalLink, Send, AlertTriangle, CheckCircle2, Clock, UserRound, Eye } from "lucide-react";
import { apiPath, formatDate } from "./adminApi";
import DeliveryProblems from "./DeliveryProblems";
import { notify, errorMessage, Pagination } from "@/components/ui/admin";

// Enquiries (GET /api/enquiries): cart enquiries plus every other website
// lead. Admins filter and search, then open an enquiry to update its status,
// assign it, add internal notes, contact the institute and retry emails.
const STATUSES = ["New", "Contacted", "Discussion in Progress", "Quotation Shared", "Converted", "Not Interested", "Closed"];
const statusClass = (status) => `enq-status enq-status--${String(status || "New").toLowerCase().replace(/\s+/g, "-")}`;
const formatDateTime = (value) => (value ? new Date(value).toLocaleString("en-IN", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" }) : "—");
const displayId = (lead) => lead.referenceNo || `LEAD-${String(lead._id).slice(-6).toUpperCase()}`;
const waNumber = (mobile) => String(mobile || "").replace(/\D/g, "").replace(/^(\d{10})$/, "91$1");
const variant = (item) => [item.color, item.size].filter((value) => value && value !== "Default").join(", ");
const itemLabel = (item) => `${item.quantityMode === "selection" ? "" : `${item.qty} × `}${item.name}${variant(item) ? ` (${variant(item)})` : ""}`;
const rupees = (value) => {
  const amount = Number(value || 0);
  const digits = Number.isInteger(amount) ? 0 : 2;
  return `₹${amount.toLocaleString("en-IN", { minimumFractionDigits: digits, maximumFractionDigits: digits })}`;
};
const discountText = (discount) => {
  if (!discount) return null;
  if (discount.pct > 0) return `${discount.pct}% (approved institute). Quote at the discounted prices.`;
  if (discount.offerPct > 0) return `None: institute was ${discount.instituteStatus || "not approved"} when it sent this (offer is ${discount.offerPct}%).`;
  return "None";
};
const productLink = (product) => (product?.slug ? (product.category?.slug && product.subcategory?.slug ? `/${product.category.slug}/${product.subcategory.slug}/${product.slug}` : `/product/${product.slug}`) : null);

const HISTORY_TEXT = {
  submitted: () => "Enquiry submitted",
  status: (entry) => `Status: ${entry.from || "New"} → ${entry.to}`,
  assigned: (entry) => `Assigned: ${entry.from || "Unassigned"} → ${entry.to}`,
  note: () => "Internal note added",
  contacted: (entry) => `Contacted via ${entry.to}`,
  "delivery-retry": (entry) => `Message sent again (${entry.to})`,
  "delivery-dismiss": (entry) => `Undelivered message closed (${entry.to})`,
  "email-retry": (entry) => `Emails re-sent (${entry.to})`,
};

function EmailState({ label, state }) {
  if (!state) return null;
  const icon = state.status === "sent" ? <CheckCircle2 aria-hidden="true" /> : state.status === "failed" ? <AlertTriangle aria-hidden="true" /> : <Clock aria-hidden="true" />;
  return <li className={`enq-email enq-email--${state.status}`}>{icon}<span><strong>{label}:</strong> {state.status}{state.attempts > 1 ? ` (${state.attempts} attempts)` : ""}{state.status === "sent" && state.sentAt ? `, ${formatDateTime(state.sentAt)}` : ""}{state.lastError && state.status !== "sent" ? <small>{state.lastError}</small> : null}</span></li>;
}

function EnquiryDrawer({ id, team, onClose, onChanged }) {
  const dialog = useRef(null);
  const [enquiry, setEnquiry] = useState(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState("");
  const [note, setNote] = useState("");

  useEffect(() => { dialog.current?.showModal(); }, []);
  useEffect(() => {
    setEnquiry(null); setError("");
    axios.get(`${apiPath}/enquiries/${id}`).then(({ data }) => setEnquiry(data.enquiry)).catch((err) => setError(errorMessage(err)));
  }, [id]);

  const apply = (data, message) => { setEnquiry(data.enquiry); onChanged(data.enquiry); if (message) notify.success(message); };
  const act = async (key, request, message) => {
    setBusy(key);
    try { apply((await request()).data, message); } catch (err) { notify.error(errorMessage(err)); } finally { setBusy(""); }
  };
  const update = (body, message) => act("update", () => axios.patch(`${apiPath}/enquiries/${id}`, body), message);
  const logContact = (channel) => axios.post(`${apiPath}/enquiries/${id}/contact-log`, { channel }).then(({ data }) => apply(data)).catch(() => {});
  const addNote = async (event) => {
    event.preventDefault();
    if (!note.trim()) return;
    await act("note", () => axios.post(`${apiPath}/enquiries/${id}/notes`, { text: note }), "Note added");
    setNote("");
  };
  const resend = async (targets) => {
    setBusy("email");
    try {
      const { data } = await axios.post(`${apiPath}/enquiries/${id}/resend-email`, { targets });
      apply(data);
      const failed = Object.entries(data.results || {}).filter(([, status]) => status !== "sent");
      if (data.message) notify.success(data.message);
      else if (failed.length) notify.error(`Not sent: ${failed.map(([target, status]) => `${target} (${status})`).join(", ")}`);
      else notify.success("Email sent");
    } catch (err) { notify.error(errorMessage(err)); } finally { setBusy(""); }
  };

  const lead = enquiry;
  const isCart = lead?.source === "cart-enquiry";
  const mailto = lead?.email ? `mailto:${lead.email}?subject=${encodeURIComponent(`Your CoachingPromo enquiry ${displayId(lead)}`)}&body=${encodeURIComponent(`Dear ${lead.name || "Sir/Madam"},\n\nThank you for your enquiry ${displayId(lead)} with CoachingPromo.\n\n`)}` : null;
  const whatsapp = lead?.mobile ? `https://wa.me/${waNumber(lead.mobile)}?text=${encodeURIComponent(`Hello ${lead.name || ""}, this is CoachingPromo regarding your enquiry ${displayId(lead)}.`)}` : null;
  const emailsFailed = isCart && ["institute", "admin"].some((target) => lead.emails?.[target]?.status && lead.emails[target].status !== "sent");

  return <dialog ref={dialog} className="enq-drawer" aria-labelledby="enq-drawer-title" onClose={onClose} onCancel={onClose} onClick={(event) => { if (event.target === event.currentTarget) dialog.current?.close(); }}>
    <div className="enq-drawer__panel">
      <header className="enq-drawer__head">
        <div><p className="admin-sub">{lead ? (isCart ? "Cart enquiry" : `Website lead${lead.source ? ` · ${lead.source}` : ""}`) : "Enquiry"}</p><h2 id="enq-drawer-title">{lead ? displayId(lead) : "Loading…"}</h2></div>
        <button type="button" className="admin-icon-btn" onClick={() => dialog.current?.close()} aria-label="Close enquiry"><X size={18} /></button>
      </header>
      {error && <div className="admin-alert" role="alert"><AlertCircle size={18} aria-hidden="true" /> {error}</div>}
      {!lead && !error && <p className="admin-muted admin-state">Loading enquiry…</p>}
      {lead && <div className="enq-drawer__body">
        <section className="enq-drawer__grid">
          <label className="ds-field"><span>Status</span>
            <select value={lead.status} disabled={busy === "update"} onChange={(event) => update({ status: event.target.value }, `Status set to ${event.target.value}`)}>{STATUSES.map((status) => <option key={status}>{status}</option>)}</select>
          </label>
          <label className="ds-field"><span>Assigned to</span>
            <select value={lead.assignedTo?._id || ""} disabled={busy === "update"} onChange={(event) => update({ assignedTo: event.target.value || null }, "Assignment updated")}><option value="">Unassigned</option>{team.map((member) => <option key={member._id} value={member._id}>{member.name || member.email}</option>)}</select>
          </label>
        </section>

        <section className="enq-drawer__contact" aria-label="Contact the institute">
          {lead.mobile && <a className="admin-btn admin-btn--ghost" href={`tel:${lead.mobile}`} onClick={() => logContact("phone")}><Phone size={16} aria-hidden="true" /> Call</a>}
          {whatsapp && <a className="admin-btn admin-btn--ghost" href={whatsapp} target="_blank" rel="noopener noreferrer" onClick={() => logContact("whatsapp")}><MessageCircle size={16} aria-hidden="true" /> WhatsApp</a>}
          {mailto && <a className="admin-btn admin-btn--ghost" href={mailto} onClick={() => logContact("email")}><Mail size={16} aria-hidden="true" /> Email</a>}
        </section>

        <section className="enq-drawer__section"><h3>Institute and contact</h3>
          <dl className="enq-dl">
            <div><dt>Institute</dt><dd>{lead.companyname || "—"}</dd></div>
            <div><dt>Contact person</dt><dd>{lead.name || "—"}</dd></div>
            <div><dt>Phone</dt><dd>{lead.mobile || "—"}</dd></div>
            <div><dt>Email</dt><dd>{lead.email || "—"}</dd></div>
            <div><dt>City / location</dt><dd>{lead.location || "—"}</dd></div>
            {isCart && <div><dt>Prefers</dt><dd>{{ phone: "Phone call", whatsapp: "WhatsApp", email: "Email" }[lead.preferredContact] || "No preference"}</dd></div>}
            <div><dt>Submitted</dt><dd>{formatDateTime(lead.createdAt)}</dd></div>
            {isCart && lead.discount && <div><dt>Institute discount</dt><dd className={lead.discount.pct > 0 ? "enq-discount-dd" : ""}>{discountText(lead.discount)}</dd></div>}
            {lead.account?.institute && <div><dt>Network account</dt><dd>{lead.account.institute.name} · {lead.account.institute.city} · <span className="admin-sub" style={{ display: "inline" }}>{lead.account.institute.status}</span>{lead.account.institute.slug && <> · <a href={`/institute/${lead.account.institute.slug}`} target="_blank" rel="noopener noreferrer">Public page <ExternalLink size={12} aria-hidden="true" /></a></>}</dd></div>}
            {lead.account?.user && <div><dt>Customer account</dt><dd>{lead.account.user.name} ({lead.account.user.email})</dd></div>}
            {!lead.account?.kind && isCart && <div><dt>Account</dt><dd>Guest (not signed in)</dd></div>}
          </dl>
        </section>

        <section className="enq-drawer__section"><h3>Selected products and services ({lead.items?.length || 0})</h3>
          {lead.items?.length ? <ul className="enq-drawer__items">{lead.items.map((item, index) => {
            const href = productLink(item.product);
            return <li key={index}>
              {item.image ? <img src={item.image} alt="" width="48" height="48" loading="lazy" /> : <span className="enq-drawer__noimg" aria-hidden="true" />}
              <div><strong>{item.name}</strong>{variant(item) && <small>{variant(item)}</small>}{item.basePrice > 0 && <small>{item.unitPrice < item.basePrice ? `${rupees(item.unitPrice)} each after ${lead.discount?.pct}% (list ${rupees(item.basePrice)})` : `${rupees(item.basePrice)} each`}{item.priceShown ? "" : " · price not shown to institute"}</small>}{item.product && item.product.isActive === false && <small className="enq-warn">Now inactive in the catalogue</small>}</div>
              <span className="enq-drawer__qty">{item.quantityMode === "selection" ? "Selected" : `× ${Number(item.qty).toLocaleString("en-IN")}`}</span>
              {href && <a className="admin-icon-btn" href={href} target="_blank" rel="noopener noreferrer" aria-label={`Open ${item.name}`}><ExternalLink size={14} /></a>}
            </li>;
          })}</ul> : <p className="admin-muted">{lead.productInterest || "No products listed."}</p>}
        </section>

        {lead.message && <section className="enq-drawer__section"><h3>Message / requirements</h3><p className="enq-pre">{lead.message}</p></section>}

        {isCart && <section className="enq-drawer__section"><h3>Email delivery</h3>
          <ul className="enq-emails"><EmailState label="Acknowledgement to institute" state={lead.emails?.institute} /><EmailState label="Notification to team" state={lead.emails?.admin} /></ul>
          <div className="enq-drawer__row">
            {emailsFailed && <button type="button" className="admin-btn admin-btn--primary" disabled={busy === "email"} onClick={() => resend()}><Send size={15} aria-hidden="true" /> Retry failed emails</button>}
            <button type="button" className="admin-btn admin-btn--ghost" disabled={busy === "email" || !lead.email} onClick={() => resend(["institute"])}>Resend acknowledgement</button>
          </div>
        </section>}

        <section className="enq-drawer__section"><h3>Internal notes</h3>
          {lead.notes?.length ? <ul className="enq-notes">{[...lead.notes].reverse().map((item) => <li key={item._id}><p className="enq-pre">{item.text}</p><small>{item.authorName || "Admin"} · {formatDateTime(item.createdAt)}</small></li>)}</ul> : <p className="admin-muted">No notes yet. Notes are only visible to the team.</p>}
          <form className="enq-note-form" onSubmit={addNote}>
            <label className="ds-sr-only" htmlFor="enq-note">Add an internal note</label>
            <textarea id="enq-note" rows={3} maxLength={2000} value={note} onChange={(event) => setNote(event.target.value)} placeholder="Call summary, quote sent, next step…" />
            <button type="submit" className="admin-btn admin-btn--primary" disabled={!note.trim() || busy === "note"}>Add note</button>
          </form>
        </section>

        <section className="enq-drawer__section"><h3>History</h3>
          {lead.history?.length ? <ol className="enq-history">{[...lead.history].reverse().map((entry, index) => <li key={index}><span>{(HISTORY_TEXT[entry.action] || ((item) => item.action))(entry)}</span><small>{entry.byName ? `${entry.byName} · ` : ""}{formatDateTime(entry.at)}</small></li>)}</ol> : <p className="admin-muted">Received {formatDateTime(lead.createdAt)}. No changes recorded yet.</p>}
        </section>
      </div>}
    </div>
  </dialog>;
}

const EnquiryManager = () => {
  const [data, setData] = useState({ items: [], counts: {}, total: 0, totalPages: 1, page: 1 });
  const [state, setState] = useState("loading");
  const [filters, setFilters] = useState({ status: "", type: "", assigned: "", from: "", to: "" });
  const [query, setQuery] = useState("");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [team, setTeam] = useState([]);
  const [openId, setOpenId] = useState(null);
  const [saving, setSaving] = useState(null);
  const deepLink = useRef(typeof window !== "undefined" ? new URLSearchParams(window.location.search).get("ref") : null);

  // Search waits for typing to pause.
  useEffect(() => { const timer = setTimeout(() => { setSearch(query.trim()); setPage(1); }, 300); return () => clearTimeout(timer); }, [query]);
  useEffect(() => { axios.get(`${apiPath}/enquiries/team`).then(({ data: result }) => setTeam(result.team || [])).catch(() => {}); }, []);

  const load = useCallback(() => {
    setState("loading");
    const params = { page, limit: 25, ...Object.fromEntries(Object.entries(filters).filter(([, value]) => value)), ...(search ? { q: search } : {}) };
    axios.get(`${apiPath}/enquiries`, { params })
      .then(({ data: result }) => { setData(result); setState("ready"); })
      .catch(() => setState("error"));
  }, [page, filters, search]);
  useEffect(load, [load]);

  // Opened from the notification email: /admin/enquiries?ref=CPE-…
  useEffect(() => {
    const ref = deepLink.current;
    if (!ref) return;
    deepLink.current = null;
    axios.get(`${apiPath}/enquiries`, { params: { q: ref, limit: 1 } }).then(({ data: result }) => {
      const match = result.items?.find((item) => item.referenceNo === ref);
      if (match) setOpenId(match._id); else notify.error(`Enquiry ${ref} was not found`);
    }).catch(() => {});
  }, []);

  const setFilter = (key, value) => { setFilters((current) => ({ ...current, [key]: value })); setPage(1); };
  const replaceRow = (lead) => setData((current) => ({ ...current, items: current.items.map((item) => (item._id === lead._id ? { ...item, ...lead, notesCount: lead.notes?.length ?? item.notesCount } : item)) }));

  const updateStatus = async (lead, next) => {
    if (next === lead.status) return;
    setSaving(lead._id);
    replaceRow({ ...lead, status: next });
    try {
      await axios.patch(`${apiPath}/enquiries/${lead._id}`, { status: next });
      notify.success(`${displayId(lead)} marked as ${next}`);
      load();
    } catch (err) {
      replaceRow(lead);
      notify.error(`Status not saved: ${errorMessage(err)}`);
    } finally { setSaving(null); }
  };

  const counts = data.counts || {};
  const allCount = useMemo(() => Object.values(counts).reduce((sum, value) => sum + value, 0), [counts]);
  const filtered = search || Object.values(filters).some(Boolean);

  return (
    <>
    <DeliveryProblems onOpen={setOpenId} />
    <section className="admin-card admin-panel enq-admin">
      <div className="admin-tabs enq-admin__tabs" role="tablist" aria-label="Filter by status">
        {[["", "All", allCount], ...STATUSES.map((status) => [status, status, counts[status] || 0])].map(([value, label, count]) => <button key={label} type="button" role="tab" aria-selected={filters.status === value} className={`admin-tab${filters.status === value ? " is-active" : ""}`} onClick={() => setFilter("status", value)}>{label}<span>{count}</span></button>)}
      </div>
      <div className="admin-toolbar enq-admin__toolbar">
        <label className="admin-search">
          <Search size={16} aria-hidden="true" />
          <span className="ds-sr-only">Search enquiries</span>
          <input type="search" placeholder="Search ID, institute, name, phone, email or product" value={query} onChange={(event) => setQuery(event.target.value)} />
        </label>
        <label><span className="ds-sr-only">Enquiry type</span><select value={filters.type} onChange={(event) => setFilter("type", event.target.value)}><option value="">All types</option><option value="cart">Cart enquiries</option><option value="other">Other website leads</option></select></label>
        <label><span className="ds-sr-only">Assigned to</span><select value={filters.assigned} onChange={(event) => setFilter("assigned", event.target.value)}><option value="">Anyone</option><option value="me">Assigned to me</option><option value="unassigned">Unassigned</option>{team.map((member) => <option key={member._id} value={member._id}>{member.name || member.email}</option>)}</select></label>
        <label className="enq-admin__date">From<input type="date" value={filters.from} onChange={(event) => setFilter("from", event.target.value)} /></label>
        <label className="enq-admin__date">To<input type="date" value={filters.to} onChange={(event) => setFilter("to", event.target.value)} /></label>
        {filtered && <button type="button" className="admin-btn admin-btn--ghost" onClick={() => { setFilters({ status: "", type: "", assigned: "", from: "", to: "" }); setQuery(""); setPage(1); }}>Clear</button>}
        <button type="button" className="admin-btn admin-btn--ghost" onClick={load} aria-label="Refresh enquiries"><RefreshCw size={16} aria-hidden="true" /></button>
      </div>

      {state === "loading" && !data.items.length && <p className="admin-muted admin-state">Loading enquiries…</p>}
      {state === "error" && <div className="admin-alert" role="alert"><AlertCircle size={18} aria-hidden="true" /> Enquiries could not be loaded. <button type="button" className="admin-link" onClick={load}>Try again</button></div>}
      {state === "ready" && data.items.length === 0 && <div className="admin-empty"><Inbox size={32} aria-hidden="true" /><p>{filtered ? "No enquiries match these filters." : "No enquiries yet."}</p></div>}
      {data.items.length > 0 && state !== "error" && (
        <div className="admin-table-wrap" aria-busy={state === "loading"}>
          <table className="admin-table enq-admin__table">
            <thead><tr><th>Enquiry</th><th>Institute</th><th>Contact</th><th>Selected services</th><th>Status</th><th>Assigned</th><th><span className="ds-sr-only">Actions</span></th></tr></thead>
            <tbody>
              {data.items.map((lead) => {
                const failed = lead.source === "cart-enquiry" && ["institute", "admin"].some((target) => lead.emails?.[target]?.status === "failed");
                return <tr key={lead._id}>
                  <td><button type="button" className="admin-link enq-admin__id" onClick={() => setOpenId(lead._id)}>{displayId(lead)}</button><span className="admin-sub">{formatDate(lead.createdAt)}</span>{failed && <span className="enq-warn"><AlertTriangle size={12} aria-hidden="true" /> Email failed</span>}{lead.notesCount > 0 && <span className="admin-sub">{lead.notesCount} note{lead.notesCount === 1 ? "" : "s"}</span>}{lead.discount?.pct > 0 && <span className="enq-discount-tag">{lead.discount.pct}% institute discount</span>}</td>
                  <td><strong>{lead.companyname || "—"}</strong>{lead.location && <span className="admin-sub">{lead.location}</span>}</td>
                  <td>{lead.name}<span className="admin-sub">{lead.mobile}</span><span className="admin-sub">{lead.email}</span></td>
                  <td>{lead.items?.length ? <ul className="admin-sub enquiry-items">{lead.items.slice(0, 2).map((item, index) => <li key={index}>{itemLabel(item)}</li>)}{lead.items.length > 2 && <li>+{lead.items.length - 2} more</li>}</ul> : <span className="admin-sub">{lead.productInterest || "—"}</span>}</td>
                  <td>
                    <label className={statusClass(lead.status)}>
                      <span className="ds-sr-only">Status for {displayId(lead)}</span>
                      <select value={lead.status} disabled={saving === lead._id} onChange={(event) => updateStatus(lead, event.target.value)}>{STATUSES.map((value) => <option key={value} value={value}>{value}</option>)}</select>
                    </label>
                  </td>
                  <td>{lead.assignedTo ? <span className="enq-assignee"><UserRound size={13} aria-hidden="true" /> {lead.assignedTo.name || lead.assignedTo.email}</span> : <span className="admin-sub">Unassigned</span>}</td>
                  <td>
                    <div className="admin-row-actions">
                      <button type="button" className="admin-icon-btn" onClick={() => setOpenId(lead._id)} aria-label={`View ${displayId(lead)}`}><Eye size={16} /></button>
                      {lead.mobile && <a className="admin-icon-btn" href={`https://wa.me/${waNumber(lead.mobile)}`} target="_blank" rel="noopener noreferrer" aria-label={`WhatsApp ${lead.name}`}><MessageCircle size={16} /></a>}
                      {lead.email && <a className="admin-icon-btn" href={`mailto:${lead.email}`} aria-label={`Email ${lead.name}`}><Mail size={16} /></a>}
                    </div>
                  </td>
                </tr>;
              })}
            </tbody>
          </table>
        </div>
      )}
      <Pagination page={data.page || page} totalPages={data.totalPages} onPage={(next) => { if (next >= 1 && next <= data.totalPages) setPage(next); }} summary={`${data.total || 0} enquir${data.total === 1 ? "y" : "ies"}`} />
      {openId && <EnquiryDrawer id={openId} team={team} onClose={() => { setOpenId(null); load(); }} onChanged={replaceRow} />}
    </section>
    </>
  );
};

export default EnquiryManager;
