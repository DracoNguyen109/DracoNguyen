import { Component, ElementRef, OnDestroy, effect, inject } from '@angular/core';
import { Router } from '@angular/router';
import { PortfolioService } from '../services/portfolio.service';
import { RichPipe } from '../shared/rich-text';
import { deckGo, deckIndex } from '../shared/deck';
import { useOrbitMode } from '../shared/orbit';
import { introNavShow, onIntroNav } from '../shared/hole-camera';
import { loadGsap, prefersReducedMotion } from '../animations/motion';

/** Vị trí phần Bảng giá trong trang Home dạng slide (home.component.ts FRAGMENTS.pricing). */
const PRICING_SLIDE = 3;

/**
 * Chữ "Đặt lịch ngay" cố định ở GÓC DƯỚI TRÁI mọi trang khách (gắn trong site-layout): không khung, kiểu giống chữ
 * "Khám phá" ở hero (in hoa giãn rộng, trắng phát sáng tím; rê chuột sáng hơn + gạch dưới). Bấm → phần Bảng giá:
 * Home dạng slide → chuyển phần; Home cuộn (điện thoại) → cuộn tới #pricing; trang khác → về Home #pricing.
 * Ẩn trong lúc intro (hiện cùng menu) và khi đang ở phần Bảng giá (slide).
 */
@Component({
  selector: 'app-book-now',
  imports: [RichPipe],
  template: `
    <button type="button" class="book-now" #btn (click)="go()">
      <span [innerHTML]="d().booking.bookNowLabel | rich"></span>
    </button>
  `,
  styles: `
    :host { display: block; }
    .book-now {
      position: fixed;
      left: 24px;
      bottom: 24px;
      z-index: 50; /* dưới nút chatbot (55) */
      padding: 8px 14px;
      border: 0;
      background: transparent;
      color: var(--text);
      font-family: var(--font-body);
      font-size: 0.8rem;
      font-weight: 500;
      letter-spacing: 0.34em;
      text-transform: uppercase;
      cursor: pointer;
      text-shadow: 0 0 10px var(--primary), 0 0 2px var(--halo-core);
      transition: text-shadow var(--ease-ui);
    }
    /* gạch dưới chỉ hiện khi rê chuột, có ánh tím (giống "Khám phá") */
    .book-now::after {
      content: '';
      position: absolute;
      left: 14px;
      right: calc(14px + 0.34em);
      bottom: 3px;
      height: 1px;
      background: var(--halo-core);
      box-shadow: 0 0 8px var(--primary);
      opacity: 0;
      transition: opacity var(--ease-ui);
    }
    .book-now:hover { text-shadow: 0 0 16px var(--primary), 0 0 6px var(--primary-light), 0 0 2px var(--halo-core); }
    .book-now:hover::after { opacity: 1; }
    .book-now:focus-visible { outline: 2px solid var(--text); outline-offset: 3px; border-radius: 8px; }
    @media (max-width: 720px) {
      .book-now { left: 12px; bottom: 16px; letter-spacing: 0.24em; }
      .book-now::after { right: calc(14px + 0.24em); }
    }
  `,
})
export class BookNowComponent implements OnDestroy {
  readonly d = inject(PortfolioService).data;
  private readonly router = inject(Router);
  private readonly deck = useOrbitMode();
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private offIntro?: () => void;
  private intro = introNavShow();
  private shown = true;

  constructor() {
    // intro hố đen hình thành: ẩn từ đầu, hiện cùng nhịp với menu
    if (this.intro < 1) this.offIntro = onIntroNav((v) => ((this.intro = v), this.apply()));
    // đang ở phần Bảng giá (trang Home dạng slide) → ẩn (mờ dần)
    effect(() => {
      // (rời trang Home thì deckIndex tự về 0 — shared/deck.ts setDeckRequester)
      const show = !(this.deck() && deckIndex() === PRICING_SLIDE);
      if (show !== this.shown) {
        this.shown = show;
        this.fade(show);
      }
    });
    this.apply();
  }

  /** Độ hiện của intro (opacity trên khối chứa, không đụng tới hiệu ứng ẩn / hiện ở Bảng giá trên nút). */
  private apply(): void {
    this.host.style.opacity = this.intro >= 0.999 ? '' : this.intro.toFixed(3);
    this.host.style.visibility = this.intro < 0.01 ? 'hidden' : '';
  }

  private async fade(show: boolean): Promise<void> {
    const btn = this.host.querySelector<HTMLElement>('.book-now');
    if (!btn) return;
    btn.style.pointerEvents = show ? '' : 'none';
    if (prefersReducedMotion()) {
      btn.style.opacity = show ? '' : '0';
      return;
    }
    const { gsap } = await loadGsap();
    gsap.to(btn, { opacity: show ? 1 : 0, duration: 0.4, ease: 'power2.out', overwrite: true, clearProps: show ? 'opacity' : '' });
  }

  go(): void {
    if (deckGo(PRICING_SLIDE)) return;
    const path = this.router.url.split(/[?#]/)[0];
    const el = document.getElementById('pricing');
    if (path === '/' && el) el.scrollIntoView({ behavior: prefersReducedMotion() ? 'auto' : 'smooth' });
    else this.router.navigate(['/'], { fragment: 'pricing' });
  }

  ngOnDestroy(): void {
    this.offIntro?.();
  }
}
