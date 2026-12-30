import React, { useRef, useState } from "react";
import "../styles/ContactUs.css";
import { ArrowRight, Clock3, Mail, MapPin, MessageCircle, Phone } from "lucide-react";
import { submitLead, leadErrorMessage } from "../utils/submitLead";
import useFormReady from "../utils/useFormReady";
import FormStatus from "./FormStatus";
import { toast } from "react-toastify";

const ContactUs = () => {
  const [isSubmitting, setIsSubmitting] = useState(false);
  const busyRef = useRef(false); // a quick double click can beat the disabled button
  const [error, setError] = useState("");
  const ready = useFormReady();

  const handleSubmit = async (event) => {
    event.preventDefault();
    if (busyRef.current) return;
    busyRef.current = true;
    const form = event.currentTarget;
    setIsSubmitting(true);
    setError("");

    try {
      await submitLead({ ...Object.fromEntries(new FormData(form)), source: "Contact page" });
      toast.success("Thank you! Our team will be in touch with you shortly.");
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
    <section className="contact-layout" id="contact-enquiry" aria-labelledby="contact-form-title">
      <div className="contact-details-column">
        <div className="contact-section-heading">
          <p className="contact-eyebrow">Talk to our team</p>
          <h2>Choose the easiest way to reach us.</h2>
          <p>For faster estimates, keep your approximate quantity, preferred product and delivery city ready.</p>
        </div>

        <div className="contact-methods">
          <a className="contact-method" href="tel:+918750708222">
            <span className="contact-method-icon"><Phone size={20} aria-hidden="true" /></span>
            <span><small>Call our sales desk</small><strong>+91 87507 08222</strong></span>
            <ArrowRight size={18} aria-hidden="true" />
          </a>
          <a className="contact-method" href="mailto:sales@coachingpromo.in">
            <span className="contact-method-icon"><Mail size={20} aria-hidden="true" /></span>
            <span><small>Email your requirement</small><strong>sales@coachingpromo.in</strong></span>
            <ArrowRight size={18} aria-hidden="true" />
          </a>
          <a className="contact-method" href="https://wa.me/918750708222" target="_blank" rel="noopener noreferrer">
            <span className="contact-method-icon"><MessageCircle size={20} aria-hidden="true" /></span>
            <span><small>Chat on WhatsApp</small><strong>Start a conversation</strong></span>
            <ArrowRight size={18} aria-hidden="true" />
          </a>
        </div>

        <div className="contact-office-card">
          <div><MapPin size={19} aria-hidden="true" /><span><small>New Delhi office</small>F-90/1, beside ESIC Hospital, Okhla Industrial Area Phase 1, New Delhi – 110020</span></div>
          <div><Clock3 size={19} aria-hidden="true" /><span><small>Business hours</small>Monday to Saturday, 10:00 AM – 6:30 PM</span></div>
        </div>
      </div>

      <div className="contact-form-panel">
        <div className="contact-form-heading">
          <p className="contact-form-index">01 / ENQUIRY FORM</p>
          <h2 id="contact-form-title">Tell us about your requirement.</h2>
          <p>Fields marked with an asterisk are required.</p>
        </div>

        <form className="contact-form" method="post" onSubmit={handleSubmit}>
          <div className="contact-form-grid">
            <label>
              <span>Full name *</span>
              <input name="name" type="text" autoComplete="name" placeholder="Your name" required />
            </label>
            <label>
              <span>Institute / company</span>
              <input name="companyname" type="text" autoComplete="organization" placeholder="Organisation name" />
            </label>
            <label>
              <span>Email address *</span>
              <input name="email" type="email" autoComplete="email" placeholder="you@institute.com" required />
            </label>
            <label>
              <span>Phone number *</span>
              <input name="phone" type="tel" inputMode="numeric" autoComplete="tel" placeholder="10-digit mobile number" required pattern="[0-9]{10}" title="Phone number must be 10 digits" />
            </label>
          </div>

          <label>
            <span>Delivery city / location *</span>
            <input name="location" type="text" autoComplete="address-level2" placeholder="City or delivery location" required />
          </label>

          <label>
            <span>What do you need?</span>
            <textarea name="message" placeholder="Product, quantity, branding, budget or required delivery date" rows={5} />
          </label>

          <div className="contact-form-footer">
            <button type="submit" autoComplete="off" disabled={!ready || isSubmitting}>
              {isSubmitting ? "Sending…" : "Request a callback"} <ArrowRight size={17} aria-hidden="true" />
            </button>
            <p>We only use your details to respond to this enquiry.</p>
          </div>
          <FormStatus ready={ready} error={error} />
        </form>
      </div>
    </section>
  );
};

export default ContactUs;
