// GET /api/drive?folder=ID                 : ảnh trong thư mục Drive của 1 album công khai (mục Dự án).
// GET /api/drive?code=MÃ&path=ID1.ID2      : kho ảnh của khách có mã này. Bắt đầu từ thư mục Drive gốc của khách,
//                                            đi xuống từng thư mục con trong path (mỗi bước phải là thư mục con thật của bước trước).
// Chỉ đọc thư mục ĐÃ ĐƯỢC KHAI BÁO trong nội dung portfolio (hoặc thư mục con của nó) — không cho dùng ké để đọc Drive bất kỳ.
// Trả về { folders: [{ id, name, cover }] (cover = ảnh đầu tiên trong thư mục con), files: [{ id, name, w, h, kind }] (album công khai: chỉ ảnh), trail: [{ id, name }] }.
const { handle, readPortfolio, HttpError, rateLimit, clientIp, requireSameOrigin } = require('./_lib');
const { driveFolderId, listDriveFolder, refreshMinutes, findClient, withCovers, fillSizes } = require('./_drive');

const MAX_DEPTH = 12;

module.exports = handle(async (req, res) => {
  if (req.method !== 'GET') throw new HttpError(405, 'Method not allowed');
  requireSameOrigin(req, { allowMissingOrigin: true });
  const ip = clientIp(req);
  await rateLimit(req, [
    { key: `drive-ip:${ip}`, max: 120, windowSec: 600, memoryOnly: true },
    { key: `drive-ip-day:${ip}`, max: 1500, windowSec: 86400 },
  ]);

  const q = req.query || {};
  const code = String(q.code || '').slice(0, 64);
  const { data } = await readPortfolio();
  const minutes = refreshMinutes(data);
  const sec = minutes * 60;

  if (code) {
    const client = findClient(data, code);
    const root = client && driveFolderId(client.driveFolder);
    if (!root) throw new HttpError(404, 'Không tìm thấy thư mục.');
    const path = String(q.path || '')
      .split('.')
      .filter(Boolean)
      .slice(0, MAX_DEPTH);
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
    res.setHeader('Cache-Control', `private, max-age=${Math.min(sec, 300)}`);
    // ảnh đầu tiên của từng thư mục con làm ảnh bìa + kích thước ảnh (để xếp đúng tỉ lệ), làm song song
    const [folders] = await Promise.all([withCovers(listing.folders, minutes), fillSizes(listing.files)]);
    return res.status(200).json({ folder: current, folders, files: listing.files, trail });
  }

  const folder = driveFolderId(q.folder);
  const cats = (data && data.projects && data.projects.categories) || [];
  const allowed = folder && cats.some((c) => (c.groups || []).some((g) => (g.albums || []).some((a) => driveFolderId(a && a.driveFolder) === folder)));
  if (!allowed) throw new HttpError(404, 'Không tìm thấy thư mục.');
  const listing = await listDriveFolder(folder, minutes);
  // Lưu tạm theo số phút admin chọn; thêm/xoá ảnh trên Drive thì sau chừng đó phút web tự cập nhật.
  res.setHeader('Cache-Control', `public, max-age=0, s-maxage=${sec}, stale-while-revalidate=${sec * 4}`);
  return res.status(200).json({ folder, folders: [], files: listing.files.filter((f) => f.kind !== 'video'), trail: [] });
});
