// Ảnh / video khách gắn cờ trong kho ảnh (để Draco biết ảnh nào cần hậu kỳ, kèm ghi chú).
// GET  /api/flags?code=MÃ  (khách: ?token=TOK)    : danh sách cờ của khách (khách hoặc admin)
// GET  /api/flags                                 : (admin) toàn bộ cờ của mọi khách
// POST /api/flags { code, action: 'add',    items: [{ id, name, kind, folder }] }
// POST /api/flags { code, action: 'remove', ids: [id, ...] }
// POST /api/flags { code, action: 'note',   id, note }
// Khách chỉ đụng được cờ của mã mình (token từ /api/gallery, hoặc đúng mã khách hàng; POST gửi { token } thay cho { code }). Có giới hạn tần suất.
const { handle, readPortfolio, HttpError, rateLimit, clientIp, requireSameOrigin, isAdmin, supabase } = require('./_lib');
const { findClientBy } = require('./_drive');

const ID = /^[\w-]{10,120}$/;
const MAX_PER_CLIENT = 3000;
const SELECT = 'select=code,file_id,name,kind,folder,note,created_at';

/** Bảng chưa tạo (chưa chạy lại setup.sql) → báo rõ cách sửa. */
function explain(e) {
  if (/client_flags/.test(e.message) || e.supabaseStatus === 404) {
    // không đánh dấu lỗi nội bộ: câu này không lộ gì, hiện cho cả khách để biết cần chạy lại setup.sql
    throw new HttpError(500, 'Chưa có bảng lưu ảnh gắn cờ. Hãy chạy lại file supabase/setup.sql trên Supabase.');
  }
  throw e;
}

const rowOut = (r, admin) => ({ ...(admin ? { code: r.code } : {}), id: r.file_id, name: r.name, kind: r.kind, folder: r.folder, note: r.note, created_at: r.created_at });
const text = (v, max) => (typeof v === 'string' ? v.trim().slice(0, max) : '');

module.exports = handle(async (req, res) => {
  const admin = isAdmin(req);
  if (!admin) {
    requireSameOrigin(req, { allowMissingOrigin: req.method === 'GET' });
    const ip = clientIp(req);
    await rateLimit(req, [
      { key: `flags-ip:${ip}`, max: 300, windowSec: 600, memoryOnly: true, message: 'Bạn thao tác quá nhanh. Vui lòng thử lại sau ít phút.' },
      { key: `flags-day:${ip}`, max: 3000, windowSec: 86400 },
    ]);
  }

  const q = req.query || {};
  const body = (req.method === 'POST' && req.body) || {};
  const src = req.method === 'GET' ? q : body;
  const rawCode = String(src.code || '').slice(0, 64);
  const token = String(src.token || '').slice(0, 200);

  if (req.method === 'GET' && !rawCode && !token) {
    if (!admin) throw new HttpError(400, 'Thiếu mã khách hàng.');
    const rows = await supabase(`/rest/v1/client_flags?${SELECT}&order=code.asc,name.asc&limit=10000`).catch(explain);
    return res.status(200).json({ flags: (rows || []).map((r) => rowOut(r, admin)) });
  }

  // Mã phải là mã khách hàng thật (admin cũng vậy, để không ghi rác).
  const { data } = await readPortfolio();
  const client = findClientBy(data, { code: rawCode, token });
  if (!client) throw new HttpError(404, 'Không tìm thấy mã khách hàng.');
  const code = String(client.code).trim().toUpperCase();
  const byCode = `code=eq.${encodeURIComponent(code)}`;

  if (req.method === 'GET') {
    const rows = await supabase(`/rest/v1/client_flags?${byCode}&${SELECT}&order=name.asc&limit=${MAX_PER_CLIENT}`).catch(explain);
    return res.status(200).json({ flags: (rows || []).map((r) => rowOut(r, admin)) });
  }
  if (req.method !== 'POST') throw new HttpError(405, 'Method not allowed');

  if (body.action === 'add') {
    const items = (Array.isArray(body.items) ? body.items : [])
      .filter((x) => x && ID.test(String(x.id)))
      .slice(0, 500)
      .map((x) => ({
        code,
        file_id: String(x.id),
        name: text(x.name, 200),
        kind: x.kind === 'video' ? 'video' : 'image',
        folder: text(x.folder, 300),
      }));
    if (!items.length) throw new HttpError(400, 'Chưa chọn ảnh nào.');
    const count = await supabase(`/rest/v1/client_flags?${byCode}&select=file_id&limit=${MAX_PER_CLIENT + 1}`).catch(explain);
    if ((count || []).length + items.length > MAX_PER_CLIENT) throw new HttpError(400, `Tối đa ${MAX_PER_CLIENT} ảnh gắn cờ.`);
    await supabase('/rest/v1/client_flags?on_conflict=code,file_id', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Prefer: 'resolution=ignore-duplicates,return=minimal' },
      body: JSON.stringify(items),
    }).catch(explain);
  } else if (body.action === 'remove') {
    const ids = (Array.isArray(body.ids) ? body.ids : []).map(String).filter((x) => ID.test(x)).slice(0, 500);
    if (!ids.length) throw new HttpError(400, 'Chưa chọn ảnh nào.');
    await supabase(`/rest/v1/client_flags?${byCode}&file_id=in.(${ids.join(',')})`, {
      method: 'DELETE',
      headers: { Prefer: 'return=minimal' },
    }).catch(explain);
  } else if (body.action === 'note') {
    const id = String(body.id || '');
    if (!ID.test(id)) throw new HttpError(400, 'Ảnh không hợp lệ.');
    await supabase(`/rest/v1/client_flags?${byCode}&file_id=eq.${id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Prefer: 'return=minimal' },
      body: JSON.stringify({ note: text(body.note, 1000) }),
    }).catch(explain);
  } else {
    throw new HttpError(400, 'Thao tác không hợp lệ.');
  }

  const rows = await supabase(`/rest/v1/client_flags?${byCode}&${SELECT}&order=name.asc&limit=${MAX_PER_CLIENT}`).catch(explain);
  return res.status(200).json({ flags: (rows || []).map((r) => rowOut(r, admin)) });
});
