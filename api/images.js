// Thư viện ảnh (chỉ admin). Mọi ảnh upload đều lưu vào bucket "portfolio", thư mục "library/".
// GET    /api/images            : danh sách ảnh
// POST   /api/images            : tải ảnh lên { name, type, data(base64) }
// DELETE /api/images?path=...   : xoá 1 ảnh
const { handle, requireAdmin, supabase, publicUrl, HttpError, BUCKET, LIBRARY_PREFIX } = require('./_lib');

// Mọi ảnh đều lưu dạng WebP (trình duyệt đã chuyển đổi trước khi gửi lên).
const MAX_BYTES = 3 * 1024 * 1024;

function isWebp(buffer) {
  return buffer.length > 12 && buffer.toString('ascii', 0, 4) === 'RIFF' && buffer.toString('ascii', 8, 12) === 'WEBP';
}

function slugify(name) {
  return (
    String(name || 'anh')
      .replace(/\.[^.]+$/, '')
      .normalize('NFD')
      .replace(/[̀-ͯ]/g, '')
      .replace(/[đĐ]/g, 'd')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 60) || 'anh'
  );
}

function toImage(path, size, createdAt) {
  return { path, name: path.slice(LIBRARY_PREFIX.length), url: publicUrl(path), size: size || 0, createdAt: createdAt || null };
}

/** Tạo bucket công khai nếu chưa có (đề phòng chưa chạy file SQL). */
async function ensureBucket() {
  try {
    await supabase('/storage/v1/bucket', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id: BUCKET, name: BUCKET, public: true }),
    });
  } catch (e) {
    if (!/exist|duplicate/i.test(e.message)) throw e;
  }
}

async function listImages() {
  try {
    const items = await supabase(`/storage/v1/object/list/${BUCKET}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        prefix: LIBRARY_PREFIX.replace(/\/$/, ''),
        limit: 1000,
        offset: 0,
        sortBy: { column: 'created_at', order: 'desc' },
      }),
    });
    return (items || [])
      .filter((i) => i.id && i.name && !i.name.startsWith('.'))
      .map((i) => toImage(LIBRARY_PREFIX + i.name, i.metadata && i.metadata.size, i.created_at));
  } catch (e) {
    if (/not found/i.test(e.message)) return []; // bucket chưa tồn tại = thư viện trống
    throw e;
  }
}

module.exports = handle(async (req, res) => {
  await requireAdmin(req);

  if (req.method === 'GET') {
    return res.status(200).json({ images: await listImages() });
  }

  if (req.method === 'POST') {
    const { name, type, data } = req.body || {};
    if (type !== 'image/webp') throw new HttpError(400, 'Chỉ nhận ảnh WebP. Hãy tải lại trang /admin rồi thử lại.');
    if (typeof data !== 'string' || !data) throw new HttpError(400, 'Thiếu dữ liệu ảnh.');
    const buffer = Buffer.from(data, 'base64');
    if (!buffer.length) throw new HttpError(400, 'Ảnh rỗng.');
    if (buffer.length > MAX_BYTES) throw new HttpError(413, 'Ảnh quá lớn (tối đa 3MB).');
    if (!isWebp(buffer)) throw new HttpError(400, 'File gửi lên không phải ảnh WebP hợp lệ.');

    const path = `${LIBRARY_PREFIX}${Date.now()}-${slugify(name)}.webp`;
    await ensureBucket();
    await supabase(`/storage/v1/object/${BUCKET}/${path}`, {
      method: 'POST',
      headers: { 'Content-Type': 'image/webp', 'x-upsert': 'false', 'Cache-Control': 'max-age=31536000' },
      body: buffer,
    });
    return res.status(200).json({ image: toImage(path, buffer.length, new Date().toISOString()) });
  }

  if (req.method === 'DELETE') {
    const path = String((req.query && req.query.path) || '');
    if (!path.startsWith(LIBRARY_PREFIX) || path.includes('..') || path.length > 300) {
      throw new HttpError(400, 'Đường dẫn ảnh không hợp lệ.');
    }
    await supabase(`/storage/v1/object/${BUCKET}`, {
      method: 'DELETE',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ prefixes: [path] }),
    });
    return res.status(200).json({ ok: true });
  }

  throw new HttpError(405, 'Method not allowed');
});
