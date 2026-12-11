import React from "react";
import Sidebar from "../../components/Dashboard/Sidebar";
import Navbar from "../../components/Dashboard/Navbar";


import DashboardFooter from "../../components/Dashboard/DashboardFooter";

import CategoryManager from "../../components/Dashboard/CategoryManager";



const CategoryManagerPage = () => {
  return (
    <div className="admin-dashboard-layout">
      <Sidebar />
      <div className="main-content">
        <Navbar />
        <div className="dashboard-2">
          <CategoryManager />
        </div>
        <DashboardFooter />
      </div>
    </div>
  );
};

export default CategoryManagerPage;
// Styles live in styles/admin.css (static, scoped to the admin layout).
