import React from "react";
import "../styles/footer.css";
import {
  MapPin,
  Phone,
  Mail,
  Facebook,
  Instagram,
  Linkedin,
} from "lucide-react";

const Footer = () => {
  return (
    <footer className="footer-wrapper" itemScope itemType="https://schema.org/Organization">
      
      {/* ================= MAIN CONTENT =============== */}
      <div className="footer-container">

        {/* ========== COL 1: LOGO + ABOUT ========= */}
        <div className="footer-col">
          <img
            src="/logo.webp"
            alt="Coaching Promo - Custom Merchandise Supplier for Institutes"
            className="footer-logo"
            itemProp="logo"
            width={160}
            height={70}
            decoding="async"
            loading="lazy"
          />

          <p className="footer-text" itemProp="description">
            Coaching Promo supplies
            <strong> custom T-shirts, hoodies, student kits, event merchandise, diaries, bottles and trophies</strong>{" "}
            for coaching institutes, schools, colleges and universities. We help education teams plan useful products with consistent custom branding.
          </p>
        </div>

        {/* ========== COL 2: QUICK LINKS ========= */}
        <div className="footer-col">
          <h4 className="footer-heading">Quick Links</h4>
          <ul>
            <li><a href="/" title="Coaching Promo Home">Home</a></li>
            <li><a href="/categories/apparel-accessories" title="Browse custom products">Browse Products</a></li>
            <li><a href="/blogs" title="Branding & Merchandise Blogs">Blogs</a></li>
            <li><a href="/institutes" title="Coaching institute directory">Institute Directory</a></li>
            <li><a href="/institutes/register" title="List your institute on CoachingPromo for free">Register Your Institute (Free)</a></li>
            <li><a href="/about" title="About Coaching Promo">About Us</a></li>
            <li>
              <a
                href="/contact"
                title="Contact Coaching Promo – Enquiry & Support"
              >
                Contact Us
              </a>
            </li>
            <li><a href="/solutions/student-welcome-kits">Student Welcome Kits</a></li>
            <li><a href="/solutions/design-your-own-t-shirt">Design Your Own T-Shirt</a></li>
            <li><a href="/new-year-collection">New Year &amp; Winter Collection</a></li>
            <li><a href="/industries/colleges-universities">College Merchandise</a></li>
          </ul>
        </div>

        {/* ========== COL 3: POPULAR CATEGORIES ========= */}
        <div className="footer-col">
          <h4 className="footer-heading">Popular Categories</h4>
          <ul>
            <li>
              <a href="/apparel-accessories/polo-t-shirts" title="Custom Printed T-Shirts for Institutes">
                Custom T-Shirts
              </a>
            </li>
            <li>
              <a href="/custom-hoodies-for-coaching-institutes" title="Custom Hoodies for Coaching Institutes in Bulk">
                Custom Institute Hoodies
              </a>
            </li>
            <li>
              <a href="/promotional-items/diary-set" title="Branded Diaries & Gift Sets">
                New Year Diaries
              </a>
            </li>
            <li>
              <a href="/promotional-items/water-bottle" title="Branded Water Bottles & Sippers">
                Bottles & Sippers
              </a>
            </li>
          </ul>
        </div>

        {/* ========== COL 4: CONTACT ========= */}
        <div className="footer-col" itemProp="contactPoint" itemScope itemType="https://schema.org/ContactPoint">
          <h4 className="footer-heading">Contact Us</h4>

          <p className="contact-item" itemProp="address" itemScope itemType="https://schema.org/PostalAddress">
            <MapPin size={18} />
            <span itemProp="addressLocality">Delhi</span>, India
          </p>

          <p className="contact-item">
            <Phone size={18} />
            <a href="tel:+918750708222" itemProp="telephone">+91 8750708222</a>
          </p>

          <p className="contact-item">
            <Mail size={18} />
            <a href="mailto:sales@coachingpromo.in" itemProp="email">
              sales@coachingpromo.in
            </a>
          </p>

          <div className="social-icons-1">
            <a href="https://www.facebook.com/profile.php?id=61578398193650" title="Coaching Promo Facebook" aria-label="CoachingPromo on Facebook" target="_blank" rel="noopener noreferrer">
              <Facebook size={20} />
            </a>
            <a href="https://www.instagram.com/coachingpromo.in/" title="Coaching Promo Instagram" aria-label="CoachingPromo on Instagram" target="_blank" rel="noopener noreferrer">
              <Instagram size={20} />
            </a>
            <a href="https://www.linkedin.com/company/110923935/" title="Coaching Promo LinkedIn" aria-label="CoachingPromo on LinkedIn" target="_blank" rel="noopener noreferrer">
              <Linkedin size={20} />
            </a>
          </div>
        </div>

      </div>

      {/* ================= PARTNERS =============== */}
      <div className="footer-col footer-partners">
        {/* <h4 className="footer-heading partners-heading">Trusted Marketplace Partners</h4> */}

        <div className="partners-logos">
          <a
            href="https://www.indiamart.com/"
            target="_blank"
            rel="noopener noreferrer"
            className="partner-logo-box"
            title="Coaching Promo on IndiaMART"
          >
            <img 
              src="/partners/indiamart.webp" 
              alt="IndiaMART Supplier - Coaching Promo"
              width={140}
              height={57}
              loading="lazy"
              decoding="async"
            />
          </a>

          <a
            href="https://www.tradeindia.com/"
            target="_blank"
            rel="noopener noreferrer"
            className="partner-logo-box"
            title="Coaching Promo on TradeIndia"
          >
            <img 
              src="/partners/tradeindia.webp" 
              alt="TradeIndia Supplier - Coaching Promo"
              width={140}
              height={36}
              loading="lazy"
              decoding="async"
            />
          </a>

          {/* <a
            href="https://www.justdial.com/"
            target="_blank"
            rel="noopener noreferrer"
            className="partner-logo-box"
            title="Coaching Promo on JustDial"
          >
            <img src="/partners/justdial.webp" alt="JustDial Business Listing - Coaching Promo" />
          </a> */}
        </div>
      </div>

      {/* ================= FOOTER BOTTOM =============== */}
      <div className="footer-bottom">
        <p>© {new Date().getFullYear()} Coaching Promo • All Rights Reserved.</p>
        <nav className="ds-footer-legal" aria-label="Company">
          <a href="/about">About</a>
          <a href="/contact">Contact</a>
          <a href="https://mfglobalservices.com/careers">Careers</a>
          <a href="/blogs">Blog</a>
        </nav>

      </div>

    </footer>
  );
};

export default Footer;
