import { AfterViewInit, Component, ElementRef, inject, viewChild } from '@angular/core';
import { useOrbitMode } from '../shared/orbit';
import { slideState } from '../shared/deck';
import { tickHoleCam } from '../shared/hole-camera';
import { slidePanel } from '../shared/space';
import { loadGsap, prefersReducedMotion, useMotion } from '../animations/motion';
import { PricingComponent } from './pricing.component';
import { FooterComponent } from './footer.component';

/**
 * Phần cuối trang Home: Bảng giá. Đặt lịch là 1 PHẦN của Bảng giá (không cuộn xuống được): bấm "Chọn gói" thì
 * các gói khác mờ đi, gói đang chọn dời sang phải, thẻ đặt lịch hiện ra bên trái (components/pricing.component.ts).
 * Máy tính (trang dạng slide): lớp cố định trọn màn hình, nội dung dài nên CUỘN BÊN TRONG lớp này (lăn chuột);
 * cả lớp là 1 tấm phẳng đặt cố định trong không gian 3D chung, xa hố đen nhất (shared/space.ts): vào phần thì máy quay
 * lùi ra xuyên qua nó rồi thấy nó về đúng chỗ, rời phần thì màn hình xuyên qua nó lần nữa.
 * Điện thoại: các mục nằm nối tiếp nhau như trang thường (hiện dần bằng appReveal).
 */
@Component({
  selector: 'app-pricing-slide',
  imports: [PricingComponent, FooterComponent],
  host: { '[class.deck]': 'deck()' },
  template: `
    <div class="slide" #root [attr.data-scroller]="deck() ? '' : null">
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
    /* chừa 2 mép cho mũi tên chuyển phần (deck-nav: lề clamp(8px, 1.6vw, 28px) + rộng 52px) → mũi tên không đè lên thẻ gói */
    :host(.deck) ::ng-deep #pricing > .container,
    :host(.deck) app-footer ::ng-deep .container { padding-inline: calc(clamp(8px, 1.6vw, 28px) + 60px); }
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
    /**
     * Các khối nhận opacity: KHÔNG đặt opacity lên lớp cha (.space) vì khối cha mờ thì kính mờ (backdrop-filter) của các
     * thẻ bên trong không làm mờ được nền hố đen → lúc xong hiệu ứng kính mờ bật lên đột ngột. Thay vào đó đặt opacity
     * lên chính từng thẻ kính + các khối không chứa thẻ kính.
     */
    let faders: HTMLElement[] = [];
    const collect = (el: HTMLElement, out: HTMLElement[]) => {
      if (el.classList.contains('glass') || !el.querySelector('.glass')) {
        out.push(el);
        return;
      }
      for (const c of Array.from(el.children)) collect(c as HTMLElement, out);
    };
    // Bảng giá = tấm phẳng cố định trong không gian 3D chung, XA hố đen nhất (shared/space.ts): máy quay lùi ra thì
    // bay xuyên qua nó rồi thấy nó nhỏ dần về đúng chỗ; tiến lại gần hố thì xuyên qua nó lần nữa
    const panel = slidePanel(root, 3);
    const rest = () => {
      if (!moving) return;
      moving = false;
      faders.forEach((el) => (el.style.opacity = ''));
      faders = [];
      root.style.overflowY = '';
    };
    const tick = () => {
      if (!this.deck()) {
        if (was) {
          rest();
          panel.reset();
          root.style.visibility = '';
        }
        was = wasOn = false;
        return;
      }
      was = true;
      const { enter, exit, on } = slideState(3);
      if (on && !wasOn && enter < 1) root.scrollTop = 0; // mỗi lần vào phần: bắt đầu từ đầu bảng giá
      wasOn = on;
      if (!on) {
        root.style.visibility = 'hidden';
        return;
      }
      tickHoleCam();
      panel.update();
      root.style.visibility = panel.behind ? 'hidden' : 'visible';
      // sát máy quay thì mờ dần (vừa xuyên qua / sắp xuyên qua); cuối lúc rời phần tắt hẳn cho chắc
      // vào phần: hiện dần (vừa từ sau máy quay ra phía trước); rời phần (lùi về phần trước): mờ dần trong lúc bay xuyên qua
      const op = panel.near * (exit > 0 ? 1 - smooth(0.05, 0.55, exit) : smooth(0.05, 0.75, enter));
      if (op >= 0.999 && enter >= 1 && exit <= 0) {
        rest();
        return;
      }
      moving = true; // (opacity đặt trên từng khối, xem collect)
      root.style.overflowY = 'hidden'; // đang bay: không cuộn
      const list: HTMLElement[] = [];
      collect(space, list);
      if (list.length !== faders.length || list.some((el, i) => el !== faders[i])) {
        faders.forEach((el) => (el.style.opacity = ''));
        faders = list;
      }
      const o = op.toFixed(3);
      faders.forEach((el) => (el.style.opacity = o));
    };
    gsap.ticker.add(tick);
    this.motion.add({
      kill: () => {
        gsap.ticker.remove(tick);
        rest();
        panel.reset();
      },
    });
  }
}
