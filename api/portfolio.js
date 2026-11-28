// GET /api/portfolio : ai cũng đọc được nội dung portfolio.
// PUT /api/portfolio : chỉ admin, lưu toàn bộ nội dung { data }.
const { handle, requireAdmin, supabase, HttpError } = require('./_lib');

const MAX_JSON_BYTES = 1024 * 1024;

module.exports = handle(async (req, res) => {
  if (req.method === 'GET') {
    const rows = await supabase('/rest/v1/portfolio?id=eq.1&select=data,updated_at');
    const row = Array.isArray(rows) ? rows[0] : null;
    const data = row && row.data && Object.keys(row.data).length ? row.data : null;
    return res.status(200).json({ data, updatedAt: row ? row.updated_at : null });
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
