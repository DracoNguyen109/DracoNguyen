import { Injectable, signal } from '@angular/core';
import { PortfolioData } from '../data/portfolio.data';

export interface LibraryImage {
  path: string;
  name: string;
  url: string;
  size: number;
  createdAt: string;
}

const STORAGE_KEY = 'portfolio-admin-pw';
const MAX_UPLOAD_BYTES = 3 * 1024 * 1024;
const COMPRESS_OVER_BYTES = 500 * 1024;
const MAX_DIMENSION = 1920;

/** Gọi các API admin trên Vercel (/api/...). Mật khẩu chỉ được server kiểm tra. */
@Injectable({ providedIn: 'root' })
export class AdminApiService {
  private password = sessionStorage.getItem(STORAGE_KEY) ?? '';
  readonly loggedIn = signal(!!this.password);

  async login(password: string): Promise<void> {
    await this.request('/api/login', 'POST', undefined, password);
    this.password = password;
    sessionStorage.setItem(STORAGE_KEY, password);
    this.loggedIn.set(true);
  }

  logout(): void {
    this.password = '';
    sessionStorage.removeItem(STORAGE_KEY);
    this.loggedIn.set(false);
  }

  async save(data: PortfolioData): Promise<void> {
    await this.request('/api/portfolio', 'PUT', { data });
  }

  async listImages(): Promise<LibraryImage[]> {
    const res = await this.request<{ images: LibraryImage[] }>('/api/images', 'GET');
    return res.images;
  }

  /** Mọi ảnh tải lên đều vào Thư viện ảnh. */
  async uploadImage(file: File): Promise<LibraryImage> {
    const payload = await prepareImage(file);
    const res = await this.request<{ image: LibraryImage }>('/api/images', 'POST', payload);
    return res.image;
  }

  async deleteImage(path: string): Promise<void> {
    await this.request(`/api/images?path=${encodeURIComponent(path)}`, 'DELETE');
  }

  private async request<T = unknown>(url: string, method: string, body?: unknown, password = this.password): Promise<T> {
    let res: Response;
    try {
      res = await fetch(url, {
        method,
        headers: { 'Content-Type': 'application/json', 'x-admin-password': password },
        body: body === undefined ? undefined : JSON.stringify(body),
      });
    } catch {
      throw new Error('Không kết nối được máy chủ. Kiểm tra mạng rồi thử lại.');
    }
    if (!res.headers.get('content-type')?.includes('application/json')) {
      throw new Error('Không tìm thấy API. Trang /admin chỉ hoạt động trên Vercel (hoặc khi chạy "npx vercel dev").');
    }
    const json = await res.json();
    if (res.status === 401 && password === this.password) this.logout();
    if (!res.ok) throw new Error(json?.error ?? `Lỗi máy chủ (${res.status}).`);
    return json as T;
  }
}

/** Nén ảnh lớn ngay trên trình duyệt (giới hạn gửi lên Vercel ~4.5MB). */
async function prepareImage(file: File): Promise<{ name: string; type: string; data: string }> {
  if (!file.type.startsWith('image/')) throw new Error(`"${file.name}" không phải là ảnh.`);
  let blob: Blob = file;
  let type = file.type;
  let name = file.name;

  const compressible = ['image/jpeg', 'image/png', 'image/webp'].includes(file.type);
  if (compressible && file.size > COMPRESS_OVER_BYTES) {
    const bitmap = await createImageBitmap(file);
    const scale = Math.min(1, MAX_DIMENSION / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(bitmap.width * scale);
    canvas.height = Math.round(bitmap.height * scale);
    canvas.getContext('2d')!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    blob = await new Promise<Blob>((resolve, reject) =>
      canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('Không nén được ảnh.'))), 'image/webp', 0.85),
    );
    type = 'image/webp';
    name = name.replace(/\.[^.]+$/, '') + '.webp';
  }

  if (blob.size > MAX_UPLOAD_BYTES) throw new Error(`"${file.name}" quá lớn (tối đa 3MB).`);

  const data = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(',')[1] ?? '');
    reader.onerror = () => reject(new Error('Không đọc được file ảnh.'));
    reader.readAsDataURL(blob);
  });
  return { name, type, data };
}
