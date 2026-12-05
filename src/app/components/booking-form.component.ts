import { Component, ElementRef, HostListener, Injectable, computed, inject, signal, viewChild } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { PortfolioService } from '../services/portfolio.service';
import { PlainPipe, RichPipe, stripRich } from '../shared/rich-text';
import { RevealDirective } from '../animations/reveal.directive';
import { EditTargetDirective } from '../shared/edit-target.directive';
import { loadGsap, useMotion } from '../animations/motion';
import { BookingCalendarComponent } from './booking-calendar.component';
import { Half, conflicts, dayKey, formatDay, formatTime, parseDay, parseTime } from '../shared/booking';

/** Gói khách đang chọn (nút "Chọn gói" ở bảng giá → ô "Loại dịch vụ" của form đặt lịch). */
@Injectable({ providedIn: 'root' })
export class BookingState {
  readonly service = signal('');
}

/** Tên gói hiển thị trong form / tin nhắn: "Loại hình · Tên gói". */
export function serviceName(plan: { name: string }, category = ''): string {
  return [stripRich(category), stripRich(plan.name)].filter((s) => s.trim()).join(' · ');
}

/**
 * Đặt lịch ở trang Bảng giá: lịch (bấm buổi trống để điền ngày) + form (tên, gói, giờ bắt đầu → kết thúc).
 * Bấm "Đặt lịch": trùng buổi bận thì chỉ hiện dòng chữ tím báo trùng; không trùng thì mở hộp thoại xem lại thông tin
 * + nút gửi qua Zalo / Messenger (nội dung tin được sao chép sẵn, Messenger tự điền vào khung chat nếu app hỗ trợ).
 */
