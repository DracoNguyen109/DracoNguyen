// GET /api/file?code=MÃ&path=ID1.ID2&id=FILE : chuyển nguyên file gốc (ảnh / video) trong kho ảnh của khách về trình duyệt.
// Dùng để nén nhiều ảnh thành 1 file zip ngay trong trình duyệt (link tải của Drive chặn CORS nên trình duyệt không tự đọc được).
// Chỉ chuyển file nằm NGAY trong thư mục của khách có mã này (mỗi bước path phải là thư mục con thật, xem resolveClientFolder)
// → không dùng ké để tải file Drive bất kỳ. Dữ liệu được truyền dần (stream), không giữ cả file trong bộ nhớ máy chủ.
const { Readable } = require('node:stream');
const { pipeline } = require('node:stream/promises');
const { handle, readPortfolio, HttpError, rateLimit, clientIp, requireSameOrigin } = require('./_lib');
const { resolveClientFolder } = require('./_drive');

module.exports = handle(async (req, res) => {
  if (req.method !== 'GET') throw new HttpError(405, 'Method not allowed');
  requireSameOrigin(req, { allowMissingOrigin: true });
  const ip = clientIp(req);
  await rateLimit(req, [
    { key: `file-ip:${ip}`, max: 1500, windowSec: 600, memoryOnly: true },
    { key: `file-ip-day:${ip}`, max: 6000, windowSec: 86400 },
    { key: 'file-all-day', max: 60000, windowSec: 86400 },
  ]);

  const q = req.query || {};
  const code = String(q.code || '').slice(0, 64);
  const id = String(q.id || '');
  if (!code || !/^[\w-]{10,}$/.test(id)) throw new HttpError(404, 'Không tìm thấy file.');
  const { data } = await readPortfolio();
  const { listing } = await resolveClientFolder(data, code, q.path);
  if (!listing.files.some((f) => f.id === id)) throw new HttpError(404, 'Không tìm thấy file.');

  const ctrl = new AbortController();
  req.on('close', () => ctrl.abort()); // khách huỷ → ngừng tải từ Drive
  const up = await fetch(`https://drive.usercontent.google.com/download?id=${encodeURIComponent(id)}&export=download&confirm=t`, {
    signal: ctrl.signal,
    redirect: 'follow',
  });
  const type = up.headers.get('content-type') || 'application/octet-stream';
  // Drive trả trang HTML khi file không công khai / vượt hạn mức tải → báo lỗi để trình duyệt tải riêng file đó
  if (!up.ok || !up.body || type.startsWith('text/html')) {
    ctrl.abort();
    const err = new HttpError(502, `Google Drive báo lỗi ${up.status} khi tải file.`);
    err.supabaseStatus = up.status; // lỗi nội bộ: khách chỉ thấy câu chung
    console.error('[file]', up.status, type, id);
    throw err;
  }
  res.statusCode = 200;
  res.setHeader('Content-Type', type);
  const len = up.headers.get('content-length');
  if (len) res.setHeader('Content-Length', len);
  res.setHeader('Cache-Control', 'private, no-store');
  try {
    await pipeline(Readable.fromWeb(up.body), res);
  } catch {
    /* khách huỷ giữa chừng: bỏ qua */
  }
});
