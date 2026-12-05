// GET /api/drive?folder=ID            : ảnh trong thư mục Drive của 1 album công khai (mục Dự án).
// GET /api/drive?folder=ID&code=MÃ    : ảnh trong 1 thư mục thuộc kho ảnh của khách có mã này.
// Chỉ đọc thư mục ĐÃ ĐƯỢC KHAI BÁO trong nội dung portfolio (không cho dùng ké để đọc thư mục Drive bất kỳ).
// Trả về [{ id, name, w, h }]; trình duyệt tự ghép link ảnh thu nhỏ của Google.
const { handle, readPortfolio, HttpError, rateLimit, clientIp, requireSameOrigin } = require('./_lib');
const { driveFolderId, listDriveImages, collectFolderIds, findClient } = require('./_drive');

module.exports = handle(async (req, res) => {
  if (req.method !== 'GET') throw new HttpError(405, 'Method not allowed');
  requireSameOrigin(req, { allowMissingOrigin: true });
  const ip = clientIp(req);
  await rateLimit(req, [
    { key: `drive-ip:${ip}`, max: 120, windowSec: 600, memoryOnly: true },
    { key: `drive-ip-day:${ip}`, max: 1500, windowSec: 86400 },
  ]);

  const folder = driveFolderId(req.query && req.query.folder);
  if (!folder) throw new HttpError(400, 'Thiếu thư mục.');
  const code = String((req.query && req.query.code) || '').slice(0, 64);

  const { data } = await readPortfolio();
  let allowed;
  if (code) {
    const client = findClient(data, code);
    allowed = Boolean(client) && collectFolderIds(client.folders).has(folder);
  } else {
    const cats = (data && data.projects && data.projects.categories) || [];
    allowed = cats.some((c) => (c.groups || []).some((g) => (g.albums || []).some((a) => driveFolderId(a && a.driveFolder) === folder)));
  }
  if (!allowed) throw new HttpError(404, 'Không tìm thấy thư mục.');

  const files = await listDriveImages(folder);
  // CDN giữ 5 phút; thêm/xoá ảnh trên Drive thì vài phút sau web tự cập nhật.
  res.setHeader('Cache-Control', code ? 'private, max-age=120' : 'public, max-age=0, s-maxage=300, stale-while-revalidate=3600');
  return res.status(200).json({ files });
});