@Component({
  selector: 'app-booking-form',
  imports: [EditTargetDirective, FormsModule, RichPipe, PlainPipe, RevealDirective, BookingCalendarComponent],
  template: `
    @let b = d().booking;
    <section id="booking" class="section" appEdit="booking" appEditLabel="Lịch chụp & đặt lịch">
      <div class="container">
        <header class="section-head">
          <h2 class="section-title" appReveal><span [innerHTML]="b.formTitle | rich"></span></h2>
          @if (b.formIntro) {
            <p class="intro" appReveal [revealDelay]="0.1"><span [innerHTML]="b.formIntro | rich"></span></p>
          }
        </header>
        <div class="layout">
          <div class="glass box" appReveal="scale">
            <app-booking-calendar #cal [labels]="b" [busy]="b.busy" mode="pick" [selected]="selectedDay()" (slot)="pickSlot($event.date, $event.half)" />
          </div>

          <form class="glass box form" appReveal="scale" [revealDelay]="0.1" (ngSubmit)="submit()">
            <label>
              <span [innerHTML]="b.nameLabel | rich"></span>
              <input name="name" [ngModel]="name()" (ngModelChange)="name.set($event); tried.set(false)" [placeholder]="b.namePlaceholder | plain" maxlength="80" autocomplete="name" />
            </label>
            <label>
              <span [innerHTML]="b.serviceLabel | rich"></span>
              <select name="service" [ngModel]="state.service()" (ngModelChange)="state.service.set($event); tried.set(false)">
                <option value="">{{ b.servicePlaceholder | plain }}</option>
                @for (s of services(); track s) {
                  <option [value]="s">{{ s }}</option>
                }
              </select>
            </label>
            <fieldset>
              <legend><span [innerHTML]="b.timeLabel | rich"></span></legend>
              <div class="times">
                <div class="when">
                  <span class="sub"><span [innerHTML]="b.startLabel | rich"></span></span>
                  <div class="pair">
                    <input name="startTime" [ngModel]="startTime()" (ngModelChange)="startTime.set($event)" placeholder="hh:mm" inputmode="numeric" maxlength="5" aria-label="hh:mm" />
                    <input name="startDay" [ngModel]="startDay()" (ngModelChange)="setStartDay($event)" placeholder="dd/mm" inputmode="numeric" maxlength="5" aria-label="dd/mm" />
                  </div>
                </div>
                <span class="arrow" aria-hidden="true">→</span>
                <div class="when">
                  <span class="sub"><span [innerHTML]="b.endLabel | rich"></span></span>
                  <div class="pair">
                    <input name="endTime" [ngModel]="endTime()" (ngModelChange)="endTime.set($event)" placeholder="hh:mm" inputmode="numeric" maxlength="5" aria-label="hh:mm" />
                    <input name="endDay" [ngModel]="endDayShown()" (ngModelChange)="setEndDay($event)" placeholder="dd/mm" inputmode="numeric" maxlength="5" aria-label="dd/mm" />
                  </div>
                </div>
              </div>
            </fieldset>

            @if (clash().length) {
              <p class="clash" role="alert"><span [innerHTML]="b.conflictMessage | rich"></span></p>
            } @else if (tried() && incomplete()) {
              <p class="invalid" role="alert"><span [innerHTML]="b.invalidMessage | rich"></span></p>
            }
            <button class="btn btn-primary" type="submit"><span [innerHTML]="b.submitLabel | rich"></span></button>
          </form>
        </div>
      </div>
    </section>

    @if (dialogOpen()) {
      <div class="backdrop" (click)="closeDialog()">
        <div #dialog class="dialog glass" role="dialog" aria-modal="true" [attr.aria-label]="b.dialogTitle | plain" (click)="$event.stopPropagation()">
          <h3><span [innerHTML]="b.dialogTitle | rich"></span></h3>
          <dl>
            <dt><span [innerHTML]="b.nameLabel | rich"></span></dt>
            <dd>{{ name().trim() }}</dd>
            <dt><span [innerHTML]="b.serviceLabel | rich"></span></dt>
            <dd>{{ state.service() }}</dd>
            <dt><span [innerHTML]="b.timeLabel | rich"></span></dt>
            <dd>{{ startText() }} → {{ endText() }}</dd>
          </dl>
          <div class="send">
            @if (b.zaloUrl) {
              <button type="button" class="btn btn-primary" (click)="send('zalo')"><span [innerHTML]="b.zaloLabel | rich"></span></button>
            }
            @if (b.messengerUrl) {
              <button type="button" class="btn btn-light" (click)="send('messenger')"><span [innerHTML]="b.messengerLabel | rich"></span></button>
            }
            <button type="button" class="btn btn-outline" (click)="closeDialog()"><span [innerHTML]="b.backLabel | rich"></span></button>
          </div>
          @if (copied() && b.copiedNotice) {
            <p class="copied"><span [innerHTML]="b.copiedNotice | rich"></span></p>
          }
        </div>
      </div>
    }
  `,
  styles: `
    #booking { scroll-margin-top: 72px; }
    .layout { display: grid; grid-template-columns: minmax(0, 7fr) minmax(0, 5fr); gap: 24px; margin-top: 32px; align-items: start; }
    .box { padding: 24px; }
    .form { display: grid; gap: 18px; }
    label, legend {
      display: grid;
      gap: 8px;
      font-size: 11px;
      font-weight: 500;
      letter-spacing: 0.18em;
      text-transform: uppercase;
      color: var(--label);
    }
    legend { padding: 0; margin-bottom: 8px; }
    fieldset { border: 0; padding: 0; margin: 0; min-width: 0; }
    input, select {
      font: inherit;
      font-size: 1rem;
      letter-spacing: normal;
      text-transform: none;
      width: 100%;
      padding: 12px 14px;
      border-radius: 12px;
      border: 1px solid var(--border);
      background: var(--surface);
      color: var(--text);
      transition: border-color 0.2s, box-shadow 0.2s;
    }
    input:focus, select:focus { outline: none; border-color: var(--border-strong); box-shadow: 0 0 0 3px var(--primary-soft), var(--hover-glow); }
    .times { display: grid; grid-template-columns: minmax(0, 1fr) auto minmax(0, 1fr); gap: 10px; align-items: end; }
    .when { display: grid; gap: 6px; min-width: 0; }
    .sub { font-size: 0.75rem; color: var(--muted); }
    .pair { display: grid; grid-template-columns: 1fr 1fr; gap: 6px; }
    .pair input { padding: 12px 8px; text-align: center; }
    .arrow { color: var(--label); font-weight: 600; padding-bottom: 12px; }
    .clash { margin: 0; padding: 10px 14px; border-radius: 12px; border: 1px solid var(--border-strong); background: var(--primary-soft); color: var(--text); font-weight: 500; }
    .invalid { margin: 0; color: var(--muted); font-size: 0.9rem; }
    .form > button { justify-self: start; }
    .backdrop {
      position: fixed;
      inset: 0;
      z-index: 1000;
      display: grid;
      place-items: center;
      padding: 20px;
      background: var(--overlay);
      backdrop-filter: blur(8px);
      -webkit-backdrop-filter: blur(8px);
    }
    .dialog { width: min(480px, 100%); padding: 32px; background-color: var(--surface); }
    h3 { margin: 0 0 24px; font-family: var(--font-display); font-size: 1.15rem; font-weight: 400; letter-spacing: 0.06em; text-transform: uppercase; }
    dl { display: grid; grid-template-columns: auto 1fr; gap: 10px 18px; margin: 0 0 24px; }
    dt { font-size: 11px; font-weight: 500; letter-spacing: 0.18em; text-transform: uppercase; color: var(--label); padding-top: 3px; }
    dd { margin: 0; overflow-wrap: anywhere; }
    .send { display: flex; flex-wrap: wrap; gap: 10px; }
    .copied { margin: 16px 0 0; font-size: 0.85rem; color: var(--muted); }
    @media (max-width: 900px) {
      .layout { grid-template-columns: 1fr; }
    }
    @media (max-width: 720px) {
      .box { padding: 16px 12px; }
      .form { padding: 20px 16px; }
      .form > button, .send .btn { justify-self: stretch; width: 100%; text-align: center; justify-content: center; }
      dl { grid-template-columns: 1fr; gap: 4px; }
      dd { margin-bottom: 8px; }
    }
  `,
})
export class BookingFormComponent {
  readonly d = inject(PortfolioService).data;
  readonly state = inject(BookingState);
  private readonly motion = useMotion();
  private readonly cal = viewChild<BookingCalendarComponent>('cal');
  private readonly dialogEl = viewChild<ElementRef<HTMLElement>>('dialog');

