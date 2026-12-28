// /api/usage?visits=1 (gộp vào api/usage.js vì gói Hobby của Vercel chỉ cho tối đa 12 hàm API).
// THỐNG KÊ NGUỒN TRUY CẬP — không cần tạo link riêng cho từng nơi: nguồn đoán từ
//   1) tham số ?card (mã QR trên card visit) hoặc ?qr (mã QR in ra chỗ khác), trình duyệt tự xoá khỏi thanh địa chỉ,
//   2) trình duyệt trong app (User-Agent: Facebook, Messenger, Instagram, Threads, Zalo, TikTok),
//   3) utm_source / zarsrc / fbclid mà các app tự gắn vào link,
//   4) trang dẫn tới (document.referrer).
// Không có gì ở trên = "Trực tiếp" (gõ địa chỉ, bookmark, quét QR bằng camera không có ?qr...).
//
// POST { r: host trang dẫn tới, qr: 0|1, card: 0|1, utm: utm_source, zar: 0|1, fb: 0|1 }  (khách, 1 lần / tab) → 204
// GET  ?days=30  (chỉ admin) → { today: 'YYYY-MM-DD', rows: [{ day, source, hits }] }
const { requireAdmin, requireSameOrigin, supabase, HttpError, clientIp } = require('./_lib');

// Giới hạn mỗi IP (bộ nhớ máy chủ). Vượt thì BỎ QUA trong im lặng (204), KHÔNG trả 429: 429 lặp lại sẽ bị
// spamStrike() tự chặn IP, mà nhiều khách 4G dùng chung 1 IP (CGNAT) → không được chặn oan.
const PER_IP_MAX = 60;
const PER_IP_WINDOW_MS = 10 * 60 * 1000;
const perIp = new Map(); // ip -> { start, count }
function overLimit(ip) {
  const now = Date.now();
  let hit = perIp.get(ip);
  if (!hit || now - hit.start > PER_IP_WINDOW_MS) {
    hit = { start: now, count: 0 };
    perIp.set(ip, hit);
    if (perIp.size > 20000) for (const [k, v] of perIp) if (now - v.start > PER_IP_WINDOW_MS) perIp.delete(k);
  }
  return ++hit.count > PER_IP_MAX;
}

const SOURCES = ['facebook', 'messenger', 'instagram', 'threads', 'zalo', 'tiktok', 'search', 'qr', 'card', 'direct', 'other'];

/** Từ khoá trong tên miền / utm_source / android-app:// → nguồn. Thứ tự quan trọng (messenger trước facebook). */
const KEYWORDS = [
  ['messenger', /messenger|orca/],
  ['threads', /threads|barcelona/],
  ['instagram', /instagram|^ig$/],
  ['facebook', /facebook|^fb$|(^|\.)fb\.(com|me)$|katana/],
  ['zalo', /zalo/],
  ['tiktok', /tiktok|musical|bytedance/],
  ['qr', /^qr/],
  ['search', /(^|\.)google\.|(^|\.)bing\.com$|coccoc|duckduckgo|(^|\.)yahoo\.|yandex|googlequicksearchbox/],
];

/** Trình duyệt bên trong app (chính xác nhất, vì nhiều app không gửi referrer). */
const IN_APP = [
  ['threads', /Barcelona/i],
  ['instagram', /Instagram/i],
  ['messenger', /Messenger|Orca-Android|FB_IAB\/MESSENGER/i],
  ['facebook', /FBAN|FBAV|FB_IAB|FBIOS|FB4A/i],
  ['zalo', /Zalo/i],
  ['tiktok', /musical_ly|BytedanceWebview|TikTok|trill_/i],
];

const match = (text) => {
  const t = String(text || '').toLowerCase();
  if (!t) return null;
  for (const [src, re] of KEYWORDS) if (re.test(t)) return src;
  return null;
};

function classify(body, ua, ownHost) {
  if (body.card) return 'card';
  if (body.qr) return 'qr';
  for (const [src, re] of IN_APP) if (re.test(ua)) return src;
  const utm = match(body.utm);
  if (utm) return utm;
  if (body.zar) return 'zalo';
  const host = String(body.r || '').toLowerCase().slice(0, 200);
  if (host && host !== ownHost) return match(host) || 'other';
  if (body.fb) return 'facebook';
  return 'direct';
}

const isoDay = (d) => d.toISOString().slice(0, 10);
/** Hôm nay theo giờ Việt Nam (UTC+7, không đổi giờ mùa hè). */
const vnToday = () => isoDay(new Date(Date.now() + 7 * 3600 * 1000));

module.exports = async function visits(req, res) {
  if (req.method === 'POST') {
    requireSameOrigin(req);
    // Admin đang đăng nhập + IP an toàn (IP của chủ trang) không tính.
    if (req._ipSafe) return res.status(204).end();
    if (overLimit(clientIp(req))) return res.status(204).end();
    const body = req.body && typeof req.body === 'object' ? req.body : {};
    const ownHost = String(req.headers['x-forwarded-host'] || req.headers.host || '').toLowerCase();
    const source = classify(body, String(req.headers['user-agent'] || ''), ownHost);
    if (!SOURCES.includes(source)) throw new HttpError(400, 'Nguồn không hợp lệ.');
    await supabase('/rest/v1/rpc/visit_hit', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ p_source: source }),
    });
    return res.status(204).end();
  }

  if (req.method !== 'GET') throw new HttpError(405, 'Method not allowed');
  await requireAdmin(req);
  const days = Math.min(Math.max(Math.round(Number(req.query.days) || 30), 1), 800);
  const today = vnToday();
  const from = isoDay(new Date(Date.parse(today) - (days - 1) * 86400000));
  const rows = await supabase(`/rest/v1/visit_stats?select=day,source,hits&day=gte.${from}&order=day.asc&limit=20000`).catch((e) => {
    if (/visit_stats/.test(e.message) || e.supabaseStatus === 404) {
      throw new HttpError(500, 'Chưa có bảng thống kê. Hãy chạy lại file supabase/setup.sql trên Supabase.');
    }
    throw e;
  });
  return res.status(200).json({ today, rows: rows || [] });
};
