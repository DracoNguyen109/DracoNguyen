// Hiệu ứng giống app Draco Admin: nút lún xuống khi bấm rồi nảy lại + vạch sáng chạy theo tab đang chọn.
import { Directive, ElementRef, OnDestroy, AfterViewInit, inject } from '@angular/core';
import { prefersReducedMotion } from '../animations/motion';

const PRESSABLE = 'button, a.tab, a.btn, [role="button"], [role="tab"]';

/**
 * Nhấn thì lún, thả thì nảy lại, cho mọi nút bên trong `root`. Dùng thuộc tính CSS `scale` (Web Animations) nên không
 * đụng transform / transition sẵn có của từng nút. Trả về hàm gỡ.
 */
export function pressEffect(root: HTMLElement): () => void {
  if (typeof window === 'undefined' || typeof root.animate !== 'function') return () => {};
  let held: { el: HTMLElement; anim: Animation; to: number } | null = null;
  const release = () => {
    if (!held) return;
    const { el, anim, to } = held;
    held = null;
    el.animate([{ scale: String(to) }, { scale: '1' }], { duration: 340, easing: 'cubic-bezier(0.34, 1.9, 0.64, 1)' });
    anim.cancel();
  };
  const press = (e: PointerEvent) => {
    release();
    if (e.button !== 0 || prefersReducedMotion()) return;
    const el = (e.target as Element).closest<HTMLElement>(PRESSABLE);
    if (!el || (el as HTMLButtonElement).disabled) return;
    const to = el.offsetWidth > 200 || el.offsetHeight > 100 ? 0.975 : 0.93; // thẻ / nút to lún nhẹ hơn
    held = { el, to, anim: el.animate({ scale: String(to) }, { duration: 90, easing: 'ease-out', fill: 'forwards' }) };
  };
  root.addEventListener('pointerdown', press, { passive: true });
  window.addEventListener('pointerup', release, { passive: true });
  window.addEventListener('pointercancel', release, { passive: true }); // bắt đầu cuộn trang
  window.addEventListener('blur', release);
  return () => {
    root.removeEventListener('pointerdown', press);
    window.removeEventListener('pointerup', release);
    window.removeEventListener('pointercancel', release);
    window.removeEventListener('blur', release);
  };
}

/** Đặt trên khung chứa tab: 1 vạch sáng trượt tới phần tử đang mang class `active` (thay gạch dưới riêng của từng tab). */
@Directive({ selector: '[appTabLine]' })
export class TabLineDirective implements AfterViewInit, OnDestroy {
  private readonly el = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private line?: HTMLElement;
  private ro?: ResizeObserver;
  private mo?: MutationObserver;
  private raf = 0;
  private placed = false;

  ngAfterViewInit(): void {
    if (typeof ResizeObserver === 'undefined') return;
    const line = (this.line = document.createElement('span'));
    line.className = 'tab-line';
    line.setAttribute('aria-hidden', 'true');
    this.el.classList.add('has-tab-line');
    this.el.appendChild(line);
    this.ro = new ResizeObserver(() => this.schedule());
    const watch = () => {
      this.ro!.observe(this.el);
      for (const c of Array.from(this.el.children)) if (c !== line) this.ro!.observe(c);
    };
    watch();
    this.mo = new MutationObserver(() => {
      watch();
      this.schedule();
    });
    this.mo.observe(this.el, { subtree: true, childList: true, attributes: true, attributeFilter: ['class'] });
    this.schedule();
  }

  ngOnDestroy(): void {
    cancelAnimationFrame(this.raf);
    this.ro?.disconnect();
    this.mo?.disconnect();
  }

  private schedule(): void {
    if (this.raf) return;
    this.raf = requestAnimationFrame(() => {
      this.raf = 0;
      this.place();
    });
  }

  private place(): void {
    const line = this.line!;
    const on = this.el.querySelector<HTMLElement>('.active');
    if (!on || !on.offsetWidth) {
      line.style.opacity = '0';
      this.placed = false;
      return;
    }
    let x = 0;
    let y = 0;
    for (let n: HTMLElement | null = on; n && n !== this.el; n = n.offsetParent as HTMLElement | null) {
      x += n.offsetLeft;
      y += n.offsetTop;
    }
    const s = getComputedStyle(on);
    const left = parseFloat(s.paddingLeft) || 0;
    line.style.transition = this.placed && !prefersReducedMotion() ? '' : 'none'; // lần đầu đặt thẳng vào chỗ
    line.style.width = `${Math.max(0, on.offsetWidth - left - (parseFloat(s.paddingRight) || 0))}px`;
    line.style.translate = `${x + left}px ${y + on.offsetHeight - 4}px`;
    line.style.opacity = '1';
    this.placed = true;
  }
}
