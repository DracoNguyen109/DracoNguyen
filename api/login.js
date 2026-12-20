// POST /api/login: kiểm tra mật khẩu admin (header x-admin-password), đúng thì trả về token phiên.
// Chống dò mật khẩu (brute force):
//  - Mỗi IP tối đa 10 lần thử / 15 phút; toàn hệ thống tối đa 100 lần / 15 phút (chống dò từ nhiều IP).
//  - Sai mật khẩu bị làm chậm 1 giây.
//  - Bộ đếm lưu trên Supabase nên đúng cho mọi máy chủ Vercel.
//  - Sai 10 lần trong 1 giờ → tự chặn IP 24 giờ (admin mở chặn ở Cài đặt khác → Chặn IP; IP an toàn không bị chặn).
const { handle, checkPassword, signToken, clientIp, rateLimit, resetRateLimit, getEnv, HttpError, loginFailed } = require('./_lib');

const WINDOW = 15 * 60;

module.exports = handle(async (req, res) => {
  if (req.method !== 'POST') throw new HttpError(405, 'Method not allowed');
  const { password } = getEnv({ needPassword: true }); // báo rõ nếu thiếu biến môi trường
  const ipKey = `login-ip:${clientIp(req)}`;

  await rateLimit(req, [
    { key: ipKey, max: 10, windowSec: WINDOW, message: 'Đăng nhập sai quá nhiều lần. Vui lòng thử lại sau 15 phút.' },
    { key: 'login-all', max: 100, windowSec: WINDOW, message: 'Hệ thống đang tạm khoá đăng nhập do có quá nhiều lần thử. Vui lòng thử lại sau 15 phút.' },
  ]);

  if (!checkPassword(req.headers['x-admin-password'])) {
    await Promise.all([
      new Promise((r) => setTimeout(r, 1000)), // làm chậm việc dò mật khẩu
      loginFailed(req).catch(() => undefined), // sai 10 lần / giờ → tự chặn IP (trừ IP an toàn)
    ]);
    throw new HttpError(401, 'Sai mật khẩu.');
  }

  await Promise.all([resetRateLimit(ipKey), resetRateLimit(`login-fail:${clientIp(req)}`)]);
  res.status(200).json({ token: signToken(password), weakPassword: password.length < 12 });
});
