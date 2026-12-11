import axios from "axios";

// Axios instance for admin screens: every request carries the admin's bearer
// token, which the backend's protect/admin middleware now requires.
const adminHttp = axios.create();

adminHttp.interceptors.request.use((config) => {
  try {
    const token = JSON.parse(localStorage.getItem("userInfo") || "null")?.token;
    if (token) config.headers = { ...config.headers, Authorization: `Bearer ${token}` };
  } catch {
    /* no stored session */
  }
  return config;
});

// An expired or invalid session sends the admin back to the login page.
adminHttp.interceptors.response.use(undefined, (error) => {
  if (error?.response?.status === 401 && typeof window !== "undefined") {
    localStorage.removeItem("userInfo");
    window.location.href = "/login?session=expired";
  }
  return Promise.reject(error);
});

export default adminHttp;
