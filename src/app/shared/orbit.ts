import { DestroyRef, inject, signal } from '@angular/core';
import { prefersReducedMotion } from '../animations/motion';

/**
 * Các mục ở trang Home "sống trong hố đen" (chỉ máy tính, màn hình đủ lớn, không bật giảm chuyển động):
 * mỗi mục là 1 cảnh ghim cao nhiều màn hình; khi cuộn, nội dung bay vào từ bên phải → trôi quanh quỹ đạo
 * → bị hút từng mảnh vào hố đen (đường bay + biến dạng "mì ống" ở shared/spaghetti.ts).
 * Điện thoại / màn nhỏ / giảm chuyển động: xếp thẻ bình thường từ trên xuống.
 */
const QUERY = '(min-width: 1100px) and (min-height: 660px) and (hover: hover) and (pointer: fine)';

/** Lúc này có dùng bố cục quỹ đạo không (đọc 1 lần, không theo dõi). */
export function orbitActive(): boolean {
  return !prefersReducedMotion() && matchMedia(QUERY).matches;
}

/** true = dùng bố cục quỹ đạo (đổi theo kích thước cửa sổ). */
export function useOrbitMode() {
  const reduced = prefersReducedMotion();
  const mq = matchMedia(QUERY);
  const on = signal(!reduced && mq.matches);
  if (reduced) return on.asReadonly();
  const fn = () => on.set(mq.matches);
  mq.addEventListener('change', fn);
  inject(DestroyRef).onDestroy(() => mq.removeEventListener('change', fn));
  return on.asReadonly();
}

export const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);

/** Tiến độ cảnh ghim: 0 = khung ghim vừa chạm đỉnh màn hình, 1 = sắp nhả. null = cảnh đang ở ngoài màn hình. */
export function sceneProgress(scene: HTMLElement): number | null {
  const r = scene.getBoundingClientRect();
  if (r.bottom < -40 || r.top > innerHeight + 40) return null;
  const span = r.height - innerHeight;
  return span > 0 ? -r.top / span : 0;
}

/**
 * 3 pha của cảnh: bay vào (0 → 42%), đứng yên trên quỹ đạo (42% → 58%, trang Home tự cuộn dừng ở 50%),
 * bị hút vào (58% → 100%). Pha vào / ra dài để hiệu ứng chạy chậm, dễ nhìn khi trang tự cuộn qua.
 */
export const SCENE_STOP = 0.5;
export function phases(p: number): { enter: number; hold: number; exit: number } {
  return { enter: clamp01(p / 0.42), hold: clamp01((p - 0.42) / 0.16), exit: clamp01((p - 0.58) / 0.42) };
}

/** Bỏ vị trí đã ghi (khi chuyển sang bố cục xếp chồng). */
export function unplace(els: Iterable<HTMLElement>): void {
  for (const el of els) {
    el.style.transform = '';
    el.style.opacity = '';
    el.style.visibility = '';
  }
}
