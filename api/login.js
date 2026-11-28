// POST /api/login: kiểm tra mật khẩu admin (gửi trong header x-admin-password).
const { handle, requireAdmin, HttpError } = require('./_lib');

module.exports = handle(async (req, res) => {
  if (req.method !== 'POST') throw new HttpError(405, 'Method not allowed');
  await requireAdmin(req);
  res.status(200).json({ ok: true });
});
