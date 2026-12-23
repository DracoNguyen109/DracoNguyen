// Lưu trữ & dung lượng (chỉ admin).
// GET    /api/usage                 : dung lượng Supabase (database + storage) và thông tin Vercel
// DELETE /api/usage?deployment=ID   : xoá 1 deployment cũ trên Vercel (cần VERCEL_TOKEN)
// /api/usage?ipRules=1               : Chặn IP (api/_ip-rules.js; gộp vào đây vì Hobby chỉ cho 12 hàm API)
// /api/usage?visits=1                : Thống kê nguồn truy cập (api/_visits.js; POST của khách, GET của admin)
const { handle, requireAdmin, supabase, getEnv, HttpError } = require('./_lib');
const ipRules = require('./_ip-rules');
const visits = require('./_visits');

const MB = 1024 * 1024;
// Giới hạn gói Free của Supabase (tham khảo). Gói khác thì đặt biến môi trường để ghi đè.
const DB_LIMIT = Number(process.env.SUPABASE_PLAN_DB_MB || 500) * MB;
const STORAGE_LIMIT = Number(process.env.SUPABASE_PLAN_STORAGE_MB || 1024) * MB;

// ---------- Keep-alive ----------
async function keepaliveInfo() {
  const info = { cronConfigured: !!process.env.CRON_SECRET, schedule: '10:00 mỗi ngày (giờ Việt Nam)', lastPing: null, source: null };
  try {
    const rows = await supabase('/rest/v1/keepalive?id=eq.1&select=pinged_at,source');
    if (Array.isArray(rows) && rows[0]) {
      info.lastPing = rows[0].pinged_at;
      info.source = rows[0].source;
    }
  } catch {
    // Bảng chưa có (chưa chạy lại setup.sql) → để trống.
  }
  return info;
}

// ---------- Supabase ----------
async function supabaseUsage() {
  const { url } = getEnv();
  const ref = new URL(url).hostname.split('.')[0];
  const base = {
    projectRef: ref,
    dashboardUrl: `https://supabase.com/dashboard/project/${ref}`,
    limits: { databaseBytes: DB_LIMIT, storageBytes: STORAGE_LIMIT },
  };
  try {
    const u = await supabase('/rest/v1/rpc/portfolio_usage', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{}',
    });
    const buckets = (u.buckets || []).map((b) => ({ id: b.id, files: Number(b.files), bytes: Number(b.bytes) }));
    return {
      ...base,
      databaseBytes: Number(u.database_bytes),
      tableBytes: Number(u.portfolio_table_bytes),
      contentBytes: Number(u.portfolio_data_bytes || 0),
      tables: (u.tables || []).map((t) => ({ schema: t.schema, name: t.name, bytes: Number(t.bytes) })),
      storageBytes: buckets.reduce((sum, b) => sum + b.bytes, 0),
      buckets,
    };
  } catch (e) {
    const hint = /portfolio_usage|function|schema cache|404/i.test(e.message)
      ? ' → Hãy chạy lại file supabase/setup.sql trên Supabase (SQL Editor → Run).'
      : '';
    return { ...base, error: e.message + hint };
  }
}

// ---------- Vercel ----------
async function vercelApi(path, { method = 'GET' } = {}) {
  const target = new URL('https://api.vercel.com' + path);
  if (process.env.VERCEL_TEAM_ID) target.searchParams.set('teamId', process.env.VERCEL_TEAM_ID);
  const res = await fetch(target, { method, headers: { Authorization: `Bearer ${process.env.VERCEL_TOKEN}` } });
  const json = await res.json().catch(() => null);
  if (!res.ok) {
    const msg = (json && json.error && json.error.message) || res.statusText;
    throw new HttpError(502, `Vercel báo lỗi: ${msg}${res.status === 403 ? ' (kiểm tra lại VERCEL_TOKEN)' : ''}`);
  }
  return json;
}

async function resolveProjectId() {
  if (process.env.VERCEL_PROJECT_ID) return process.env.VERCEL_PROJECT_ID;
  const current = process.env.VERCEL_DEPLOYMENT_ID;
  if (!current) throw new HttpError(500, 'Không xác định được project Vercel. Thêm biến VERCEL_PROJECT_ID.');
  const d = await vercelApi(`/v13/deployments/${encodeURIComponent(current)}`);
  return d.projectId;
}

async function listDeployments() {
  const projectId = await resolveProjectId();
  const r = await vercelApi(`/v6/deployments?projectId=${encodeURIComponent(projectId)}&limit=50`);
  const current = process.env.VERCEL_DEPLOYMENT_ID || null;
  const list = (r.deployments || []).map((d) => ({
    id: d.uid,
    url: d.url,
    createdAt: d.created || d.createdAt,
    state: d.state || d.readyState || 'UNKNOWN',
    target: d.target || 'preview',
    branch: (d.meta && d.meta.githubCommitRef) || null,
    message: (d.meta && d.meta.githubCommitMessage) || null,
    protected: false,
  }));
  // Không cho xoá: bản đang chạy + bản production mới nhất đang hoạt động.
  const liveProd = list.find((d) => d.target === 'production' && d.state === 'READY');
  for (const d of list) d.protected = d.id === current || (liveProd && d.id === liveProd.id);
  return list;
}

async function vercelUsage() {
  const info = {
    env: process.env.VERCEL_ENV || null,
    url: process.env.VERCEL_PROJECT_PRODUCTION_URL || process.env.VERCEL_URL || null,
    region: process.env.VERCEL_REGION || null,
    branch: process.env.VERCEL_GIT_COMMIT_REF || null,
    commitMessage: process.env.VERCEL_GIT_COMMIT_MESSAGE || null,
    commitSha: (process.env.VERCEL_GIT_COMMIT_SHA || '').slice(0, 7) || null,
    currentDeploymentId: process.env.VERCEL_DEPLOYMENT_ID || null,
    tokenConfigured: !!process.env.VERCEL_TOKEN,
    dashboardUrl: 'https://vercel.com/dashboard',
  };
  if (!info.tokenConfigured) return info;
  try {
    info.deployments = await listDeployments();
  } catch (e) {
    info.error = e.message;
  }
  return info;
}

module.exports = handle(async (req, res) => {
  if (req.query && req.query.ipRules) return ipRules(req, res);
  if (req.query && req.query.visits) return visits(req, res);
  await requireAdmin(req);

  if (req.method === 'GET') {
    const [supabaseInfo, vercelInfo, keepalive] = await Promise.all([supabaseUsage(), vercelUsage(), keepaliveInfo()]);
    return res.status(200).json({ supabase: supabaseInfo, vercel: vercelInfo, keepalive });
  }

  if (req.method === 'DELETE') {
    if (!process.env.VERCEL_TOKEN) throw new HttpError(400, 'Chưa có VERCEL_TOKEN trên Vercel.');
    const id = String((req.query && req.query.deployment) || '');
    if (!/^dpl_[A-Za-z0-9]+$/.test(id)) throw new HttpError(400, 'Mã deployment không hợp lệ.');
    const target = (await listDeployments()).find((d) => d.id === id);
    if (!target) throw new HttpError(404, 'Không tìm thấy deployment này trong project.');
    if (target.protected) throw new HttpError(400, 'Không thể xoá bản đang chạy của trang web.');
    await vercelApi(`/v13/deployments/${encodeURIComponent(id)}`, { method: 'DELETE' });
    return res.status(200).json({ ok: true });
  }

  throw new HttpError(405, 'Method not allowed');
});
