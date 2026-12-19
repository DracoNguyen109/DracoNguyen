import { AfterViewInit, Component, ElementRef, OnDestroy, effect, inject } from '@angular/core';
import { Router } from '@angular/router';
import { PortfolioService } from '../services/portfolio.service';
import { RichPipe } from '../shared/rich-text';
import { EXIT_END, deckGo, deckIndex, deckTransition, slideState } from '../shared/deck';
import { Swallow, holeNow } from '../shared/spaghetti';
import { slidePanel } from '../shared/space';
import { DustOpts } from '../shared/dust';
import { useMobileUi, useOrbitMode } from '../shared/orbit';
import { closeCover, coverOn } from '../shared/cover';
import { introNavShow, onIntroNav } from '../shared/hole-camera';
import { loadGsap, loadSplitText, prefersReducedMotion, useMotion } from '../animations/motion';

/** Vị trí phần Bảng giá trong trang Home dạng slide (home.component.ts FRAGMENTS.pricing). */
const PRICING_SLIDE = 3;

/**
 * Hiệu ứng vào / ra theo đúng phần đang xem (giống nội dung của phần đó): Mở đầu + Giới thiệu hiện ra tại chỗ, tan từ
 * đúng chỗ; Dự án ghép từ dây sáng bay vào, tan thành dây sáng nhập đĩa (như đầu mục Dự án). Bảng giá: không có chữ này.
 */
const STYLE: Record<number, { mode: 'appear' | 'fly'; dust: DustOpts }> = {
  0: { mode: 'appear', dust: { extra: 0, local: true } },
  1: { mode: 'appear', dust: { extra: 0 } },
  2: { mode: 'fly', dust: { extra: -1, outside: true, density: 0.5 } },
};

/**
 * Chữ "Đặt lịch ngay" cố định ở GÓC DƯỚI TRÁI trang Home (gắn trong home.component.ts, KHÔNG có ở trang khác): không khung, kiểu giống chữ
 * "Khám phá" ở hero (in hoa giãn rộng, trắng phát sáng tím; rê chuột sáng hơn + gạch dưới). Bấm → phần Bảng giá:
 * Home dạng slide → chuyển phần; Home cuộn (điện thoại) → cuộn tới #pricing; trang khác → về Home #pricing.
 * Ẩn trong lúc intro (hiện cùng menu) và khi đang ở phần Bảng giá (slide).
 */
@Component({
  selector: 'app-book-now',
  imports: [RichPipe],
  template: `
    <button type="button" class="book-now" #btn (click)="go()">
      <span data-suck="chars" [innerHTML]="d().booking.bookNowLabel | rich"></span>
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
      text-shadow: var(--neon); /* phát sáng tím đều */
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
    .book-now:hover { text-shadow: var(--neon-strong); }
    .book-now:hover::after { opacity: 1; }
    .book-now:focus-visible { outline: 2px solid var(--text); outline-offset: 3px; border-radius: 8px; }
    /* điện thoại: chỉ có trên tấm bìa, canh giữa trái phải */
    /* điện thoại / màn dọc: ở ĐÁY, ngang hàng (cùng tâm dọc) với vòng tròn chat góc dưới phải: vòng tròn 54px cách đáy
       --chat-gap (16px khi ≤ 720px, 24px rộng hơn) → tâm cách đáy 43px / 51px; translate 50% dọc = lấy tâm nút làm mốc */
    :host-context(html.m-ui) .book-now { left: 50%; bottom: 51px; translate: -50% 50%; white-space: nowrap; }
    @media (max-width: 720px) {
      :host-context(html.m-ui) .book-now { bottom: 43px; }
    }
    @media (max-width: 720px) {
      .book-now { left: 12px; bottom: 16px; letter-spacing: 0.24em; }
      .book-now::after { right: calc(14px + 0.24em); }
    }
  `,
})
export class BookNowComponent implements AfterViewInit, OnDestroy {
  private readonly motion = useMotion();
  readonly d = inject(PortfolioService).data;
  private readonly router = inject(Router);
  private readonly deck = useOrbitMode();
  private readonly mobile = useMobileUi();
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private offIntro?: () => void;
  private intro = introNavShow();
  private shown = true;

