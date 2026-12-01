import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Navigate, useLocation, useNavigate } from 'react-router';
import { api, setPasswordExpiredHandler, setUnauthorizedHandler } from '../lib/api';
import { tokenStore } from '../lib/storage';
import type { AdminUser } from '../lib/types';
import { useToast } from '../components/Toast';

interface AuthState {
  user: AdminUser | null;
  token: string | null;
  login: (username: string, password: string) => Promise<void>;
  logout: () => void;
  /** Lấy lại thông tin tài khoản (hạn mật khẩu) từ máy chủ. */
  refreshUser: () => Promise<void>;
  /** Đánh dấu mật khẩu đã hết hạn (đếm ngược về 0 hoặc máy chủ báo). */
  markPasswordExpired: () => void;
}

const AuthContext = createContext<AuthState | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [token, setToken] = useState<string | null>(() => tokenStore.getToken());
  const [user, setUser] = useState<AdminUser | null>(() => tokenStore.getUser<AdminUser>());
  const navigate = useNavigate();
  const location = useLocation();
  const toast = useToast();
  const locRef = useRef(location);
  locRef.current = location;
  const expiredNotified = useRef(false);

  const logout = useCallback(() => {
    tokenStore.clear();
    setToken(null);
    setUser(null);
    navigate('/login', { replace: true });
  }, [navigate]);

  useEffect(() => {
    setUnauthorizedHandler(() => {
      if (!tokenStore.getToken() && !token) return;
      tokenStore.clear();
      setToken(null);
      setUser(null);
      if (!expiredNotified.current) {
        expiredNotified.current = true;
        toast.error('Phiên đăng nhập đã hết hạn, vui lòng đăng nhập lại');
      }
      const here = locRef.current.pathname + locRef.current.search;
      navigate(`/login?next=${encodeURIComponent(here)}`, { replace: true });
    });
    return () => setUnauthorizedHandler(null);
  }, [navigate, toast, token]);

  const saveUser = useCallback((u: AdminUser) => {
    tokenStore.setUser(u);
    setUser(u);
  }, []);

  const markPasswordExpired = useCallback(() => {
    setUser((u) => {
      if (!u || u.password_expired) return u;
      const next = { ...u, password_expired: true };
      tokenStore.setUser(next);
      return next;
    });
  }, []);

  const refreshUser = useCallback(async () => {
    const res = await api.me();
    saveUser(res.user);
  }, [saveUser]);

  useEffect(() => {
    setPasswordExpiredHandler(markPasswordExpired);
    return () => setPasswordExpiredHandler(null);
  }, [markPasswordExpired]);

  // Mở lại CMS: lấy hạn mật khẩu mới nhất (bản lưu trong trình duyệt có thể cũ).
  useEffect(() => {
    if (token) refreshUser().catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token]);

  const login = useCallback(async (username: string, password: string) => {
    const res = await api.login(username, password);
    tokenStore.setToken(res.token);
    tokenStore.setUser(res.user);
    expiredNotified.current = false;
    setToken(res.token);
    setUser(res.user);
  }, []);

  const value = useMemo(
    () => ({ user, token, login, logout, refreshUser, markPasswordExpired }),
    [user, token, login, logout, refreshUser, markPasswordExpired],
  );
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthState {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth phải nằm trong AuthProvider');
  return ctx;
}

export function RequireAuth({ children }: { children: ReactNode }) {
  const { token, user } = useAuth();
  const location = useLocation();
  if (!token) {
    const next = location.pathname + location.search;
    return <Navigate to={next && next !== '/' ? `/login?next=${encodeURIComponent(next)}` : '/login'} replace />;
  }
  // Mật khẩu hết hạn: chỉ được ở trang Tài khoản để đổi mật khẩu.
  if (user?.password_expired && location.pathname !== '/account') {
    return <Navigate to="/account" replace />;
  }
  return <>{children}</>;
}
