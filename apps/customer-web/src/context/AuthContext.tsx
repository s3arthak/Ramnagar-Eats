import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { signOut } from "firebase/auth";
import { api, ApiError, getToken, setToken, setUnauthorizedHandler } from "../lib/api";
import { getFirebaseAuth } from "../lib/firebase";
import { autoEnablePushOnFirstInteraction, startForegroundPushListener, syncPushToken, unregisterPushForSignOut } from "../lib/push";
import { disconnectSocket } from "../lib/socket";
import type { User } from "../lib/types";

interface AuthState {
  user: User | null;
  loading: boolean;
  verifyOtp: (email: string, code: string) => Promise<{ token?: string; user?: User; regToken?: string; isNew: boolean }>;
  register: (data: { email: string; regToken: string; name: string; phone?: string; role?: "CUSTOMER" | "RESTAURANT"; googleId?: string }) => Promise<User>;
  signInWithFirebase: (idToken: string) => Promise<{ token: string; user: User; isNew: boolean }>;
  setSession: (token: string, user: User) => void;
  updateMe: (data: { name?: string; phone?: string; avatar?: string }) => Promise<User>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthState | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);

  // A 401 from any authenticated request clears local session state. The route
  // guard then opens sign-in and preserves the current destination.
  useEffect(() => {
    setUnauthorizedHandler(() => {
      setToken(null);
      setUser(null);
      disconnectSocket();
    });
    return () => setUnauthorizedHandler(null);
  }, []);

  useEffect(() => {
    let active = true;
    async function hydrate() {
      const savedToken = getToken();
      if (savedToken) {
        try {
          const data = await api.get<{ user: User }>("/auth/me", savedToken);
          if (active) {
            setUser(data.user);
            setLoading(false);
          }
          return;
        } catch (caught) {
          if (caught instanceof ApiError && caught.status === 401) {
            setToken(null);
          } else {
            // Network/server failures must not discard a possibly valid session.
            if (active) setLoading(false);
            return;
          }
        }
      }

      // No usable app token: if Firebase still has a persisted customer session,
      // exchange its fresh ID token for an app session without another OTP.
      const firebaseAuth = getFirebaseAuth();
      if (firebaseAuth) {
        try {
          await firebaseAuth.authStateReady();
          const firebaseUser = firebaseAuth.currentUser;
          if (firebaseUser) {
            const idToken = await firebaseUser.getIdToken();
            const data = await api.post<{ token: string; user: User }>("/auth/firebase", { idToken }, null);
            if (active) {
              setToken(data.token);
              setUser(data.user);
            }
          }
        } catch {
          // Firebase is missing/disabled or the session is invalid; stay signed out.
        }
      }
      if (active) setLoading(false);
    }
    void hydrate();
    return () => {
      active = false;
    };
  }, []);

  const userId = user?.id;
  useEffect(() => {
    if (!userId) return;
    startForegroundPushListener();
    void syncPushToken();
    // Default-on notifications: ask/register on the first tap after sign-in.
    return autoEnablePushOnFirstInteraction();
  }, [userId]);

  const verifyOtp = async (email: string, code: string) => {
    const data = await api.post<{ token?: string; user?: User; regToken?: string; isNew: boolean }>("/auth/verify-otp", { email, code, role: "CUSTOMER" });
    if (data.token && data.user) {
      setToken(data.token);
      setUser(data.user);
    }
    return data;
  };

  const register = async (values: { email: string; regToken: string; name: string; phone?: string; role?: "CUSTOMER" | "RESTAURANT"; googleId?: string }) => {
    const data = await api.post<{ token: string; user: User }>("/auth/register", { ...values, role: values.role ?? "CUSTOMER" });
    setToken(data.token);
    setUser(data.user);
    return data.user;
  };

  const signInWithFirebase = async (idToken: string) => {
    const data = await api.post<{ token: string; user: User; isNew?: boolean }>("/auth/firebase", { idToken });
    setToken(data.token);
    setUser(data.user);
    return { token: data.token, user: data.user, isNew: Boolean(data.isNew) };
  };

  const setSession = (token: string, user: User) => {
    setToken(token);
    setUser(user);
  };

  const updateMe = async (data: { name?: string; phone?: string; avatar?: string }) => {
    const result = await api.patch<{ user: User }>("/auth/me", data);
    setUser(result.user);
    return result.user;
  };

  const logout = async () => {
    // Remove this device's FCM token while the session is still authenticated.
    await unregisterPushForSignOut();
    try {
      await api.post("/auth/logout");
    } catch {
      /* token is discarded regardless */
    }
    const firebaseAuth = getFirebaseAuth();
    if (firebaseAuth?.currentUser) {
      await signOut(firebaseAuth).catch(() => undefined);
    }
    setToken(null);
    setUser(null);
    disconnectSocket();
  };

  return <AuthContext.Provider value={{ user, loading, verifyOtp, register, signInWithFirebase, setSession, updateMe, logout }}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthState {
  const value = useContext(AuthContext);
  if (!value) throw new Error("useAuth must be used inside AuthProvider");
  return value;
}
