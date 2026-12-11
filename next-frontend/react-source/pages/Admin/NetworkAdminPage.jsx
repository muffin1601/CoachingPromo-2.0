import React from "react";
import Sidebar from "../../components/Dashboard/Sidebar";
import Navbar from "../../components/Dashboard/Navbar";
import DashboardFooter from "../../components/Dashboard/DashboardFooter";
import NetworkAdmin from "@/components/network/admin/NetworkAdmin";

const NetworkAdminPage = () => (
  <div className="admin-dashboard-layout">
    <Sidebar />
    <div className="main-content">
      <Navbar />
      <div className="dashboard-content">
        <NetworkAdmin />
      </div>
      <DashboardFooter />
    </div>
  </div>
);

export default NetworkAdminPage;
