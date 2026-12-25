// Hàm dùng chung cho các API trên Vercel. File bắt đầu bằng "_" nên Vercel không biến nó thành 1 route.
// CHỈ chạy trên server: được phép đọc ADMIN_PASSWORD và SUPABASE_SERVICE_ROLE_KEY.
const crypto = require('node:crypto');

const BUCKET = 'portfolio';
const LIBRARY_PREFIX = 'library/';

class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

function getEnv({ needPassword = false } = {}) {
  const rawUrl = (process.env.SUPABASE_URL || '').trim();
  const key = (process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim();
  const password = process.env.ADMIN_PASSWORD || '';
  const missing = [];
  if (!rawUrl) missing.push('SUPABASE_URL');
  if (!key) missing.push('SUPABASE_SERVICE_ROLE_KEY');
  if (needPassword && !password) missing.push('ADMIN_PASSWORD');
  if (missing.length) {
    throw new HttpError(500, `Thiếu biến môi trường trên Vercel: ${missing.join(', ')}. Thêm vào Settings → Environment Variables rồi Redeploy.`);
  }
  return { url: normalizeSupabaseUrl(rawUrl), key, password };
}

/**
 * Chỉ giữ phần gốc "https://xxxx.supabase.co".
 * Tránh lỗi "Invalid path specified in request URL" khi dán URL có thừa đuôi như /rest/v1/.
 */
function normalizeSupabaseUrl(raw) {
  let parsed;
  try {
    parsed = new URL(/^https?:\/\//i.test(raw) ? raw : `https://${raw}`);
  } catch {
    throw new HttpError(500, `SUPABASE_URL không hợp lệ: "${raw}". Cần dạng https://xxxx.supabase.co`);
  }
  if (/(^|\.)supabase\.com$/i.test(parsed.hostname)) {
    throw new HttpError(
      500,
      'SUPABASE_URL đang là link trang quản lý (supabase.com/dashboard...). Cần Project URL dạng https://xxxx.supabase.co, lấy ở Project Settings → Data API.',
    );
  }
  return parsed.origin;
}

/** Gọi Supabase REST/Storage API bằng service role key. */
async function supabase(path, { method = 'GET', headers = {}, body } = {}) {
  const { url, key } = getEnv();
  const res = await fetch(url + path, {
    method,
    headers: { apikey: key, Authorization: `Bearer ${key}`, ...headers },
    body,
  });
  const text = await res.text();
  let json = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    /* không phải JSON */
  }
  if (!res.ok) {
    const detail = (json && (json.message || json.error || json.hint)) || text || res.statusText;
    const err = new HttpError(502, `Supabase báo lỗi: ${detail}`);
    err.supabaseStatus = res.status;
    throw err;
  }
  return json;
}

const sha256 = (value) => crypto.createHash('sha256').update(String(value)).digest();

/** So sánh 2 chuỗi bí mật mà không lộ thời gian (chống dò). */
function safeEqual(a, b) {
  return crypto.timingSafeEqual(sha256(a), sha256(b));
}

// ---------------------------------------------------------------------
// ĐĂNG NHẬP ADMIN: mật khẩu chỉ gửi 1 lần ở /api/login, server trả về token phiên có chữ ký HMAC.
// Các request admin sau đó gửi token trong header "x-admin-token" (không gửi lại mật khẩu).
// Đổi ADMIN_PASSWORD trên Vercel → mọi token cũ tự mất hiệu lực.
// ---------------------------------------------------------------------
const TOKEN_TTL_MS = 12 * 60 * 60 * 1000; // token sống 12 giờ
const TOKEN_RENEW_AFTER_MS = 60 * 60 * 1000; // dùng quá 1 giờ thì cấp token mới (đang làm việc không bị đăng xuất)

const b64url = (buf) => Buffer.from(buf).toString('base64url');

function tokenKey(password) {
  return sha256(`portfolio-admin-session:${password}`);
}

function signToken(password, now = Date.now()) {
  const payload = b64url(JSON.stringify({ iat: now, exp: now + TOKEN_TTL_MS }));
  const sig = b64url(crypto.createHmac('sha256', tokenKey(password)).update(payload).digest());
  return `${payload}.${sig}`;
}

/** Trả về payload nếu token hợp lệ và chưa hết hạn, ngược lại null. */
function verifyToken(token, password) {
  if (typeof token !== 'string' || token.length > 500 || !password) return null;
  const [payload, sig] = token.split('.');
  if (!payload || !sig) return null;
  const expected = b64url(crypto.createHmac('sha256', tokenKey(password)).update(payload).digest());
  if (!safeEqual(sig, expected)) return null;
  try {
    const data = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
    return typeof data.exp === 'number' && data.exp > Date.now() ? data : null;
  } catch {
    return null;
  }
}

/** Kiểm tra mật khẩu (chỉ dùng ở /api/login). */
function checkPassword(given) {
  const { password } = getEnv({ needPassword: true });
  return typeof given === 'string' && given.length <= 200 && safeEqual(given, password);
}

/** Bắt buộc phải có token admin hợp lệ. Gần hết hạn thì gửi kèm token mới (header x-admin-token-renew). */
async function requireAdmin(req) {
  const { password } = getEnv({ needPassword: true });
  const data = verifyToken(req.headers['x-admin-token'], password);
  if (!data) throw new HttpError(401, 'Phiên đăng nhập đã hết hạn hoặc không hợp lệ. Hãy đăng nhập lại.');
  if (Date.now() - data.iat > TOKEN_RENEW_AFTER_MS && req._res) {
    req._res.setHeader('x-admin-token-renew', signToken(password));
  }
}

/** true nếu request có token admin hợp lệ (không báo lỗi). */
function isAdmin(req) {
  const password = process.env.ADMIN_PASSWORD || '';
  return Boolean(verifyToken(req.headers['x-admin-token'], password));
}

// ---------------------------------------------------------------------
// GIỚI HẠN TẦN SUẤT (chống dò mật khẩu, chống spam/DDoS tầng ứng dụng)
// 2 lớp:
//  1) Bộ nhớ của từng máy chủ: rẻ, chặn ngay các đợt dội request dồn dập.
//  2) Bảng public.rate_limits trên Supabase (hàm rate_limit_hit): đếm CHUNG cho mọi máy chủ Vercel,
//     kẻ tấn công không lách được bằng cách rơi vào máy chủ khác.
//     Chưa chạy lại setup.sql thì tự dùng lớp 1 (có cảnh báo trong log).
// ---------------------------------------------------------------------

/** IP thật của người gọi (Vercel tự ghi đè các header này nên không giả mạo được). */
function clientIp(req) {
  const raw = req.headers['x-real-ip'] || req.headers['x-forwarded-for'] || (req.socket && req.socket.remoteAddress) || 'unknown';
  return String(raw).split(',')[0].trim().slice(0, 64);
}

const memoryHits = new Map();
function memoryHit(key, max, windowSec) {
  const now = Date.now();
  let entry = memoryHits.get(key);
  if (!entry || now - entry.start > windowSec * 1000) entry = { start: now, hits: 0 };
  entry.hits++;
  memoryHits.set(key, entry);
  if (memoryHits.size > 10000) memoryHits.clear();
  return { allowed: entry.hits <= max, retryAfter: Math.ceil((entry.start + windowSec * 1000 - now) / 1000) };
}

let persistentWarned = false;
async function persistentHit(key, max, windowSec) {
  try {
    const r = await supabase('/rest/v1/rpc/rate_limit_hit', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ p_key: key, p_max: max, p_window_seconds: windowSec }),
    });
    return { allowed: Boolean(r && r.allowed), retryAfter: Number((r && r.retry_after) || windowSec) };
  } catch (e) {
    if (!persistentWarned) {
      persistentWarned = true;
      console.warn(`[rate-limit] Không dùng được public.rate_limit_hit (${e.message}). Hãy chạy lại supabase/setup.sql.`);
    }
    return { allowed: true, retryAfter: 0 };
  }
}

