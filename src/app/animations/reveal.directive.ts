import { AfterViewInit, Directive, ElementRef, inject, input } from '@angular/core';
import { loadGsap, prefersReducedMotion, useMotion } from './motion';

export type RevealMode = '' | 'up' | 'scale' | 'stagger';

/**
 * Hiện dần phần tử khi cuộn tới (GSAP + ScrollTrigger).
 *   <h2 appReveal>             → trượt lên + hiện dần
 *   <div appReveal="scale">    → phóng nhẹ + hiện dần
 *   <div appReveal="stagger">  → các phần tử CON hiện lần lượt
 *
 * Chỉ dùng cho nội dung DƯỚI màn hình đầu tiên (không dùng cho tên/ảnh hero → giữ LCP).
 * Chỉ animate transform + opacity → không gây CLS. Trạng thái ẩn ban đầu do GSAP đặt sau khi tải,
 * nên nếu JS lỗi thì nội dung vẫn hiện bình thường.
 */
@Directive({ selector: '[appReveal]' })
export class RevealDirective implements AfterViewInit {
  readonly appReveal = input<RevealMode>('');
  readonly revealDelay = input(0);

  private readonly el = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly motion = useMotion();

  async ngAfterViewInit(): Promise<void> {
    if (prefersReducedMotion()) return;
    const { gsap } = await loadGsap();
    if (this.motion.destroyed) return;

    const host = this.el.nativeElement;
    const mode = this.appReveal() || 'up';
    const targets = mode === 'stagger' ? Array.from(host.children) : host;
    if (mode === 'stagger' && !host.children.length) return;

    this.motion.add(
      gsap.context(() => {
        gsap.from(targets, {
          opacity: 0,
          y: mode === 'scale' ? 0 : 16,
          scale: mode === 'scale' ? 0.98 : 1,
          duration: 0.9,
          ease: 'power3.out',
          stagger: mode === 'stagger' ? 0.08 : 0,
          delay: this.revealDelay(),
          clearProps: 'transform,opacity', // trả lại CSS gốc (hover...) sau khi xong
          // nằm trong lớp tự cuộn (vd phần Bảng giá của trang Home dạng slide) → theo dõi lớp đó thay cho cả trang
          scrollTrigger: { trigger: host, start: 'top 88%', once: true, scroller: host.closest<HTMLElement>('[data-scroller]') ?? undefined },
        });
      }, host),
    );
  }
}
