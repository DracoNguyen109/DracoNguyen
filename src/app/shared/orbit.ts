import { DestroyRef, inject, signal } from '@angular/core';
import { prefersReducedMotion } from '../animations/motion';

/**
 * Các mục ở trang Home "sống trong hố đen" (chỉ máy tính, màn hình đủ lớn, không bật giảm chuyển động):
 * trang dạng slide (shared/deck.ts) — mỗi mục là 1 lớp trọn màn hình, nội dung bay vào từ bên phải
 * → trôi quanh quỹ đạo → bị hút từng mảnh vào hố đen (shared/spaghetti.ts).
 * Điện thoại / màn nhỏ / giảm chuyển động: xếp thẻ bình thường từ trên xuống, cuộn như thường.
 */
/** Giao diện MÁY TÍNH (đủ rộng + có chuột). Cửa sổ rộng nhưng THẤP vẫn là máy tính: chỉ không dùng trang dạng slide. */
export const DESKTOP_QUERY = '(min-width: 1100px) and (hover: hover) and (pointer: fine)';
/** Trang dạng slide: máy tính + đủ cao (từ 560px; 560–660px thì các phần tự co theo chiều cao). */
export const ORBIT_QUERY = '(min-width: 1100px) and (min-height: 560px) and (hover: hover) and (pointer: fine)';

/** Lúc này có dùng bố cục quỹ đạo không (đọc 1 lần, không theo dõi). */
export function orbitActive(): boolean {
  return !prefersReducedMotion() && matchMedia(ORBIT_QUERY).matches;
}

/** true = dùng bố cục quỹ đạo (đổi theo kích thước cửa sổ). */
export function useOrbitMode() {
  const reduced = prefersReducedMotion();
  const mq = matchMedia(ORBIT_QUERY);
  const on = signal(!reduced && mq.matches);
  if (reduced) return on.asReadonly();
  const fn = () => on.set(mq.matches);
  mq.addEventListener('change', fn);
  inject(DestroyRef).onDestroy(() => mq.removeEventListener('change', fn));
  return on.asReadonly();
}

/**
 * true = giao diện ĐIỆN THOẠI / màn nhỏ (không phải máy tính theo DESKTOP_QUERY, KHÔNG tính chiều cao và "giảm chuyển động"
 * để máy tính bật giảm chuyển động vẫn giữ giao diện máy tính): hố đen chỉ nằm sau phần Mở đầu ở Home, các phần / trang
 * khác là nền gradient vũ trụ tĩnh, không kính mờ (html.m-ui trong styles.css).
 */
export function useMobileUi() {
  const mq = matchMedia(DESKTOP_QUERY);
  const on = signal(!mq.matches);
  const fn = () => on.set(!mq.matches);
  mq.addEventListener('change', fn);
  inject(DestroyRef).onDestroy(() => mq.removeEventListener('change', fn));
  return on.asReadonly();
}

export const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);

/** Bỏ vị trí đã ghi (khi chuyển sang bố cục xếp chồng). */
export function unplace(els: Iterable<HTMLElement>): void {
  for (const el of els) {
    el.style.transform = '';
    el.style.opacity = '';
    el.style.visibility = '';
  }
}
