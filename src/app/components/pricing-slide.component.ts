import { AfterViewInit, Component, ElementRef, inject, viewChild } from '@angular/core';
import { useOrbitMode } from '../shared/orbit';
import { slideState } from '../shared/deck';
import { tickHoleCam } from '../shared/hole-camera';
import { loadGsap, prefersReducedMotion, useMotion } from '../animations/motion';
import { PricingComponent } from './pricing.component';
import { FooterComponent } from './footer.component';

/**
 * Phần cuối trang Home: Bảng giá. Đặt lịch là 1 PHẦN của Bảng giá (không cuộn xuống được): bấm "Chọn gói" thì
 * các gói khác mờ đi, gói đang chọn dời sang phải, thẻ đặt lịch hiện ra bên trái (components/pricing.component.ts).
 * Máy tính (trang dạng slide): lớp cố định trọn màn hình, nội dung dài nên CUỘN BÊN TRONG lớp này (lăn chuột);
 * vào phần thì hiện ra như đang nằm sẵn trong không gian (máy quay lùi xa), rời phần thì màn hình xuyên qua nó.
 * Điện thoại: các mục nằm nối tiếp nhau như trang thường (hiện dần bằng appReveal).
 */
@Component({
  selector: 'app-pricing-slide',
  imports: [PricingComponent, FooterComponent],
  host: { '[class.deck]': 'deck()' },
  template: `
    <div class="slide" #root [attr.data-scroller]="deck() ? '' : null">
      <!-- lớp "không gian": phóng to / thu nhỏ theo máy quay khi chuyển phần -->
      <div class="space" #space>
        <app-pricing />
        @if (deck()) {
          <!-- trang dạng slide không có chân trang chung → chân trang gọn nằm cuối phần này -->
          <app-footer class="compact" />
        }
      </div>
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

  private readonly space = viewChild.required<ElementRef<HTMLElement>>('space');

  /**
   * Bảng giá KHÔNG dùng dây sáng: nó như đang nằm sẵn trong không gian. Vào phần (máy quay lùi ra xa) → thấy nó
   * thu nhỏ từ rất to (đang ở sát / sau máy quay) về đúng cỡ và hiện dần; rời phần (máy quay tiến lại gần hố) →
   * màn hình xuyên qua nó: phóng to vượt qua người xem rồi mờ mất. Chỉ transform + opacity.
   */
  async ngAfterViewInit(): Promise<void> {
    if (prefersReducedMotion()) return;
    const { gsap } = await loadGsap();
    if (this.motion.destroyed) return;
    const root = this.root().nativeElement;
    const space = this.space().nativeElement;
    const smooth = (a: number, b: number, v: number) => {
      const t = Math.min(1, Math.max(0, (v - a) / (b - a)));
      return t * t * (3 - 2 * t);
    };
    let was = false;
    let wasOn = false;
    let moving = false;
    const rest = () => {
      if (!moving) return;
      moving = false;
      space.style.transform = '';
      space.style.transformOrigin = '';
      space.style.opacity = '';
      root.style.overflowY = '';
    };
    const tick = () => {
      if (!this.deck()) {
        if (was) {
          rest();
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
      tickHoleCam();
      if (enter >= 1 && exit <= 0) {
        rest();
        return;
      }
      // khoảng cách tới máy quay: 0 = đúng chỗ, 1 = sát / vượt qua máy quay (cùng nhịp máy quay đổi góc)
      // nhanh hơn máy quay: vào phần xong trong 40% đầu, rời phần xuyên qua trong 40% đầu (máy quay vẫn giữ tốc độ)
      const z = exit > 0 ? smooth(0, 0.4, exit) : 1 - smooth(0, 0.4, enter);
      const sc = 1 + 5 * z * z;
      const op = exit > 0 ? 1 - smooth(0.08, 0.36, exit) : smooth(0.12, 0.6, 1 - z);
      moving = true;
      root.style.overflowY = 'hidden'; // phóng to không làm giãn vùng cuộn
      const oy = root.scrollTop + innerHeight / 2 - space.offsetTop;
      space.style.transformOrigin = `50% ${oy.toFixed(0)}px`;
      space.style.transform = `scale(${sc.toFixed(4)})`;
      space.style.opacity = op.toFixed(3);
    };
    gsap.ticker.add(tick);
    this.motion.add({
      kill: () => {
        gsap.ticker.remove(tick);
        rest();
      },
    });
  }
}
