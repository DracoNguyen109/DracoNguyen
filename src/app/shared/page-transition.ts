import { signal } from '@angular/core';
import { introNavShow, setIntroNavShow } from './hole-camera';
import { loadGsap } from '../animations/motion';

/**
 * Chuyển cảnh giữa các trang (máy tính): khoá bấm + ẩn / hiện menu, chân trang.
 *
 * - lockFor(giây): trong lúc chuyển cảnh, 1 lớp trong suốt phủ kín màn hình chặn mọi cú bấm (site-layout) và chặn phím
 *   Enter / Space / Esc / mũi tên → không bấm chồng lệnh gây lỗi. Tự mở khoá khi hết giờ.
 * - hideChrome(giây): menu (qua tín hiệu intro nav, hole-camera.ts) + chân trang mờ dần rồi biến mất — để trang Home hiện ra
 *   trang trọng như lúc mới mở web (hero đẩy menu hiện lại cùng nhịp với chữ hero).
 * - restoreFooter(): trả lại chân trang (gọi khi trang mới đã sẵn sàng).
 */
export const pageLocked = signal(false);
let locks = 0;

export function lockFor(seconds: number): void {
  locks++;
  pageLocked.set(true);
  setTimeout(() => {
    locks = Math.max(0, locks - 1);
    if (!locks) pageLocked.set(false);
  }, seconds * 1000);
}

const footer = () => document.querySelector<HTMLElement>('app-site-layout > app-footer');

export async function hideChrome(seconds: number): Promise<void> {
  const { gsap } = await loadGsap();
  const v = { n: introNavShow() };
  gsap.to(v, { n: 0, duration: seconds, ease: 'power2.in', onUpdate: () => setIntroNavShow(v.n) });
  const f = footer();
  if (f) gsap.to(f, { opacity: 0, duration: seconds, ease: 'power2.in' });
}

export function restoreFooter(): void {
  const f = footer();
  if (f) f.style.removeProperty('opacity');
}

/** Chuyển trang bị huỷ: hiện lại menu + chân trang. */
export function showChrome(): void {
  setIntroNavShow(1);
  restoreFooter();
}
