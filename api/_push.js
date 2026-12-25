// THÔNG BÁO ĐẨY cho app điện thoại "Draco Admin" (qua dịch vụ Expo Push, không cần khoá bí mật).
// File bắt đầu bằng "_" nên Vercel không tính là 1 hàm API (đã dùng hết 12 hàm của gói Hobby).
// - chat.js  gọi notifyApp() khi khách nhắn.
// - chats.js gọi pushAction() cho POST /api/chats?push=1 { action: 'register' | 'unregister' | 'test', token } (chỉ admin).
// Mã điện thoại lưu ở bảng public.push_tokens (supabase/setup.sql).
const { supabase, HttpError } = require('./_lib');

const TOKEN = /^Expo(?:nent)?PushToken\[[\w-]{10,100}\]$/;
const CHANNEL = 'messages'; // phải trùng tên kênh trong app, sai thì Android không hiện

/** Gửi tới các điện thoại; mã nào Expo báo không còn dùng (gỡ app...) thì xoá. Trả về danh sách lỗi (rỗng = ổn). */
async function sendPush(tokens, message) {
  if (!tokens.length) return [];
  const res = await fetch('https://exp.host/--/api/v2/push/send', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify(tokens.map((to) => ({ to, channelId: CHANNEL, priority: 'high', ...message }))),
    signal: AbortSignal.timeout(4000),
  });
  const json = await res.json().catch(() => null);
  if (!res.ok || !json || !Array.isArray(json.data)) {
    throw new Error(`Expo báo lỗi ${res.status}: ${JSON.stringify((json && json.errors) || '').slice(0, 200)}`);
  }
  const errors = [];
  await Promise.all(
    json.data.map(async (ticket, i) => {
      if (!ticket || ticket.status !== 'error') return;
      errors.push(ticket.message || 'không rõ');
      if (ticket.details && ticket.details.error === 'DeviceNotRegistered') await removeToken(tokens[i]).catch(() => undefined);
    }),
  );
  return errors;
}

const removeToken = (token) => supabase(`/rest/v1/push_tokens?token=eq.${encodeURIComponent(token)}`, { method: 'DELETE' });

/**
 * Khách vừa nhắn → báo app. Bot đang trả lời: chỉ báo tin CHƯA ĐỌC ĐẦU TIÊN; bot đã ngưng: báo mọi tin.
 * Không bao giờ báo lỗi ra ngoài (thông báo hỏng thì khách vẫn chat bình thường).
 */
async function notifyApp(conversationId, name, text, botPaused) {
  try {
    const [rows, phones] = await Promise.all([
      supabase(`/rest/v1/chat_conversations?id=eq.${conversationId}&select=*`),
      supabase('/rest/v1/push_tokens?select=token&limit=20'),
    ]);
    const c = rows && rows[0];
    if (!c || !phones || !phones.length || (!botPaused && c.unread_admin !== 1)) return;
    const errors = await sendPush(
      phones.map((p) => p.token),
      {
        title: `${(c.name || name || 'Khách').trim()} - ${c.seq || '#' + conversationId.slice(0, 6)}`,
        body: text.length > 500 ? text.slice(0, 500) + '…' : text,
        data: { chatId: conversationId }, // app dùng để mở đúng cuộc trò chuyện
        tag: conversationId, // tin sau của cùng 1 khách thay thông báo trước, không chất đống
      },
    );
    if (errors.length) console.warn(`[push] ${errors.join(' | ').slice(0, 300)}`);
  } catch (e) {
    console.warn(`[push] Không gửi được thông báo tới app (${e.message}).`);
  }
}

/** Bảng chưa tạo (chưa chạy lại setup.sql) → báo rõ cách sửa. */
function explain(e) {
  if (/push_tokens/.test(e.message) || e.supabaseStatus === 404) {
    throw new HttpError(500, 'Chưa có bảng lưu điện thoại nhận thông báo. Hãy chạy lại file supabase/setup.sql trên Supabase.');
  }
  throw e;
}

/** POST /api/chats?push=1 — nơi gọi PHẢI kiểm tra admin trước (requireAdmin). */
async function pushAction(body) {
  const token = String((body && body.token) || '');
  if (!TOKEN.test(token)) throw new HttpError(400, 'Mã điện thoại không hợp lệ.');

  if (body.action === 'register') {
    await supabase('/rest/v1/push_tokens?on_conflict=token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Prefer: 'resolution=merge-duplicates,return=minimal' },
      body: JSON.stringify({ token, updated_at: new Date().toISOString() }),
    }).catch(explain);
  } else if (body.action === 'unregister') {
    await removeToken(token).catch(explain);
  } else if (body.action === 'test') {
    let errors;
    try {
      errors = await sendPush([token], { title: 'Draco Admin', body: 'Thông báo đã hoạt động.' });
    } catch (e) {
      throw new HttpError(502, `Không gửi được thông báo thử (${e.message}).`);
    }
    if (errors.length) throw new HttpError(502, `Không gửi được thông báo thử: ${errors[0]}`);
  } else {
    throw new HttpError(400, 'Thao tác không hợp lệ.');
  }
  return { push: true };
}

/**
 * Gửi 1 thông báo tới MỌI điện thoại đã đăng ký (SeRa dùng, api/_sera.js). message có thể đặt channelId riêng.
 * Không bao giờ lỗi: trả { phones, errors } để nơi gọi tự quyết định.
 */
async function notifyPhones(message) {
  try {
    const phones = (await supabase('/rest/v1/push_tokens?select=token&limit=20')) || [];
    const errors = await sendPush(phones.map((p) => p.token), message);
    if (errors.length) console.warn(`[push] ${errors.join(' | ').slice(0, 300)}`);
    return { phones: phones.length, errors };
  } catch (e) {
    console.warn(`[push] Không gửi được thông báo tới app (${e.message}).`);
    return { phones: -1, errors: [e.message] };
  }
}

module.exports = { notifyApp, notifyPhones, pushAction };
