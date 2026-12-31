// SERA ORBIT (app quét bài trên máy tính) ↔ APP ĐIỆN THOẠI "Draco Admin".
// Web đứng giữa: giữ bài SeRa gửi lên + trạng thái nút Tim, và gửi thông báo tới điện thoại.
// Gọi từ api/chats.js qua /api/chats?sera=1 (gộp vào đây vì đã hết 12 hàm API). Bảng: sera_items, sera_device (setup.sql).
//
// 3 kiểu người gọi:
//  - SeRa chưa kết nối : POST { action: 'connect', code }                     (mã 8 số lấy trên điện thoại, dùng 1 lần, hạn 10 phút)
//  - SeRa đã kết nối   : POST + header x-sera-key: { action: 'post' | 'alert' | 'sync' | 'test' | 'stop' | 'control', ... }. Khoá này KHÔNG mở được gì khác.
//  - App (admin)       : GET (danh sách) · POST { action: 'act' | 'seen' | 'pair' | 'unpair' | 'power', ... }
//
// Nút Tim: điện thoại bấm → đổi `state` + bật `dirty`; SeRa hỏi 'sync' thấy dirty thì làm theo rồi xác nhận (ack) → tắt dirty.
// Nhờ vậy tắt máy tính bao lâu thì lệnh vẫn chờ, không bị mất.
const crypto = require('crypto');
const { requireAdmin, supabase, HttpError, rateLimit } = require('./_lib');
const { notifyPhones } = require('./_push');

const KEEP_DAYS = 14;
const LIST_MAX = 200;
const ID = /^[0-9a-f]{12}$/;
const PAGES = { threads: 'Threads', facebook: 'Facebook' };
const STATES = ['none', 'pending', 'queued', 'liked', 'unqueued', 'skipped', 'failed', 'expired', 'done'];

/** Nút bấm trên điện thoại: thao tác → các trạng thái được phép bấm + trạng thái mới (giống hệt nút Telegram của SeRa). */
const ACTS = {
  like: { from: ['pending', 'skipped', 'failed'], to: 'queued' },
  skip: { from: ['pending', 'queued'], to: 'skipped' },
  cancel: { from: ['queued'], to: 'pending' },
  unlike: { from: ['liked'], to: 'unqueued' },
  keep: { from: ['unqueued'], to: 'liked' },
};

const JSON_HEADERS = { 'Content-Type': 'application/json' };
const sha = (s) => crypto.createHash('sha256').update(String(s)).digest('hex');
const sameHash = (a, b) => Boolean(a && b && a.length === b.length && crypto.timingSafeEqual(Buffer.from(a), Buffer.from(b)));
/** Chữ từ mạng xã hội: bỏ ký tự rỗng (database không nhận) + cắt độ dài. */
const clean = (v, max) => (typeof v === 'string' ? v.replace(/\u0000/g, '').trim().slice(0, max) : '');
const isoOf = (v) => (Number.isFinite(Date.parse(v)) ? new Date(v).toISOString() : new Date().toISOString());

/** Bảng chưa tạo (chưa chạy lại setup.sql) → báo rõ cách sửa. */
function explain(e) {
  if (e.supabaseStatus === 404 || /(does not exist|schema cache)/i.test(e.message)) {
    throw new HttpError(500, 'Chưa có bảng lưu bài SeRa. Hãy chạy lại file supabase/setup.sql trên Supabase.');
  }
  throw e;
}
const db = (path, options) => supabase(`/rest/v1/${path}`, options).catch(explain);
const patch = (path, body, back = false) =>
  db(path, { method: 'PATCH', headers: { ...JSON_HEADERS, Prefer: back ? 'return=representation' : 'return=minimal' }, body: JSON.stringify(body) });

async function device() {
  return ((await db('sera_device?id=eq.1&select=*')) || [])[0] || null;
}
const saveDevice = (body) =>
  db('sera_device?on_conflict=id', {
    method: 'POST',
    headers: { ...JSON_HEADERS, Prefer: 'resolution=merge-duplicates,return=minimal' },
    body: JSON.stringify({ id: 1, ...body }),
  });

