import { Injectable } from '@angular/core';

/**
 * Kho ảnh như /api/gallery trả về. KHÔNG có mã khách: đường dẫn dùng `slug` (chuỗi mã hoá, không đoán ngược ra mã),
 * các API dùng `token` (server cấp sau khi nhập đúng mã). folder = mã thư mục Drive gốc của khách.
 * Khung xem trước admin: slug = mã khách, token rỗng (chỉ đọc tên từ bản nháp).
 */
export interface Gallery {
  slug: string;
  token: string;
  name: string;
  folder: string;
}

/**
 * Nhớ kho ảnh đang mở + thư mục đang mở trong bộ nhớ của tab: sang Home rồi quay lại "Ảnh của bạn" thì vào THẲNG
 * kho ảnh (chuyển ngay từ route, không hiện thẻ nhập mã, không chờ tải lại). Tải lại trang (F5) thì dùng token đã lưu
 * trong tab (sessionStorage, shared/gallery-access.ts) để vào lại; đóng tab là mất.
 */
@Injectable({ providedIn: 'root' })
export class GalleryMemory {
  slug = '';
  p = '';
  gallery: Gallery | null = null;
  forget(): void {
    this.slug = '';
    this.p = '';
    this.gallery = null;
  }
}
