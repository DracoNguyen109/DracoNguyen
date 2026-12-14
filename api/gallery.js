// GET /api/gallery?code=MÃ : kho ảnh của khách có mã này (tên khách, mã thư mục Drive gốc).
// Nội dung thư mục (thư mục con + ảnh) lấy ở /api/drive?code=MÃ&path=...
// Danh sách mã là RIÊNG TƯ (/api/portfolio không trả về): chỉ ai biết đúng mã mới xem được kho đó.
// Giới hạn số lần thử để không dò mã được.
const { handle, readPortfolio, HttpError, rateLimit, clientIp, requireSameOrigin } = require('./_lib');
const { driveFolderId, findClient } = require('./_drive');

module.exports = handle(async (req, res) => {
  if (req.method !== 'GET') throw new HttpError(405, 'Method not allowed');
  requireSameOrigin(req, { allowMissingOrigin: true });
  const ip = clientIp(req);
  await rateLimit(req, [
    { key: `gallery-ip:${ip}`, max: 30, windowSec: 600, message: 'Bạn nhập mã quá nhiều lần. Vui lòng thử lại sau ít phút.' },
    { key: 'gallery-all', max: 2000, windowSec: 3600 },
  ]);

  const code = String((req.query && req.query.code) || '').slice(0, 64);
  const { data } = await readPortfolio();
  const client = findClient(data, code);
  if (!client) throw new HttpError(404, 'Không tìm thấy mã khách hàng.');
  return res.status(200).json({
    code: String(client.code || '').trim(),
    name: String(client.name || ''),
    folder: driveFolderId(client.driveFolder),
    // Khoá Drive API RIÊNG cho trình duyệt (giới hạn tên miền + chỉ Drive API): tải ZIP thẳng từ Google, không tốn băng thông
    // Vercel. Chỉ trả cho khách đã nhập đúng mã. KHÁC GOOGLE_API_KEY (khoá máy chủ, không bao giờ gửi xuống trình duyệt).
    dlKey: String(process.env.GOOGLE_BROWSER_KEY || '').trim(),
  });
});
