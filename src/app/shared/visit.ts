// THỐNG KÊ NGUỒN TRUY CẬP (phía khách) — gọi 1 lần trong main.ts, TRƯỚC khi Angular chạy.
// Không cần link riêng cho từng nơi: server (api/_visits.js) đoán nguồn từ trình duyệt trong app (Facebook, Zalo,
// Threads...), trang dẫn tới và các tham số app tự gắn (utm_source, zarsrc, fbclid). Mã QR in ra dùng "/?qr",
// riêng mã QR trên card visit dùng "/?card" (đếm thành nguồn "Card visit").
// Các tham số này bị xoá khỏi thanh địa chỉ ngay → khách luôn thấy đúng draconguyen.vercel.app.
// Mỗi tab chỉ tính 1 lượt (F5 không tính thêm). Không tính trang quản trị + khung xem trước admin
// + máy đã từng đăng nhập admin (localStorage 'visit-skip', đặt trong AdminApiService.login()).

const SENT = 'visit-sent';
const DROP = /^(qr|card|fbclid|zarsrc|gclid|utm_[a-z]+)$/i;

export function trackVisit(): void {
  try {
    const url = new URL(location.href);
    const q = url.searchParams;
    const info = {
      r: hostOf(document.referrer),
      qr: q.has('qr') ? 1 : 0,
      card: q.has('card') ? 1 : 0,
      utm: (q.get('utm_source') || '').slice(0, 40),
      zar: q.has('zarsrc') ? 1 : 0,
      fb: q.has('fbclid') ? 1 : 0,
    };
    // xoá tham số theo dõi khỏi thanh địa chỉ (giữ tham số khác, vd ?edit của admin)
    const drop = [...q.keys()].filter((k) => DROP.test(k));
    if (drop.length) {
      drop.forEach((k) => q.delete(k));
      history.replaceState(history.state, '', url.pathname + url.search + url.hash);
    }
    if (window.parent !== window || location.pathname.startsWith('/expired')) return;
    if (sessionStorage.getItem(SENT) || localStorage.getItem('visit-skip')) return;
    sessionStorage.setItem(SENT, '1');
    // gửi lúc trang đã rảnh: không tranh mạng với nội dung đầu trang (LCP)
    const send = () =>
      fetch('/api/usage?visits=1', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(info),
        keepalive: true,
      }).catch(() => undefined);
    const idle = (window as { requestIdleCallback?: (cb: () => void, o?: { timeout: number }) => void }).requestIdleCallback;
    setTimeout(() => (idle ? idle(send, { timeout: 3000 }) : send()), 1500);
  } catch {
    /* không có sessionStorage / URL lạ → bỏ qua, không ảnh hưởng trang */
  }
}

function hostOf(ref: string): string {
  if (!ref) return '';
  try {
    const u = new URL(ref);
    // android-app://com.facebook.katana/ → "com.facebook.katana"
    return (u.host || u.pathname.replace(/^\/+/, '').split('/')[0] || '').toLowerCase().slice(0, 200);
  } catch {
    return '';
  }
}
