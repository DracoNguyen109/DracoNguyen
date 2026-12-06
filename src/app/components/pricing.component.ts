import { Component, DestroyRef, ElementRef, Injector, afterNextRender, computed, inject, signal } from '@angular/core';
import { NgTemplateOutlet } from '@angular/common';
import { PortfolioService } from '../services/portfolio.service';
import { RichPipe } from '../shared/rich-text';
import { RevealDirective } from '../animations/reveal.directive';
import { EditTargetDirective } from '../shared/edit-target.directive';
import { PricingCategory } from '../data/portfolio.data';
import { loadGsap, prefersReducedMotion, useMotion } from '../animations/motion';
import { BookingFormComponent, BookingState, serviceName } from './booking-form.component';
import { useOrbitMode } from '../shared/orbit';
import { burst } from '../shared/burst';

const wait = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

/** Thẻ gói hẹp nhất còn dễ đọc + khoảng cách giữa các thẻ (khớp CSS .row gap). */
const CARD_MIN = 250;
const GAP = 28;

@Component({
  selector: 'app-pricing',
  imports: [EditTargetDirective, RichPipe, RevealDirective, NgTemplateOutlet, BookingFormComponent],
  template: `
    <section id="pricing" class="section" appEdit="pricing:intro,note" appEditLabel="mục Bảng giá" appEditAdd="pricing/categories" appEditAddLabel="Thêm loại gói">
      <div class="container">
        <header class="section-head">
          <h2 class="section-title" appReveal><span [innerHTML]="pr().title | rich"></span></h2>
          @if (pr().intro) {
            <p class="intro" appReveal [revealDelay]="0.1"><span [innerHTML]="pr().intro | rich"></span></p>
          }
        </header>
        @if (cats().length > 1) {
          <div class="pills" role="tablist" appReveal>
            @for (c of cats(); track $index) {
              <button type="button" class="pill" role="tab" [class.active]="$index === active()" [attr.aria-selected]="$index === active()"
                [appEdit]="'pricing/categories/' + $index" appEditLabel="loại gói" [appEditAdd]="'pricing/categories/' + $index + '/plans'" appEditAddLabel="Thêm gói chụp"
                (click)="pick($index)"><span [innerHTML]="(c.name || '—') | rich"></span></button>
            }
          </div>
        } @else if (current()?.name) {
          <h3 class="cat" appReveal [appEdit]="'pricing/categories/0'" appEditLabel="loại gói" appEditAdd="pricing/categories/0/plans" appEditAddLabel="Thêm gói chụp"><span [innerHTML]="current()!.name | rich"></span></h3>
        }
        <!-- Đặt lịch là 1 phần của Bảng giá: bấm "Chọn gói" → các gói khác bị hút vào hố đen, gói đang chọn dời sang PHẢI,
             thẻ đặt lịch bay vào từ TRÁI. "Chọn gói khác" → thẻ đặt lịch bị hút, các gói bay vào lại. -->
        <div class="plans" appReveal>
          @if (bookIdx() === null) {
            @for (row of rows(); track $index) {
              <div class="row" [class.dense]="row.length > 3">
                @for (i of row; track i) {
                  <ng-container *ngTemplateOutlet="planTpl; context: { $implicit: current()!.plans[i], i: i }" />
                }
              </div>
            }
          } @else {
            <div class="book">
              <app-booking-form class="book-form" (other)="backToPlans()" />
              <div class="book-plan">
                <ng-container *ngTemplateOutlet="planTpl; context: { $implicit: current()!.plans[bookIdx()!], i: bookIdx()! }" />
              </div>
            </div>
          }
        </div>
        <ng-template #planTpl let-plan let-i="i">
          <article class="plan glass" [attr.data-plan]="i" [class.highlighted]="plan.highlighted" [class.chosen]="bookIdx() === i" [appEdit]="'pricing/categories/' + active() + '/plans/' + i" appEditLabel="gói chụp">
            @if (plan.badge) {
              <span class="badge"><span [innerHTML]="plan.badge | rich"></span></span>
            }
            <h3 class="name"><span [innerHTML]="plan.name | rich"></span></h3>
            <div class="price">
              <span class="amount"><span [innerHTML]="plan.price | rich"></span></span>
              <span class="unit"><span [innerHTML]="plan.unit | rich"></span></span>
            </div>
            @if (plan.description) {
              <p class="desc"><span [innerHTML]="plan.description | rich"></span></p>
            }
            <ul>
              @for (f of plan.features; track $index) {
                <li [class.bright]="f.bright"><span [innerHTML]="f.text | rich"></span></li>
              }
            </ul>
            @if (plan.footnote) {
              <p class="footnote"><span [innerHTML]="plan.footnote | rich"></span></p>
            }
            @if (bookIdx() === i) {
              <button type="button" class="btn btn-primary" aria-disabled="true"><span [innerHTML]="d().booking.chosenLabel | rich"></span></button>
            } @else {
              <button type="button" class="btn" [class.btn-primary]="plan.highlighted" [class.btn-light]="!plan.highlighted" (click)="choose(i)">
                <span [innerHTML]="plan.buttonLabel | rich"></span>
              </button>
            }
          </article>
        </ng-template>
        @if (pr().note) {
          <p class="note"><span [innerHTML]="pr().note | rich"></span></p>
        }
      </div>
    </section>
  `,
  styles: `
    /* Nút loại gói (giống nút thể loại ở Dự án): 1 lần chỉ hiện các gói của 1 loại */
    .pills { display: flex; flex-wrap: wrap; gap: 8px; justify-content: center; margin: 8px 0 48px; }
    .pill {
      padding: 9px 20px;
      border-radius: 999px;
      border: 1px solid var(--border);
      background: transparent;
      color: var(--muted);
      font: inherit;
      font-size: 0.9rem;
      font-weight: 500;
      cursor: pointer;
      transition: border-color var(--ease-ui), color var(--ease-ui), box-shadow var(--ease-ui);
    }
    .pill:hover { color: var(--text); border-color: var(--border-ghost); }
    .pill.active { border-color: var(--pill-active-border); color: var(--text); box-shadow: var(--pill-active-glow); }
    .cat {
      margin: 8px 0 40px;
      text-align: center;
      font-family: var(--font-display);
      font-size: clamp(1rem, 1.8vw, 1.25rem);
      font-weight: 400;
      letter-spacing: 0.08em;
      color: var(--text);
      text-transform: uppercase;
    }
    /* Bố cục theo số gói: 1 · 2 · 3 · 2-2 · 3-2 · 3-3 (mỗi hàng tối đa 3, hàng sau xuống dòng, canh giữa) */
    /* khung rộng hơn nội dung thường để 4–5 gói vừa 1 hàng khi màn đủ rộng */
    .container { max-width: 1560px; }
    .plans { display: grid; gap: 28px; }
    .row { display: flex; justify-content: center; gap: 28px; align-items: stretch; }
    .plan {
      flex: 0 1 360px;
      min-width: 0;
      position: relative;
      display: flex;
      flex-direction: column;
      padding: 40px 32px 32px;
    }
    /* Gói nổi bật: viền tím + quầng tím rõ */
    .plan.highlighted {
      border-color: var(--primary);
      box-shadow: var(--glass-shadow), var(--glow-strong), inset 0 0 0 1px var(--primary-soft);
    }
    .plan.chosen { border-color: var(--primary-light); box-shadow: var(--glass-shadow), var(--glow-strong); }
    .badge {
      position: absolute;
      top: -13px;
      left: 28px;
      padding: 4px 14px;
      border-radius: 999px;
      font-size: 11px;
      font-weight: 600;
      letter-spacing: 0.14em;
      text-transform: uppercase;
      background: var(--text);
      color: #000;
    }
    /* hàng 4–5 gói: thẻ gọn hơn */
    .row.dense .plan { padding: 36px 22px 26px; }
    .row.dense .name { font-size: clamp(1.1rem, 1.4vw, 1.4rem); }
    .row.dense .amount { font-size: clamp(1.3rem, 1.8vw, 1.7rem); }
    .plan.highlighted .badge { background: var(--primary); color: var(--text); box-shadow: var(--glow); }
    /* Tên gói: to, nổi */
    .name {
      margin: 0 0 18px;
      font-family: var(--font-display);
      font-size: clamp(1.3rem, 2vw, 1.65rem);
      font-weight: 400;
      letter-spacing: 0.05em;
      text-transform: uppercase;
      color: var(--text);
      line-height: 1.2;
    }
    .plan.highlighted .name { color: var(--primary-light); }
    .price { display: flex; align-items: baseline; gap: 6px; flex-wrap: wrap; }
    .amount { font-family: var(--font-display); font-size: clamp(1.5rem, 2.6vw, 2rem); font-weight: 300; letter-spacing: 0.02em; }
    .unit { color: var(--muted); }
    .desc { color: var(--muted); margin: 12px 0 0; }
    ul {
      list-style: none;
      padding: 20px 0 0;
      margin: 20px 0 28px;
      display: grid;
      gap: 10px;
      flex: 1;
      border-top: 1px solid var(--border);
      align-content: start;
    }
    li { padding-left: 26px; position: relative; }
    li::before {
      content: '✓';
      position: absolute;
      left: 0;
      color: var(--label);
      font-weight: 600;
    }
    /* dòng được tick: cả câu + dấu ✓ sáng tím */
    .plan li.bright { color: var(--primary-light); text-shadow: var(--line-bright-glow); }
    .plan li.bright::before { color: var(--tick-bright); text-shadow: var(--tick-bright-glow); }
    /* chú thích nhỏ dưới quyền lợi: chữ nhỏ, nét mỏng, canh giữa */
    .footnote { margin: -14px 0 22px; text-align: center; font-size: 0.78rem; font-weight: 300; line-height: 1.5; color: var(--muted); white-space: pre-line; }
    .btn { text-align: center; }
    .plan .btn[aria-disabled='true'] { cursor: default; }
    /* Đang đặt lịch: thẻ đặt lịch bên trái, gói đang chọn bên phải */
    .book { display: grid; grid-template-columns: minmax(0, 560px) minmax(0, 360px); justify-content: center; align-items: start; gap: 28px; }
    .book-form { display: block; min-width: 0; }
    .book-plan { display: flex; min-width: 0; }
    .book-plan .plan { flex: 1; }
    .note { color: var(--muted); font-size: 0.9rem; margin-top: 32px; text-align: center; }
    @media (max-width: 760px) {
      .row { flex-direction: column; align-items: stretch; }
      .plan { flex: none; }
      .book { grid-template-columns: minmax(0, 1fr); }
      .book-plan { order: -1; }
    }
  `,
})
export class PricingComponent {
  readonly d = inject(PortfolioService).data;
  private readonly injector = inject(Injector);
  private readonly orbit = useOrbitMode();
  /** Gói đang đặt lịch (vị trí trong loại đang xem); null = đang xem danh sách gói. */
  readonly bookIdx = signal<number | null>(null);
  /** Đang chạy hiệu ứng đổi trạng thái → bỏ qua cú bấm mới. */
  private busy = false;
  private readonly state = inject(BookingState);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly motion = useMotion();
  readonly pr = computed(() => this.d().pricing);
  readonly cats = computed(() => this.pr().categories);
  /** Loại gói đang xem (mặc định loại đầu tiên). */
  private readonly picked = signal(0);
  readonly active = computed(() => Math.min(this.picked(), Math.max(0, this.cats().length - 1)));
  readonly current = computed<PricingCategory | undefined>(() => this.cats()[this.active()]);
  /** Bề rộng khung chứa các gói (đo bằng ResizeObserver) → số thẻ tối đa vừa 1 hàng. */
  private readonly width = signal(0);
  /**
   * Chia hàng theo số gói: còn đủ chỗ thì 4 / 5 gói nằm 1 hàng; không đủ thì 1 · 2 · 3 · 2-2 · 3-2 · 3-3
   * (nhiều hơn: mỗi hàng ≤ 3, chia đều, hàng trên nhiều hơn).
   */
  readonly rows = computed(() => {
    const n = this.current()?.plans.length ?? 0;
    const fit = Math.max(1, Math.floor((this.width() + GAP) / (CARD_MIN + GAP)));
    if (n <= 5 && n <= fit) return [Array.from({ length: n }, (_, k) => k)];
    const per = Math.min(3, fit);
    const count = Math.ceil(n / per);
    const out: number[][] = [];
    let i = 0;
    for (let r = 0; r < count; r++) {
      const size = Math.ceil((n - i) / (count - r));
      out.push(Array.from({ length: size }, (_, k) => i + k));
      i += size;
    }
    return out;
  });

