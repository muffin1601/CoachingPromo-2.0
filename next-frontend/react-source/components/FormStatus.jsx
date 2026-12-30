import React from "react";
import "../styles/FormStatus.css";

// Shown beside a submit button: why it cannot be used yet, or why sending failed.
// The waiting text appears by CSS after a few seconds, so it also works when the
// page's scripts are slow or never arrive.
const showError = (element) => element?.scrollIntoView({ block: "nearest" });

const FormStatus = ({ ready, error }) => (
  <>
    {!ready && <p className="form-status form-status--wait">The form is still loading. You can keep typing, or call us on <a href="tel:+918750708222">+91 87507 08222</a>.</p>}
    {error && <p ref={showError} className="form-status form-status--error" role="alert">{error}</p>}
  </>
);

export default FormStatus;
