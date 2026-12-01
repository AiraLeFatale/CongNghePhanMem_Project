import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startServer } from './helpers.js';

let s;
before(async () => { s = await startServer(); });
after(() => s.close());

test('đăng nhập đúng trả token', async () => {
  const r = await s.login();
  assert.equal(r.status, 200);
  assert.ok(r.body.token);
  assert.equal(r.body.user.username, 'admin');
  assert.equal(r.body.user.password_hash, undefined);
});

test('sai mật khẩu → 401', async () => {
  const r = await s.call('POST', '/auth/login', { username: 'admin', password: 'sai' }, { auth: false });
  assert.equal(r.status, 401);
});

test('thiếu thông tin → 400', async () => {
  const r = await s.call('POST', '/auth/login', {}, { auth: false });
  assert.equal(r.status, 400);
});

test('API admin chặn khi không có token', async () => {
  const r = await s.call('GET', '/admin/pois', undefined, { auth: false });
  assert.equal(r.status, 401);
});

test('token giả → 401', async () => {
  const res = await fetch(`${s.base}/admin/pois`, { headers: { Authorization: 'Bearer abc.def.ghi' } });
  assert.equal(res.status, 401);
});

test('đổi mật khẩu', async () => {
  await s.login();
  assert.equal((await s.call('POST', '/admin/me/password', { current_password: 'sai', new_password: 'matkhaumoi1' })).status, 400);
  assert.equal((await s.call('POST', '/admin/me/password', { current_password: 'admin123', new_password: 'ngan' })).status, 400);
  assert.equal((await s.call('POST', '/admin/me/password', { current_password: 'admin123', new_password: 'matkhaumoi1' })).status, 204);
  assert.equal((await s.login('admin', 'matkhaumoi1')).status, 200);
});

test('đăng nhập trả hạn mật khẩu 24 giờ', async () => {
  const s2 = await startServer();
  try {
    const r = await s2.login();
    const left = Date.parse(r.body.user.password_expires_at) - Date.now();
    assert.equal(r.body.user.password_expired, false);
    assert.ok(left > 23.9 * 3600e3 && left <= 24 * 3600e3, `còn ${left}ms`);
  } finally {
    await s2.close();
  }
});

test('mật khẩu quá 24 giờ → chặn API, chỉ cho đổi mật khẩu', async () => {
  const s2 = await startServer();
  try {
    s2.db.exec("UPDATE admin_user SET password_changed_at = datetime('now', '-25 hours')");
    const r = await s2.login();
    assert.equal(r.status, 200);
    assert.equal(r.body.user.password_expired, true);

    const blocked = await s2.call('GET', '/admin/pois');
    assert.equal(blocked.status, 403);
    assert.equal(blocked.body.error.code, 'PASSWORD_EXPIRED');

    const me = await s2.call('GET', '/admin/me');
    assert.equal(me.status, 200);
    assert.equal(me.body.user.password_expired, true);

    // Không được đặt lại đúng mật khẩu cũ
    assert.equal((await s2.call('POST', '/admin/me/password', { current_password: 'admin123', new_password: 'admin123' })).status, 400);
    assert.equal((await s2.call('POST', '/admin/me/password', { current_password: 'admin123', new_password: 'matkhaumoi1' })).status, 204);

    const after = await s2.call('GET', '/admin/me');
    assert.equal(after.body.user.password_expired, false);
    assert.equal((await s2.call('GET', '/admin/pois')).status, 200);
  } finally {
    await s2.close();
  }
});
