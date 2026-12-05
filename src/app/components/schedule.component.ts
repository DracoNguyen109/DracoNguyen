import { Component, computed, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { PortfolioService } from '../services/portfolio.service';
import { RichPipe } from '../shared/rich-text';
import { RevealDirective } from '../animations/reveal.directive';
import { EditTargetDirective } from '../shared/edit-target.directive';
import { BookingCalendarComponent } from './booking-calendar.component';

/** Mục "Lịch chụp" ở trang chủ: lịch tháng này + tháng sau (chỉ xem), bên dưới nút Đặt lịch → trang Bảng giá. */
@Component({
  selector: 'app-schedule',
  imports: [EditTargetDirective, RichPipe, RevealDirective, RouterLink, BookingCalendarComponent],
  template: `
    <section id="schedule" class="section" appEdit="booking" appEditLabel="Lịch chụp">
      <div class="container narrow">
        <header class="section-head">
          <h2 class="section-title" appReveal><span [innerHTML]="b().title | rich"></span></h2>
          @if (b().intro) {
            <p class="intro" appReveal [revealDelay]="0.1"><span [innerHTML]="b().intro | rich"></span></p>
          }
        </header>
        <div class="glass box" appReveal="scale">
          <app-booking-calendar [labels]="b()" [busy]="b().busy" mode="view" />
        </div>
        @if (b().bookButton) {
          <div class="cta" appReveal>
            <a routerLink="/bang-gia" class="btn btn-primary"><span [innerHTML]="b().bookButton | rich"></span></a>
          </div>
        }
      </div>
    </section>
  `,
  styles: `
    .narrow { max-width: 760px; }
    .box { padding: 24px; margin-top: 28px; }
    .cta { display: flex; justify-content: center; margin-top: 28px; }
    @media (max-width: 720px) {
      .box { padding: 16px 12px; }
      .cta .btn { width: 100%; justify-content: center; text-align: center; }
    }
  `,
})
export class ScheduleComponent {
  private readonly d = inject(PortfolioService).data;
  readonly b = computed(() => this.d().booking);
}
