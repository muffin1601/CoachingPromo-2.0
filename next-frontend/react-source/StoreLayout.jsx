
import React, { Suspense, lazy, useEffect, useState } from "react";
import { useLocation, useNavigate } from "@/lib/react-router";
import Navbar from "./components/Navbar";
import Footer from "./components/Footer";
import SupplyCities from "./components/SupplyCities";
import dynamic from "next/dynamic";
const Chatbot = dynamic(() => import("./components/Chatbot/Chatbot"), { ssr: false });
const LeadFormModal = lazy(() => import("./components/LeadFormModal"));
const FloatingButtons = lazy(() => import("./components/FloatingButtons"));
const APP_SCREENS = ["/login", "/register", "/forgot-password", "/resetpassword", "/profile", "/favorites", "/cart", "/checkout", "/customize", "/institute-dashboard", "/institutes/login", "/institutes/register"];

// Holds the page inside <main>. Keep it: the page can arrive a moment after the
// scripts start, and when an HTML element waits for it directly, React matches
// that element twice, gives up (error #418) and rebuilds the whole page, losing
// anything already typed. A component in between is safe to wait in.
const PageContent = ({ children }) => children;

const LayoutWrapper = ({ children }) => {
  const location = useLocation();
  const navigate = useNavigate();
  const isAdmin = location.pathname.startsWith("/admin");
  // Task-focused screens (sign-in, dashboards, cart, enquiry, designer) keep the
  // store header and footer but skip the long city list and the chat widget.
  const isAppScreen = APP_SCREENS.some((prefix) => location.pathname === prefix || location.pathname.startsWith(`${prefix}/`));
  const [isLeadFormOpen, setIsLeadFormOpen] = useState(false);
  const [showDeferredUi, setShowDeferredUi] = useState(false);

  useEffect(() => {
    if (isAdmin) {
      setShowDeferredUi(false);
      return undefined;
    }

    let timeoutId;
    const triggerEvents = ["pointerdown", "keydown", "touchstart", "scroll"];
    const showUi = () => {
      setShowDeferredUi(true);
      triggerEvents.forEach((eventName) => {
        window.removeEventListener(eventName, showUi);
      });
      if (timeoutId) {
        window.clearTimeout(timeoutId);
      }
    };

    triggerEvents.forEach((eventName) => {
      window.addEventListener(eventName, showUi, {
        passive: true,
        once: true,
      });
    });
    timeoutId = window.setTimeout(showUi, 15000);

    return () => {
      triggerEvents.forEach((eventName) => {
        window.removeEventListener(eventName, showUi);
      });
      if (timeoutId) {
        window.clearTimeout(timeoutId);
      }
    };
  }, [isAdmin, location.pathname]);


  return (
    <>
      {!isAdmin && (
        <>
          {/* {location.pathname === "/" && (
            <OfferModal onBannerClick={() => setIsLeadFormOpen(true)} />
          )} */}
          {isLeadFormOpen && <Suspense fallback={null}><LeadFormModal
            isOpen
            onClose={() => setIsLeadFormOpen(false)}
            onSuccess={() => {
              setIsLeadFormOpen(false);
              navigate("/offers");
            }}
          /></Suspense>}
          <Navbar />
        </>
      )}

      <main id="main-content" role="main">
        <PageContent>{children}</PageContent>
      </main>

      {!isAdmin && !isAppScreen && <SupplyCities />}
      {!isAdmin && <Footer />}
      {!isAdmin && !isAppScreen && showDeferredUi && (
        <Suspense fallback={null}>
          <Chatbot />
        </Suspense>
      )}
      {!isAdmin && showDeferredUi && (
        <Suspense fallback={null}>
          <FloatingButtons />
        </Suspense>
      )}
    </>
  );
};


export default LayoutWrapper;
