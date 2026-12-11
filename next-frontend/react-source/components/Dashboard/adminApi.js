// Shared helpers for admin screens.
export const apiPath = process.env.NEXT_PUBLIC_API_PATH || "/api";

// Bearer token for routes guarded by protect/admin middleware. Sent on every
// admin request so screens keep working once all admin routes require it.
export function authConfig() {
  try {
    const token = JSON.parse(localStorage.getItem("userInfo") || "null")?.token;
    return token ? { headers: { Authorization: `Bearer ${token}` } } : {};
  } catch {
    return {};
  }
}

export const formatDate = (value) => {
  if (!value) return "—";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "—" : date.toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" });
};