  constructor() {
    afterNextRender(() => {
      const el = this.host.nativeElement.querySelector('.plans');
      if (!el) return;
      const ro = new ResizeObserver((e) => this.width.set(Math.round(e[0].contentRect.width)));
      ro.observe(el);
      this.destroyRef.onDestroy(() => ro.disconnect());
    });
  }
  private readonly destroyRef = inject(DestroyRef);

  /** Dây sáng chỉ chạy ở trang dạng slide (máy tính); điện thoại / giảm chuyển động: đổi nhanh. */
  private get fx(): boolean {
    return this.orbit() && !prefersReducedMotion();
  }

  private q<T extends HTMLElement>(sel: string): T[] {
    return Array.from(this.host.nativeElement.querySelectorAll<T>(sel));
  }

  /** Chờ Angular vẽ xong thay đổi vừa đặt. */
  private rendered(): Promise<void> {
    return new Promise((r) => afterNextRender(() => r(), { injector: this.injector }));
  }

  /** Đổi loại gói: các gói (hoặc thẻ đặt lịch + gói đang chọn) bị hút, các gói của loại mới bay vào. */
  async pick(i: number): Promise<void> {
    if (i === this.active() || this.busy) return;
    if (!this.fx) {
      this.picked.set(i);
      this.bookIdx.set(null);
      this.state.service.set('');
      await this.rendered();
      this.fadeIn(this.q('.plan'));
      return;
    }
    this.busy = true;
    try {
      const old = this.bookIdx() === null ? this.q('.plan') : this.q('.book-form, .book-plan .plan');
      await burst(old, 'out', 2);
      this.picked.set(i);
      this.bookIdx.set(null);
      this.state.service.set('');
      await this.rendered();
      await burst(this.q('.plan'), 'in', 2.2);
    } finally {
      this.busy = false;
    }
  }

