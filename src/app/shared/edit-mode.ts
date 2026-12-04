// Chế độ "sửa trực tiếp trên trang": /admin nhúng trang web thật vào 1 <iframe> (địa chỉ có ?edit).
// Chỉ bật khi trang đang nằm trong iframe CỦA CHÍNH WEB NÀY (cùng origin) — web khác không nhúng được
// (CSP frame-ancestors 'self') và không gửi được dữ liệu giả (kiểm tra origin + nguồn tin nhắn).
//
// Trang trong iframe:
//   - không tự tải dữ liệu, chờ /admin gửi bản nháp đang sửa ('preview-data') rồi hiển thị y như trang thật;
//   - các phần tử có [appEdit] / [appEditAdd] (edit-target.directive.ts) hiện nút "Sửa" / "+ Thêm" khi rê chuột
//     (vẽ bởi edit-overlay.ts, chỉ tải khi ở chế độ này) → gửi về /admin ('edit' / 'add') để mở khung sửa.

/** Tin nhắn /admin → trang trong iframe. */
export type ToPreview = { type: 'preview-data'; data: unknown } | { type: 'navigate'; url: string };
/** Tin nhắn trang trong iframe → /admin. */
export type FromPreview = { type: 'ready' } | { type: 'edit'; target: string } | { type: 'add'; target: string } | { type: 'route'; url: string };

function detect(): boolean {
  if (typeof window === 'undefined' || window.parent === window) return false;
  if (!new URLSearchParams(location.search).has('edit')) return false;
  try {
    return window.parent.location.origin === location.origin;
  } catch {
    return false; // bị nhúng bởi web khác → không bao giờ bật
  }
}

/** true khi trang đang chạy làm khung xem trước trong /admin. Tính 1 lần lúc tải trang. */
export const EDIT_PREVIEW = detect();

export function postToAdmin(msg: FromPreview): void {
  if (EDIT_PREVIEW) window.parent.postMessage(msg, location.origin);
}

/** Nghe tin nhắn từ /admin (chỉ nhận từ đúng cửa sổ cha, cùng origin). */
export function onAdminMessage(handler: (msg: ToPreview) => void): () => void {
  const listener = (e: MessageEvent) => {
    if (e.source !== window.parent || e.origin !== location.origin || !e.data || typeof e.data.type !== 'string') return;
    handler(e.data as ToPreview);
  };
  window.addEventListener('message', listener);
  return () => window.removeEventListener('message', listener);
}