  readonly name = signal('');
  readonly startTime = signal('');
  readonly startDay = signal('');
  readonly endTime = signal('');
  /** Ngày kết thúc khách tự gõ; để trống = theo ngày bắt đầu. */
  readonly endDay = signal('');
  readonly tried = signal(false);
  readonly dialogOpen = signal(false);
  readonly copied = signal(false);

  readonly services = computed(() => {
    const list = this.d().pricing.categories.flatMap((c) => c.plans.map((p) => serviceName(p, c.name))).filter(Boolean);
    const cur = this.state.service();
    return cur && !list.includes(cur) ? [cur, ...list] : list;
  });
  readonly endDayShown = computed(() => this.endDay() || this.startDay());

  /** Khoảng thời gian đã điền (null nếu chưa đủ / sai / kết thúc không sau bắt đầu). */
  readonly range = computed(() => {
    const sd = parseDay(this.startDay());
    const st = parseTime(this.startTime());
    const et = parseTime(this.endTime());
    if (!sd || st === null || et === null) return null;
    const ed = parseDay(this.endDayShown(), sd);
    if (!ed) return null;
    const start = new Date(sd.getFullYear(), sd.getMonth(), sd.getDate(), 0, st);
    const end = new Date(ed.getFullYear(), ed.getMonth(), ed.getDate(), 0, et);
    return end > start ? { start, end } : null;
  });
  readonly incomplete = computed(() => !this.name().trim() || !this.state.service() || !this.range());
  readonly clash = computed(() => {
    const r = this.range();
    const b = this.d().booking;
    return r ? conflicts(b.busy, r.start, r.end, b.splitTime) : [];
  });
  readonly selectedDay = computed(() => {
    const sd = parseDay(this.startDay());
    return sd ? dayKey(sd) : '';
  });
  readonly startText = computed(() => {
    const r = this.range();
    return r ? `${formatTime(r.start.getHours() * 60 + r.start.getMinutes())} ${formatDay(r.start)}` : '';
  });
  readonly endText = computed(() => {
    const r = this.range();
    return r ? `${formatTime(r.end.getHours() * 60 + r.end.getMinutes())} ${formatDay(r.end)}` : '';
  });

