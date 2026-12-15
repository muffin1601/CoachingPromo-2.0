import React, { useEffect, useState } from "react";
import axios from "./adminHttp";
import { Package, Layers, FolderTree, Eye, Image, Inbox, Plus, ArrowRight, AlertCircle } from "lucide-react";
import { Link } from "@/lib/react-router";
import { apiPath, authConfig, formatDate } from "./adminApi";
import "./Overview.jsx.css";

const Overview = () => {
  const [stats, setStats] = useState(null);
  const [leads, setLeads] = useState(null);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    axios.get(`${apiPath}/admin/stats`, authConfig())
      .then((res) => active && setStats(res.data))
      .catch(() => active && setError("Statistics could not be loaded. Check that the API is running."));
    axios.get(`${apiPath}/leads`, authConfig())
      .then((res) => active && setLeads(Array.isArray(res.data) ? res.data : []))
      .catch(() => active && setLeads([]));
    return () => { active = false; };
  }, []);

  const newLeads = leads?.filter((lead) => (lead.status || "New") === "New").length ?? 0;
  const cards = [
    ["Products", stats?.products, Package, "/admin/products"],
    ["Categories", stats?.categories, Layers, "/admin/categories"],
    ["Subcategories", stats?.subcategories, FolderTree, "/admin/subcategories"],
    ["Enquiries", leads?.length, Inbox, "/admin/enquiries", newLeads ? `${newLeads} new` : null],
    ["Hero slides", stats?.slides, Image, "/admin/banners"],
    ["Site visits", stats?.visitors, Eye, null],
  ];

  return (
    <div className="admin-stack">
      {error && <div className="admin-alert" role="alert"><AlertCircle size={18} aria-hidden="true" /> {error}</div>}

      <section className="admin-stats" aria-label="Key figures">
        {cards.map(([label, value, Icon, href, note]) => {
          const body = <>
            <span className="admin-stat__icon"><Icon size={20} aria-hidden="true" /></span>
            <span className="admin-stat__label">{label}</span>
            <strong className="admin-stat__value">{value === undefined || value === null ? <span className="admin-skeleton" aria-label="Loading" /> : Number(value).toLocaleString("en-IN")}</strong>
            {note && <span className="admin-badge admin-badge--accent">{note}</span>}
          </>;
          return href
            ? <Link key={label} to={href} className="admin-card admin-stat admin-stat--link">{body}</Link>
            : <div key={label} className="admin-card admin-stat">{body}</div>;
        })}
      </section>

      <div className="admin-columns">
        <section className="admin-card admin-panel" aria-labelledby="recent-enquiries">
          <div className="admin-panel__head">
            <h2 id="recent-enquiries">Recent enquiries</h2>
            <Link to="/admin/enquiries" className="admin-link">View all <ArrowRight size={15} aria-hidden="true" /></Link>
          </div>
          {leads === null ? <p className="admin-muted">Loading enquiries…</p>
            : leads.length === 0 ? <p className="admin-muted">No enquiries yet.</p>
            : <div className="admin-table-wrap"><table className="admin-table">
              <thead><tr><th>Name</th><th>Interest</th><th>Received</th><th>Status</th></tr></thead>
              <tbody>{leads.slice(0, 6).map((lead) => <tr key={lead._id}>
                <td><strong>{lead.name}</strong><span className="admin-sub">{lead.mobile}</span></td>
                <td>{lead.productInterest || "—"}</td>
                <td>{formatDate(lead.createdAt)}</td>
                <td><span className={`admin-badge admin-badge--${(lead.status || "New").toLowerCase().replace(/\s+/g, "-")}`}>{lead.status || "New"}</span></td>
              </tr>)}</tbody>
            </table></div>}
        </section>

        <section className="admin-card admin-panel" aria-labelledby="quick-actions">
          <div className="admin-panel__head"><h2 id="quick-actions">Quick actions</h2></div>
          <div className="admin-quick">
            <Link to="/admin/products" className="admin-quick__item"><Plus size={18} aria-hidden="true" /> Add or edit products</Link>
            <Link to="/admin/subcategories" className="admin-quick__item"><FolderTree size={18} aria-hidden="true" /> Manage product lines</Link>
            <Link to="/admin/enquiries" className="admin-quick__item"><Package size={18} aria-hidden="true" /> Follow up enquiries</Link>
            <Link to="/admin/banners" className="admin-quick__item"><Image size={18} aria-hidden="true" /> Update hero banners</Link>
            <Link to="/admin/blogs" className="admin-quick__item"><Layers size={18} aria-hidden="true" /> Publish a blog post</Link>
          </div>
        </section>
      </div>
    </div>
  );
};

export default Overview;
