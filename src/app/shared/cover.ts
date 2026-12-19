import { signal } from '@angular/core';
import { holeForm, setHoleForm, setIntroNavShow } from './hole-camera';
import { loadGsap, prefersReducedMotion } from '../animations/motion';

/**
 * GIAO DIỆN ĐIỆN THOẠI (html.m-ui): phần Mở đầu (hero) là 1 TẤM BÌA chỉ hiện lúc mới vào web.
 * - Đang hiện bìa: trang KHÔNG cuộn được, chỉ có hero + hố đen + nút "Đặt lịch ngay" (các phần khác chưa vẽ).
 * - Bấm "Khám phá" → bìa mờ đi, vào trang ở phần Giới thiệu; "Đặt lịch ngay" → vào thẳng phần Bảng giá (không cuộn dần).
 * - Đã vào trang thì không cuộn ngược về bìa được; chỉ bấm logo trên menu mới mở lại bìa.
 * Máy tính không dùng (home.component.ts chỉ đọc khi useMobileUi()).
 */
export const coverOn = signal(true);

/** Mở lại bìa (bấm logo). */
export function openCover(): void {
  coverOn.set(true);
  window.scrollTo({ top: 0, behavior: 'instant' });
}

/** Rời bìa vào trang; target = id phần muốn tới (không có = đầu trang, tức phần Giới thiệu). */
export async function closeCover(target?: string): Promise<void> {
  if (!coverOn() || leaving) return;
  leaving = true;
  try {
    const fx = !prefersReducedMotion();
    const gsap = fx ? (await loadGsap()).gsap : null;
    // 1) bìa (chữ, hố đen, "Đặt lịch ngay") mờ dần
    const cover = ['app-hero', 'app-book-now', 'app-black-hole', '.m-hole'].map((s) => document.querySelector<HTMLElement>(s)).filter((e): e is HTMLElement => !!e);
    if (gsap && cover.length) await gsap.to(cover, { opacity: 0, duration: 0.6, ease: 'power2.inOut' });
    // 2) vẽ các phần (đang ẩn) rồi nhảy thẳng tới đích (không cuộn dần)
    const main = document.querySelector<HTMLElement>('app-site-layout main');
    if (gsap && main) main.style.opacity = '0';
    leaveCover();
    await new Promise(requestAnimationFrame);
    await new Promise(requestAnimationFrame);
    const el = target ? document.getElementById(target) : null;
    if (el) el.scrollIntoView({ block: 'start', behavior: 'instant' });
    else window.scrollTo({ top: 0, behavior: 'instant' });
    // 3) phần sau hiện dần
    if (gsap && main) await gsap.fromTo(main, { opacity: 0 }, { opacity: 1, duration: 0.7, ease: 'power2.out', clearProps: 'opacity' });
  } finally {
    leaving = false;
  }
}
let leaving = false;

/** Tắt bìa ngay (vd mở thẳng /#pricing): intro coi như xong để menu không chờ chữ hero. */
export function leaveCover(): void {
  coverOn.set(false);
  setIntroNavShow(1);
  if (holeForm() < 1) setHoleForm(1);
}
