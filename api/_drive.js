// Đọc ảnh trong thư mục Google Drive (Drive API v3 + API key). CHỈ chạy trên server: GOOGLE_API_KEY chỉ đọc ở đây.
// Thư mục phải để "Bất kỳ ai có đường liên kết đều xem được". Chỉ lấy ảnh nằm NGAY trong thư mục (cấp 1).
const { HttpError } = require('./_lib');

/** Lấy mã thư mục từ link Drive (…/folders/ID, …?id=ID) hoặc chính mã. */
function driveFolderId(link) {
  const s = String(link || '').trim();
  if (!s) return '';
  const m = /\/folders\/([\w-]{10,})/.exec(s) || /[?&]id=([\w-]{10,})/.exec(s) || /^([\w-]{10,})$/.exec(s);
  return m ? m[1] : '';
}

const CACHE_MS = 5 * 60 * 1000;
const cache = new Map(); // folderId → { at, files }

/** Danh sách ảnh: [{ id, name, w, h }], xếp theo tên file. Lưu tạm 5 phút trong bộ nhớ máy chủ. */
async function listDriveImages(folderId) {
  const hit = cache.get(folderId);
  if (hit && Date.now() - hit.at < CACHE_MS) return hit.files;

  const key = (process.env.GOOGLE_API_KEY || '').trim();
  if (!key) throw new HttpError(500, 'Thiếu biến môi trường GOOGLE_API_KEY trên Vercel (cần để đọc ảnh từ Google Drive).');

  const files = [];
  let pageToken = '';
  for (let page = 0; page < 20; page++) {
    const params = new URLSearchParams({
      q: `'${folderId}' in parents and trashed = false and mimeType contains 'image/'`,
      fields: 'nextPageToken,files(id,name,imageMediaMetadata(width,height,rotation))',
      orderBy: 'name_natural',
      pageSize: '1000',
      supportsAllDrives: 'true',
      includeItemsFromAllDrives: 'true',
      key,
    });
    if (pageToken) params.set('pageToken', pageToken);
    const res = await fetch(`https://www.googleapis.com/drive/v3/files?${params}`, { signal: AbortSignal.timeout(10000) });
    if (!res.ok) {
      const detail = await res.text().catch(() => '');
      const err = new HttpError(
        res.status === 404 ? 404 : 502,
        res.status === 404
          ? 'Không tìm thấy thư mục Google Drive (kiểm tra link và chế độ chia sẻ "Bất kỳ ai có đường liên kết").'
          : `Google Drive báo lỗi ${res.status}: ${detail.slice(0, 300)}`,
      );
      err.supabaseStatus = res.status; // đánh dấu lỗi nội bộ: khách chỉ thấy câu chung
      throw err;
    }
    const body = await res.json();
    for (const f of body.files || []) {
      const meta = f.imageMediaMetadata || {};
      const turned = meta.rotation === 1 || meta.rotation === 3;
      files.push({ id: f.id, name: f.name, w: (turned ? meta.height : meta.width) || 0, h: (turned ? meta.width : meta.height) || 0 });
    }
    pageToken = body.nextPageToken || '';
    if (!pageToken) break;
  }
  cache.set(folderId, { at: Date.now(), files });
  if (cache.size > 500) cache.delete(cache.keys().next().value);
  return files;
}

/** Mọi mã thư mục trong 1 cây thư mục của khách. */
function collectFolderIds(folders, out = new Set(), depth = 0) {
  if (!Array.isArray(folders) || depth > 10) return out;
  for (const f of folders) {
    if (!f || typeof f !== 'object') continue;
    const id = driveFolderId(f.driveFolder);
    if (id) out.add(id);
    collectFolderIds(f.children, out, depth + 1);
  }
  return out;
}

/** Tìm khách theo mã (không phân biệt hoa thường, bỏ khoảng trắng). */
function findClient(data, code) {
  const norm = (v) => String(v || '').trim().toUpperCase();
  const want = norm(code);
  if (!want) return null;
  const items = (data && data.clients && Array.isArray(data.clients.items) && data.clients.items) || [];
  return items.find((c) => c && norm(c.code) === want) || null;
}

module.exports = { driveFolderId, listDriveImages, collectFolderIds, findClient };
