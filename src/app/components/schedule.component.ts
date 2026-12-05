import { AfterViewInit, Component, ElementRef, computed, inject, viewChild } from '@angular/core';
import { useOrbitMode } from '../shared/orbit';
import { slideState } from '../shared/deck';
import { tickHoleCam } from '../shared/hole-camera';
import { Swallow, holeNow } from '../shared/spaghetti';
import { FooterComponent } from './footer.component';
import { RouterLink } from '@angular/router';
import { PortfolioService } from '../services/portfolio.service';
import { RichPipe } from '../shared/rich-text';
import { loadGsap, loadSplitText, prefersReducedMotion, useMotion } from '../animations/motion';
import { EditTargetDirective } from '../shared/edit-target.directive';
import { BookingCalendarComponent } from './booking-calendar.component';

/**
 * Mục "Lịch chụp" ở trang chủ (đã bay ra khỏi hố đen): lịch tháng này + tháng sau (chỉ xem), nút Đặt lịch → trang Bảng giá.
 * Máy tính (trang dạng slide): phần cuối, lớp cố định trọn màn hình, có luôn chân trang gọn ở đáy; vào phần thì từng từ /
 * khối bay vào từ bên phải, lùi về phần trước thì bị hút vào hố đen (shared/spaghetti.ts).
 * Điện thoại: các khối bay vào từ bên phải khi cuộn tới (GSAP, chỉ transform + opacity).
 */
@Component({
  selector: 'app-schedule',
  imports: [EditTargetDirective, RichPipe, RouterLink, BookingCalendarComponent, FooterComponent],
  host: { '[class.deck]': 'deck()' },
  template: `
    <section id="schedule" class="section" #root appEdit="booking" appEditLabel="Lịch chụp">
      <div class="container narrow" #body>
        <header class="section-head">
          <h2 class="section-title" data-in><span data-suck="chars" [innerHTML]="b().title | rich"></span></h2>
          @if (b().intro) {
            <p class="intro" data-in><span data-suck="chars" [innerHTML]="b().intro | rich"></span></p>
          }
        </header>
        <div class="glass box" data-in data-suck="whole">
          <app-booking-calendar [labels]="b()" [busy]="b().busy" mode="view" />
        </div>
        @if (b().bookButton) {
          <div class="cta" data-in>
            <a routerLink="/bang-gia" class="btn btn-primary" data-suck="whole"><span [innerHTML]="b().bookButton | rich"></span></a>
          </div>
        }
      </div>
      @if (deck()) {
        <!-- trang dạng slide không cuộn được xuống chân trang chung → chân trang gọn nằm luôn trong phần cuối -->
        <app-footer class="compact" data-suck="whole" />
      }
    </section>
  `,
  styles: `
    .narrow { max-width: 760px; }
    /* Trang dạng slide (máy tính): lớp cố định trọn màn hình, nội dung canh giữa, chừa đáy cho nút chuyển phần */
    :host(.deck) .section {
      position: fixed;
      inset: 0;
      z-index: 1;
      visibility: hidden;
      display: flex;
      flex-direction: column;
      justify-content: center;
      padding: 128px 0 84px; /* trên: menu + mũi tên lên */
      overflow: hidden;
    }
    :host(.deck) .narrow { transform-origin: 50% 50%; }
    :host(.deck) .narrow { max-width: 820px; width: 100%; }
    :host(.deck) .section-head { margin-bottom: clamp(14px, 2.4vh, 28px); }
    :host(.deck) .box { padding: clamp(14px, 2vh, 24px) clamp(18px, 2.4vw, 28px); }
    :host(.deck) .cta { margin-top: clamp(14px, 2.4vh, 28px); }
    /* chân trang gọn: cùng hàng với nút chuyển phần ở đáy (bản quyền bên trái, mạng xã hội bên phải, nút ở giữa) */
    :host(.deck) app-footer { position: fixed; left: 50%; bottom: 27px; width: min(100% - 48px, 1040px); translate: -50% 0; }
    :host(.deck) app-footer.compact ::ng-deep .line { display: none; }
    .box { padding: clamp(20px, 3vw, 32px); }
    .cta { display: flex; justify-content: center; margin-top: 32px; }
    @media (max-width: 720px) {
      .box { padding: 16px 12px; }
      .cta .btn { width: 100%; justify-content: center; text-align: center; }
    }
  `,
})
export class ScheduleComponent implements AfterViewInit {
  private readonly d = inject(PortfolioService).data;
  readonly b = computed(() => this.d().booking);
  private readonly root = viewChild.required<ElementRef<HTMLElement>>('root');
  private readonly body = viewChild.required<ElementRef<HTMLElement>>('body');
  private readonly motion = useMotion();
  readonly deck = useOrbitMode();

  async ngAfterViewInit(): Promise<void> {
    if (prefersReducedMotion()) return;
    const [{ gsap }, SplitText] = await Promise.all([loadGsap(), loadSplitText()]);
    if (this.motion.destroyed) return;
    const root = this.root().nativeElement;
    const body = this.body().nativeElement;

    // Trang dạng slide: bay vào / bị hút theo trạng thái của phần cuối (phần thứ 4).
    const sw = new Swallow(root, SplitText);
    sw.dust = { extra: 2, outside: true }; // hố ở xa: xoay từ ngoài cả đĩa sáng, 2–3 vòng rồi mới vào
    const onResize = () => sw.invalidate();
    addEventListener('resize', onResize, { passive: true });
    let was = false;
    const tick = () => {
      if (!this.deck()) {
        if (was) {
          sw.destroy();
          root.style.visibility = '';
          body.style.transform = '';
        }
        was = false;
        return;
      }
      was = true;
      const { enter, exit, on } = slideState(3);
      root.style.visibility = on ? 'visible' : 'hidden';
      if (!on) return;
      // màn thấp: thu nhỏ cả khối cho vừa (không cuộn) — chừa đầu cho menu, đáy cho nút chuyển phần
      const avail = innerHeight - 212;
      const nat = body.offsetHeight;
      const sc = nat > avail ? Math.max(0.6, avail / nat) : 1;
      const want = sc < 1 ? `scale(${sc.toFixed(3)})` : '';
      if (body.style.transform !== want) {
        body.style.transform = want;
        sw.invalidate();
      }
      tickHoleCam();
      sw.frame(0, 0, enter, exit, holeNow(), innerWidth, innerHeight); // root = lớp cố định trọn màn hình
    };
    gsap.ticker.add(tick);
    this.motion.add({
      kill: () => {
        gsap.ticker.remove(tick);
        removeEventListener('resize', onResize);
        sw.destroy();
      },
    });

    // Điện thoại: các khối bay vào từ bên phải khi cuộn tới.
    const mm = gsap.matchMedia();
    mm.add('(max-width: 1099px), (max-height: 659px), (hover: none), (pointer: coarse)', () => {
        root.querySelectorAll('[data-in]').forEach((el, i) =>
          gsap.from(el, {
            x: () => innerWidth * 0.55,
            rotate: 3,
            opacity: 0,
            duration: 1,
            delay: i * 0.08,
            ease: 'power3.out',
            scrollTrigger: { trigger: el, start: 'top 92%', once: true },
          }),
        );
    });
    this.motion.add(mm);
  }
}
