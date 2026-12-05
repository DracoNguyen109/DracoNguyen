import { DestroyRef, inject, signal } from '@angular/core';
import { prefersReducedMotion } from '../animations/motion';

/**
 * Các mục ở trang Home "sống trong hố đen" (chỉ máy tính, màn hình đủ lớn, không bật giảm chuyển động):
 * mỗi mục là 1 cảnh ghim cao nhiều màn hình; khi cuộn, thẻ từ ngoài bay vào → trôi quanh quỹ đạo → bị hút xoáy vào hố đen.
 * Điện thoại / màn nhỏ / giảm chuyển động: xếp thẻ bình thường từ trên xuống.
 */
const QUERY = '(min-width: 1100px) and (min-height: 660px) and (hover: hover) and (pointer: fine)';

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
export const clamp = (v: number, lo: number, hi: number) => (hi < lo ? (lo + hi) / 2 : v < lo ? lo : v > hi ? hi : v);

/** Tiến độ cảnh ghim: 0 = khung ghim vừa chạm đỉnh màn hình, 1 = sắp nhả. null = cảnh đang ở ngoài màn hình. */
export function sceneProgress(scene: HTMLElement): number | null {
  const r = scene.getBoundingClientRect();
  if (r.bottom < -40 || r.top > innerHeight + 40) return null;
  const span = r.height - innerHeight;
  return span > 0 ? -r.top / span : 0;
}

/** 3 pha của cảnh: bay vào (0 → 16%), trôi trên quỹ đạo, bị hút vào (84% → 100%). */
export function phases(p: number): { enter: number; hold: number; exit: number } {
  return { enter: clamp01(p / 0.16), hold: clamp01((p - 0.16) / 0.68), exit: clamp01((p - 0.84) / 0.16) };
}

export interface Flight {
  x: number;
  y: number;
  scale: number;
  rot: number;
  op: number;
}

/**
 * Vị trí 1 thẻ theo pha: bay vào từ ngoài màn hình (theo hướng ra xa hố đen, to rồi nhỏ dần về đúng cỡ),
 * rồi bị hút xoáy vào tâm hố đen (bán kính co lại, xoay quanh tâm, nhỏ dần, mờ dần).
 */
export function flight(tx: number, ty: number, hole: { x: number; y: number }, enter: number, exit: number, seed: number): Flight {
  const e = 1 - (1 - enter) ** 3;
  const s = exit * exit;
  const dx = tx - hole.x;
  const dy = ty - hole.y;
  const d = Math.hypot(dx, dy) || 1;
  const far = Math.max(innerWidth, innerHeight) * 0.85;
  let x = tx + (dx / d) * far * (1 - e);
  let y = ty + (dy / d) * far * (1 - e);
  let scale = 1 + 0.6 * (1 - e);
  let rot = (1 - e) * (seed % 2 ? 12 : -12);
  let op = e;
  if (s > 0) {
    const vx = x - hole.x;
    const vy = y - hole.y;
    const r = Math.hypot(vx, vy) * (1 - s);
    const a = Math.atan2(vy, vx) + s * 1.7;
    x = hole.x + Math.cos(a) * r;
    y = hole.y + Math.sin(a) * r;
    scale *= Math.max(0.02, (1 - s) ** 1.4);
    rot += s * 150;
    op *= 1 - s ** 1.5;
  }
  return { x, y, scale, rot, op };
}

/** Ghi vị trí lên thẻ (chỉ transform + opacity → không gây CLS). Thẻ gần như trong suốt thì ẩn hẳn để không bấm nhầm. */
export function place(el: HTMLElement, w: number, h: number, f: Flight): void {
  el.style.transform = `translate3d(${(f.x - w / 2).toFixed(1)}px, ${(f.y - h / 2).toFixed(1)}px, 0) rotate(${f.rot.toFixed(2)}deg) scale(${f.scale.toFixed(3)})`;
  el.style.opacity = f.op.toFixed(3);
  el.style.visibility = f.op < 0.02 ? 'hidden' : '';
}

/** Bỏ vị trí đã ghi (khi chuyển sang bố cục xếp chồng). */
export function unplace(els: Iterable<HTMLElement>): void {
  for (const el of els) {
    el.style.transform = '';
    el.style.opacity = '';
    el.style.visibility = '';
  }
}
