// Ảnh từ thư mục Google Drive: server (/api/drive) trả danh sách file, trình duyệt ghép link ảnh thu nhỏ của Google
// (lh3.googleusercontent.com, tự đổi cỡ theo "=w…" nên điện thoại không phải tải ảnh gốc). Không tốn dung lượng Supabase.

export interface DriveImage {
  id: string;
  name: string;
  /** Kích thước gốc (0 nếu Drive không có thông tin) → giữ chỗ trước khi ảnh tải xong. */
  w: number;
  h: number;
  /** Ảnh hay video (album công khai chỉ có ảnh). */
  kind?: 'image' | 'video';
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

/** Ảnh full size (đúng kích thước gốc) — có CORS nên đọc được bằng fetch để ghi vào thư mục khách chọn. */
export function driveFullImageUrl(id: string): string {
  return `https://lh3.googleusercontent.com/d/${encodeURIComponent(id)}=s0`;
}

/**
 * File gốc trên Drive (ảnh / video). Drive tự gửi kèm "Content-Disposition: attachment" nên mở link là tải về.
 * Trình duyệt KHÔNG đọc được bằng fetch (Drive chặn CORS). confirm=t: bỏ trang cảnh báo quét virus với file lớn.
 */
export function driveFileUrl(id: string): string {
  return `https://drive.usercontent.google.com/download?id=${encodeURIComponent(id)}&export=download&confirm=t`;
}

/** Ảnh Drive (link do driveImageUrl tạo) → bản lớn hơn để xem phóng to. Ảnh khác giữ nguyên. */
export function largeImageUrl(url: string): string {
  return url.startsWith('https://lh3.googleusercontent.com/d/') ? url.replace(/=w\d+$/, '=w2400') : url;
}

/** 1 thư mục con trên Drive. */
export interface DriveFolder {
  id: string;
  name: string;
}

/** Nội dung 1 thư mục: thư mục con + ảnh; trail = các thư mục từ gốc tới thư mục đang xem (kho ảnh khách). */
export interface DriveListing {
  folder: string;
  folders: DriveFolder[];
  files: DriveImage[];
  trail: DriveFolder[];
}

const cache = new Map<string, Promise<DriveListing>>();

/**
 * Đọc 1 thư mục (lưu tạm trong phiên).
 *  - Album công khai: { folder }.
 *  - Kho ảnh khách: { code, path } — path = mã các thư mục con từ thư mục gốc của khách.
 */
export function listDrive(opts: { folder?: string; code?: string; path?: string[] }): Promise<DriveListing> {
  const q = new URLSearchParams();
  if (opts.code) {
    q.set('code', opts.code);
    if (opts.path?.length) q.set('path', opts.path.join('.'));
  } else if (opts.folder) q.set('folder', opts.folder);
  const key = q.toString();
  let p = cache.get(key);
  if (!p) {
    p = fetch(`/api/drive?${q}`, { signal: AbortSignal.timeout(60000) }).then(async (res) => {
      if (!res.ok) throw new Error(String(res.status));
      const b = await res.json();
      const arr = (v: unknown) => (Array.isArray(v) ? v : []);
      return { folder: String(b?.folder ?? ''), folders: arr(b?.folders), files: arr(b?.files), trail: arr(b?.trail) } as DriveListing;
    });
    p.catch(() => cache.delete(key)); // lỗi thì lần sau thử lại
    cache.set(key, p);
  }
  return p;
}
