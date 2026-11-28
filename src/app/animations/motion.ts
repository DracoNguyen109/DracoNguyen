// Điểm vào DUY NHẤT để dùng GSAP và anime.js trong dự án.
// - Thư viện chỉ được tải khi gọi tới (dynamic import) → không làm nặng bundle ban đầu, không ảnh hưởng LCP.
// - Tôn trọng cài đặt "giảm chuyển động" của người dùng (prefers-reduced-motion).
//
// Cách dùng trong component:
//   private motion = useMotion();                 // gọi trong constructor/field (cần injection context)
//   async ngAfterViewInit() {
//     const { gsap, ScrollTrigger } = await loadGsap();
//     this.motion.add(gsap.context(() => { gsap.from('.card', { y: 24, opacity: 0, stagger: 0.08,
//       scrollTrigger: { trigger: this.el.nativeElement } }); }, this.el.nativeElement));
//   }
// → khi component bị huỷ, mọi hiệu ứng tự được dọn (revert).

import { DestroyRef, inject } from '@angular/core';

/** true nếu người dùng bật "giảm chuyển động" trong hệ điều hành → bỏ qua hoặc rút gọn hiệu ứng. */
export function prefersReducedMotion(): boolean {
  return typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
}

let gsapPromise: Promise<GsapBundle> | null = null;

export interface GsapBundle {
  gsap: typeof import('gsap').gsap;
  ScrollTrigger: typeof import('gsap/ScrollTrigger').ScrollTrigger;
}

/** Tải GSAP + ScrollTrigger (1 lần, dùng chung). Dùng cho: hiệu ứng theo cuộn, timeline phức tạp, hero, chuyển cảnh. */
export function loadGsap(): Promise<GsapBundle> {
  gsapPromise ??= Promise.all([import('gsap'), import('gsap/ScrollTrigger')]).then(([g, st]) => {
    g.gsap.registerPlugin(st.ScrollTrigger);
    if (prefersReducedMotion()) g.gsap.globalTimeline.timeScale(20); // gần như tức thì
    return { gsap: g.gsap, ScrollTrigger: st.ScrollTrigger };
  });
  return gsapPromise;
}

/** Tải SplitText (tách chữ để làm hiệu ứng từng ký tự/từ). Chỉ tải khi thật sự cần. */
export async function loadSplitText(): Promise<typeof import('gsap/SplitText').SplitText> {
  const [{ gsap }, { SplitText }] = await Promise.all([loadGsap(), import('gsap/SplitText')]);
  gsap.registerPlugin(SplitText);
  return SplitText;
}

let animePromise: Promise<typeof import('animejs')> | null = null;

/** Tải anime.js. Dùng cho: hiệu ứng nhỏ khi tương tác (hover, bấm nút, đếm số, icon, SVG). */
export function loadAnime(): Promise<typeof import('animejs')> {
  animePromise ??= import('animejs');
  return animePromise;
}

/** Thứ có thể dọn: gsap.context(), timeline/animation của anime.js, ScrollTrigger... */
type Revertible = { revert(): unknown } | { kill(): unknown } | { cancel(): unknown };

/**
 * Gom các hiệu ứng của 1 component và tự dọn khi component bị huỷ
 * (tránh rò rỉ bộ nhớ, tránh ScrollTrigger chạy trên phần tử đã mất).
 */
export function useMotion() {
  const items: Revertible[] = [];
  inject(DestroyRef).onDestroy(() => {
    for (const item of items.splice(0)) {
      if ('revert' in item) item.revert();
      else if ('kill' in item) item.kill();
      else item.cancel();
    }
  });
  return {
    add<T extends Revertible>(item: T): T {
      items.push(item);
      return item;
    },
  };
}
