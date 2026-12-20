// GET /api/gallery?code=MÃ   : kiểm tra mã (= mật khẩu kho ảnh) → { slug, token, name, folder }.
// GET /api/gallery?token=TOK : máy đã từng nhập đúng mã (token lưu trên máy) → như trên, cấp token mới.
// slug = chuỗi thay cho mã trên đường dẫn /anh-cua-ban/<slug> (không lộ mã). KHÔNG trả mã về trình duyệt.
// Nội dung thư mục (thư mục con + ảnh) lấy ở /api/drive?token=TOK&path=...
// Danh sách mã là RIÊNG TƯ (/api/portfolio không trả về): chỉ ai biết đúng mã mới xem được kho đó.
// Giới hạn số lần thử để không dò mã được.
const { handle, readPortfolio, HttpError, rateLimit, clientIp, requireSameOrigin } = require('./_lib');
const { driveFolderId, findClientBy, gallerySlug, galleryToken } = require('./_drive');

module.exports = handle(async (req, res) => {
  if (req.method !== 'GET') throw new HttpError(405, 'Method not allowed');
  requireSameOrigin(req, { allowMissingOrigin: true });
  const ip = clientIp(req);
  await rateLimit(req, [
    { key: `gallery-ip:${ip}`, max: 30, windowSec: 600, message: 'Bạn nhập mã quá nhiều lần. Vui lòng thử lại sau ít phút.' },
    { key: 'gallery-all', max: 2000, windowSec: 3600 },
  ]);

  const q = req.query || {};
  const code = String(q.code || '').slice(0, 64);
  const token = String(q.token || '').slice(0, 200);
  const { data } = await readPortfolio();
  const client = findClientBy(data, { code, token });
  if (!client) throw new HttpError(404, 'Không tìm thấy mã khách hàng.');
  const slug = gallerySlug(client.code);
  res.setHeader('Cache-Control', 'private, no-store');
  return res.status(200).json({
    slug,
    token: galleryToken(slug),
    name: String(client.name || ''),
    folder: driveFolderId(client.driveFolder),
  });
});
