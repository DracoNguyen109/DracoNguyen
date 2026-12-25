// Lịch sử trò chuyện chatbot (chỉ admin).
// GET    /api/chats                      : danh sách cuộc trò chuyện (mới nhất trước) + tổng số tin chưa đọc
// GET    /api/chats?id=<uuid>            : toàn bộ tin của 1 cuộc trò chuyện (đánh dấu đã đọc)
// POST   /api/chats  { id, text }        : chủ trang trả lời trực tiếp (hiện ở khách là tin từ chủ trang).
//                                          Bot AI tự tạm dừng ở cuộc trò chuyện này.
// PATCH  /api/chats  { id, botPaused }   : tạm dừng / bật lại bot AI cho cuộc trò chuyện
// DELETE /api/chats?id=<uuid>            : xoá cuộc trò chuyện (kèm toàn bộ tin)
// POST   /api/chats?push=1 { action, token } : app Draco Admin đăng ký / huỷ / thử thông báo đẩy (api/_push.js)
// *      /api/chats?sera=1               : SeRa Orbit gửi bài + tab SeRa trong app Draco Admin (api/_sera.js)
const { handle, requireAdmin, supabase, HttpError } = require('./_lib');
const { pushAction } = require('./_push');
const seraHandler = require('./_sera');

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MAX_REPLY = 4000;

function idOf(value) {
  const id = String(value || '');
  if (!UUID.test(id)) throw new HttpError(400, 'Mã cuộc trò chuyện không hợp lệ.');
  return id.toLowerCase();
}

/** Bảng chưa tạo (chưa chạy lại setup.sql) → báo rõ cách sửa. */
function explain(e) {
  if (/chat_(conversations|messages|add_message)/.test(e.message) || e.supabaseStatus === 404) {
    throw new HttpError(500, 'Chưa có bảng lưu lịch sử trò chuyện. Hãy chạy lại file supabase/setup.sql trên Supabase.');
  }
  throw e;
}

module.exports = handle(async (req, res) => {
  const q = req.query || {};
  // SeRa Orbit (máy tính) + tab SeRa trong app: tự kiểm tra quyền bên trong (SeRa dùng khoá riêng, không phải admin)
  if (q.sera) return seraHandler(req, res);

  await requireAdmin(req);

  // Điện thoại cài app Draco Admin: đăng ký / huỷ / gửi thử thông báo (gộp vào đây vì đã hết 12 hàm API)
  if (q.push) {
    if (req.method !== 'POST') throw new HttpError(405, 'Method not allowed');
    return res.status(200).json(await pushAction(req.body));
  }

  if (req.method === 'GET' && !q.id) {
    const conversations = await supabase(
      '/rest/v1/chat_conversations?select=*&order=updated_at.desc&limit=300',
    ).catch(explain);
    const unread = (conversations || []).reduce((sum, c) => sum + (c.unread_admin || 0), 0);
    return res.status(200).json({ conversations: conversations || [], unread });
  }

  if (req.method === 'GET') {
    const id = idOf(q.id);
    const [messages, rows] = await Promise.all([
      supabase(`/rest/v1/chat_messages?conversation_id=eq.${id}&order=id.asc&limit=1000&select=id,role,text,created_at`),
      supabase(`/rest/v1/chat_conversations?id=eq.${id}&select=id,bot_paused,created_at`),
    ]).catch(explain);
    if (!rows || !rows.length) throw new HttpError(404, 'Cuộc trò chuyện không còn tồn tại.');
    await supabase(`/rest/v1/chat_conversations?id=eq.${id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Prefer: 'return=minimal' },
      body: JSON.stringify({ unread_admin: 0 }),
    });
    return res.status(200).json({ messages: messages || [], botPaused: Boolean(rows[0].bot_paused) });
  }

  if (req.method === 'POST') {
    const body = req.body || {};
    const id = idOf(body.id);
    const text = typeof body.text === 'string' ? body.text.trim().slice(0, MAX_REPLY) : '';
    if (!text) throw new HttpError(400, 'Chưa nhập nội dung trả lời.');
    const message = await supabase('/rest/v1/rpc/chat_add_message', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ p_conversation: id, p_role: 'owner', p_text: text }),
    }).catch(explain);
    return res.status(200).json({ message, botPaused: Boolean(message && message.bot_paused) });
  }

  if (req.method === 'PATCH') {
    const body = req.body || {};
    const id = idOf(body.id);
    await supabase(`/rest/v1/chat_conversations?id=eq.${id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Prefer: 'return=minimal' },
      // bật lại bot → coi như đã đọc hết (đang mở cuộc trò chuyện) → tin chưa đọc đầu tiên sau đó được báo lên app
      body: JSON.stringify(body.botPaused ? { bot_paused: true } : { bot_paused: false, unread_admin: 0 }),
    }).catch(explain);
    return res.status(200).json({ ok: true });
  }

  if (req.method === 'DELETE') {
    const id = idOf(q.id);
    await supabase(`/rest/v1/chat_conversations?id=eq.${id}`, { method: 'DELETE' }).catch(explain);
    return res.status(200).json({ ok: true });
  }

  throw new HttpError(405, 'Method not allowed');
});