/**
 * Áp dụng các luật giới hạn. Vượt luật nào thì báo lỗi 429 kèm header Retry-After.
 * rules: [{ key: 'chat-ip:1.2.3.4', max: 20, windowSec: 600, message?: '...' }, ...]
 */
async function rateLimit(req, rules) {
  for (const rule of rules) {
    const m = memoryHit(rule.key, rule.max, rule.windowSec);
    if (!m.allowed) throw tooMany(req, rule, m.retryAfter);
  }
  // memoryOnly: luật cho request rất thường xuyên (vd: hỏi tin mới), không tốn 1 lần gọi Supabase mỗi request.
  const shared = rules.filter((rule) => !rule.memoryOnly);
  const results = await Promise.all(shared.map((rule) => persistentHit(rule.key, rule.max, rule.windowSec)));
  results.forEach((r, i) => {
    if (!r.allowed) throw tooMany(req, shared[i], r.retryAfter);
  });
}

/** Xoá bộ đếm (vd: đăng nhập đúng thì xoá số lần sai). */
async function resetRateLimit(key) {
  memoryHits.delete(key);
  try {
    await supabase(`/rest/v1/rate_limits?key=eq.${encodeURIComponent(key)}`, { method: 'DELETE' });
  } catch {
    /* chưa có bảng → bỏ qua */
  }
}

