import React, { useRef, useState } from "react";
import { submitLead, leadErrorMessage } from "../utils/submitLead";
import useFormReady from "../utils/useFormReady";
import FormStatus from "./FormStatus";
import { toast } from "react-toastify";
import "../styles/CatalogueCTA.css";
import { ArrowRight } from "lucide-react";

const CatalogueCTA = () => {
  const [isSubmitting, setIsSubmitting] = useState(false);
  const busyRef = useRef(false); // a quick double click can beat the disabled button
  const [error, setError] = useState("");
  const ready = useFormReady();

  const handleDownload = () => {
    const link = document.createElement("a");
    link.href = "/catalogue.pdf";
    link.download = "Coachingpromo-Catalogue.pdf";
    link.click();
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (busyRef.current) return;
    busyRef.current = true;
    const form = e.currentTarget;
    setIsSubmitting(true);
    setError("");

    try {
      await submitLead({ ...Object.fromEntries(new FormData(form)), productInterest: "Catalogue download", source: "Catalogue download" });

      toast.success("Thanks! Catalogue is downloading now…");

      handleDownload();

      form.reset();
    } catch (error) {
      console.error("Submission failed:", error);
      setError(leadErrorMessage(error));
    } finally {
      busyRef.current = false;
      setIsSubmitting(false);
    }
  };

  return (
    <section className="catalogue-cta">
      <div className="cta-wrapper">

        {/* Right Form */}
        <div id="catalogue" className="cta-right">
          <h2 className="cta-title">Download our catalogue</h2>
          <p className="cta-subtitle">
            Get the full product catalogue as a PDF. Share your number and city so our team can help with pricing.
          </p>

          <form method="post" onSubmit={handleSubmit} className="cta-form">
            <div className="form-grid">
              <div className="ui-field">
                <label className="ui-field__label" htmlFor="catalogue-phone">Mobile number<span className="ui-field__req" aria-hidden="true"> *</span></label>
                <input
                  id="catalogue-phone"
                  type="tel"
                  name="phone"
                  inputMode="numeric"
                  autoComplete="tel"
                  placeholder="10-digit mobile number"
                  required
                  pattern="\d{10}"
                  title="Enter a 10-digit mobile number"
                />
              </div>
              <div className="ui-field">
                <label className="ui-field__label" htmlFor="catalogue-city">City<span className="ui-field__req" aria-hidden="true"> *</span></label>
                <input
                  id="catalogue-city"
                  type="text"
                  name="location"
                  autoComplete="address-level2"
                  placeholder="e.g. Kota"
                  required
                />
              </div>
            </div>
            <button type="submit" className="cta-btn" autoComplete="off" disabled={!ready || isSubmitting}>
              {isSubmitting ? "Sending…" : "Download catalogue (PDF)"} <ArrowRight aria-hidden="true" />
            </button>
            <FormStatus ready={ready} error={error} />
          </form>
        </div>

        {/* Left Image */}
          <div className="cta-left" aria-hidden="true">
            <img
              src="/assets/catalogue-img.webp"
              alt="Catalogue preview"
              className="cta-img"
              loading="lazy"
              decoding="async"
              fetchPriority="low"
              width={600}
              height={400}
            />
          </div>
      </div>
    </section>
  );
};

export default CatalogueCTA;
