import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { useAuth } from '../auth/AuthContext';
import { Icon } from './Icon';

/** Định dạng số mili giây còn lại thành HH:MM:SS. */
export function formatCountdown(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  return [h, m, s].map((n) => String(n).padStart(2, '0')).join(':');
}

/** Dải đếm ngược thời hạn mật khẩu admin. Về 0 thì khoá CMS, bắt đổi mật khẩu. */
export function PasswordCountdown() {
  const { user, markPasswordExpired } = useAuth();
  const expiresAt = user?.password_expires_at ? Date.parse(user.password_expires_at) : NaN;
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    if (Number.isNaN(expiresAt) || user?.password_expired) return;
    const id = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [expiresAt, user?.password_expired]);

  const left = expiresAt - now;
  useEffect(() => {
    if (!Number.isNaN(expiresAt) && left <= 0) markPasswordExpired();
  }, [left, expiresAt, markPasswordExpired]);

  // Hết hạn thì trang Tài khoản đã có thông báo riêng, không cần dải này nữa.
  if (Number.isNaN(expiresAt) || user?.password_expired || left <= 0) return null;
  const urgent = left < 3600 * 1000;

  return (
    <div className={`pw-countdown${urgent ? ' is-urgent' : ''}`} role="status" aria-live={urgent ? 'polite' : 'off'}>
      <Icon name="lock" size={15} />
      <span>
        Mật khẩu hết hạn sau <strong className="pw-countdown-time">{formatCountdown(left)}</strong>
      </span>
      <Link to="/account" className="pw-countdown-link">
        Đổi mật khẩu
      </Link>
    </div>
  );
}
