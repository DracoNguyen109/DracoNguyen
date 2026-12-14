// Đọc ảnh trong thư mục Google Drive. CHỈ chạy trên server: GOOGLE_API_KEY chỉ đọc ở đây.
//  - Có GOOGLE_API_KEY: dùng Drive API v3 (chính thức, có kích thước ảnh).
//  - Không có key: đọc trang xem thư mục công khai của Drive (embeddedfolderview), không cần cài đặt gì thêm.
// Thư mục phải để "Bất kỳ ai có đường liên kết đều xem được". Mỗi lần đọc 1 cấp: thư mục con + ảnh + video nằm ngay trong thư mục.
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

/**
 * Nội dung 1 thư mục: { folders: [{ id, name }], files: [{ id, name, w, h, kind: 'image' | 'video' }] }, xếp theo tên (như Drive).
 * Lưu tạm `minutes` phút trong bộ nhớ máy chủ.
 */
async function listDriveFolder(folderId, minutes = 5) {
  const hit = cache.get(folderId);
  if (hit && Date.now() - hit.at < minutes * 60_000) return hit.value;

  const key = (process.env.GOOGLE_API_KEY || '').trim();
  const value = key ? await listWithApi(folderId, key) : await listPublicFolder(folderId);
  const byName = (a, b) => a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' });
  value.folders.sort(byName);
  value.files.sort(byName);
  cache.set(folderId, { at: Date.now(), value });
  if (cache.size > 500) cache.delete(cache.keys().next().value);
  return value;
}

function driveError(status, detail) {
  const err = new HttpError(
    status === 404 ? 404 : 502,
    status === 404
      ? 'Không tìm thấy thư mục Google Drive (kiểm tra link và chế độ chia sẻ "Bất kỳ ai có đường liên kết").'
      : `Google Drive báo lỗi ${status}: ${String(detail || '').slice(0, 300)}`,
  );
  err.supabaseStatus = status; // đánh dấu lỗi nội bộ: khách chỉ thấy câu chung
  // ghi vào nhật ký Vercel (Functions → /api/drive) để chủ trang xem được lý do thật (kể cả lỗi 404 / chưa chia sẻ)
  console.error('[drive]', status, err.message);
  return err;
}

