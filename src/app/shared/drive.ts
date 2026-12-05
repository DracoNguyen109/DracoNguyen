// Ảnh từ thư mục Google Drive: server (/api/drive) trả danh sách file, trình duyệt ghép link ảnh thu nhỏ của Google
// (lh3.googleusercontent.com, tự đổi cỡ theo "=w…" nên điện thoại không phải tải ảnh gốc). Không tốn dung lượng Supabase.

export interface DriveImage {
  id: string;
  name: string;
  /** Kích thước gốc (0 nếu Drive không có thông tin) → giữ chỗ trước khi ảnh tải xong. */
  w: number;
  h: number;
}

/** Lấy mã thư mục từ link Drive (…/folders/ID, …?id=ID) hoặc chính mã. */
export function driveFolderId(link: string | null | undefined): string {
  const s = (link ?? '').trim();
  if (!s) return '';
  const m = /\/folders\/([\w-]{10,})/.exec(s) ?? /[?&]id=([\w-]{10,})/.exec(s) ?? /^([\w-]{10,})$/.exec(s);
  return m ? m[1] : '';
}

/** Link ảnh Drive rộng tối đa `width` px. */
export function driveImageUrl(id: string, width: number): string {
  return `https://lh3.googleusercontent.com/d/${encodeURIComponent(id)}=w${width}`;
}

/** Ảnh Drive (link do driveImageUrl tạo) → bản lớn hơn để xem phóng to. Ảnh khác giữ nguyên. */
export function largeImageUrl(url: string): string {
  return url.startsWith('https://lh3.googleusercontent.com/d/') ? url.replace(/=w\d+$/, '=w2400') : url;
}

const cache = new Map<string, Promise<DriveImage[]>>();

/** Danh sách ảnh trong thư mục (lưu tạm trong phiên). `code`: mã khách khi xem kho ảnh riêng. */
export function listDriveFolder(folderId: string, code = ''): Promise<DriveImage[]> {
  const key = `${code}|${folderId}`;
  let p = cache.get(key);
  if (!p) {
    const q = new URLSearchParams({ folder: folderId });
    if (code) q.set('code', code);
    p = fetch(`/api/drive?${q}`, { signal: AbortSignal.timeout(15000) }).then(async (res) => {
      if (!res.ok) throw new Error(String(res.status));
      const body = await res.json();
      return Array.isArray(body?.files) ? (body.files as DriveImage[]) : [];
    });
    p.catch(() => cache.delete(key)); // lỗi thì lần sau thử lại
    cache.set(key, p);
  }
  return p;
}