  constructor() {
    // intro hố đen hình thành: ẩn từ đầu, hiện cùng nhịp với menu
    if (this.intro < 1) this.offIntro = onIntroNav((v) => ((this.intro = v), this.apply()));
    // giảm chuyển động (không có hiệu ứng vào / ra): đang ở phần Bảng giá thì ẩn ngay
    effect(() => {
      if (!prefersReducedMotion()) return;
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

  private fade(show: boolean): void {
    const btn = this.host.querySelector<HTMLElement>('.book-now');
    if (!btn) return;
    btn.style.pointerEvents = show ? '' : 'none';
    btn.style.visibility = show ? '' : 'hidden';
  }

  /**
   * Trang Home dạng slide: mỗi khung hình theo lần chuyển phần đang chạy (shared/deck.ts) — phần cũ đang rời thì chữ tan
   * theo kiểu của phần cũ; phần cũ tan xong thì chữ hiện ra theo kiểu của phần mới (dồn vào đoạn còn lại của lần chuyển).
   * Tới Bảng giá: tan rồi ẩn hẳn; rời Bảng giá: hiện ra theo phần mới.
   */
  async ngAfterViewInit(): Promise<void> {
    // điện thoại (tấm bìa): hiện SAU mọi thứ 3 giây
    if (this.mobile() && coverOn() && !prefersReducedMotion()) this.revealLater();
    if (prefersReducedMotion()) return;
    const [{ gsap }, SplitText] = await Promise.all([loadGsap(), loadSplitText()]);
    if (this.motion.destroyed) return;
    const btn = this.host.querySelector<HTMLElement>('.book-now');
    if (!btn) return;
    const sw = new Swallow(btn, SplitText);
    // chữ nằm cố định trên màn hình: tấm phẳng của từng phần chỉ để dây sáng tính trong 3D (không đặt transform lên chữ)
    const panels = [0, 1, 2].map((i) => slidePanel(btn, i));
    let hidden = false;
    let wasDeck = false;
    const setHidden = (h: boolean) => {
      if (h === hidden) return;
      hidden = h;
      btn.style.visibility = h ? 'hidden' : '';
      btn.style.pointerEvents = h ? 'none' : '';
    };
    const run = (i: number, enter: number, exit: number) => {
      const st = STYLE[i];
      sw.dust = st.dust;
      sw.space = panels[i];
      const r = btn.getBoundingClientRect();
      sw.frame(r.left, r.top, enter, exit, holeNow(), innerWidth, innerHeight, st.mode);
    };
    const tick = () => {
      if (!this.deck()) {
        if (wasDeck) {
          sw.frame(0, 0, 1, 0, holeNow(), innerWidth, innerHeight);
          setHidden(false);
        }
        wasDeck = false;
        return;
      }
      wasDeck = true;
      if (!showing) show(true); // vừa chuyển từ kiểu cuộn (đang ẩn vì cuộn xuống) sang kiểu slide
      const { from, to, t } = deckTransition();
      if (from === to || t >= 1) {
        setHidden(to === PRICING_SLIDE);
        if (sw.busy) sw.frame(0, 0, 1, 0, holeNow(), innerWidth, innerHeight); // về trạng thái nghỉ
        return;
      }
      const out = slideState(from);
      if (from !== PRICING_SLIDE && out.on && out.exit < 1) {
        setHidden(false);
        run(from, 1, out.exit);
        return;
      }
      if (to === PRICING_SLIDE || to < 0) return setHidden(true); // tới Bảng giá / rời trang Home
      // phần cũ đã tan xong (hoặc đi từ Bảng giá): hiện ra theo kiểu phần mới
      const start = from === PRICING_SLIDE ? 0.25 : EXIT_END;
      const enter = Math.min(1, Math.max(0, (t - start) / (1 - start)));
      setHidden(enter <= 0);
      run(to, Math.max(0.001, enter), 0);
    };
    gsap.ticker.add(tick);
    this.motion.add({ kill: () => gsap.ticker.remove(tick) });

    // Điện thoại / trang cuộn: chữ cố định đè lên nội dung khi cuộn → cuộn XUỐNG thì mờ đi, cuộn LÊN (hoặc ở đầu trang)
    // thì hiện lại; đã tới phần Bảng giá thì ẩn (không cần nữa)
    let lastY = scrollY;
    let showing = true;
    const show = (v: boolean) => {
      if (v === showing) return;
      showing = v;
      btn.style.pointerEvents = v ? '' : 'none';
      gsap.to(btn, { opacity: v ? 1 : 0, duration: 0.3, ease: 'power2.out', overwrite: true });
    };
    const onScroll = () => {
      if (this.deck()) return;
      const y = scrollY;
      const dy = y - lastY;
      if (Math.abs(dy) < 6 && y > 80) return;
      lastY = y;
      const pricing = document.getElementById('pricing');
      const atPricing = !!pricing && pricing.getBoundingClientRect().top < innerHeight * 0.75;
      show(!atPricing && (y < 80 || dy < 0));
    };
    addEventListener('scroll', onScroll, { passive: true });
    this.motion.add({
      kill: () => {
        removeEventListener('scroll', onScroll);
        gsap.set(btn, { clearProps: 'opacity' });
      },
    });
  }

  /** Điện thoại: ẩn tới khi chữ hero đã hiện xong + 3 giây rồi mới hiện dần (intro: lúc menu hiện đủ; vào lại bìa: ~1.3 giây chữ hiện). */
  private revealLater(): void {
    const btn = this.host.querySelector<HTMLElement>('.book-now');
    if (!btn) return;
    btn.style.opacity = '0';
    btn.style.visibility = 'hidden';
    const reveal = async (delay: number) => {
      const { gsap } = await loadGsap();
      if (this.motion.destroyed) return;
      this.motion.add(gsap.to(btn, { autoAlpha: 1, duration: 0.8, delay, ease: 'power2.out' }));
    };
    if (this.intro >= 1) {
      reveal(4.3);
      return;
    }
    const off = onIntroNav((v) => {
      if (v < 1) return;
      off();
      reveal(3);
    });
    this.motion.add({ kill: off });
  }

  go(): void {
    if (deckGo(PRICING_SLIDE)) return;
    // điện thoại: rời tấm bìa, vào THẲNG phần Bảng giá (không cuộn dần)
    if (this.mobile() && coverOn()) {
      closeCover('pricing');
      return;
    }
    const path = this.router.url.split(/[?#]/)[0];
    const el = document.getElementById('pricing');
    if (path === '/' && el) el.scrollIntoView({ behavior: prefersReducedMotion() ? 'auto' : 'smooth' });
    else this.router.navigate(['/'], { fragment: 'pricing' });
  }

  ngOnDestroy(): void {
    this.offIntro?.();
  }
}
