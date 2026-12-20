/**
 * Quyền vào kho ảnh đã cấp cho MÁY NÀY (localStorage `gallery-access`: slug → token từ /api/gallery).
 * Có link /anh-cua-ban/<slug> mà máy chưa từng nhập đúng mã kho đó → phải nhập mã (mã = mật khẩu kho ảnh).
 * Không lưu mã khách, chỉ lưu token có chữ ký của server (đổi mã ở admin → token cũ hết hiệu lực).
 */
const KEY = 'gallery-access';

function read(): Record<string, string> {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) || '{}');
    return v && typeof v === 'object' ? v : {};
  } catch {
    return {};
  }
}

function write(v: Record<string, string>): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(v));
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