  /**
   * "Chọn gói": các gói còn lại tan thành dây sáng bị hút vào hố đen → gói đang chọn dời sang bên PHẢI →
   * thẻ đặt lịch bay vào từ bên TRÁI (dây sáng ghép thành hình).
   */
  async choose(i: number): Promise<void> {
    const plan = this.current()?.plans[i];
    if (!plan || this.busy) return;
    this.state.service.set(serviceName(plan, this.current()?.name));
    if (!this.fx) {
      this.bookIdx.set(i);
      await this.rendered();
      this.fadeIn(this.q('.book-form'));
      this.host.nativeElement.querySelector('.book')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      return;
    }
    this.busy = true;
    try {
      // CÙNG LÚC: các gói khác bị hút (bản sao giữ đúng chỗ cũ) + gói đang chọn dời sang phải + thẻ đặt lịch bay vào từ trái
      const all = this.q('.plan');
      const mine = all.find((el) => el.dataset['plan'] === String(i));
      const ghosts = this.ghost(all.filter((el) => el !== mine));
      const from = mine?.getBoundingClientRect();
      this.bookIdx.set(i);
      await this.rendered();
      const form = this.q('.book-form');
      form.forEach((el) => (el.style.opacity = '0'));
      await Promise.all([
        burst(ghosts, 'out', 2.2).then(() => ghosts.forEach((g) => g.remove())),
        this.flip(this.q('.book-plan .plan')[0], from),
        wait(500).then(() => burst(form, 'in', 2.2)),
      ]);
    } finally {
      this.busy = false;
    }
  }

