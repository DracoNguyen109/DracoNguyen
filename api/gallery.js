// GET /api/gallery?code=MÃ : kho ảnh của khách có mã này (tên khách, ghi chú, cây thư mục).
// Danh sách mã là RIÊNG TƯ (/api/portfolio không trả về): chỉ ai biết đúng mã mới xem được kho đó.
// Giới hạn số lần thử để không dò mã được.
const { handle, readPortfolio, HttpError, rateLimit, clientIp, requireSameOrigin } = require('./_lib');
const { driveFolderId, findClient } = require('./_drive');

function cleanFolders(folders, depth = 0) {
  if (!Array.isArray(folders) || depth > 10) return [];
  return folders
    .filter((f) => f && typeof f === 'object')
    .map((f) => ({ name: String(f.name || ''), folder: driveFolderId(f.driveFolder), children: cleanFolders(f.children, depth + 1) }));
}

module.exports = handle(async (req, res) => {
  if (req.method !== 'GET') throw new HttpError(405, 'Method not allowed');
  requireSameOrigin(req, { allowMissingOrigin: true });
  const ip = clientIp(req);
  await rateLimit(req, [
    { key: `gallery-ip:${ip}`, max: 30, windowSec: 600, message: 'Bạn nhập mã quá nhiều lần. Vui lòng thử lại sau ít phút.' },
    { key: 'gallery-all', max: 2000, windowSec: 3600 },
  ]);

  const code = String((req.query && req.query.code) || '').slice(0, 64);
  const { data } = await readPortfolio();
  const client = findClient(data, code);
  if (!client) throw new HttpError(404, 'Không tìm thấy mã khách hàng.');
  return res.status(200).json({
    code: String(client.code || '').trim(),
    name: String(client.name || ''),
    note: String(client.note || ''),
    folders: cleanFolders(client.folders),
  });
});