/** Không có API key: đọc trang thư mục công khai (danh sách file + loại file): lấy thư mục con và file ảnh. */
async function listPublicFolder(folderId) {
  const res = await fetch(`https://drive.google.com/embeddedfolderview?id=${encodeURIComponent(folderId)}`, {
    signal: AbortSignal.timeout(15000),
    headers: { 'Accept-Language': 'en' },
  });
  if (!res.ok) throw driveError(res.status === 404 ? 404 : res.status, await res.text().catch(() => ''));
  const html = await res.text();
  if (!html.includes('flip-entries')) throw driveError(404); // không công khai / không phải thư mục
  const folders = [];
  const files = [];
  for (const chunk of html.split('<div class="flip-entry" id="entry-').slice(1)) {
    const id = /^([\w-]+)"/.exec(chunk);
    if (!id) continue;
    const title = /class="flip-entry-title">([^<]*)</.exec(chunk);
    const name = decodeHtml(title ? title[1] : '');
    if (chunk.includes('/drive/folders/')) folders.push({ id: id[1], name });
    else if (chunk.includes('/file/d/') && /type\/image\//.test(chunk)) files.push({ id: id[1], name, w: 0, h: 0, kind: 'image' });
    else if (chunk.includes('/file/d/') && /type\/video\//.test(chunk)) files.push({ id: id[1], name, w: 0, h: 0, kind: 'video' }); // bỏ file khác
  }
  return { folders, files };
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
  const FOLDER = 'application/vnd.google-apps.folder';
  const folders = [];
  const files = [];
  let pageToken = '';
  for (let page = 0; page < 20; page++) {
    const params = new URLSearchParams({
      q: `'${folderId}' in parents and trashed = false and (mimeType = '${FOLDER}' or mimeType contains 'image/' or mimeType contains 'video/')`,
      fields: 'nextPageToken,files(id,name,mimeType,imageMediaMetadata(width,height,rotation),videoMediaMetadata(width,height))',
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
      if (f.mimeType === FOLDER) {
        folders.push({ id: f.id, name: f.name });
        continue;
      }
      if (String(f.mimeType).startsWith('video/')) {
        const v = f.videoMediaMetadata || {};
        files.push({ id: f.id, name: f.name, w: v.width || 0, h: v.height || 0, kind: 'video' });
        continue;
      }
      const meta = f.imageMediaMetadata || {};
      const turned = meta.rotation === 1 || meta.rotation === 3;
      files.push({ id: f.id, name: f.name, w: (turned ? meta.height : meta.width) || 0, h: (turned ? meta.width : meta.height) || 0, kind: 'image' });
    }
    pageToken = body.nextPageToken || '';
    if (!pageToken) break;
  }
  return { folders, files };
}

// ---------------------------------------------------------------------
// KÍCH THƯỚC ẢNH (khi không có GOOGLE_API_KEY, Drive không cho biết kích thước)
// Tải ảnh thu nhỏ rất nhỏ (rộng 120px, vài KB) rồi đọc kích thước trong phần đầu file → biết tỉ lệ ảnh để
// trang web xếp ảnh đúng tỉ lệ ngay từ đầu (không bị nhảy bố cục). Kích thước ảnh không đổi nên nhớ mãi.
// ---------------------------------------------------------------------
const sizeCache = new Map(); // id → [w, h]

/** Đọc rộng × cao từ phần đầu file JPEG / PNG / GIF / WebP. */
function imageSize(b) {
  if (b.length > 24 && b[0] === 0x89 && b[1] === 0x50) return [b.readUInt32BE(16), b.readUInt32BE(20)]; // PNG
  if (b.length > 10 && b.toString('latin1', 0, 3) === 'GIF') return [b.readUInt16LE(6), b.readUInt16LE(8)];
  if (b.length > 30 && b.toString('latin1', 0, 4) === 'RIFF' && b.toString('latin1', 8, 12) === 'WEBP') {
    const kind = b.toString('latin1', 12, 16);
    if (kind === 'VP8X') return [1 + b.readUIntLE(24, 3), 1 + b.readUIntLE(27, 3)];
    if (kind === 'VP8L') {
      const bits = b.readUInt32LE(21);
      return [1 + (bits & 0x3fff), 1 + ((bits >> 14) & 0x3fff)];
    }
    if (kind === 'VP8 ') return [b.readUInt16LE(26) & 0x3fff, b.readUInt16LE(28) & 0x3fff];
  }
  if (b[0] === 0xff && b[1] === 0xd8) {
    // JPEG: tìm khối SOF
    let i = 2;
    while (i + 9 < b.length) {
      if (b[i] !== 0xff) {
        i++;
        continue;
      }
      const m = b[i + 1];
      const len = b.readUInt16BE(i + 2);
      if (m >= 0xc0 && m <= 0xcf && m !== 0xc4 && m !== 0xc8 && m !== 0xcc) return [b.readUInt16BE(i + 7), b.readUInt16BE(i + 5)];
      i += 2 + len;
    }
  }
  return null;
}

/**
 * Điền kích thước (w, h) cho các file chưa có (sửa trực tiếp trên mảng, dùng chung bộ nhớ tạm).
 * 48 file cùng lúc, dừng sau ~5 giây (file còn lại để 0, trình duyệt tự đo khi ảnh tải xong).
 */
async function fillSizes(files) {
  const todo = files.filter((f) => !(f.w > 0 && f.h > 0));
  for (const f of todo) {
    const hit = sizeCache.get(f.id);
    if (hit) [f.w, f.h] = hit;
  }
  const queue = todo.filter((f) => !(f.w > 0 && f.h > 0));
  const until = Date.now() + 5000;
  let next = 0;
  const worker = async () => {
    while (next < queue.length && Date.now() < until) {
      const f = queue[next++];
      try {
        const res = await fetch(`https://lh3.googleusercontent.com/d/${encodeURIComponent(f.id)}=w120`, { signal: AbortSignal.timeout(Math.max(500, until - Date.now())) });
        if (!res.ok) continue;
        const size = imageSize(Buffer.from(await res.arrayBuffer()));
        if (size && size[0] > 0 && size[1] > 0) {
          [f.w, f.h] = size;
          sizeCache.set(f.id, size);
          if (sizeCache.size > 50000) sizeCache.delete(sizeCache.keys().next().value);
        }
      } catch {
        /* bỏ qua, trình duyệt tự đo */
      }
    }
  };
  await Promise.all(Array.from({ length: 48 }, worker));
}

/** Tìm khách theo mã (không phân biệt hoa thường, bỏ khoảng trắng). */
function findClient(data, code) {
  const norm = (v) => String(v || '').trim().toUpperCase();
  const want = norm(code);
  if (!want) return null;
  const items = (data && data.clients && Array.isArray(data.clients.items) && data.clients.items) || [];
  return items.find((c) => c && norm(c.code) === want) || null;
}

/**
 * Thư mục của khách theo mã + đường dẫn (mã các thư mục con từ thư mục gốc). Mỗi bước phải là thư mục con THẬT
 * của bước trước → không dùng ké để đọc thư mục Drive bất kỳ. Trả về { current, listing, trail }.
 */
async function resolveClientFolder(data, code, rawPath, maxDepth = 12) {
  const client = findClient(data, code);
  const root = client && driveFolderId(client.driveFolder);
  if (!root) throw new HttpError(404, 'Không tìm thấy thư mục.');
  const minutes = refreshMinutes(data);
  const path = String(rawPath || '')
    .split('.')
    .filter(Boolean)
    .slice(0, maxDepth);
  let current = root;
  const trail = [];
  let listing = await listDriveFolder(current, minutes);
  for (const id of path) {
    const sub = listing.folders.find((f) => f.id === id);
    if (!sub) throw new HttpError(404, 'Không tìm thấy thư mục.');
    trail.push(sub);
    current = sub.id;
    listing = await listDriveFolder(current, minutes);
  }
  return { current, listing, trail };
}

module.exports = { driveFolderId, listDriveFolder, refreshMinutes, findClient, fillSizes, resolveClientFolder };