function tooMany(req, rule, retryAfter) {
  const seconds = Math.max(1, Math.round(retryAfter));
  if (req._res) req._res.setHeader('Retry-After', String(seconds));
  const minutes = Math.ceil(seconds / 60);
  return new HttpError(429, rule.message || `Bạn thao tác quá nhanh. Vui lòng thử lại sau ${minutes} phút.`);
}

/** Chỉ cho trang web của chính mình gọi (chặn web khác lấy API chatbot của bạn để dùng). */
function requireSameOrigin(req, { allowMissingOrigin = false } = {}) {
  const site = req.headers['sec-fetch-site'];
  if (site && site !== 'same-origin') throw new HttpError(403, 'Không được phép.');
  const origin = req.headers.origin;
  const host = req.headers['x-forwarded-host'] || req.headers.host;
  // Trình duyệt không gửi Origin với GET cùng trang → GET chỉ dựa vào Sec-Fetch-Site ở trên.
  if (!origin && allowMissingOrigin) return;
  if (!origin || !host) throw new HttpError(403, 'Không được phép.');
  let originHost;
  try {
    originHost = new URL(origin).host;
  } catch {
    throw new HttpError(403, 'Không được phép.');
  }
  if (originHost !== host) throw new HttpError(403, 'Không được phép.');
}

/** Các mục chỉ admin + server được đọc (khớp PRIVATE_KEYS trong portfolio.data.ts). notify = token Telegram cũ, vẫn giữ riêng tư. */
const PRIVATE_KEYS = ['chatbotRules', 'chatbotKnowledge', 'clients', 'notify'];

/** Bỏ mọi phần riêng tư trước khi trả cho khách: mục riêng tư + "Thông tin cho chatbot" của từng gói. */
function stripPrivate(data) {
  if (!data) return data;
  for (const key of PRIVATE_KEYS) delete data[key];
  const cats = data.pricing && Array.isArray(data.pricing.categories) ? data.pricing.categories : [];
  for (const c of cats) for (const p of (c && Array.isArray(c.plans) ? c.plans : [])) if (p) delete p.chatInfo;
  return data;
}

// Nhớ nội dung portfolio trong bộ nhớ máy chủ 30 giây: các API công khai (gallery, drive, flags, chat,
// share-image) không tải lại cả cục JSON từ Supabase mỗi request → bị cào / dội request cũng ít tốn egress.
const PORTFOLIO_TTL_MS = 30 * 1000;
let portfolioCache = null; // { at, value }

/** Đọc toàn bộ nội dung portfolio (kể cả mục riêng tư). Chỉ dùng trong server. fresh = bỏ qua bộ nhớ tạm (admin). */
async function readPortfolio({ fresh = false } = {}) {
  if (!fresh && portfolioCache && Date.now() - portfolioCache.at < PORTFOLIO_TTL_MS) {
    return structuredClone(portfolioCache.value); // bản sao: nơi gọi có thể sửa (stripPrivate...)
  }
  const rows = await supabase('/rest/v1/portfolio?id=eq.1&select=data,updated_at');
  const row = Array.isArray(rows) ? rows[0] : null;
  const data = row && row.data && Object.keys(row.data).length ? row.data : null;
  const value = { data, updatedAt: row ? row.updated_at : null };
  portfolioCache = { at: Date.now(), value };
  return structuredClone(value);
}

/** Vừa lưu nội dung mới → quên bản nhớ tạm. */
function forgetPortfolio() {
  portfolioCache = null;
}

/** Đường dẫn ảnh qua CDN của Vercel (api/img.js) thay cho link Supabase Storage. */
const IMG_PATH = '/img/';

/**
 * Đổi mọi link ảnh Supabase Storage trong dữ liệu khách nhận thành "/img/...": khách (và bot) tải ảnh
 * qua CDN của Vercel (cache 1 năm, tên file không bao giờ đổi) → Supabase gần như không mất egress cho ảnh.
 */
function toPublicImages(data) {
  if (!data) return data;
  const prefix = publicUrl('');
  return JSON.parse(JSON.stringify(data).split(prefix).join(IMG_PATH));
}

