import React from "react";
import Sidebar from "../../components/Dashboard/Sidebar";
import Navbar from "../../components/Dashboard/Navbar";


import DashboardFooter from "../../components/Dashboard/DashboardFooter";

import SubcategoryManager from "../../components/Dashboard/SubcategoryManager";



const SubcategoryManagerPage = () => {
  return (
    <div className="admin-dashboard-layout">
      <Sidebar />
      <div className="main-content">
        <Navbar />
        <div className="dashboard-2">
          <SubcategoryManager />
        </div>
        <DashboardFooter />
      </div>
    </div>
  );
};

export default SubcategoryManagerPage;
// Styles live in styles/admin.css (static, scoped to the admin layout).
