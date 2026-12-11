import React from "react";
import Sidebar from "../../components/Dashboard/Sidebar";
import Navbar from "../../components/Dashboard/Navbar";


import DashboardFooter from "../../components/Dashboard/DashboardFooter";

import ProductManager from "../../components/Dashboard/ProductManager";



const ProductManagerPage = () => {
  return (
    <div className="admin-dashboard-layout">
      <Sidebar />
      <div className="main-content">
        <Navbar />
        <div className="dashboard-2">
          <ProductManager />
        </div>
        <DashboardFooter />
      </div>
    </div>
  );
};

export default ProductManagerPage;
// Styles live in styles/admin.css (static, scoped to the admin layout).