  /** "Chọn gói khác": CÙNG LÚC thẻ đặt lịch bị hút, gói đang chọn về chỗ cũ, các gói khác bay vào lại. */
  async backToPlans(): Promise<void> {
    const idx = this.bookIdx();
    if (idx === null || this.busy) return;
    if (!this.fx) {
      this.bookIdx.set(null);
      await this.rendered();
      this.fadeIn(this.q('.plan'));
      return;
    }
    this.busy = true;
    try {
      const ghosts = this.ghost(this.q('.book-form'));
      const from = this.q('.book-plan .plan')[0]?.getBoundingClientRect();
      this.bookIdx.set(null);
      await this.rendered();
      const all = this.q('.plan');
      const mine = all.find((el) => el.dataset['plan'] === String(idx));
      const others = all.filter((el) => el !== mine);
      others.forEach((el) => (el.style.opacity = '0'));
      await Promise.all([
        burst(ghosts, 'out', 2).then(() => ghosts.forEach((g) => g.remove())),
        this.flip(mine, from),
        wait(300).then(() => burst(others, 'in', 2.2)),
      ]);
    } finally {
      this.busy = false;
    }
  }

  /**
   * Bản sao cố định đúng chỗ của các khối sắp bị gỡ (để chúng bị hút CÙNG LÚC với lúc bố cục đổi).
   * Bản sao giữ thuộc tính style của component nên vẫn đúng giao diện; không bắt chuột.
   */
  private ghost(els: HTMLElement[]): HTMLElement[] {
    return els.map((el) => {
      const r = el.getBoundingClientRect();
      const g = el.cloneNode(true) as HTMLElement;
      g.removeAttribute('id');
      g.querySelectorAll('[id]').forEach((n) => n.removeAttribute('id'));
      g.setAttribute('aria-hidden', 'true');
      Object.assign(g.style, {
        position: 'fixed', left: `${r.left}px`, top: `${r.top}px`, width: `${r.width}px`, height: `${r.height}px`,
        margin: '0', zIndex: '2', pointerEvents: 'none', boxSizing: 'border-box',
      });
      document.body.appendChild(g);
      return g;
    });
  }

  /** Khối dời từ chỗ cũ (rect trước khi đổi bố cục) tới chỗ mới (GSAP, chỉ transform). */
  private async flip(el: HTMLElement | undefined, from: DOMRect | undefined): Promise<void> {
    if (!el || !from) return;
    const to = el.getBoundingClientRect();
    const { gsap } = await loadGsap();
    await gsap.fromTo(el, { x: from.left - to.left, y: from.top - to.top }, { x: 0, y: 0, duration: 1.1, ease: 'power3.inOut', clearProps: 'transform' });
  }

  /** Điện thoại / không có dây sáng: khối mới hiện lần lượt. */
  private fadeIn(els: HTMLElement[]): void {
    if (prefersReducedMotion() || !els.length) return;
    loadGsap().then(({ gsap }) => {
      if (this.motion.destroyed) return;
      this.motion.add(gsap.fromTo(els, { opacity: 0, y: 18 }, { opacity: 1, y: 0, duration: 0.45, stagger: 0.06, ease: 'power2.out', clearProps: 'transform,opacity' }));
    });
  }
}
