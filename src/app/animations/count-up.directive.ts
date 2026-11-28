import { Directive, ElementRef, OnDestroy, effect, inject, input } from '@angular/core';
import { loadAnime, prefersReducedMotion } from './motion';

/**
 * Đếm số từ 0 lên khi cuộn tới (anime.js — theo phân công: anime.js lo hiệu ứng đếm số).
 *   <span [appCountUp]="5"></span>       → 0 … 5
 *   <span [appCountUp]="'300+'"></span>  → 0+ … 300+  (giữ nguyên chữ trước/sau con số)
 *
 * Directive tự ghi nội dung (không dùng {{ }} bên trong) và luôn hiện giá trị thật ngay từ đầu,
 * nên nếu JS lỗi hoặc người dùng tắt chuyển động thì vẫn thấy đúng con số.
 */
@Directive({ selector: '[appCountUp]' })
export class CountUpDirective implements OnDestroy {
  readonly appCountUp = input.required<string | number>();

  private readonly el = inject<ElementRef<HTMLElement>>(ElementRef);
  private observer?: IntersectionObserver;
  private animation?: { cancel(): unknown };
  private played = false;

  constructor() {
    effect(() => {
      const text = String(this.appCountUp());
      this.el.nativeElement.textContent = text;
      if (!this.played) this.watch(text);
    });
  }

  private watch(text: string): void {
    this.observer?.disconnect();
    const match = text.match(/^(\D*)(\d+)(.*)$/);
    if (!match || prefersReducedMotion() || typeof IntersectionObserver === 'undefined') return;
    const [, prefix, digits, suffix] = match;
    const target = Number(digits);

    this.observer = new IntersectionObserver(
      async ([entry]) => {
        if (!entry?.isIntersecting) return;
        this.observer?.disconnect();
        this.played = true;
        const { animate } = await loadAnime();
        const counter = { value: 0 };
        const node = this.el.nativeElement;
        node.textContent = `${prefix}0${suffix}`;
        this.animation = animate(counter, {
          value: target,
          duration: Math.min(2200, 900 + target * 4),
          ease: 'outExpo',
          onUpdate: () => (node.textContent = `${prefix}${Math.round(counter.value)}${suffix}`),
          onComplete: () => (node.textContent = text),
        });
      },
      { threshold: 0.6 },
    );
    this.observer.observe(this.el.nativeElement);
  }

  ngOnDestroy(): void {
    this.observer?.disconnect();
    this.animation?.cancel();
  }
}
