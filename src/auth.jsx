import { createContext, useCallback, useContext, useEffect, useState } from "react";
import { apiRequest, getToken, setToken, setUnauthorizedHandler } from "./api.js";

const AuthContext = createContext(null);

// Tracks the signed-in user. status: "loading" | "setup" | "signed-out" | "signed-in" | "offline"
export function AuthProvider({ children }) {
  const [status, setStatus] = useState("loading");
  const [user, setUser] = useState(null);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");

  const signOutLocal = useCallback((message = "") => {
    setToken(null);
    setUser(null);
    setNotice(message);
    setStatus("signed-out");
  }, []);

  const check = useCallback(async () => {
    setStatus("loading");
    setError("");
    try {
      if (getToken()) {
        try {
          setUser(await apiRequest("/api/auth/me"));
          setStatus("signed-in");
          return;
        } catch (err) {
          if (err.status !== 401) throw err;
          setToken(null);
        }
      }
      const { setup_required } = await apiRequest("/api/auth/status");
      setStatus(setup_required ? "setup" : "signed-out");
    } catch (err) {
      setError(err.message);
      setStatus("offline");
    }
  }, []);

  useEffect(() => {
    setUnauthorizedHandler(() => signOutLocal("Sesi anda telah tamat. Sila log masuk semula."));
    check();
  }, [check, signOutLocal]);

  async function signIn(username, password) {
    const result = await apiRequest("/api/auth/login", { method: "POST", body: { username, password } });
    setToken(result.token);
    setUser(result.user);
    setNotice("");
    setStatus("signed-in");
  }

  async function setup(fields) {
    const result = await apiRequest("/api/auth/setup", { method: "POST", body: fields });
    setToken(result.token);
    setUser(result.user);
    setStatus("signed-in");
  }

  async function signOut() {
    try {
      await apiRequest("/api/auth/logout", { method: "POST" });
    } catch {
      // Sign out locally even if the server can't be reached.
    }
    signOutLocal();
  }

  return (
    <AuthContext.Provider
      value={{ status, user, notice, error, retry: check, signIn, setup, signOut, setUser, isAdmin: user?.role === "ADMIN" }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  return useContext(AuthContext);
}
