// Chế độ "sửa trực tiếp trên trang": /admin nhúng trang web thật vào 1 <iframe> (địa chỉ có ?edit).
// Chỉ bật khi trang đang nằm trong iframe CỦA CHÍNH WEB NÀY (cùng origin) — web khác không nhúng được
// (CSP frame-ancestors 'self') và không gửi được dữ liệu giả (kiểm tra origin + nguồn tin nhắn).
//
// Trang trong iframe:
//   - không tự tải dữ liệu, chờ /admin gửi bản nháp đang sửa ('preview-data') rồi hiển thị y như trang thật;
//   - giữ Ctrl: vùng có [appEdit] (edit-target.directive.ts) dưới chuột được viền sáng; Ctrl + bấm → gửi về /admin
//     ('edit') để mở khung sửa (trong đó có cả nút "+ Thêm" lấy từ [appEditAdd]). Vẽ bởi edit-overlay.ts, chỉ tải ở chế độ này.

/** Tin nhắn /admin → trang trong iframe. */
export type ToPreview =
  | { type: 'preview-data'; data: unknown }
  | { type: 'navigate'; url: string }
  /** Bật / tắt chế độ "Di chuyển" (kéo để dời chi tiết / đổi thứ tự mục). */
  | { type: 'move-mode'; on: boolean }
  /** Trả lời 'edit': chữ ở phần tử thứ `depth` (tính từ chỗ bấm đi ra) là ô `value` → sửa ngay tại chỗ. */
  | { type: 'inline'; id: number; depth: number; value: string; multiline: boolean };
/** Tin nhắn trang trong iframe → /admin. */
/** 1 lựa chọn trong khung sửa: đích + tên hiển thị. */
export interface EditOption {
  target: string;
  label: string;
}
/**
 * 'edit': Ctrl + bấm vào 1 vùng → mở khung sửa vùng trong cùng (target), kèm các nút "+ Thêm" (adds)
 * và các vùng lớn hơn chứa nó (parents) để chuyển sang sửa.
 */
export type FromPreview =
  | { type: 'ready' }
  | {
      type: 'edit';
      target: string;
      label: string;
      adds: EditOption[];
      parents: EditOption[];
      /** Mã lượt bấm (để /admin trả lời 'inline'). */
      id?: number;
      /** Chữ của phần tử được bấm và các phần tử bọc ngoài (trong cùng → ngoài, tới hết vùng sửa). */
      texts?: string[];
      /** Link ảnh được bấm (nếu bấm vào ảnh). */
      image?: string | null;
      /** Bấm thường (không Ctrl): không khớp ô chữ nào thì /admin bỏ qua (không mở khung sửa). */
      quiet?: boolean;
    }
  /** Đang gõ ở ô sửa tại chỗ (gửi liên tục) / kết thúc (cancel = trả lại chữ cũ). */
  | { type: 'inline-input'; id: number; value: string }
  | { type: 'inline-end'; id: number; cancel: boolean }
  /** Chế độ "Di chuyển": đã kéo lệch 1 chi tiết (x = y = 0 → về chỗ cũ). */
  | { type: 'move'; key: string; x: number; y: number; mobile: boolean }
  /** Chế độ "Di chuyển": kéo 1 mục trong danh sách (đích "…/danh-sách") từ vị trí from sang to. */
  | { type: 'reorder'; list: string; from: number; to: number }
  | { type: 'route'; url: string }
  /** Ctrl+S khi đang bấm trong khung xem trước → /admin lưu. */
  | { type: 'save' };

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
