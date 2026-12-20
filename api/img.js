// GET /img/<đường dẫn>  (vercel.json chuyển sang /api/img?p=<đường dẫn>)
// Ảnh của thư viện (Supabase Storage) đi qua CDN của Vercel: tên file có thời điểm tải lên nên KHÔNG BAO GIỜ
// đổi nội dung → CDN + trình duyệt giữ 1 năm. Supabase chỉ mất egress 1 lần cho mỗi ảnh ở mỗi vùng CDN,
// khách / bot xem bao nhiêu lần cũng không tính vào egress của Supabase.
// Chỉ đọc ảnh trong bucket của mình (library/, share/), không tải hộ link bất kỳ.
const { handle, HttpError, rateLimit, clientIp, publicUrl } = require('./_lib');

const ALLOWED = /^(library|share)\/[A-Za-z0-9._-]+\.(webp|jpe?g)$/;

module.exports = handle(async (req, res) => {
  if (req.method !== 'GET' && req.method !== 'HEAD') throw new HttpError(405, 'Method not allowed');
  const query = req.query || {};
  // Thêm ?abc=... để né cache CDN (mỗi biến thể là 1 lần tải từ Supabase) → không nhận tham số lạ.
  // Vercel tự gắn tham số "path" (tên trong luật rewrite :path*) bên cạnh "p".
  if (Object.keys(query).some((k) => k !== 'p' && k !== 'path')) throw new HttpError(400, 'Đường dẫn ảnh không hợp lệ.');
  const raw = query.p || query.path || '';
  const path = Array.isArray(raw) ? raw.join('/') : String(raw);
  if (!ALLOWED.test(path)) throw new HttpError(404, 'Không có ảnh.');

  // Chỉ chạy khi CDN chưa có ảnh → giới hạn để bot dò tên file lung tung không làm tốn Supabase.
  await rateLimit(req, [
    { key: `img-ip:${clientIp(req)}`, max: 300, windowSec: 600, memoryOnly: true },
    { key: 'img-all', max: 5000, windowSec: 3600, memoryOnly: true },
  ]);

  const img = await fetch(publicUrl(path));
  const type = img.headers.get('content-type') || '';
  if (!img.ok || !type.startsWith('image/')) throw new HttpError(404, 'Không có ảnh.');
  const body = Buffer.from(await img.arrayBuffer());
  res.setHeader('Content-Type', type);
  res.setHeader('Cache-Control', 'public, max-age=31536000, s-maxage=31536000, immutable');
  return res.status(200).send(body);
});
