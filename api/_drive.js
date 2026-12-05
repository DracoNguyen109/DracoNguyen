// Đọc ảnh trong thư mục Google Drive. CHỈ chạy trên server: GOOGLE_API_KEY chỉ đọc ở đây.
//  - Có GOOGLE_API_KEY: dùng Drive API v3 (chính thức, có kích thước ảnh).
//  - Không có key: đọc trang xem thư mục công khai của Drive (embeddedfolderview), không cần cài đặt gì thêm.
// Thư mục phải để "Bất kỳ ai có đường liên kết đều xem được". Chỉ lấy ảnh nằm NGAY trong thư mục (cấp 1).
const { HttpError } = require('./_lib');

/** Lấy mã thư mục từ link Drive (…/folders/ID, …?id=ID) hoặc chính mã. */
function driveFolderId(link) {
  const s = String(link || '').trim();
  if (!s) return '';
  const m = /\/folders\/([\w-]{10,})/.exec(s) || /[?&]id=([\w-]{10,})/.exec(s) || /^([\w-]{10,})$/.exec(s);
  return m ? m[1] : '';
}

const cache = new Map(); // folderId → { at, files }

/** Số phút làm mới danh sách ảnh (admin chỉnh ở Cài đặt trang, 1 → 1440, mặc định 5). */
function refreshMinutes(data) {
  const n = Number(data && data.site && data.site.driveRefreshMinutes);
  return Number.isFinite(n) && n >= 1 ? Math.min(1440, Math.round(n)) : 5;
}

/** Danh sách ảnh: [{ id, name, w, h }], xếp theo tên file. Lưu tạm `minutes` phút trong bộ nhớ máy chủ. */
async function listDriveImages(folderId, minutes = 5) {
  const hit = cache.get(folderId);
  if (hit && Date.now() - hit.at < minutes * 60_000) return hit.files;

  const key = (process.env.GOOGLE_API_KEY || '').trim();
  const files = key ? await listWithApi(folderId, key) : await listPublicFolder(folderId);
  cache.set(folderId, { at: Date.now(), files });
  if (cache.size > 500) cache.delete(cache.keys().next().value);
  return files;
}

function driveError(status, detail) {
  const err = new HttpError(
    status === 404 ? 404 : 502,
    status === 404
      ? 'Không tìm thấy thư mục Google Drive (kiểm tra link và chế độ chia sẻ "Bất kỳ ai có đường liên kết").'
      : `Google Drive báo lỗi ${status}: ${String(detail || '').slice(0, 300)}`,
  );
  err.supabaseStatus = status; // đánh dấu lỗi nội bộ: khách chỉ thấy câu chung
  return err;
}

/** Không có API key: đọc trang thư mục công khai (danh sách file + loại file), lấy các file ảnh. */
async function listPublicFolder(folderId) {
  const res = await fetch(`https://drive.google.com/embeddedfolderview?id=${encodeURIComponent(folderId)}`, {
    signal: AbortSignal.timeout(15000),
    headers: { 'Accept-Language': 'en' },
  });
  if (!res.ok) throw driveError(res.status === 404 ? 404 : res.status, await res.text().catch(() => ''));
  const html = await res.text();
  if (!html.includes('flip-entries')) throw driveError(404); // không công khai / không phải thư mục
  const files = [];
  for (const chunk of html.split('<div class="flip-entry" id="entry-').slice(1)) {
    const id = /^([\w-]+)"/.exec(chunk);
    if (!id || !chunk.includes('/file/d/') || !/type\/image\//.test(chunk)) continue; // bỏ thư mục con, video, file khác
    const title = /class="flip-entry-title">([^<]*)</.exec(chunk);
    files.push({ id: id[1], name: decodeHtml(title ? title[1] : ''), w: 0, h: 0 });
  }
  return files.sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' }));
}

function decodeHtml(s) {
  return s
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(+n))
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&');
}

/** Có API key: Drive API v3 (có kích thước ảnh, tối đa 20 trang × 1000 ảnh). */
async function listWithApi(folderId, key) {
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
    if (!res.ok) throw driveError(res.status, await res.text().catch(() => ''));
    const body = await res.json();
    for (const f of body.files || []) {
      const meta = f.imageMediaMetadata || {};
      const turned = meta.rotation === 1 || meta.rotation === 3;
      files.push({ id: f.id, name: f.name, w: (turned ? meta.height : meta.width) || 0, h: (turned ? meta.width : meta.height) || 0 });
    }
    pageToken = body.nextPageToken || '';
    if (!pageToken) break;
  }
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

module.exports = { driveFolderId, listDriveImages, refreshMinutes, collectFolderIds, findClient };
