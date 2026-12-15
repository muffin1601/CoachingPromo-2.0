import React, { useEffect, useState } from "react";
import { NavLink, useLocation } from "@/lib/react-router";
import {
  LayoutDashboard, Image, Layers, FolderTree, Package, ShoppingCart, FileText, Inbox, ExternalLink, Menu, X,
  Building2, BadgeCheck, Megaphone, Wallet, Settings, BarChart3,
} from "lucide-react";

const groups = [
  ["Overview", [["/admin", "Dashboard", LayoutDashboard, true], ["/admin/enquiries", "Enquiries", Inbox]]],
  ["Catalogue", [["/admin/products", "Products & services", Package], ["/admin/categories", "Categories", Layers], ["/admin/subcategories", "Subcategories", FolderTree]]],
  ["Sales", [["/admin/orders", "Past orders", ShoppingCart]]],
  ["Content", [["/admin/banners", "Hero banners", Image], ["/admin/blogs", "Blogs", FileText]]],
  ["Institute Network", [["/admin/network", "Network overview", BarChart3, true], ["/admin/network/institutes", "Institutes", Building2], ["/admin/network/approvals", "Approvals", BadgeCheck], ["/admin/network/campaigns", "Advertising", Megaphone], ["/admin/network/wallets", "Wallets & payments", Wallet], ["/admin/network/settings", "Network settings", Settings]]],
];

const Sidebar = () => {
  const [open, setOpen] = useState(false);
  const location = useLocation();
  useEffect(() => setOpen(false), [location.pathname]);
  return (
    <aside className={`admin-sidebar${open ? " is-open" : ""}`} aria-label="Admin">
      <div className="admin-sidebar-header">
        <NavLink to="/admin" end className="admin-brand">
          <img src="/logo.webp" alt="CoachingPromo" width={132} height={56} decoding="async" />
          <span>Admin</span>
        </NavLink>
        <button type="button" className="admin-sidebar-toggle" aria-expanded={open} aria-controls="admin-sidebar-nav" onClick={() => setOpen((value) => !value)}>
          {open ? <X size={20} aria-hidden="true" /> : <Menu size={20} aria-hidden="true" />}
          <span className="ds-sr-only">{open ? "Close menu" : "Open menu"}</span>
        </button>
      </div>

      <nav id="admin-sidebar-nav" className="admin-sidebar-nav">
        {groups.map(([label, links]) => (
          <div className="admin-sidebar-group" key={label}>
            <p className="admin-sidebar-label">{label}</p>
            <ul className="admin-sidebar-menu">
              {links.map(([to, text, Icon, end]) => (
                <li key={to}>
                  <NavLink to={to} end={end}>
                    <Icon className="icon" aria-hidden="true" />
                    <span>{text}</span>
                  </NavLink>
                </li>
              ))}
            </ul>
          </div>
        ))}
        <a className="admin-sidebar-site" href="/" target="_blank" rel="noopener noreferrer">
          <ExternalLink size={16} aria-hidden="true" /> View storefront
        </a>
      </nav>
    </aside>
  );
};

export default Sidebar;
