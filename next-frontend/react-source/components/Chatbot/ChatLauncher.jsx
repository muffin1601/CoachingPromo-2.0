import { useEffect, useState } from "react";
import { MessageCircle, X } from "lucide-react";
import "./chatlauncher.css";

// The teaser bubble is shown at most once per browser session, closes itself
// after a few seconds and is never shown on small screens, so it does not sit
// on top of page content, forms or product actions.
const TEASER_KEY = "cpChatTeaserSeen";

const ChatLauncher = ({ onClick, isOpen }) => {
  const [teaser, setTeaser] = useState(false);

  useEffect(() => {
    let seen = false;
    try { seen = sessionStorage.getItem(TEASER_KEY) === "1"; } catch { /* storage unavailable */ }
    if (seen || !window.matchMedia("(min-width: 900px)").matches) return undefined;
    setTeaser(true);
    try { sessionStorage.setItem(TEASER_KEY, "1"); } catch { /* storage unavailable */ }
    const timer = window.setTimeout(() => setTeaser(false), 8000);
    return () => window.clearTimeout(timer);
  }, []);

  const showTeaser = teaser && !isOpen;

  return (
    <div className="chat-launcher-wrapper">
      {showTeaser && (
        <div className="chat-launcher-bubble" role="status">
          <button type="button" className="launcher-text" onClick={onClick}>
            Need help planning a bulk order?
          </button>
          <button type="button" className="launcher-dismiss" aria-label="Dismiss chat message" onClick={() => setTeaser(false)}>
            <X size={14} aria-hidden="true" />
          </button>
        </div>
      )}

      <button type="button" className="chat-launcher" aria-label="Chat with our sales team" aria-expanded={isOpen} onClick={onClick}>
        <img
          src="/agent-96.webp"
          alt=""
          className="launcher-avatar"
          loading="lazy"
          decoding="async"
          width={54}
          height={54}
          sizes="54px"
        />
        <span className="launcher-icon" aria-hidden="true">
          <MessageCircle size={14} strokeWidth={1.8} />
        </span>
      </button>
    </div>
  );
};

export default ChatLauncher;