/** "12 phút trước" / "3 giờ trước" / "2 ngày trước" tính tới lúc này. */
function agoText(iso) {
  const minutes = Math.max(0, Math.round((Date.now() - Date.parse(iso)) / 60000));
  if (minutes < 1) return 'vừa xong';
  if (minutes < 60) return `${minutes} phút trước`;
  if (minutes < 24 * 60) return `${Math.round(minutes / 60)} giờ trước`;
  return `${Math.floor(minutes / 1440)} ngày trước`;
}

// ---------- SeRa (máy tính) ----------

async function connect(req, body) {
  // đếm chung cho mọi IP: mã 8 số mà chỉ thử được 10 lần / 10 phút thì không dò nổi
  await rateLimit(req, [{ key: 'sera-connect', max: 10, windowSec: 600, message: 'Thử mã quá nhiều lần, hãy đợi 10 phút rồi lấy mã mới.' }]);
  const d = await device();
  const code = String(body.code || '').replace(/\D/g, '');
  if (!d || !d.pair_hash || Date.parse(d.pair_expires) < Date.now() || !sameHash(d.pair_hash, sha(code))) {
    throw new HttpError(400, 'Mã không đúng hoặc đã hết hạn. Hãy lấy mã mới trong app Draco Admin.');
  }
  const key = crypto.randomBytes(32).toString('base64url');
  await saveDevice({ key_hash: sha(key), pair_hash: null, pair_expires: null, last_seen: new Date().toISOString() });
  return { key };
}

// SeRa báo đã tắt (action 'stop'): đánh dấu bằng mốc 1970 ở ô pair_expires khi không có mã ghép nào đang chờ
// (mượn ô sẵn có để khỏi phải chạy lại setup.sql). last_seen giữ nguyên ý nghĩa.
const STOPPED_AT = '1970-01-01T00:00:00.000Z';
const RUNNING_MS = 6.5 * 60000; // SeRa hỏi 5 phút / lần khi rảnh + trễ ghi last_seen tối đa 1 phút
const isStopped = (d) => Boolean(d && !d.pair_hash && d.pair_expires && Date.parse(d.pair_expires) === 0);

async function requireSera(req) {
  const d = await device();
  if (!d || !sameHash(d.key_hash, sha(req.headers['x-sera-key'] || ''))) {
    throw new HttpError(401, 'SeRa chưa được kết nối hoặc đã bị ngắt. Hãy kết nối lại bằng mã trong app Draco Admin.');
  }
  // 'control' (hỏi lệnh bật/tắt, gửi cả khi không quét) không được tính là đang chạy
  if (req.body && req.body.action === 'control') return;
  // ghi "liên lạc gần nhất" tối đa 1 lần / phút cho nhẹ database
  const stopped = isStopped(d);
  // SeRa gửi gì khác 'stop' sau khi đã báo tắt = đang chạy lại → xoá dấu ngay, không chờ hết 1 phút
  if (stopped && req.body && req.body.action !== 'stop') {
    await patch('sera_device?id=eq.1', { pair_expires: null, last_seen: new Date().toISOString() });
  } else if (!d.last_seen || Date.now() - Date.parse(d.last_seen) > 60000) {
    await patch('sera_device?id=eq.1', { last_seen: new Date().toISOString() });
  }
}

/** SeRa vừa tắt. Đang chờ mã ghép thì không đụng tới ô đó. */
async function stop() {
  await patch('sera_device?id=eq.1&pair_hash=is.null', { pair_expires: STOPPED_AT });
  return { ok: true };
}

// ---------- Bật / tắt SeRa từ app ----------
// SeRa hỏi 'control' 15 giây / lần (cả khi ngừng quét). Lưu 2 dòng riêng trong sera_items (khỏi phải chạy SQL):
//   'control' = SeRa ghi (đang chạy không, đã làm lệnh nào) · 'command' = app ghi (lệnh mới nhất).
// Tách 2 dòng để hai bên ghi cùng lúc không đè mất lệnh. Id không phải 12 ký tự hex nên không trùng bài nào.
const ONLINE_MS = 60000;
const CMD_MS = 2 * 60000;
const ERROR_SHOWN_MS = 10 * 60000;

