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

async function requireAdmin(req) {
  const { password } = getEnv({ needPassword: true });
  const given = req.headers['x-admin-password'] || '';
  if (!safeEqual(given, password)) {
    await new Promise((r) => setTimeout(r, 1000)); // làm chậm việc dò mật khẩu
    throw new HttpError(401, 'Sai mật khẩu.');
  }
}

/** true nếu request có đúng mật khẩu admin (không báo lỗi, dùng để quyết định trả dữ liệu riêng tư). */
function isAdmin(req) {
  const password = process.env.ADMIN_PASSWORD || '';
  const given = req.headers['x-admin-password'] || '';
  return Boolean(password && given) && safeEqual(given, password);
}

/** Các mục chỉ admin + server được đọc (khớp PRIVATE_KEYS trong portfolio.data.ts). */
const PRIVATE_KEYS = ['chatbotRules', 'chatbotKnowledge'];

/** Đọc toàn bộ nội dung portfolio (kể cả mục riêng tư). Chỉ dùng trong server. */
async function readPortfolio() {
  const rows = await supabase('/rest/v1/portfolio?id=eq.1&select=data,updated_at');
  const row = Array.isArray(rows) ? rows[0] : null;
  const data = row && row.data && Object.keys(row.data).length ? row.data : null;
  return { data, updatedAt: row ? row.updated_at : null };
}

function publicUrl(path) {
  const { url } = getEnv();
  return `${url}/storage/v1/object/public/${BUCKET}/${path.split('/').map(encodeURIComponent).join('/')}`;
}

/** Bọc handler: trả lỗi dạng JSON, không cache. */
function handle(fn) {
  return async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    try {
      await fn(req, res);
    } catch (e) {
      const status = e instanceof HttpError ? e.status : 500;
      if (status >= 500) console.error(e);
      res.status(status).json({ error: e.message || 'Lỗi máy chủ.' });
    }
  };
}

module.exports = {
  BUCKET,
  LIBRARY_PREFIX,
  PRIVATE_KEYS,
  HttpError,
  getEnv,
  supabase,
  requireAdmin,
  isAdmin,
  readPortfolio,
  publicUrl,
  handle,
  safeEqual,
};
