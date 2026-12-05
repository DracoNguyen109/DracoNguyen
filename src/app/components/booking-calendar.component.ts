import { Component, ElementRef, computed, input, output, signal, viewChild } from '@angular/core';
import { PortfolioData } from '../data/portfolio.data';
import { RichPipe, PlainPipe } from '../shared/rich-text';
import { CalendarCell, Half, addMonths, monthCells, slotKey, startOfMonth } from '../shared/booking';
import { loadGsap, useMotion } from '../animations/motion';

/**
 * Lịch chụp 1 tháng, mỗi ngày 2 buổi Sáng / Chiều, buổi bận màu tím. Bấm mũi tên để đổi tháng.
 *  - mode 'view': chỉ xem (trang chủ);
 *  - mode 'pick': bấm buổi còn trống để chọn (form đặt lịch ở trang Bảng giá);
 *  - mode 'admin': bấm buổi bất kỳ để bật/tắt "bận" (/admin), xem được nhiều tháng hơn.
 * Khoảng tháng xem được: minOffset → maxOffset tính từ tháng hiện tại (trang chính: 0 → 1).
 */
@Component({
  selector: 'app-booking-calendar',
  imports: [RichPipe, PlainPipe],
  template: `
    @let b = labels();
    <div class="cal" [class.admin]="mode() === 'admin'">
      <div class="head">
        <button type="button" class="nav" (click)="go(-1)" [disabled]="offset() <= minOffset()" [attr.aria-label]="b.prevLabel | plain">‹</button>
        <span class="month">{{ monthTitle() }}</span>
        <button type="button" class="nav" (click)="go(1)" [disabled]="offset() >= maxOffset()" [attr.aria-label]="b.nextLabel | plain">›</button>
      </div>
      <div class="grid" #grid>
        @for (w of b.weekdays; track $index) {
          <span class="wd">{{ w | plain }}</span>
        }
        @for (c of cells(); track c.key) {
          @if (c.inMonth) {
            <div class="day" [class.past]="c.past" [class.today]="c.today" [class.selected]="c.key === selected()">
              <span class="num">{{ c.day }}</span>
              <span class="halves">
                @for (h of halves; track h) {
                  @let busy = busySet().has(c.key + ':' + h);
                  <button
                    type="button"
                    class="half"
                    [class.busy]="busy"
                    [disabled]="!clickable(c, busy)"
                    [attr.aria-pressed]="mode() === 'admin' ? busy : null"
                    [attr.aria-label]="c.day + ' ' + monthTitle() + ' · ' + (h === 'am' ? b.morningLabel : b.afternoonLabel) + ' · ' + (busy ? b.busyLabel : b.freeLabel) | plain"
                    [title]="(h === 'am' ? b.morningLabel : b.afternoonLabel) + ' · ' + (busy ? b.busyLabel : b.freeLabel) | plain"
                    (click)="pick(c, h)"
                  >
                    <span class="half-label">{{ (h === 'am' ? b.morningLabel : b.afternoonLabel) | plain }}</span>
                  </button>
                }
              </span>
            </div>
          } @else {
            <div class="day out"><span class="num">{{ c.day }}</span></div>
          }
        }
      </div>
      <div class="legend">
        <span><i class="sw busy"></i><span [innerHTML]="b.busyLabel | rich"></span></span>
        <span><i class="sw"></i><span [innerHTML]="b.freeLabel | rich"></span></span>
        <span class="muted"><span [innerHTML]="b.morningLabel | rich"></span> / <span [innerHTML]="b.afternoonLabel | rich"></span></span>
      </div>
    </div>
  `,
  styles: `
    :host { display: block; container-type: inline-size; }
    .head { display: flex; align-items: center; justify-content: space-between; gap: 12px; margin-bottom: 14px; }
    .month { font-family: var(--font-display); font-weight: 400; font-size: 1rem; letter-spacing: 0.08em; text-transform: uppercase; }
    .nav {
      width: 38px;
      height: 38px;
      border-radius: 999px;
      border: 1px solid var(--border);
      background: var(--bg-alt);
      color: var(--text);
      font-size: 1.35rem;
      line-height: 1;
      cursor: pointer;
      transition: border-color var(--ease-ui), background-color var(--ease-ui);
    }
    .nav:hover:not(:disabled) { border-color: var(--border-ghost); background: rgba(255, 255, 255, 0.08); }
    .nav:disabled { opacity: 0.3; cursor: default; }
    .grid { display: grid; grid-template-columns: repeat(7, minmax(0, 1fr)); gap: 6px; }
    .wd { text-align: center; font-size: 11px; font-weight: 500; letter-spacing: 0.14em; text-transform: uppercase; color: var(--label); padding-bottom: 6px; }
    .day {
      display: flex;
      flex-direction: column;
      gap: 4px;
      min-height: 64px;
      padding: 6px 5px 5px;
      border-radius: 12px;
      border: 1px solid var(--border);
      background: transparent;
      transition: background-color var(--ease-ui), border-color var(--ease-ui);
    }
    .day.out { border-color: transparent; background: none; }
    .num { font-size: 0.85rem; font-weight: 600; line-height: 1; padding-left: 2px; }
    .day.out .num, .day.past .num { color: var(--faint); }
    .day.past { background: none; }
    .day.today { border-color: var(--border-ghost); }
    /* ngày đang chọn: trắng, chữ đen */
    .day.selected { border-color: transparent; background: var(--text); }
    .day.selected .num { color: #000; }
    .day.selected .half:not(.busy) { color: #000; border-color: rgba(0, 0, 0, 0.2); }
    .halves { display: grid; gap: 3px; flex: 1; }
    .half {
      min-height: 18px;
      padding: 0 6px;
      border-radius: 999px;
      border: 1px solid var(--border);
      background: transparent;
      color: var(--muted);
      font: inherit;
      font-size: 0.66rem;
      line-height: 1;
      text-align: left;
      cursor: pointer;
      transition: border-color var(--ease-ui), color var(--ease-ui);
    }
    .half:disabled { cursor: default; }
    .half:hover:not(:disabled) { border-color: var(--border-ghost); color: var(--text); }
    /* buổi đã có lịch: tím nhạt, khoá */
    .half.busy { background: var(--busy); border-color: rgba(79, 70, 229, 0.5); color: var(--text); }
    .half.busy:disabled { cursor: not-allowed; }
    .day.past .half { opacity: 0.35; box-shadow: none; }
    .half-label { display: none; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    @container (min-width: 520px) {
      .half-label { display: block; }
      .day { min-height: 78px; }
      .half { min-height: 22px; }
    }
    .legend { display: flex; flex-wrap: wrap; gap: 8px 20px; margin-top: 16px; font-size: 0.8rem; color: var(--muted); }
    .legend > span { display: inline-flex; align-items: center; gap: 7px; }
    .sw { width: 16px; height: 10px; border-radius: 999px; border: 1px solid var(--border-ghost); }
    .sw.busy { background: var(--busy); border-color: rgba(79, 70, 229, 0.5); }
    .muted { color: var(--muted); }
  `,
})
export class BookingCalendarComponent {
  readonly labels = input.required<PortfolioData['booking']>();
  readonly busy = input<string[]>([]);
  readonly mode = input<'view' | 'pick' | 'admin'>('view');
  readonly minOffset = input(0);
  readonly maxOffset = input(1);
  /** Ngày đang chọn (YYYY-MM-DD) để viền sáng. */
  readonly selected = input<string>('');
  readonly slot = output<{ date: Date; half: Half; key: string }>();

