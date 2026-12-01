import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { config } from '../config.js';
import { AppError, badRequest, unauthorized } from '../utils/errors.js';

/** SQLite datetime('now') là giờ UTC dạng 'YYYY-MM-DD HH:MM:SS'. */
function parseSqliteUtc(v) {
  if (!v) return null;
  const t = Date.parse(String(v).replace(' ', 'T') + (/[zZ]|[+-]\d\d:?\d\d$/.test(v) ? '' : 'Z'));
  return Number.isNaN(t) ? null : t;
}

/** Thông tin hạn mật khẩu gửi cho CMS để đếm ngược. */
export function passwordStatus(user, now = Date.now()) {
  const hours = config.passwordMaxAgeHours;
  if (!hours || hours <= 0) return { password_expires_at: null, password_expired: false };
  // Không rõ lần đổi gần nhất thì coi như đã hết hạn (an toàn hơn).
  const changed = parseSqliteUtc(user?.password_changed_at) ?? 0;
  const expires = changed + hours * 3600 * 1000;
  return { password_expires_at: new Date(expires).toISOString(), password_expired: now >= expires };
}

export const passwordExpired = () =>
  new AppError(403, 'PASSWORD_EXPIRED', 'Mật khẩu đã hết hạn, vui lòng đổi mật khẩu mới để tiếp tục');

const publicUser = (u) => ({ id: u.id, username: u.username, full_name: u.full_name, ...passwordStatus(u) });

export function createAuthService({ admins }) {
  return {
    async login(username, password) {
      if (!username || !password) throw badRequest('Vui lòng nhập tên đăng nhập và mật khẩu');
      const user = admins.findByUsername(String(username).trim());
      // So sánh cả khi không có user để thời gian phản hồi tương đương.
      const ok = await bcrypt.compare(String(password), user?.password_hash ?? '$2b$10$invalidinvalidinvalidinvalidinvalidinvalidinvalidinva');
      if (!user || !ok) throw unauthorized('Tên đăng nhập hoặc mật khẩu không đúng');
      const token = jwt.sign({ sub: user.id, username: user.username }, config.jwtSecret, { expiresIn: config.jwtExpiresIn });
      return { token, user: publicUser(user) };
    },
    verify(token) {
      try {
        const payload = jwt.verify(token, config.jwtSecret);
        const user = admins.findById(Number(payload.sub));
        if (!user) throw new Error('gone');
        return publicUser(user);
      } catch {
        throw unauthorized();
      }
    },
    async changePassword(userId, currentPassword, newPassword) {
      const user = admins.findByUsername(admins.findById(userId).username);
      if (!(await bcrypt.compare(String(currentPassword ?? ''), user.password_hash))) throw badRequest('Mật khẩu hiện tại không đúng', { current_password: 'Mật khẩu hiện tại không đúng' });
      if (!newPassword || String(newPassword).length < 8) throw badRequest('Mật khẩu mới phải có ít nhất 8 ký tự', { new_password: 'Ít nhất 8 ký tự' });
      if (await bcrypt.compare(String(newPassword), user.password_hash)) throw badRequest('Mật khẩu mới phải khác mật khẩu hiện tại', { new_password: 'Phải khác mật khẩu hiện tại' });
      admins.updatePassword(userId, await bcrypt.hash(String(newPassword), 10));
    },
    hashPassword: (pw) => bcrypt.hash(pw, 10),
  };
}
