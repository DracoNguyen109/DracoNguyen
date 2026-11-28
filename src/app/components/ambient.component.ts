import { AfterViewInit, Component, ElementRef, inject } from '@angular/core';
import { loadGsap, prefersReducedMotion, useMotion } from '../animations/motion';

/**
 * Các đốm sáng tím phía sau toàn trang, "thở" chậm bằng GSAP (to/nhỏ, sáng/tối, trôi nhẹ).
 * Thẻ .glass dùng backdrop-filter nên ánh sáng này xuyên qua và thay đổi theo nhịp thở.
 * Chỉ animate transform + opacity (chạy trên GPU, không gây CLS).
 */
@Component({
  selector: 'app-ambient',
  template: `
    <div class="ambient" aria-hidden="true">
      <span class="blob b1"></span>
      <span class="blob b2"></span>
      <span class="blob b3"></span>
      <span class="blob b4"></span>
    </div>
  `,
  styles: `
    .ambient {
      position: fixed;
      inset: 0;
      z-index: -1;
      overflow: hidden;
      pointer-events: none;
    }
    .blob {
      position: absolute;
      border-radius: 50%;
      opacity: 0.85;
      /* Nhiều điểm dừng → ánh sáng tắt dần mượt, không có viền */
      background: radial-gradient(
        closest-side,
        var(--blob),
        color-mix(in srgb, var(--blob) 45%, transparent) 45%,
        color-mix(in srgb, var(--blob) 12%, transparent) 75%,
        transparent
      );
      will-change: transform, opacity;
    }
    .b1 { --blob: var(--blob-1); width: 72vmax; height: 72vmax; left: 50%; top: -40vmax; translate: -50% 0; }
    .b2 { --blob: var(--blob-2); width: 62vmax; height: 62vmax; left: -26vmax; bottom: -30vmax; }
    .b3 { --blob: var(--blob-3); width: 52vmax; height: 52vmax; right: -22vmax; top: 38%; }
    .b4 { --blob: var(--blob-4); width: 40vmax; height: 40vmax; left: 28%; top: 52%; }
    @media (max-width: 720px) {
      .b4 { display: none; }
    }
  `,
})
export class AmbientComponent implements AfterViewInit {
  private readonly el = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly motion = useMotion();

  async ngAfterViewInit(): Promise<void> {
    if (prefersReducedMotion()) return;
    const { gsap } = await loadGsap();
    if (this.motion.destroyed) return;
    const blobs = this.el.nativeElement.querySelectorAll<HTMLElement>('.blob');
    const r = gsap.utils.random;

    this.motion.add(
      gsap.context(() => {
        blobs.forEach((blob, i) => {
          gsap.to(blob, {
            scale: r(1.15, 1.32),
            opacity: r(0.55, 1),
            xPercent: r(-9, 9),
            yPercent: r(-9, 9),
            duration: r(6, 10),
            delay: i * -2.5, // lệch pha để các đốm không thở cùng lúc
            ease: 'sine.inOut',
            yoyo: true,
            repeat: -1,
          });
        });
      }, this.el.nativeElement),
    );
  }
}
