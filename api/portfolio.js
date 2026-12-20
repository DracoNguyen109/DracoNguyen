// GET /api/portfolio        : ai cũng đọc được nội dung portfolio (đã bỏ các mục riêng tư của chatbot).
//                              Được CDN của Vercel cache 60 giây → bị dội nhiều request (DDoS) cũng không
//                              đánh thẳng vào Supabase, và trang tải nhanh hơn.
// GET /api/portfolio?full=1 : chỉ admin (token), trả về đầy đủ, không cache.
// PUT /api/portfolio        : chỉ admin, lưu toàn bộ nội dung { data }.
const { handle, requireAdmin, readPortfolio, forgetPortfolio, toPublicImages, supabase, HttpError, stripPrivate } = require('./_lib');

const MAX_JSON_BYTES = 1024 * 1024;

module.exports = handle(async (req, res) => {
  if (req.method === 'GET') {
    if (req.query && req.query.full) {
      await requireAdmin(req);
      return res.status(200).json(await readPortfolio({ fresh: true }));
    }
    const { data: raw, updatedAt } = await readPortfolio();
    stripPrivate(raw); // mục riêng tư + "Thông tin cho chatbot" của từng gói
    const data = toPublicImages(raw); // ảnh tải qua CDN Vercel (/img/...), không tải thẳng từ Supabase
    // CDN giữ bản này 60 giây, sau đó vẫn trả bản cũ trong lúc lấy bản mới ở nền (không ai phải chờ).
    res.setHeader('Cache-Control', 'public, max-age=0, s-maxage=60, stale-while-revalidate=600');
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
    forgetPortfolio();
    return res.status(200).json({ ok: true });
  }

  throw new HttpError(405, 'Method not allowed');
});
