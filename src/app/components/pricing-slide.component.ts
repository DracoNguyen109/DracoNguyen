import { AfterViewInit, Component, ElementRef, inject, viewChild } from '@angular/core';
import { useOrbitMode } from '../shared/orbit';
import { slideState } from '../shared/deck';
import { tickHoleCam } from '../shared/hole-camera';
import { Swallow, holeNow } from '../shared/spaghetti';
import { loadGsap, loadSplitText, prefersReducedMotion, useMotion } from '../animations/motion';
import { PricingComponent } from './pricing.component';
import { BookingFormComponent } from './booking-form.component';
import { ContactComponent } from './contact.component';
import { FooterComponent } from './footer.component';

/**
 * Phần cuối trang Home: Bảng giá (các gói) → "Chọn gói" → form đặt lịch → Liên hệ (thay cho mục Lịch chụp cũ
 * và trang /bang-gia riêng).
 * Máy tính (trang dạng slide): lớp cố định trọn màn hình, nội dung dài nên CUỘN BÊN TRONG lớp này (lăn chuột);
 * vào phần thì các khối bay vào từ bên phải, rời phần thì bị hút vào hố đen (shared/spaghetti.ts).
 * Điện thoại: các mục nằm nối tiếp nhau như trang thường (hiện dần bằng appReveal).
 */
@Component({
  selector: 'app-pricing-slide',
  imports: [PricingComponent, BookingFormComponent, ContactComponent, FooterComponent],
  host: { '[class.deck]': 'deck()' },
  template: `
    <div class="slide" #root [attr.data-scroller]="deck() ? '' : null">
      <app-pricing />
      <app-booking-form />
      <app-contact />
      @if (deck()) {
        <!-- trang dạng slide không có chân trang chung → chân trang gọn nằm cuối phần này -->
        <app-footer class="compact" />
      }
    </div>
  `,
  styles: `
    app-pricing, app-booking-form, app-contact { display: block; }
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
      root.querySelectorAll<HTMLElement>('.pills, .cat, .plan, .glass, .note').forEach((el) => {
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