async function powerRows() {
  const rows = (await db('sera_items?id=in.(control,command)&select=id,content')) || [];
  const read = (id) => {
    try {
      return JSON.parse(rows.find((r) => r.id === id).content);
    } catch {
      return null;
    }
  };
  return { state: read('control'), command: read('command') };
}
const savePower = (id, value) =>
  db('sera_items?on_conflict=id', {
    method: 'POST',
    headers: { ...JSON_HEADERS, Prefer: 'resolution=merge-duplicates,return=minimal' },
    // created_at mới mỗi lần ghi để không bị dọn như bài cũ
    body: JSON.stringify({ id, kind: 'alert', content: JSON.stringify(value), seen: true, created_at: new Date().toISOString() }),
  });
const fresh = (at, ms) => Boolean(at) && Date.now() - Date.parse(at) < ms;

function powerView({ state, command }) {
  const online = fresh(state && state.at, ONLINE_MS);
  const done = Boolean(command && state && state.doneId === command.id);
  const waiting = Boolean(command && !done && fresh(command.at, CMD_MS));
  let error = null;
  if (command && !waiting && fresh(command.at, ERROR_SHOWN_MS)) {
    error = done ? state.error || null : 'SeRa không phản hồi lệnh. Hãy thử lại.';
  }
  return {
    online,
    running: online && Boolean(state.running),
    stopping: online && Boolean(state.stopping),
    pending: waiting ? command.want : null,
    error,
  };
}

/** SeRa báo tình trạng + nhận lệnh đang chờ. Trả lệnh tới khi nhận done cùng id, quá 2 phút thì bỏ. */
async function control(b) {
  const { state, command } = await powerRows();
  const next = {
    at: new Date().toISOString(),
    running: Boolean(b.running),
    stopping: Boolean(b.stopping),
    doneId: (state && state.doneId) || null,
    error: (state && state.error) || null,
  };
  if (b.done && typeof b.done.id === 'string') {
    next.doneId = clean(b.done.id, 40);
    next.error = b.done.ok ? null : clean(b.done.error, 300) || 'SeRa không làm được lệnh.';
  }
  await savePower('control', next);
  const waiting = command && command.id !== next.doneId && fresh(command.at, CMD_MS);
  return { cmd: waiting ? { id: command.id, want: command.want } : null };
}

/** App bấm bật / tắt. */
async function power(b) {
  if (typeof b.on !== 'boolean') throw new HttpError(400, 'Thao tác không hợp lệ.');
  const { state } = await powerRows();
  if (!fresh(state && state.at, ONLINE_MS)) throw new HttpError(409, 'Máy tính đang tắt hoặc SeRa chưa mở.');
  const command = { id: crypto.randomBytes(6).toString('hex'), want: b.on ? 'start' : 'stop', at: new Date().toISOString() };
  await savePower('command', command);
  return { power: powerView({ state, command }) };
}

