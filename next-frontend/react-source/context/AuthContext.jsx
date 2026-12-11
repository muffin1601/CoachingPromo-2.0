/* eslint-disable react-refresh/only-export-components */
import React, { createContext, useState, useEffect, useContext } from "react";

export const AuthContext = createContext();

export const useAuth = () => {
  return useContext(AuthContext);
};

export const AuthProvider = ({ children }) => {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    // Check if user info is in localStorage
    const storedUser = localStorage.getItem("userInfo");
    if (storedUser) {
      setUser(JSON.parse(storedUser));
    }
    setLoading(false);
  }, []);

  const loginUser = async (email, password) => {
    try {
      const response = await fetch(
        `${(process.env.NEXT_PUBLIC_API_BASE_URL || "") || ""}/api/users/login`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ email, password }),
        }
      );
      const data = await response.json();

      if (!response.ok) {
        throw new Error(data?.message || "Login failed");
      }

      setUser(data);
      localStorage.setItem("userInfo", JSON.stringify(data));
      // In a real app we would consider storing the token more securely
      return { success: true };
    } catch (error) {
      return {
        success: false,
        message: error.message || "Login failed",
      };
    }
  };

  const registerUser = async (name, email, password) => {
    try {
      const response = await fetch(
        `${(process.env.NEXT_PUBLIC_API_BASE_URL || "") || ""}/api/users/register`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ name, email, password }),
        }
      );
      const data = await response.json();

      if (!response.ok) {
        throw new Error(data?.message || "Registration failed");
      }

      setUser(data);
      localStorage.setItem("userInfo", JSON.stringify(data));
      return { success: true };

    } catch (error) {
      return {
        success: false,
        message: error.message || "Registration failed",
      };
    }
  };


  const logoutUser = () => {
    setUser(null);
    localStorage.removeItem("userInfo");
  };

  // Replace the stored session after a profile update (the API returns a fresh token).
  const updateUser = (data) => {
    setUser(data);
    localStorage.setItem("userInfo", JSON.stringify(data));
    if (data?.token) localStorage.setItem("token", data.token);
  };

  return (
    <AuthContext.Provider value={{ user, loading, loginUser, registerUser, logoutUser, updateUser }}>
      {children}
    </AuthContext.Provider>
  );
};
