import { AfterViewInit, Directive, ElementRef, OnDestroy, effect, inject, input } from '@angular/core';

/**
 * Co chữ CHUNG cho vừa 1 dòng: đặt biến CSS `--fit` (0.45–1) lên phần tử gắn directive; CSS của các chữ tự nhân cỡ chữ
 * (và lề nếu muốn) với `var(--fit, 1)` + `white-space: nowrap`.
 *
 * - `appFit="items"` (mặc định): mọi phần tử con có `data-fit` phải vừa khung của CHÍNH nó → lấy tỉ lệ nhỏ nhất
 *   (1 chữ dài quá thì cả nhóm cùng nhỏ lại, đều nhau).
 * - `appFit="row"`: cả hàng (chính phần tử này, các con xếp 1 hàng không rớt dòng) phải vừa bề ngang của nó.
 * - `[fitOn]="false"`: tắt (bỏ `--fit`), vd chỉ dùng trên điện thoại.
 *
 * Đo lại khi đổi cỡ (ResizeObserver), khi nội dung đổi (MutationObserver, gộp 1 lần / khung hình) và khi font tải xong.
 */
@Directive({ selector: '[appFit]' })
export class FitTextDirective implements AfterViewInit, OnDestroy {
  readonly appFit = input<'items' | 'row' | ''>('items');
  readonly fitOn = input(true);
  readonly fitMin = input(0.45);
  /**
   * Chế độ `items`: các NHÓM co riêng. Nhóm '' = `[data-fit]` (không giá trị) → biến `--fit`; nhóm 'x' = `[data-fit="x"]`
   * → biến `--fit-x`. Mỗi nhóm co theo chữ dài nhất CỦA NHÓM ĐÓ (vd mọi "góc trái" cùng cỡ, không bị tên album kéo nhỏ theo).
   */
  readonly fitGroups = input<string[]>(['']);

  private readonly el = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private ro?: ResizeObserver;
  private mo?: MutationObserver;
  private raf = 0;
  private observed = new Set<Element>();
  private ready = false;

  constructor() {
    effect(() => {
      this.fitOn();
      this.appFit();
      if (this.ready) this.schedule();
    });
  }

  ngAfterViewInit(): void {
    this.ready = true;
    this.ro = new ResizeObserver(() => this.schedule());
    this.ro.observe(this.el);
    this.mo = new MutationObserver(() => this.schedule());
    this.mo.observe(this.el, { childList: true, subtree: true, characterData: true });
    document.fonts?.ready.then(() => this.schedule());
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
      this.measure();
    });
  }

  private groups(): { name: string; items: HTMLElement[] }[] {
    if (this.appFit() === 'row') return [{ name: '--fit', items: [this.el] }];
    return this.fitGroups().map((g) => ({
      name: g ? `--fit-${g}` : '--fit',
      items: Array.from(this.el.querySelectorAll<HTMLElement>(`[data-fit="${g}"]`)),
    }));
  }

  private measure(): void {
    const groups = this.groups();
    if (!this.fitOn()) {
      for (const g of groups) this.el.style.removeProperty(g.name);
      return;
    }
    for (const g of groups) this.measureGroup(g.name, g.items);
  }

  private measureGroup(name: string, items: HTMLElement[]): void {
    // theo dõi cỡ từng chữ (khung của chữ đổi mà khung ngoài không đổi, vd thẻ album trên quỹ đạo)
    for (const it of items) {
      if (!this.observed.has(it)) {
        this.observed.add(it);
        this.ro?.observe(it);
      }
    }
    const prev = this.el.style.getPropertyValue(name);
    this.el.style.setProperty(name, '1');
    let r = 1;
    // lề / khoảng cách không co theo chữ → lặp vài lần cho sát
    for (let k = 0; k < 4; k++) {
      let worst = 1;
      for (const it of items) {
        const cw = it.clientWidth;
        const sw = it.scrollWidth;
        if (cw > 0 && sw > cw + 0.5) worst = Math.min(worst, cw / sw);
      }
      if (worst >= 1) break;
      r = Math.max(this.fitMin(), r * worst * 0.99);
      this.el.style.setProperty(name, r.toFixed(3));
      if (r <= this.fitMin()) break;
    }
    const next = r.toFixed(3);
    if (r >= 1) this.el.style.removeProperty(name);
    else if (prev !== next) this.el.style.setProperty(name, next);
  }
}
