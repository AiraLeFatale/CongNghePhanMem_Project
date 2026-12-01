import { unauthorized } from '../utils/errors.js';
import { passwordExpired } from '../services/authService.js';

// Khi mật khẩu đã hết hạn, chỉ cho xem thông tin tài khoản và đổi mật khẩu.
const ALLOWED_WHEN_EXPIRED = new Set(['GET /me', 'POST /me/password']);

export const requireAdmin = (authService) => (req, _res, next) => {
  const header = req.get('authorization') || '';
  const [scheme, token] = header.split(' ');
  if (scheme !== 'Bearer' || !token) return next(unauthorized());
  req.admin = authService.verify(token);
  if (req.admin.password_expired && !ALLOWED_WHEN_EXPIRED.has(`${req.method} ${req.path}`)) return next(passwordExpired());
  next();
};
