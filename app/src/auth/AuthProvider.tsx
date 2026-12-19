import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { api, setUnauthorizedHandler, TOKEN_KEY } from '@/api/client';
import { storage } from '@/lib/storage';

type Status = 'loading' | 'authenticated' | 'anonymous';
type Ctx = {
  status: Status;
  login(identifier: string, password: string): Promise<void>;
  register(name: string, email: string, password: string): Promise<{ otp?: string }>;
  verifyOtp(email: string, otp: string): Promise<void>;
  logout(): Promise<void>;
};

const AuthContext = createContext<Ctx | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<Status>('loading');

  const logout = useCallback(async () => {
    await storage.remove(TOKEN_KEY);
    setStatus('anonymous');
  }, []);

  useEffect(() => {
    storage.get(TOKEN_KEY).then((t) => setStatus(t ? 'authenticated' : 'anonymous'));
    setUnauthorizedHandler(() => void logout());
    return () => setUnauthorizedHandler(null);
  }, [logout]);

  const value = useMemo<Ctx>(() => ({
    status,
    async login(identifier, password) {
      const r = await api.post('/auth/login', { identifier, password });
      await storage.set(TOKEN_KEY, r.data.token);
      setStatus('authenticated');
    },
    async register(name, email, password) {
      const r = await api.post('/auth/register', { name, email, password });
      return { otp: r.data.data?.otp };
    },
    async verifyOtp(email, otp) {
      await api.post('/auth/verify-otp', { email, otp });
    },
    logout,
  }), [status, logout]);

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const c = useContext(AuthContext);
  if (!c) throw new Error('useAuth di luar AuthProvider');
  return c;
}