/** SeRa gửi 1 bài. Gửi trùng (mất mạng rồi gửi lại) thì không báo lần 2, chỉ trả trạng thái đang có. */
async function addPost(b) {
  if (!ID.test(b.id) || !PAGES[b.page] || !/^https:\/\//.test(b.url || '')) throw new HttpError(400, 'Bài không hợp lệ.');
  const row = {
    id: b.id,
    kind: 'post',
    page: b.page,
    url: clean(b.url, 1000),
    author: clean(b.author, 200),
    content: clean(b.content, 2000),
    seller: Boolean(b.seller),
    far: Boolean(b.far),
    posted_at: isoOf(b.posted_at),
    scanned_at: isoOf(b.scanned_at),
    state: b.buttons ? 'pending' : 'none',
  };
  const added = await db('sera_items?on_conflict=id', {
    method: 'POST',
    headers: { ...JSON_HEADERS, Prefer: 'resolution=ignore-duplicates,return=representation' },
    body: JSON.stringify(row),
  });
  if (!added || !added.length) {
    const old = await db(`sera_items?id=eq.${b.id}&select=state`);
    return { state: (old && old[0] && old[0].state) || row.state, duplicate: true };
  }
  const warn = [row.seller && '⚠️ Nghi quảng cáo', row.far && '📍 Có thể ngoài khu vực'].filter(Boolean).join(' · ');
  await notifyPhones({
    channelId: 'sera',
    title: `${PAGES[row.page]} · đăng ${agoText(row.posted_at)}`,
    body: [warn, row.author, row.content.length > 400 ? row.content.slice(0, 400) + '…' : row.content].filter(Boolean).join('\n'),
    data: { seraId: row.id },
    tag: `sera-${row.id}`,
  });
  if (Math.random() < 0.05) {
    const old = new Date(Date.now() - KEEP_DAYS * 86400000).toISOString();
    await db(`sera_items?created_at=lt.${old}`, { method: 'DELETE' }).catch(() => undefined);
  }
  return { state: row.state };
}

/** Cảnh báo (phiên đăng nhập hết hạn, đọc 0 bài...). */
async function addAlert(b) {
  const text = clean(b.text, 1000);
  if (!text) throw new HttpError(400, 'Cảnh báo trống.');
  const id = crypto.randomBytes(6).toString('hex');
  const now = new Date().toISOString();
  await db('sera_items', {
    method: 'POST',
    headers: { ...JSON_HEADERS, Prefer: 'return=minimal' },
    body: JSON.stringify({ id, kind: 'alert', page: PAGES[b.page] ? b.page : '', content: text, posted_at: now, scanned_at: now, state: 'none' }),
  });
  // tài khoản clone bị chặn: kênh riêng (âm riêng, app Draco Admin từ 1.2.0)
  await notifyPhones({ channelId: text.includes('(checkpoint)') ? 'sera_blocked' : 'sera', title: 'SeRa Orbit', body: text, data: { seraId: id }, tag: `sera-${id}` });
  return { ok: true };
}

// liked / unliked vẫn nằm đây vì SeRa báo kết quả thì ghi đè trạng thái (xem sync), nhưng không gửi thông báo
const RESULT_TEXT = {
  liked: '❤️ Đã tim',
  unliked: '💔 Đã gỡ tim',
  like_failed: '⚠️ Không tim được',
  unlike_failed: '⚠️ Không gỡ tim được',
};

/**
 * SeRa hỏi định kỳ. body = { states: [{ id, state, prior, result? }], ack: [{ id, state }] }
 *  - states có `result` = clone vừa làm xong → là sự thật, ghi đè luôn. Không có result (bấm trên Telegram, hết hạn) → nhường lệnh mới trên điện thoại.
 *  - ack = lệnh SeRa đã nhận. Chỉ tắt dirty nếu trạng thái chưa đổi thêm lần nữa.
 * Trả về các lệnh điện thoại chưa được nhận.
 */
async function sync(b) {
  const list = (v) => (Array.isArray(v) ? v : []).filter((x) => x && ID.test(x.id) && STATES.includes(x.state)).slice(0, 50);
  for (const s of list(b.states)) {
    const body = { state: s.state, prior: Boolean(s.prior), state_at: new Date().toISOString() };
    if (RESULT_TEXT[s.result]) {
      const rows = await patch(`sera_items?id=eq.${s.id}`, { ...body, dirty: false }, true);
      const it = rows && rows[0];
      // tim / gỡ tim xong thì không báo, chỉ báo khi lỗi
      if (it && /failed/.test(s.result)) {
        await notifyPhones({
          channelId: 'sera',
          title: `${RESULT_TEXT[s.result]} · ${PAGES[it.page] || ''}`,
          body: [it.author, it.content.slice(0, 200)].filter(Boolean).join('\n'),
          data: { seraId: it.id },
          tag: `sera-${it.id}`, // thay thông báo cũ của chính bài đó
        });
      }
    } else {
      await patch(`sera_items?id=eq.${s.id}&dirty=is.false`, body);
    }
  }
  for (const a of list(b.ack)) await patch(`sera_items?id=eq.${a.id}&state=eq.${a.state}`, { dirty: false });
  const items = await db('sera_items?dirty=is.true&kind=eq.post&order=state_at.asc&limit=50&select=id,page,url,author,state,prior');
  return { items: items || [] };
}

// ---------- App Draco Admin ----------

async function listForApp() {
  const [items, d, rows] = await Promise.all([
    db(`sera_items?id=not.in.(control,command)&select=id,kind,page,url,author,content,seller,far,posted_at,scanned_at,created_at,state,prior,seen&order=created_at.desc&limit=${LIST_MAX}`),
    device(),
    powerRows(),
  ]);
  const connected = Boolean(d && d.key_hash);
  const view = powerView(connected ? rows : {});
  return {
    power: view,
    items: items || [],
    unread: (items || []).filter((x) => !x.seen).length,
    connected,
    pairing: Boolean(d && d.pair_hash && Date.parse(d.pair_expires) > Date.now()),
    lastSeen: (d && d.last_seen) || null,
    // bản SeRa có 'control' báo thẳng đang quét hay không; bản cũ thì đoán theo lần liên lạc gần nhất
    running: view.online ? view.running : Boolean(connected && !isStopped(d) && d.last_seen && Date.now() - Date.parse(d.last_seen) < RUNNING_MS),
  };
}

async function act(b) {
  const a = ACTS[b.do];
  if (!ID.test(b.id) || !a) throw new HttpError(400, 'Thao tác không hợp lệ.');
  const rows = await patch(
    `sera_items?id=eq.${b.id}&state=in.(${a.from.join(',')})`,
    { state: a.to, dirty: true, state_at: new Date().toISOString() },
    true,
  );
  if (rows && rows.length) return { state: a.to };
  const now = await db(`sera_items?id=eq.${b.id}&select=state`);
  if (!now || !now.length) throw new HttpError(404, 'Bài này không còn trong danh sách.');
  if (now[0].state === a.to) return { state: a.to }; // bấm 2 lần
  throw new HttpError(409, 'Bài vừa đổi trạng thái, hãy xem lại rồi bấm lần nữa.');
}

module.exports = async function seraHandler(req, res) {
  const b = (req.method === 'POST' && req.body) || {};
  if (b.action === 'connect') return res.status(200).json(await connect(req, b));

  if (req.headers['x-sera-key'] !== undefined) {
    await requireSera(req);
    const run = { post: () => addPost(b), alert: () => addAlert(b), sync: () => sync(b), test: testFromSera, stop, control: () => control(b) }[b.action];
    if (!run) throw new HttpError(400, 'Thao tác không hợp lệ.');
    return res.status(200).json(await run());
  }

  await requireAdmin(req);
  if (req.method === 'GET') return res.status(200).json(await listForApp());
  if (req.method !== 'POST') throw new HttpError(405, 'Method not allowed');
  if (b.action === 'act') return res.status(200).json(await act(b));
  if (b.action === 'power') return res.status(200).json(await power(b));
  if (b.action === 'seen') {
    // chỉ đánh dấu tới bài mới nhất app ĐÃ hiện, bài vừa tới sau đó vẫn là chưa xem
    // (giữ nguyên chuỗi server đã trả: đổi qua Date sẽ mất phần triệu giây và sót đúng bài mới nhất)
    if (!Number.isFinite(Date.parse(b.until))) throw new HttpError(400, 'Thiếu mốc thời gian.');
    await patch(`sera_items?seen=is.false&created_at=lte.${encodeURIComponent(b.until)}`, { seen: true });
    return res.status(200).json({ ok: true });
  }
  if (b.action === 'pair') {
    const code = String(crypto.randomInt(0, 1e8)).padStart(8, '0');
    const expires = new Date(Date.now() + 10 * 60000).toISOString();
    await saveDevice({ pair_hash: sha(code), pair_expires: expires });
    return res.status(200).json({ code, expires });
  }
  if (b.action === 'unpair') {
    await saveDevice({ key_hash: null, pair_hash: null, pair_expires: null });
    return res.status(200).json({ ok: true });
  }
  throw new HttpError(400, 'Thao tác không hợp lệ.');
};

/** Nút "Gửi thử" trong SeRa: báo số điện thoại đã nhận lệnh để biết có ai nhận không. */
async function testFromSera() {
  const { phones, errors } = await notifyPhones({ channelId: 'sera', title: 'SeRa Orbit', body: 'SeRa đã kết nối với app Draco Admin.', tag: 'sera-test' });
  if (!phones) throw new HttpError(409, 'Chưa có điện thoại nào bật thông báo. Mở app Draco Admin, vào Thêm và bật Thông báo.');
  if (errors.length) throw new HttpError(502, `Không gửi được thông báo: ${errors[0]}`);
  return { ok: true };
}