/** Bot cào dữ liệu / AI / SEO: không cho gọi API (bot xem trước link như Facebook, Zalo vẫn được). */
const BAD_BOTS =
  /(GPTBot|ChatGPT-User|OAI-SearchBot|CCBot|ClaudeBot|Claude-Web|anthropic-ai|PerplexityBot|Bytespider|Amazonbot|Applebot-Extended|Google-Extended|Diffbot|ImagesiftBot|Omgili|YouBot|AhrefsBot|SemrushBot|MJ12bot|DotBot|BLEXBot|DataForSeoBot|PetalBot|serpstatbot|Barkrowler|scrapy|python-requests|python-urllib|aiohttp|Go-http-client|node-fetch|okhttp|PhantomJS)/i;

function isBadBot(req) {
  return BAD_BOTS.test(String((req.headers && req.headers['user-agent']) || ''));
}

function publicUrl(path) {
  const { url } = getEnv();
  return `${url}/storage/v1/object/public/${BUCKET}/${path.split('/').map(encodeURIComponent).join('/')}`;
}

// ---------------------------------------------------------------------
// TỰ CHẶN IP (DDoS / spam / sai mật khẩu nhiều lần)
// Bảng public.ip_rules (hàm ip_ban): kind 'ban' = IP bị chặn tới expires_at (admin bấm "Mở chặn" để xoá sớm),
// kind 'allow' = IP không bao giờ bị chặn (IP của chủ trang). Admin (có token) cũng không bao giờ bị chặn.
// Mỗi máy chủ đọc lại danh sách 30 giây / lần (1 truy vấn nhỏ), giữa chừng chỉ tra bộ nhớ → gần như không tốn Supabase.
// Tự chặn khi:
//  1) Dội request: > FLOOD_MAX request /api/ trong 1 phút (đếm trong bộ nhớ).
//  2) Spam: bị từ chối vì vượt giới hạn (429) > SPAM_MAX lần trong 10 phút (vẫn cố gửi tiếp).
//  3) Sai mật khẩu admin LOGIN_FAIL_MAX lần trong 1 giờ (loginFailed() trong api/login.js).
// Ngưỡng để rộng vì nhiều người dùng 4G chung 1 IP (CGNAT). Lớp chặn trước code: Vercel Firewall (luật Rate Limit /api/).
// ---------------------------------------------------------------------
const BAN_HOURS = 24;
const FLOOD_WINDOW_MS = 60 * 1000;
const FLOOD_MAX = 300;
const SPAM_WINDOW_MS = 10 * 60 * 1000;
const SPAM_MAX = 20;
const LOGIN_FAIL_MAX = 10;
const IP_RULES_TTL_MS = 30 * 1000;
const BANNED_MESSAGE = 'Địa chỉ IP của bạn đang bị tạm chặn do gửi quá nhiều yêu cầu. Vui lòng thử lại sau hoặc nhắn Draco qua Messenger / Zalo.';

let ipRules = null; // { at, bans: Map<ip, hết hạn ms>, allow: Set<ip> }
let ipRulesWarned = false;
const localBans = new Map(); // IP vừa bị chặn ở máy chủ này (có hiệu lực ngay, không chờ đọc lại bảng)
const floodHits = new Map(); // ip -> { start, count }
const spamHits = new Map(); // ip -> { start, count }

async function loadIpRules() {
  const now = Date.now();
  if (ipRules && now - ipRules.at < IP_RULES_TTL_MS) return ipRules;
  try {
    const rows = await supabase('/rest/v1/ip_rules?select=ip,kind,expires_at&limit=10000');
    const bans = new Map();
    const allow = new Set();
    for (const r of rows || []) {
      if (r.kind === 'allow') allow.add(r.ip);
      else {
        const until = r.expires_at ? Date.parse(r.expires_at) : Infinity;
        if (until > now) bans.set(r.ip, until);
      }
    }
    ipRules = { at: now, bans, allow };
  } catch (e) {
    if (!ipRulesWarned) {
      ipRulesWarned = true;
      console.warn(`[ip] Không đọc được public.ip_rules (${e.message}). Hãy chạy lại supabase/setup.sql.`);
    }
    ipRules = { at: now, bans: ipRules ? ipRules.bans : new Map(), allow: ipRules ? ipRules.allow : new Set() };
  }
  return ipRules;
}

/** Quên danh sách đã nhớ (admin vừa mở chặn / thêm IP an toàn). */
function forgetIpRules() {
  ipRules = null;
  localBans.clear();
}

/** Chặn 1 IP BAN_HOURS giờ (bỏ qua nếu IP nằm trong danh sách không chặn). */
async function banIp(ip, reason) {
  if (!ip || ip === 'unknown') return;
  const rules = await loadIpRules();
  if (rules.allow.has(ip)) return;
  localBans.set(ip, Date.now() + BAN_HOURS * 3600 * 1000);
  if (localBans.size > 20000) localBans.clear();
  console.warn(`[ip] Tự chặn ${ip} ${BAN_HOURS} giờ: ${reason}`);
  try {
    await supabase('/rest/v1/rpc/ip_ban', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ p_ip: ip, p_reason: reason, p_hours: BAN_HOURS }),
    });
  } catch (e) {
    console.warn(`[ip] Không lưu được IP bị chặn (${e.message}).`);
  }
}

