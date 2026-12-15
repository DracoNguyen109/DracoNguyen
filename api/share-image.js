// GET /api/share-image : ảnh hiện kèm link khi chia sẻ web (thẻ og:image trong src/index.html).
// Messenger, Zalo, Facebook... không chạy JavaScript nên cần 1 địa chỉ cố định; ảnh thật lấy từ ô
// "Ảnh khi chia sẻ link" ở /admin (site.shareImage). Chưa chọn ảnh thì trả 404 = link không kèm ảnh.
// Chỉ đọc ảnh trong bucket của chính mình trên Supabase (không tải hộ link bất kỳ).
const { handle, readPortfolio, HttpError, rateLimit, clientIp, publicUrl } = require('./_lib');

module.exports = handle(async (req, res) => {
  if (req.method !== 'GET' && req.method !== 'HEAD') throw new HttpError(405, 'Method not allowed');
  await rateLimit(req, [{ key: `share-image-ip:${clientIp(req)}`, max: 120, windowSec: 600 }]);

  const { data } = await readPortfolio();
  const url = String((data && data.site && data.site.shareImage) || '').split('#')[0];
  if (!url.startsWith(publicUrl('')) || url.includes('..')) throw new HttpError(404, 'Chưa có ảnh chia sẻ.');

  const img = await fetch(url);
  const type = img.headers.get('content-type') || '';
  if (!img.ok || !type.startsWith('image/')) throw new HttpError(404, 'Không tải được ảnh chia sẻ.');
  const body = Buffer.from(await img.arrayBuffer());
  res.setHeader('Content-Type', type);
  // CDN giữ 5 phút: đổi ảnh trong admin thì sau ít phút là ảnh mới
  res.setHeader('Cache-Control', 'public, max-age=300, s-maxage=300, stale-while-revalidate=600');
  return res.status(200).send(body);
});
