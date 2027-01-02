import React, { createContext, useContext, useEffect, useState, useCallback } from 'react';
import { authApi, getToken, saveToken } from '@/services/api';
import { clearResumeCache, setCacheUserId } from '@/utils/resumeCache';
import { clearJdImageCache } from '@/utils/jdImageCache';
import type { GmailInfo, UserProfile } from '@/types';

interface AuthContextValue {
  user: UserProfile | null;
  gmail: GmailInfo;
  loading: boolean;
  login: (email: string, password: string) => Promise<void>;
  register: (name: string, email: string, password: string) => Promise<void>;
  logout: () => Promise<void>;
  refreshUser: () => Promise<void>;
  setUser: React.Dispatch<React.SetStateAction<UserProfile | null>>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<UserProfile | null>(null);
  const [gmail, setGmail] = useState<GmailInfo>({ connected: false });
  const [loading, setLoading] = useState(true);

  const refreshUser = useCallback(async () => {
    try {
      const data = await authApi.me();
      setCacheUserId(data.user.id);
      setUser(data.user);
      setGmail(data.gmail || { connected: false });
    } catch {
      saveToken(null);
      setCacheUserId(null);
      setUser(null);
      setGmail({ connected: false });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (getToken()) {
      refreshUser();
    } else {
      // Also check cookie session silently
      authApi
        .me()
        .then((data) => {
          setCacheUserId(data.user.id);
          setUser(data.user);
          setGmail(data.gmail || { connected: false });
        })
        .catch(() => {
          setUser(null);
        })
        .finally(() => setLoading(false));
    }
  }, [refreshUser]);

  const login = async (email: string, password: string) => {
    const data = await authApi.login({ email, password });
    saveToken(data.token);
    setCacheUserId(data.user.id);
    setUser(data.user);
    await refreshUser();
  };

  const register = async (name: string, email: string, password: string) => {
    const data = await authApi.register({ name, email, password });
    saveToken(data.token);
    setCacheUserId(data.user.id);
    setUser(data.user);
    await refreshUser();
  };

  const logout = async () => {
    try {
      await authApi.logout();
    } catch {
      // clear local session regardless
    }
    saveToken(null);
    await clearResumeCache();
    await clearJdImageCache();
    setUser(null);
    setGmail({ connected: false });
  };

  return (
    <AuthContext.Provider
      value={{ user, gmail, loading, login, register, logout, refreshUser, setUser }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