  readonly halves: Half[] = ['am', 'pm'];
  readonly offset = signal(0);
  private readonly grid = viewChild<ElementRef<HTMLElement>>('grid');
  private readonly motion = useMotion();

  readonly month = computed(() => addMonths(startOfMonth(new Date()), this.offset()));
  readonly cells = computed(() => monthCells(this.month()));
  readonly busySet = computed(() => new Set(this.busy()));
  readonly monthTitle = computed(() => {
    const m = this.month();
    return (this.labels().monthFormat || '{m}/{y}').replace('{m}', String(m.getMonth() + 1)).replace('{y}', String(m.getFullYear()));
  });

  clickable(c: CalendarCell, busy: boolean): boolean {
    if (this.mode() === 'admin') return true;
    return this.mode() === 'pick' && !c.past && !busy;
  }

  pick(c: CalendarCell, half: Half): void {
    this.slot.emit({ date: c.date, half, key: slotKey(c.date, half) });
  }

  /** Mở tháng chứa ngày này (nếu nằm trong khoảng xem được). */
  showDate(d: Date): void {
    const now = startOfMonth(new Date());
    const diff = (d.getFullYear() - now.getFullYear()) * 12 + d.getMonth() - now.getMonth();
    if (diff >= this.minOffset() && diff <= this.maxOffset() && diff !== this.offset()) {
      this.slide(diff > this.offset() ? 1 : -1);
      this.offset.set(diff);
    }
  }

  go(step: number): void {
    const next = Math.min(this.maxOffset(), Math.max(this.minOffset(), this.offset() + step));
    if (next === this.offset()) return;
    this.offset.set(next);
    this.slide(step);
  }

  /** Lưới tháng mới trượt nhẹ vào theo hướng bấm (GSAP, chỉ transform/opacity). */
  private async slide(dir: number): Promise<void> {
    const el = this.grid()?.nativeElement;
    if (!el) return;
    const { gsap } = await loadGsap();
    if (this.motion.destroyed) return;
    this.motion.add(gsap.fromTo(el, { x: 18 * dir, opacity: 0.2 }, { x: 0, opacity: 1, duration: 0.35, ease: 'power2.out', clearProps: 'transform,opacity' }));
  }
}
