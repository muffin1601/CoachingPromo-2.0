import React from "react";
import Sidebar from "../../components/Dashboard/Sidebar";
import Navbar from "../../components/Dashboard/Navbar";


import DashboardFooter from "../../components/Dashboard/DashboardFooter";

import HeroManager from "../../components/Dashboard/HeroManager";



const HeroManagerPage = () => {
  return (
    <div className="admin-dashboard-layout">
      <Sidebar />
      <div className="main-content">
        <Navbar />
        <div className="dashboard-2">
          <HeroManager />
        </div>
        <DashboardFooter />
      </div>
    </div>
  );
};

export default HeroManagerPage;
// Styles live in styles/admin.css (static, scoped to the admin layout).
