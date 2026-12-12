import { Component, ElementRef, OnDestroy, OnInit, inject, input, output, signal } from '@angular/core';
import { RichPipe } from '../shared/rich-text';
import { loadGsap, prefersReducedMotion } from '../animations/motion';

/**
 * Hướng dẫn 1 bước (trang Ảnh của bạn): màn hình tối lại, chỉ chỗ cần bấm (`selector`) sáng lên kèm viền tím,
 * khung chữ hướng dẫn nằm cạnh.
 * - Bấm đúng chỗ được chỉ → thao tác vẫn chạy bình thường, hướng dẫn tắt (`closed`).
 * - Bấm chỗ khác → chỉ tắt hướng dẫn (cú bấm đó bị nuốt, không bấm nhầm gì phía dưới).
 * - Chỗ được chỉ biến mất (vd: đóng ảnh phóng to) → tự tắt.
 * Vùng sáng đi theo phần tử khi trang cuộn / đổi bố cục (đo lại mỗi khung hình, chỉ vài phần tử).
 */
@Component({
  selector: 'app-gallery-hint',
  imports: [RichPipe],
  template: `
    @if (box(); as b) {
      <div class="spot" [style.left.px]="b.x" [style.top.px]="b.y" [style.width.px]="b.w" [style.height.px]="b.h"></div>
      <div class="bubble" #bubble [style.left.px]="tip().x" [style.top.px]="tip().y" role="status">
        @for (line of lines(); track $index) {
          <p><span [innerHTML]="line | rich"></span></p>
        }
      </div>
    }
  `,
  styles: `
    :host { position: fixed; inset: 0; z-index: 1300; pointer-events: none; }
    /* vùng sáng: phần còn lại của màn hình tối đi nhờ bóng đổ rất rộng */
    .spot {
      position: fixed;
      border-radius: 14px;
      box-shadow: 0 0 0 2px var(--primary-light), 0 0 26px var(--primary), 0 0 0 200vmax var(--hint-dim);
    }
    .bubble {
      position: fixed;
      width: max-content;
      max-width: min(340px, calc(100vw - 24px));
      padding: 12px 18px;
      border: 1px solid var(--border-strong);
      border-radius: 14px;
      background: var(--nav-bg-solid);
      box-shadow: var(--glow);
      color: var(--text);
      font-size: 0.95rem;
      line-height: 1.45;
      text-align: center;
    }
    .bubble p { margin: 0; }
    .bubble p + p { margin-top: 6px; color: var(--muted); }
  `,
})
export class GalleryHintComponent implements OnInit, OnDestroy {
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  /** Chỗ cần bấm (CSS selector, tìm trên cả trang). */
  readonly selector = input.required<string>();
  /** true: sáng cả nhóm phần tử khớp selector (gộp 1 vùng); false: chỉ phần tử đầu tiên. */
  readonly all = input(false);
  readonly lines = input.required<string[]>();
  /** passed = true khi khách bấm đúng chỗ được chỉ. */
  readonly closed = output<boolean>();

  readonly box = signal<{ x: number; y: number; w: number; h: number } | null>(null);
  readonly tip = signal({ x: 12, y: 12 });
  private raf = 0;
  private lost = 0;
  private done = false;
  /** Bấm ra ngoài: nuốt luôn các sự kiện còn lại của cú bấm đó (touchstart, mousedown, click). */
  private eat = false;

  private targets(): HTMLElement[] {
    const sel = this.selector();
    if (this.all()) return Array.from(document.querySelectorAll<HTMLElement>(sel));
    const one = document.querySelector<HTMLElement>(sel);
    return one ? [one] : [];
  }

  ngOnInit(): void {
    for (const t of ['pointerdown', 'touchstart', 'mousedown', 'click'] as const) document.addEventListener(t, this.capture, true);
    this.raf = requestAnimationFrame(this.track);
    this.fadeIn();
  }

  ngOnDestroy(): void {
    cancelAnimationFrame(this.raf);
    for (const t of ['pointerdown', 'touchstart', 'mousedown', 'click'] as const) document.removeEventListener(t, this.capture, true);
    // cú bấm ra ngoài vừa tắt hướng dẫn: touchstart / mousedown / click của nó tới sau → vẫn nuốt thêm 1 chút
    if (this.eat) {
      const swallow = (e: Event) => {
        e.stopPropagation();
        if (e.type !== 'touchstart') e.preventDefault();
      };
      const types = ['touchstart', 'mousedown', 'click'] as const;
      for (const t of types) document.addEventListener(t, swallow, true);
      setTimeout(() => types.forEach((t) => document.removeEventListener(t, swallow, true)), 450);
    }
  }

  private readonly capture = (e: Event) => {
    if (this.done) return;
    if (e.type === 'pointerdown') {
      const hit = this.targets().some((el) => el.contains(e.target as Node));
      if (hit) {
        this.finish(true); // bấm đúng chỗ: để thao tác chạy tiếp
        return;
      }
      this.eat = true;
      e.stopPropagation();
      e.preventDefault();
      this.finish(false);
      return;
    }
    if (this.eat) {
      e.stopPropagation();
      if (e.type !== 'touchstart') e.preventDefault();
    }
  };

  private finish(passed: boolean): void {
    if (this.done) return;
    this.done = true;
    this.closed.emit(passed);
  }

  private readonly track = () => {
    const els = this.targets().filter((el) => el.getClientRects().length);
    if (!els.length) {
      // chỗ được chỉ biến mất (đóng ảnh, đổi thư mục...) quá 0.3 giây → tắt
      if (++this.lost > 18) return this.finish(false);
    } else {
      this.lost = 0;
      let l = Infinity, t = Infinity, r = -Infinity, b = -Infinity;
      for (const el of els) {
        const q = el.getBoundingClientRect();
        l = Math.min(l, q.left);
        t = Math.min(t, q.top);
        r = Math.max(r, q.right);
        b = Math.max(b, q.bottom);
      }
      const pad = 6;
      const box = { x: l - pad, y: t - pad, w: r - l + pad * 2, h: b - t + pad * 2 };
      const cur = this.box();
      if (!cur || Math.abs(cur.x - box.x) + Math.abs(cur.y - box.y) + Math.abs(cur.w - box.w) + Math.abs(cur.h - box.h) > 0.5) this.box.set(box);
      // khung chữ: dưới vùng sáng nếu vùng sáng ở nửa trên màn hình, không thì phía trên; canh giữa theo vùng sáng
      const bubble = this.host.querySelector<HTMLElement>('.bubble');
      const bw = bubble?.offsetWidth ?? 280;
      const bh = bubble?.offsetHeight ?? 60;
      const below = box.y + box.h / 2 < innerHeight / 2;
      const y = below ? Math.min(innerHeight - bh - 12, box.y + box.h + 14) : Math.max(12, box.y - bh - 14);
      const x = Math.max(12, Math.min(innerWidth - bw - 12, box.x + box.w / 2 - bw / 2));
      const tip = this.tip();
      if (Math.abs(tip.x - x) + Math.abs(tip.y - y) > 0.5) this.tip.set({ x, y });
    }
    this.raf = requestAnimationFrame(this.track);
  };

  private async fadeIn(): Promise<void> {
    if (prefersReducedMotion()) return;
    this.host.style.opacity = '0';
    const { gsap } = await loadGsap().catch(() => ({ gsap: null }));
    if (!gsap) {
      this.host.style.opacity = '';
      return;
    }
    if (this.done) return;
    gsap.fromTo(this.host, { opacity: 0 }, { opacity: 1, duration: 0.4, ease: 'power2.out' });
  }
}
