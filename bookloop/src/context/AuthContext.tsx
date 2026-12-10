import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import { apiFetch, setAuthToken, type AuthUser } from '../lib/api';

interface AuthContextValue {
  user: AuthUser | null;
  profile: Record<string, any> | null;
  needsAdminSetup: boolean;
  requiresSetupPasscode: boolean;
  loading: boolean;
  unreadNotifications: number;
  refreshAuth: () => Promise<void>;
  refreshNotifications: () => Promise<void>;
  loginWithToken: (token: string, user: AuthUser, profile: Record<string, any> | null) => void;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [profile, setProfile] = useState<Record<string, any> | null>(null);
  const [needsAdminSetup, setNeedsAdminSetup] = useState(false);
  const [requiresSetupPasscode, setRequiresSetupPasscode] = useState(false);
  const [loading, setLoading] = useState(true);
  const [unreadNotifications, setUnreadNotifications] = useState(0);

  const refreshNotifications = useCallback(async () => {
    try {
      const data = await apiFetch<{ unreadCount: number }>('/api/auth/notifications');
      setUnreadNotifications(data.unreadCount || 0);
    } catch {
      setUnreadNotifications(0);
    }
  }, []);

  const refreshAuth = useCallback(async () => {
    try {
      const status = await apiFetch<{
        needsAdminSetup: boolean;
        requiresSetupPasscode: boolean;
        user: AuthUser | null;
        profile: Record<string, any> | null;
      }>('/api/auth/status');
      setNeedsAdminSetup(status.needsAdminSetup);
      setRequiresSetupPasscode(status.requiresSetupPasscode);
      setUser(status.user);
      setProfile(status.profile);
      if (status.user) {
        await refreshNotifications();
      } else {
        setUnreadNotifications(0);
      }
    } catch {
      setUser(null);
      setProfile(null);
    } finally {
      setLoading(false);
    }
  }, [refreshNotifications]);

  useEffect(() => {
    refreshAuth();
  }, [refreshAuth]);

  const loginWithToken = useCallback(
    (token: string, nextUser: AuthUser, nextProfile: Record<string, any> | null) => {
      setAuthToken(token);
      setUser(nextUser);
      setProfile(nextProfile);
      if (nextUser.role === 'admin') {
        setNeedsAdminSetup(false);
      }
      refreshNotifications();
    },
    [refreshNotifications]
  );

  const logout = useCallback(async () => {
    try {
      await apiFetch('/api/auth/logout', { method: 'POST' });
    } catch {
      // Ignore network errors on logout
    }
    setAuthToken(null);
    setUser(null);
    setProfile(null);
    setUnreadNotifications(0);
  }, []);

  return (
    <AuthContext.Provider
      value={{
        user,
        profile,
        needsAdminSetup,
        requiresSetupPasscode,
        loading,
        unreadNotifications,
        refreshAuth,
        refreshNotifications,
        loginWithToken,
        logout,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}
