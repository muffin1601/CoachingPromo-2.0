import React from "react";
import Sidebar from "../../components/Dashboard/Sidebar";
import Navbar from "../../components/Dashboard/Navbar";
import DashboardFooter from "../../components/Dashboard/DashboardFooter";
import EnquiryManager from "../../components/Dashboard/EnquiryManager";

const EnquiryManagerPage = () => {
  return (
    <div className="admin-dashboard-layout">
      <Sidebar />
      <div className="main-content">
        <Navbar />
        <div className="dashboard-content">
          <EnquiryManager />
        </div>
        <DashboardFooter />
      </div>
    </div>
  );
};

export default EnquiryManagerPage;
