import React from "react";
import { useLocation } from "@/lib/react-router";
import { LogOut, UserRound } from "lucide-react";
import { useAuth } from "../../context/AuthContext";
import "./Navbar.jsx.css";

const titles = {
  "/admin": ["Dashboard", "Catalogue, enquiries and site activity at a glance"],
  "/admin/enquiries": ["Enquiries", "Cart enquiries and website leads: follow up, assign and track"],
  "/admin/products": ["Products & services", "Manage the catalogue: media, descriptions, display order and pricing visibility"],
  "/admin/categories": ["Categories", "Top-level catalogue categories"],
  "/admin/subcategories": ["Subcategories", "Product lines within each category"],
  "/admin/orders": ["Past orders", "Archive of orders placed before enquiry-based checkout"],
  "/admin/banners": ["Hero banners", "Homepage slides and media"],
  "/admin/blogs": ["Blogs", "Articles, guides and branding tips"],
};

const AdminNavbar = () => {
  const { pathname } = useLocation();
  const auth = useAuth();
  const [title, subtitle] = titles[pathname.replace(/\/$/, "")]
    || (pathname.startsWith("/admin/network") ? ["Institute Network", "Institutes, promotion, advertising, wallet and memberships"] : ["Admin", ""]);
  const handleLogout = () => {
    localStorage.removeItem("token");
    localStorage.removeItem("user");
    localStorage.removeItem("userInfo");
    window.location.href = "/";
  };

  return (
    <header className="admin-navbar-container">
      <div className="admin-navbar-left">
        <h1 className="admin-navbar-title">{title}</h1>
        {subtitle && <p className="admin-navbar-subtitle">{subtitle}</p>}
      </div>
      <div className="admin-navbar-right">
        <span className="admin-navbar-profile"><UserRound size={18} aria-hidden="true" /> {auth?.user?.name || "Admin"}</span>
        <button type="button" className="admin-btn admin-btn--ghost" onClick={handleLogout}>
          <LogOut size={16} aria-hidden="true" /> Log out
        </button>
      </div>
    </header>
  );
};

export default AdminNavbar;
