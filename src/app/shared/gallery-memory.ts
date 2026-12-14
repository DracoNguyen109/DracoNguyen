import { Injectable } from '@angular/core';

/** Kho ảnh như /api/gallery trả về (folder = mã thư mục Drive gốc của khách). */
export interface Gallery {
  code: string;
  name: string;
  folder: string;
  /** Khoá Drive API cho trình duyệt (tải ZIP thẳng từ Google, shared/downloads.ts); trống = tải từng file như cũ. */
  dlKey?: string;
}

/**
 * Nhớ mã khách + thư mục đang mở + thông tin kho ảnh trong bộ nhớ của tab (không lưu vào trình duyệt): sang Home rồi
 * quay lại "Ảnh của bạn" thì vào THẲNG kho ảnh (chuyển ngay từ route, không hiện thẻ nhập mã, không chờ tải lại).
 * Tải lại trang (F5) thì quên, phải nhập lại.
 */
@Injectable({ providedIn: 'root' })
export class GalleryMemory {
  code = '';
  p = '';
  gallery: Gallery | null = null;
  forget(): void {
    this.code = '';
    this.p = '';
    this.gallery = null;
  }
}
