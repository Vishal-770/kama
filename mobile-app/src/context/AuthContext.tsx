import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from "react";
import {
  apiRequest,
  clearStoredTokens,
  getStoredTokens,
  storeTokens,
} from "@/lib/api";
import type { Profile, Tokens, UserProfile } from "@/types/api";

interface AuthContextValue {
  user: UserProfile | null;
  isHydrating: boolean;
  isAuthenticated: boolean;
  login: (identifier: string, password: string) => Promise<void>;
  register: (
    username: string,
    email: string,
    password: string
  ) => Promise<void>;
  logout: () => Promise<void>;
  logoutAll: () => Promise<void>;
  refreshProfile: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<UserProfile | null>(null);
  const [isHydrating, setIsHydrating] = useState(true);

  const refreshProfile = useCallback(async () => {
    const profile = await apiRequest<UserProfile>("/users/me");
    setUser(profile);
  }, []);

  useEffect(() => {
    const { accessToken, refreshToken } = getStoredTokens();
    if (!accessToken && !refreshToken) {
      setIsHydrating(false);
      return;
    }

    refreshProfile()
      .catch(() => {
        clearStoredTokens();
        setUser(null);
      })
      .finally(() => {
        setIsHydrating(false);
      });
  }, [refreshProfile]);

  const login = useCallback(
    async (identifier: string, password: string) => {
      const tokens = await apiRequest<Tokens>("/auth/login", {
        method: "POST",
        body: { identifier: identifier.trim(), password },
        skipAuth: true,
      });
      storeTokens(tokens);
      await refreshProfile();
    },
    [refreshProfile]
  );

  const register = useCallback(
    async (username: string, email: string, password: string) => {
      await apiRequest<Profile>("/auth/register", {
        method: "POST",
        body: { username: username.trim(), email: email.trim(), password },
        skipAuth: true,
      });
      await login(username.trim(), password);
    },
    [login]
  );

  const logout = useCallback(async () => {
    const { refreshToken } = getStoredTokens();
    try {
      await apiRequest<void>("/auth/logout", {
        method: "POST",
        body: refreshToken ? { refresh_token: refreshToken } : {},
      });
    } catch {
      // Clear local session even if server session already expired
    } finally {
      clearStoredTokens();
      setUser(null);
    }
  }, []);

  const logoutAll = useCallback(async () => {
    try {
      await apiRequest<void>("/auth/logout-all", { method: "POST" });
    } finally {
      clearStoredTokens();
      setUser(null);
    }
  }, []);

  return (
    <AuthContext.Provider
      value={{
        user,
        isHydrating,
        isAuthenticated: user !== null,
        login,
        register,
        logout,
        logoutAll,
        refreshProfile,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error("useAuth must be used inside AuthProvider");
  }
  return ctx;
}
