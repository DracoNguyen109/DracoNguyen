import { AfterViewInit, Component, ElementRef, inject, viewChild } from '@angular/core';
import { useOrbitMode } from '../shared/orbit';
import { slideState } from '../shared/deck';
import { tickHoleCam } from '../shared/hole-camera';
import { Swallow, holeNow } from '../shared/spaghetti';
import { loadGsap, loadSplitText, prefersReducedMotion, useMotion } from '../animations/motion';
import { PricingComponent } from './pricing.component';
import { FooterComponent } from './footer.component';

/**
 * Phần cuối trang Home: Bảng giá. Đặt lịch là 1 PHẦN của Bảng giá (không cuộn xuống được): bấm "Chọn gói" thì
 * các gói khác bị hút, gói đang chọn dời sang phải, thẻ đặt lịch bay vào từ trái (components/pricing.component.ts).
 * Máy tính (trang dạng slide): lớp cố định trọn màn hình, nội dung dài nên CUỘN BÊN TRONG lớp này (lăn chuột);
 * vào phần thì các khối bay vào từ bên trái, rời phần thì bị hút vào hố đen (shared/spaghetti.ts).
 * Điện thoại: các mục nằm nối tiếp nhau như trang thường (hiện dần bằng appReveal).
 */
@Component({
  selector: 'app-pricing-slide',
  imports: [PricingComponent, FooterComponent],
  host: { '[class.deck]': 'deck()' },
  template: `
    <div class="slide" #root [attr.data-scroller]="deck() ? '' : null">
      <app-pricing />
      @if (deck()) {
        <!-- trang dạng slide không có chân trang chung → chân trang gọn nằm cuối phần này -->
        <app-footer class="compact" />
      }
    </div>
  `,
  styles: `
    app-pricing { display: block; }
    /* Trang dạng slide (máy tính): lớp cố định trọn màn hình, cuộn bên trong; chừa đầu cho menu */
    :host(.deck) .slide {
      position: fixed;
      inset: 0;
      z-index: 1;
      visibility: hidden;
      overflow-x: hidden;
      overflow-y: auto;
      overscroll-behavior: contain;
      padding: 72px 0 24px;
      scrollbar-width: thin;
    }
    :host(.deck) ::ng-deep #pricing { padding-top: clamp(48px, 7vh, 80px); }
    :host(.deck) app-footer { display: block; margin-top: 24px; }
    :host(.deck) app-footer.compact ::ng-deep .line { display: none; }
  `,
})
export class PricingSlideComponent implements AfterViewInit {
  private readonly root = viewChild.required<ElementRef<HTMLElement>>('root');
  private readonly motion = useMotion();
  readonly deck = useOrbitMode();

  async ngAfterViewInit(): Promise<void> {
    if (prefersReducedMotion()) return;
    const [{ gsap }, SplitText] = await Promise.all([loadGsap(), loadSplitText()]);
    if (this.motion.destroyed) return;
    const root = this.root().nativeElement;

    // Các mảnh bị hút / bay vào: tiêu đề + lời dẫn từng từ, mỗi khối (hàng nút, thẻ gói, khung form) 1 mảnh.
    const mark = () => {
      root.querySelectorAll<HTMLElement>('.section-title > span, .section-head .intro > span').forEach((el) => el.setAttribute('data-suck', 'chars'));
      // gói chụp + thẻ đặt lịch (.plans) KHÔNG bị hút: chỉ mờ đi / hiện ra (đặt opacity ở tick bên dưới)
      root.querySelectorAll<HTMLElement>('.pills, .cat, .glass, .note').forEach((el) => {
        if (el.closest('.plans')) {
          el.removeAttribute('data-suck');
          return;
        }
        if (!el.parentElement?.closest('[data-suck="whole"]')) el.setAttribute('data-suck', 'whole');
      });
    };
    const sw = new Swallow(root, SplitText);
    sw.dust = { extra: 2, outside: true };
    const onResize = () => sw.invalidate();
    addEventListener('resize', onResize, { passive: true });
    let was = false;
    let wasOn = false;
    const tick = () => {
      if (!this.deck()) {
        if (was) {
          sw.destroy();
          root.style.visibility = '';
        }
        was = wasOn = false;
        return;
      }
      was = true;
      const { enter, exit, on } = slideState(3);
      root.style.visibility = on ? 'visible' : 'hidden';
      if (on && !wasOn && enter < 1) root.scrollTop = 0; // mỗi lần vào phần: bắt đầu từ đầu bảng giá
      wasOn = on;
      if (!on) return;
      if (enter < 1 || exit > 0) mark(); // gói / loại gói có thể đã đổi → đánh dấu lại mảnh (Swallow tự tách lại)
      tickHoleCam();
      // vị trí mảnh đo theo khung nhìn (đã tính phần đã cuộn bên trong lớp) → root ở (0, 0)
      sw.frame(0, 0, enter, exit, holeNow(), innerWidth, innerHeight);
      const plans = root.querySelector<HTMLElement>('.plans');
      if (plans) {
        if (enter < 1 || exit > 0) {
          const k = exit > 0 ? 1 - Math.min(1, exit / 0.5) : Math.min(1, Math.max(0, (enter - 0.2) / 0.6));
          plans.style.opacity = (k * k * (3 - 2 * k)).toFixed(3);
        } else if (plans.style.opacity) plans.style.opacity = '';
      }
    };
    gsap.ticker.add(tick);
    this.motion.add({
      kill: () => {
        gsap.ticker.remove(tick);
        removeEventListener('resize', onResize);
        sw.destroy();
      },
    });
  }
}
