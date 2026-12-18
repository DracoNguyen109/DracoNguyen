// /api/share-image : ảnh hiện kèm link khi chia sẻ web (thẻ og:image trong src/index.html).
// Messenger, Zalo, Facebook... không chạy JavaScript nên cần 1 địa chỉ cố định; ảnh thật lấy từ ô
// "Ảnh chia sẻ link" ở /admin (site.shareImage). Chưa chọn ảnh thì trả 404 = link không kèm ảnh.
//
// Messenger / Zalo KHÔNG hiện ảnh xem trước dạng WebP → lúc lưu, trang admin tự vẽ lại ảnh đã chọn thành JPEG
// 1200 × 630 và gửi lên đây (POST, chỉ admin), lưu ở "share/" trong bucket; site.shareJpg = link JPEG,
// site.shareJpgOf = ảnh gốc đã chuyển. GET trả JPEG nếu khớp ảnh đang chọn, không thì trả ảnh gốc.
// Chỉ đọc ảnh trong bucket của chính mình trên Supabase (không tải hộ link bất kỳ).
const { handle, readPortfolio, requireAdmin, supabase, HttpError, rateLimit, clientIp, publicUrl, BUCKET } = require('./_lib');

const PREFIX = 'share/';
const MAX_BYTES = 1024 * 1024;

const isJpeg = (b) => b.length > 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff;
const ownUrl = (url) => url.startsWith(publicUrl('')) && !url.includes('..');

/** Xoá các file JPEG chia sẻ cũ (chỉ giữ file vừa lưu). */
async function removeOld(keep) {
  try {
    const items = await supabase(`/storage/v1/object/list/${BUCKET}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ prefix: PREFIX.replace(/\/$/, ''), limit: 100, offset: 0 }),
    });
    const old = (items || []).filter((i) => i.id && i.name && PREFIX + i.name !== keep).map((i) => PREFIX + i.name);
    if (old.length) {
      await supabase(`/storage/v1/object/${BUCKET}`, {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ prefixes: old }),
      });
    }
  } catch {
    // dọn không được thì thôi (file nhỏ)
  }
}

module.exports = handle(async (req, res) => {
  if (req.method === 'POST') {
    await requireAdmin(req);
    const { data } = req.body || {};
    if (typeof data !== 'string' || !data) throw new HttpError(400, 'Thiếu dữ liệu ảnh.');
    const buffer = Buffer.from(data, 'base64');
    if (!buffer.length || buffer.length > MAX_BYTES) throw new HttpError(413, 'Ảnh chia sẻ quá lớn (tối đa 1MB).');
    if (!isJpeg(buffer)) throw new HttpError(400, 'File gửi lên không phải ảnh JPEG hợp lệ.');
    const path = `${PREFIX}og-${Date.now()}.jpg`;
    await supabase(`/storage/v1/object/${BUCKET}/${path}`, {
      method: 'POST',
      headers: { 'Content-Type': 'image/jpeg', 'x-upsert': 'false', 'Cache-Control': 'max-age=31536000' },
      body: buffer,
    });
    await removeOld(path);
    return res.status(200).json({ url: publicUrl(path) });
  }

  if (req.method !== 'GET' && req.method !== 'HEAD') throw new HttpError(405, 'Method not allowed');
  await rateLimit(req, [{ key: `share-image-ip:${clientIp(req)}`, max: 120, windowSec: 600 }]);

  const { data } = await readPortfolio();
  const site = (data && data.site) || {};
  const src = String(site.shareImage || '').split('#')[0];
  if (!ownUrl(src)) throw new HttpError(404, 'Chưa có ảnh chia sẻ.');
  const jpg = String(site.shareJpg || '');
  const url = jpg && site.shareJpgOf === src && ownUrl(jpg) ? jpg : src;

  const img = await fetch(url);
  const type = img.headers.get('content-type') || '';
  if (!img.ok || !type.startsWith('image/')) throw new HttpError(404, 'Không tải được ảnh chia sẻ.');
  const body = Buffer.from(await img.arrayBuffer());
  res.setHeader('Content-Type', type);
  // CDN giữ 5 phút: đổi ảnh trong admin thì sau ít phút là ảnh mới
  res.setHeader('Cache-Control', 'public, max-age=300, s-maxage=300, stale-while-revalidate=600');
  return res.status(200).send(body);
});
