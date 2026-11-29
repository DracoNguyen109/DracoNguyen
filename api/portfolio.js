// GET /api/portfolio : ai cũng đọc được nội dung portfolio (trừ các mục riêng tư của chatbot).
//                      Gửi kèm đúng mật khẩu admin (header x-admin-password) thì trả về đầy đủ.
// PUT /api/portfolio : chỉ admin, lưu toàn bộ nội dung { data }.
const { handle, requireAdmin, isAdmin, readPortfolio, supabase, HttpError, PRIVATE_KEYS } = require('./_lib');

const MAX_JSON_BYTES = 1024 * 1024;

module.exports = handle(async (req, res) => {
  if (req.method === 'GET') {
    const { data, updatedAt } = await readPortfolio();
    if (data && !isAdmin(req)) for (const key of PRIVATE_KEYS) delete data[key];
    return res.status(200).json({ data, updatedAt });
  }

  if (req.method === 'PUT') {
    await requireAdmin(req);
    const data = req.body && req.body.data;
    if (!data || typeof data !== 'object' || Array.isArray(data)) throw new HttpError(400, 'Dữ liệu không hợp lệ.');
    if (Buffer.byteLength(JSON.stringify(data)) > MAX_JSON_BYTES) throw new HttpError(413, 'Dữ liệu quá lớn.');

    await supabase('/rest/v1/portfolio?on_conflict=id', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Prefer: 'resolution=merge-duplicates,return=minimal' },
      body: JSON.stringify({ id: 1, data, updated_at: new Date().toISOString() }),
    });
    return res.status(200).json({ ok: true });
  }

  throw new HttpError(405, 'Method not allowed');
});
