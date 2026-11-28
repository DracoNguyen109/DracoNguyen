// Giữ Supabase luôn hoạt động (gói Free tự tạm dừng project sau 7 ngày không có hoạt động).
//
// - Vercel Cron gọi GET /api/keepalive mỗi ngày 1 lần (khai báo trong vercel.json),
//   kèm header "Authorization: Bearer <CRON_SECRET>" (Vercel tự gửi khi có biến CRON_SECRET).
// - Admin có thể bấm "Chạy thử ngay" ở /admin (xác thực bằng mật khẩu admin).
//
// Mỗi lần chạy: đọc bảng portfolio + ghi thời điểm vào bảng keepalive → Supabase ghi nhận có hoạt động.
const { handle, requireAdmin, supabase, safeEqual, HttpError } = require('./_lib');

async function authorize(req) {
  const auth = req.headers.authorization;
  if (auth) {
    const secret = process.env.CRON_SECRET;
    if (!secret) throw new HttpError(500, 'Thiếu biến CRON_SECRET trên Vercel.');
    if (!safeEqual(auth, `Bearer ${secret}`)) throw new HttpError(401, 'Sai CRON_SECRET.');
    return 'vercel-cron';
  }
  await requireAdmin(req); // không có header cron → phải là admin
  return 'admin';
}

module.exports = handle(async (req, res) => {
  if (req.method !== 'GET' && req.method !== 'POST') throw new HttpError(405, 'Method not allowed');
  const source = await authorize(req);
  const started = Date.now();
  const pingedAt = new Date().toISOString();

  // 1) Đọc: truy vấn thật vào database
  await supabase('/rest/v1/portfolio?id=eq.1&select=id');

  // 2) Ghi: lưu thời điểm chạy (để /admin hiển thị). Lỗi ở bước này không làm hỏng việc giữ hoạt động.
  let warning = null;
  try {
    await supabase('/rest/v1/keepalive?on_conflict=id', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Prefer: 'resolution=merge-duplicates,return=minimal' },
      body: JSON.stringify({ id: 1, pinged_at: pingedAt, source }),
    });
  } catch (e) {
    warning = `Không ghi được lịch sử (${e.message}). Hãy chạy lại file supabase/setup.sql.`;
    console.warn(warning);
  }

  console.log(`[keepalive] ${source} ok in ${Date.now() - started}ms`);
  res.status(200).json({ ok: true, source, pingedAt, ms: Date.now() - started, warning });
});
