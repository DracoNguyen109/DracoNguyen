import { signal } from '@angular/core';
import { stripRich } from './rich-text';

/**
 * Thể loại khách vừa BẤM ở Dự án (null = chưa bấm). Bảng giá nghe tín hiệu này: có loại gói trùng tên thì mở loại đó
 * trước (chỉ 1 chiều Dự án → Bảng giá; không trùng thì giữ như cũ).
 */
export const projectCategory = signal<string | null>(null);

/** So tên thể loại: bỏ định dạng, hoa thường, khoảng trắng thừa. */
export const sameCategory = (a: string, b: string): boolean => {
  const norm = (s: string) => stripRich(s).replace(/\s+/g, ' ').trim().toLowerCase();
  return norm(a) === norm(b);
};