function countIn(map, ip, windowMs) {
  const now = Date.now();
  let hit = map.get(ip);
  if (!hit || now - hit.start > windowMs) {
    hit = { start: now, count: 0 };
    map.set(ip, hit);
    if (map.size > 20000) for (const [k, v] of map) if (now - v.start > windowMs) map.delete(k);
  }
  hit.count += 1;
  return hit.count;
}

/** Chạy đầu mỗi request /api/: IP đang bị chặn → 403; dội request → tự chặn. Admin + IP an toàn bỏ qua. */
async function ipGuard(req) {
  if (isAdmin(req)) return (req._ipSafe = true);
  const ip = clientIp(req);
  if (!ip || ip === 'unknown') return;
  const rules = await loadIpRules();
  if (rules.allow.has(ip)) return (req._ipSafe = true);
  const until = Math.max(localBans.get(ip) || 0, rules.bans.get(ip) || 0);
  if (until > Date.now()) {
    req._ipBanned = true;
    throw new HttpError(403, BANNED_MESSAGE);
  }
  const count = countIn(floodHits, ip, FLOOD_WINDOW_MS);
  if (count > FLOOD_MAX) {
    floodHits.delete(ip);
    req._ipBanned = true;
    await banIp(ip, `Dội request: hơn ${FLOOD_MAX} lần / phút`);
    throw new HttpError(403, BANNED_MESSAGE);
  }
}

/** Bị từ chối 429 (vượt giới hạn) mà vẫn cố gửi tiếp nhiều lần → tự chặn. */
async function spamStrike(req) {
  if (req._ipSafe || req._ipBanned) return;
  const ip = clientIp(req);
  if (!ip || ip === 'unknown') return;
  if (countIn(spamHits, ip, SPAM_WINDOW_MS) > SPAM_MAX) {
    spamHits.delete(ip);
    await banIp(ip, `Spam: vượt giới hạn hơn ${SPAM_MAX} lần / 10 phút`);
  }
}

/** Gọi khi sai mật khẩu admin: sai LOGIN_FAIL_MAX lần trong 1 giờ → tự chặn. */
async function loginFailed(req) {
  const ip = clientIp(req);
  const r = await persistentHit(`login-fail:${ip}`, LOGIN_FAIL_MAX - 1, 3600);
  if (!r.allowed) await banIp(ip, `Sai mật khẩu admin ${LOGIN_FAIL_MAX} lần trong 1 giờ`);
}

/**
 * Bọc handler: trả lỗi dạng JSON, mặc định không cache.
 * Lỗi nội bộ (lỗi code, lỗi chi tiết từ Supabase) chỉ hiện đầy đủ cho admin; khách chỉ thấy câu chung
 * để không lộ cấu trúc hệ thống cho kẻ tấn công. Chi tiết luôn được ghi vào Vercel Logs.
 */
function handle(fn) {
  return async (req, res) => {
    req._res = res;
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    try {
      await ipGuard(req);
      if (!req._ipSafe && isBadBot(req)) throw new HttpError(403, 'Không được phép.');
      await fn(req, res);
    } catch (e) {
      const status = e instanceof HttpError ? e.status : 500;
      if (status >= 500) console.error(e);
      if (status === 429) await spamStrike(req).catch(() => undefined);
      const internal = !(e instanceof HttpError) || e.supabaseStatus !== undefined;
      const message = internal && !isAdmin(req) ? 'Lỗi máy chủ, vui lòng thử lại sau.' : e.message || 'Lỗi máy chủ.';
      res.setHeader('Cache-Control', 'no-store');
      res.status(status).json({ error: message });
    }
  };
}

module.exports = {
  BUCKET,
  LIBRARY_PREFIX,
  PRIVATE_KEYS,
  stripPrivate,
  HttpError,
  getEnv,
  supabase,
  requireAdmin,
  isAdmin,
  checkPassword,
  signToken,
  clientIp,
  rateLimit,
  resetRateLimit,
  requireSameOrigin,
  readPortfolio,
  forgetPortfolio,
  toPublicImages,
  isBadBot,
  banIp,
  forgetIpRules,
  loginFailed,
  BAN_HOURS,
  publicUrl,
  handle,
  safeEqual,
};
