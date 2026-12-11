import React from "react";


const DashboardFooter = () => {
  return (
    <footer className="dashboard-footer">
      © {new Date().getFullYear()} CoachingPromo. All rights reserved.
    </footer>
  );
};

export default DashboardFooter;


import "./DashboardFooter.jsx.css";