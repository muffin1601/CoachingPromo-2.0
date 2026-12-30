import React from "react";
import "../styles/SubmitForm.css";
import { normalizePhone, parseQuantity } from "../utils/designRules.mjs";
import useEscape from "../utils/useEscape";

const SubmitForm = ({
  onSubmit,
  onCancel,
  loading,
  companyname,
  setCompanyName,
  phone,
  setPhoneNumber,
  message,
  setMessage,
  quantity,
  setQuantity,
  error,
  submitLabel = "Submit & Download"
}) => {
  const dialogRef = useEscape(() => { if (!loading) onCancel(); });

  const handleSubmit = (e) => {
    e.preventDefault();
    onSubmit();
  };

  return (
    <div className="sf-overlay">
      <div ref={dialogRef} className="sf-modal" role="dialog" aria-modal="true" aria-labelledby="sf-title">

        <h3 id="sf-title" className="sf-title">Enter Your Details</h3>

        <form onSubmit={handleSubmit} className="sf-form">

          <div className="sf-field">
            <label htmlFor="sf-company">Company Name</label>
            <input
              id="sf-company"
              type="text"
              placeholder="Company Name"
              maxLength={160}
              value={companyname}
              onChange={(e) => setCompanyName(e.target.value)}
              aria-label="Enter company name"
            />
          </div>

          <div className="sf-field">
            <label htmlFor="sf-phone">Phone Number *</label>
            <input
              id="sf-phone"
              type="tel"
              placeholder="10-digit Mobile Number"
              value={phone}
              onChange={(e) => setPhoneNumber(normalizePhone(e.target.value))}
              pattern="[0-9]{10}"
              autoComplete="tel-national"
              autoFocus
              required
              aria-label="Enter your 10 digit phone number"
            />
          </div>

          {/* Garments collect a quantity per size in the Save panel instead. */}
          {setQuantity && (
            <div className="sf-field">
              <label htmlFor="sf-quantity">Quantity</label>
              <input
                id="sf-quantity"
                type="number"
                min="0"
                placeholder="How many do you need?"
                value={quantity || ""}
                onChange={(e) => setQuantity(parseQuantity(e.target.value))}
              />
            </div>
          )}

          <div className="sf-field">
            <label htmlFor="sf-message">Requirement</label>
            <input
              id="sf-message"
              type="text"
              placeholder="Tell us what you need"
              maxLength={2000}
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              aria-label="Enter your requirement"
            />
          </div>

          {error && <p className="sf-error" role="alert">{error}</p>}

          <div className="sf-buttons">
            <button
              type="submit"
              className="sf-submit"
              disabled={loading}
            >
              {loading ? (
                <>
                  <span className="sf-loader" /> Processing...
                </>
              ) : (
                submitLabel
              )}
            </button>

            <button
              type="button"
              className="sf-cancel"
              onClick={onCancel}
              disabled={loading}
              aria-label="Cancel form"
            >
              Cancel
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

export default SubmitForm;
