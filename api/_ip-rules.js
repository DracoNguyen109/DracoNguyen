// /api/usage?ipRules=1 : CHỈ ADMIN (gộp vào api/usage.js vì gói Hobby của Vercel chỉ cho tối đa 12 hàm API).
// Quản lý IP bị tự chặn + IP an toàn (không bao giờ chặn).
// GET                                  → { rules: [...], myIp, banHours }
// POST { action: 'unban', ip }         → mở chặn 1 IP
// POST { action: 'unbanAll' }          → mở chặn mọi IP
// POST { action: 'allow', ip, note }   → thêm IP an toàn (đang bị chặn thì mở luôn)
// POST { action: 'disallow', ip }      → bỏ IP khỏi danh sách an toàn
const { requireAdmin, supabase, HttpError, clientIp, forgetIpRules, BAN_HOURS } = require('./_lib');

const IP = /^[0-9a-fA-F:.]{2,45}$/;

function explain(e) {
  if (/ip_rules|ip_ban/.test(e.message) || e.supabaseStatus === 404) {
    throw new HttpError(500, 'Chưa có bảng chặn IP. Hãy chạy lại file supabase/setup.sql trên Supabase.');
  }
  throw e;
}

function ipOf(body) {
  const ip = String((body && body.ip) || '').trim();
  if (!IP.test(ip)) throw new HttpError(400, 'Địa chỉ IP không hợp lệ.');
  return ip;
}

module.exports = async function ipRules(req, res) {
  await requireAdmin(req);

  if (req.method === 'GET') {
    const rows = await supabase('/rest/v1/ip_rules?select=ip,kind,reason,hits,created_at,expires_at&order=created_at.desc&limit=2000').catch(explain);
    const now = Date.now();
    const rules = (rows || []).filter((r) => r.kind === 'allow' || !r.expires_at || Date.parse(r.expires_at) > now);
    return res.status(200).json({ rules, myIp: clientIp(req), banHours: BAN_HOURS });
  }

  if (req.method !== 'POST') throw new HttpError(405, 'Method not allowed');
  const body = req.body || {};
  const enc = (ip) => encodeURIComponent(ip);

  if (body.action === 'unban') {
    await supabase(`/rest/v1/ip_rules?ip=eq.${enc(ipOf(body))}&kind=eq.ban`, { method: 'DELETE' }).catch(explain);
  } else if (body.action === 'unbanAll') {
    await supabase('/rest/v1/ip_rules?kind=eq.ban', { method: 'DELETE' }).catch(explain);
  } else if (body.action === 'allow') {
    const ip = ipOf(body);
    await supabase('/rest/v1/ip_rules?on_conflict=ip', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Prefer: 'resolution=merge-duplicates,return=minimal' },
      body: JSON.stringify({ ip, kind: 'allow', reason: String(body.note || '').slice(0, 100), hits: 0, created_at: new Date().toISOString(), expires_at: null }),
    }).catch(explain);
  } else if (body.action === 'disallow') {
    await supabase(`/rest/v1/ip_rules?ip=eq.${enc(ipOf(body))}&kind=eq.allow`, { method: 'DELETE' }).catch(explain);
  } else {
    throw new HttpError(400, 'Thao tác không hợp lệ.');
  }
  forgetIpRules(); // máy chủ này cập nhật ngay; máy chủ khác tự cập nhật trong 30 giây
  return res.status(200).json({ ok: true });
};
