// GET /api/drive?code=MÃ&path=ID1.ID2      : kho ảnh của khách có mã này. Bắt đầu từ thư mục Drive gốc của khách,
//                                            đi xuống từng thư mục con trong path (mỗi bước phải là thư mục con thật của bước trước).
// Chỉ đọc thư mục ĐÃ ĐƯỢC KHAI BÁO trong nội dung portfolio (hoặc thư mục con của nó) — không cho dùng ké để đọc Drive bất kỳ.
// Trả về { folders: [{ id, name }], files: [{ id, name, w, h, kind }], trail: [{ id, name }] }.
const { handle, readPortfolio, HttpError, rateLimit, clientIp, requireSameOrigin } = require('./_lib');
const { driveFolderId, listDriveFolder, refreshMinutes, findClient, fillSizes } = require('./_drive');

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
    await fillSizes(listing.files); // kích thước ảnh để trang web xếp đúng tỉ lệ
    return res.status(200).json({ folder: current, folders: listing.folders, files: listing.files, trail });
  }

  // album công khai không còn lấy ảnh từ Drive → chỉ còn kho ảnh khách (cần mã)
  throw new HttpError(404, 'Không tìm thấy thư mục.');
});
});