  setStartDay(v: string): void {
    this.startDay.set(v);
    this.tried.set(false);
    const sd = parseDay(v);
    if (sd) this.cal()?.showDate(sd);
  }

  setEndDay(v: string): void {
    // gõ lại đúng ngày bắt đầu (hoặc xoá trống) → lại đi theo ngày bắt đầu
    this.endDay.set(v.trim() === this.startDay().trim() ? '' : v);
    this.tried.set(false);
  }

  /** Bấm 1 buổi trống trên lịch → điền ngày; giờ chưa hợp buổi đó thì điền giờ gợi ý của buổi. */
  pickSlot(date: Date, half: Half): void {
    this.startDay.set(formatDay(date));
    this.endDay.set('');
    const split = parseTime(this.d().booking.splitTime) ?? 12 * 60;
    const st = parseTime(this.startTime());
    const inHalf = st !== null && (half === 'am' ? st < split : st >= split);
    if (!inHalf) {
      const from = half === 'am' ? Math.min(8 * 60, split - 60) : Math.max(split + 120, split);
      this.startTime.set(formatTime(from));
      this.endTime.set(formatTime(Math.min(from + 180, half === 'am' ? split : 23 * 60 + 59)));
    }
    this.tried.set(false);
  }

  submit(): void {
    this.tried.set(true);
    if (this.incomplete()) {
      return;
    }
    if (this.clash().length) return; // chỉ hiện dòng chữ tím báo trùng lịch
    this.copied.set(false);
    this.dialogOpen.set(true);
    this.animateDialog();
  }

  closeDialog(): void {
    this.dialogOpen.set(false);
  }

  @HostListener('document:keydown.escape')
  onEscape(): void {
    if (this.dialogOpen()) this.closeDialog();
  }

  /** Nội dung tin nhắn từ mẫu trong admin. */
  message(): string {
    const b = this.d().booking;
    return stripRich(b.messageTemplate)
      .replaceAll('{name}', this.name().trim())
      .replaceAll('{service}', this.state.service())
      .replaceAll('{start}', this.startText())
      .replaceAll('{end}', this.endText());
  }

  /**
   * Mở Zalo / Messenger với tin nhắn đã soạn. Trình duyệt không được phép tự bấm "Gửi" thay khách, nên:
   * sao chép sẵn nội dung + Messenger nhận thêm ?text= để điền vào khung chat (Zalo không có cách điền sẵn).
   */
  send(kind: 'zalo' | 'messenger'): void {
    const b = this.d().booking;
    const text = this.message();
    navigator.clipboard?.writeText(text).catch(() => {});
    let url = (kind === 'zalo' ? b.zaloUrl : b.messengerUrl).trim();
    if (!/^https:\/\//i.test(url)) return;
    if (kind === 'messenger') url += `${url.includes('?') ? '&' : '?'}text=${encodeURIComponent(text)}`;
    window.open(url, '_blank', 'noopener');
    this.copied.set(true);
  }

  private async animateDialog(): Promise<void> {
    const { gsap } = await loadGsap();
    const el = this.dialogEl()?.nativeElement;
    if (!el || this.motion.destroyed) return;
    this.motion.add(gsap.from(el, { y: 16, scale: 0.97, opacity: 0, duration: 0.3, ease: 'power2.out', clearProps: 'transform,opacity' }));
  }
}
