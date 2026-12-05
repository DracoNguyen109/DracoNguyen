import { AfterViewInit, Component, ElementRef, computed, inject, viewChild } from '@angular/core';
import { RouterLink } from '@angular/router';
import { PortfolioService } from '../services/portfolio.service';
import { RichPipe } from '../shared/rich-text';
import { loadGsap, prefersReducedMotion, useMotion } from '../animations/motion';
import { EditTargetDirective } from '../shared/edit-target.directive';
import { BookingCalendarComponent } from './booking-calendar.component';

/**
 * Mục "Lịch chụp" ở trang chủ (đã bay ra khỏi hố đen): lịch tháng này + tháng sau (chỉ xem), nút Đặt lịch → trang Bảng giá.
 * Các khối bay vào từ bên phải khi cuộn tới (GSAP, chỉ transform + opacity).
 */
@Component({
  selector: 'app-schedule',
  imports: [EditTargetDirective, RichPipe, RouterLink, BookingCalendarComponent],
  template: `
    <section id="schedule" class="section" #root appEdit="booking" appEditLabel="Lịch chụp">
      <div class="container narrow">
        <header class="section-head">
          <h2 class="section-title" data-in><span [innerHTML]="b().title | rich"></span></h2>
          @if (b().intro) {
            <p class="intro" data-in><span [innerHTML]="b().intro | rich"></span></p>
          }
        </header>
        <div class="glass box" data-in>
          <app-booking-calendar [labels]="b()" [busy]="b().busy" mode="view" />
        </div>
        @if (b().bookButton) {
          <div class="cta" data-in>
            <a routerLink="/bang-gia" class="btn btn-primary"><span [innerHTML]="b().bookButton | rich"></span></a>
          </div>
        }
      </div>
    </section>
  `,
  styles: `
    .narrow { max-width: 760px; }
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
  private readonly motion = useMotion();

  async ngAfterViewInit(): Promise<void> {
    if (prefersReducedMotion()) return;
    const { gsap } = await loadGsap();
    if (this.motion.destroyed) return;
    const root = this.root().nativeElement;
    this.motion.add(
      gsap.context(() => {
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
      }, root),
    );
  }
}
