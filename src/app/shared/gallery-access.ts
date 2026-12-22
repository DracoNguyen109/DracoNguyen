/**
 * Quyền vào kho ảnh đã cấp cho TAB NÀY (sessionStorage `gallery-access`: slug → token từ /api/gallery).
 * Chỉ giữ tạm khi đang xem kho ảnh (sang Home rồi quay lại, F5 không phải nhập lại); ĐÓNG TAB là mất,
 * "Nhập mã khác" xoá ngay → mở link /anh-cua-ban/<slug> ở tab mới / lần sau LUÔN phải nhập mã (mã = mật khẩu kho ảnh).
 * Không lưu mã khách, chỉ lưu token có chữ ký của server (đổi mã ở admin → token cũ hết hiệu lực).
 */
const KEY = 'gallery-access';
// bản cũ lưu lâu dài trong localStorage → xoá đi (máy cũ cũng phải nhập lại mã)
try {
  localStorage.removeItem(KEY);
} catch {
  /* trình duyệt chặn bộ nhớ */
}

function read(): Record<string, string> {
  try {
    const v = JSON.parse(sessionStorage.getItem(KEY) || '{}');
    return v && typeof v === 'object' ? v : {};
  } catch {
    return {};
  }
}

function write(v: Record<string, string>): void {
  try {
    sessionStorage.setItem(KEY, JSON.stringify(v));
  } catch {
    /* trình duyệt chặn lưu → chỉ nhớ trong tab */
  }
}

export function accessToken(slug: string): string {
  return slug ? read()[slug] || '' : '';
}

export function saveAccess(slug: string, token: string): void {
  if (!slug || !token) return;
  write({ ...read(), [slug]: token });
}

export function dropAccess(slug: string): void {
  const v = read();
  if (!(slug in v)) return;
  delete v[slug];
  write(v);
}
