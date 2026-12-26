import { Component, Injectable, computed, inject, input, signal } from '@angular/core';
import { PortfolioService } from '../services/portfolio.service';
import { RichPipe, stripRich } from '../shared/rich-text';
import { formatMoney } from '../shared/money';
import { PricingPlan } from '../data/portfolio.data';
import { NgTemplateOutlet } from '@angular/common';
import { useMobileUi } from '../shared/orbit';
import { FitTextDirective } from '../shared/fit-text.directive';
import { EditTargetDirective } from '../shared/edit-target.directive';

/** Gói khách đang chọn (nút "Chọn gói" ở bảng giá → gói của thẻ đặt lịch). */
@Injectable({ providedIn: 'root' })
export class BookingState {
  readonly service = signal('');
}

/** Tên gói hiển thị trong thẻ / tin nhắn: "Loại hình · Tên gói". */
export function serviceName(plan: { name: string }, category = ''): string {
  return [stripRich(category), stripRich(plan.name)].filter((s) => s.trim()).join(' · ');
}

/** Số tiền trong 1 chuỗi ghi tự do ("1.500.000đ" → 1500000); không có chữ số → null. */
export function moneyOf(text: string): number | null {
  const digits = stripRich(text).replace(/\D/g, '');
  return digits ? Number(digits) : null;
}

/** Giá thêm giờ để hiện: là số thì ghi lại có dấu chấm ("200000" → "200.000"), không thì giữ nguyên. */
export function extraPrice(text: string): string {
  const n = moneyOf(text);
  return n === null ? stripRich(text) : formatMoney(n);
}

/** 0 → "0 phút", 30 → "30 phút", 60 → "1 giờ", 90 → "1 giờ 30 phút". */
export function durationText(min: number): string {
  const h = Math.floor(min / 60);
  const m = min % 60;
  if (!h) return `${m} phút`;
  return m ? `${h} giờ ${m} phút` : `${h} giờ`;
}

/** Thêm giờ: mỗi bước 30 phút, tối đa 2 giờ. */
const STEP = 30;
const MAX_EXTRA = 120;

/**
 * Thẻ đặt lịch — 1 phần của Bảng giá (components/pricing.component.ts): hiện cạnh gói đang chọn sau khi bấm "Chọn gói".
 * Nội dung: Tên gói · Thêm giờ (mỗi tuỳ chọn thêm giờ của gói 1 dòng, chỉ chỉnh bằng mũi tên lên / xuống, 0 → 2 giờ,
 * bước 30 phút) · Tổng tiền tạm tính (giá gói + giờ thêm) · nút Messenger / Zalo: mở trang đó, nội dung tin được
 * sao chép sẵn (Messenger còn nhận ?text= để tự điền vào khung chat) + thông báo đã lưu vào bộ nhớ tạm.
 */
@Component({
  selector: 'app-booking-form',
  imports: [RichPipe, NgTemplateOutlet, FitTextDirective, EditTargetDirective],
  template: `
    @let b = d().booking;
    <div id="booking" class="glass dense box form" appEdit="booking">
      @if (mobile()) {
        <!-- điện thoại: chỉ tên gói (không nhãn "Tên gói"), canh giữa, co chữ cho vừa 1 dòng -->
        <div class="m-name" appFit><h3 data-fit><span [innerHTML]="plan().name | rich"></span></h3></div>
      } @else {
        <div class="line">
          <span class="lbl"><span [innerHTML]="b.planLabel | rich"></span></span>
          <span class="val">{{ state.service() }}</span>
        </div>
      }
      <!-- gạch ngang dưới tên gói -->
      <div class="rule" aria-hidden="true"></div>
      @if (mobile()) {
        @if (single()) {
          <!-- 1 tuỳ chọn, không ghi chú: "Thêm giờ" (trái) · ◀ số giờ ▶ (phải) cùng hàng, tiền bên dưới -->
          <div class="m-x">
            <div class="m-row">
              <span class="lbl"><span [innerHTML]="b.extraLabel | rich"></span></span>
              <ng-container *ngTemplateOutlet="ctrl; context: { k: 0 }" />
            </div>
            <span class="m-cost">{{ costOf(0) }}</span>
          </div>
        } @else if (plan().extraTimes.length) {
          <!-- "Thêm giờ" canh trái; mỗi tuỳ chọn: ghi chú (trái) · ◀ số giờ ▶ (phải), tiền bên dưới -->
          <div class="m-xs">
            <span class="lbl"><span [innerHTML]="b.extraLabel | rich"></span></span>
            @for (x of plan().extraTimes; track $index; let k = $index) {
              <div class="m-x">
                <div class="m-row">
                  <span class="note"><span [innerHTML]="x.note | rich"></span></span>
                  <ng-container *ngTemplateOutlet="ctrl; context: { k: k }" />
                </div>
                <span class="m-cost">{{ costOf(k) }}</span>
              </div>
            }
          </div>
        }
        <ng-template #ctrl let-k="k">
          <span class="m-ctrl">
            <button type="button" (click)="step(k, -1)" [disabled]="mins(k) <= 0" aria-label="Bớt 30 phút">◀</button>
            <span class="dur" aria-live="polite">{{ duration(mins(k)) }}</span>
            <button type="button" (click)="step(k, 1)" [disabled]="mins(k) >= max" aria-label="Thêm 30 phút">▶</button>
          </span>
        </ng-template>
      } @else if (plan().extraTimes.length) {
        <!-- Thêm giờ: tiêu đề + mỗi tuỳ chọn 1 hàng: ghi chú · thời gian · mũi tên · tiền của phần thêm đó -->
        <div class="extras">
          <span class="lbl"><span [innerHTML]="b.extraLabel | rich"></span></span>
          @for (x of plan().extraTimes; track $index; let k = $index) {
            <div class="extra">
              <span class="note"><span [innerHTML]="x.note | rich"></span></span>
              <span class="dur" aria-live="polite">{{ duration(mins(k)) }}</span>
              <span class="arrows">
                <button type="button" (click)="step(k, 1)" [disabled]="mins(k) >= max" aria-label="Thêm 30 phút">▲</button>
                <button type="button" (click)="step(k, -1)" [disabled]="mins(k) <= 0" aria-label="Bớt 30 phút">▼</button>
              </span>
              <span class="cost">{{ costOf(k) }}</span>
            </div>
          }
        </div>
      }
      <div class="rule" aria-hidden="true"></div>
      <div class="line total">
        <span class="lbl"><span [innerHTML]="b.totalLabel | rich"></span></span>
        <span class="val sum">{{ total() }}</span>
      </div>
      <!-- cụm gửi nằm DƯỚI CÙNG thẻ: "Đặt qua" (trái) + lời nhắc sao chép (phải, nhỏ, luôn hiện) → 2 nút -->
      <div class="send-wrap">
        <div class="send-head">
          <span class="lbl"><span [innerHTML]="b.sendViaLabel | rich"></span></span>
          @if (b.copiedNotice) {
            <span class="notice"><span [innerHTML]="b.copiedNotice | rich"></span></span>
          }
        </div>
        <div class="send">
          @if (b.messengerUrl) {
            <button type="button" class="btn keep-pill" (click)="send('messenger')"><span [innerHTML]="b.messengerLabel | rich"></span></button>
          }
          @if (b.zaloUrl) {
            <button type="button" class="btn keep-pill" (click)="send('zalo')"><span [innerHTML]="b.zaloLabel | rich"></span></button>
          }
        </div>
      </div>
    </div>
  `,
  styles: `
    #booking { scroll-margin-top: 72px; }
    .box { padding: 28px; }
    /* flex dọc: cụm gửi dồn xuống đáy; cao bằng khung (máy tính: kéo dài bằng thẻ gói bên cạnh) */
    :host { display: block; }
    .form { display: flex; flex-direction: column; gap: 18px; height: 100%; box-sizing: border-box; }
    .line { display: flex; align-items: center; justify-content: space-between; gap: 16px; min-height: 40px; }
    .lbl { font-size: 0.75rem; font-weight: 500; letter-spacing: 0.18em; text-transform: uppercase; color: var(--label); }
    .val { text-align: right; overflow-wrap: anywhere; }
    .extras { display: grid; gap: 10px; }
    .extra { display: grid; grid-template-columns: minmax(0, 1fr) auto auto minmax(6.5em, auto); align-items: center; gap: 14px; min-height: 40px; }
    .note { min-width: 0; overflow-wrap: anywhere; color: var(--muted); }
    .dur { min-width: 7.5em; text-align: right; font-variant-numeric: tabular-nums; }
    .cost { text-align: right; font-variant-numeric: tabular-nums; white-space: nowrap; }
    .arrows { display: grid; gap: 2px; }
    .arrows button {
      width: 30px;
      height: 18px;
      padding: 0;
      border-radius: 6px;
      border: 1px solid var(--border);
      background: transparent;
      color: var(--text);
      font-size: 0.6rem;
      line-height: 1;
      cursor: pointer;
      transition: border-color var(--ease-ui), color var(--ease-ui);
    }
    .arrows button:hover:not(:disabled) { border-color: var(--border-strong); }
    .arrows button:disabled { color: var(--faint); cursor: default; }
    .rule { height: 1px; background: var(--border); }
    /* tổng tạm tính: số tiền không bao giờ xuống dòng giữa chừng, co cỡ theo bề ngang; nhãn bên trái nhường chỗ (xuống dòng nếu cần) */
    .total .lbl { flex: 1 1 auto; min-width: 0; }
    .sum { flex: none; overflow-wrap: normal; white-space: nowrap; font-variant-numeric: tabular-nums; font-family: var(--font-display); font-size: clamp(1rem, 0.75rem + 1.4vw, 1.4rem); font-weight: 300; letter-spacing: 0.02em; }
    .send-wrap { margin-top: auto; display: grid; gap: 10px; }
    /* đường ngang giữa "Đặt qua" và 2 nút Messenger / Zalo */
    .send { border-top: 1px solid var(--border); padding-top: 14px; margin-top: 4px; }
    .send-head { display: flex; align-items: baseline; justify-content: space-between; gap: 6px 14px; }
    .send-head .lbl { flex: none; }
    .notice { font-size: 0.75rem; line-height: 1.4; color: var(--muted); text-align: right; }
    .send { display: flex; flex-wrap: wrap; gap: 10px; }
    .send .btn { flex: 1 1 140px; justify-content: center; }
    @media (max-width: 720px) {
      .box { padding: 20px 16px; }
    }
    /* ----- điện thoại ----- */
    .m-name h3 {
      margin: 0;
      text-align: center;
      white-space: nowrap;
      overflow: hidden;
      font-family: var(--font-display);
      font-size: calc(1.35rem * var(--fit, 1));
      font-weight: 400;
      letter-spacing: 0.05em;
      text-transform: uppercase;
    }
    .m-xs { display: grid; gap: 14px; }
    .m-x { display: grid; gap: 4px; }
    .m-row { display: flex; align-items: center; justify-content: space-between; gap: 12px; min-height: 36px; }
    .m-row .note { flex: 1; text-align: left; }
    .m-cost { text-align: right; font-variant-numeric: tabular-nums; white-space: nowrap; color: var(--muted); }
    .m-ctrl { display: inline-flex; align-items: center; gap: 8px; flex: none; }
    .m-ctrl .dur { min-width: 6.2em; text-align: center; font-variant-numeric: tabular-nums; }
    .m-ctrl button {
      width: 34px;
      height: 34px;
      padding: 0;
      border-radius: 10px;
      border: 1px solid var(--border);
      background: transparent;
      color: var(--text);
      font-size: 0.75rem;
      line-height: 1;
      cursor: pointer;
    }
    @media (pointer: coarse) { .m-ctrl button { width: 44px; height: 44px; border-radius: 12px; } } /* cảm ứng: vùng bấm 44 × 44 */
    .m-ctrl button:disabled { color: var(--faint); cursor: default; }
  `,
})
export class BookingFormComponent {
  readonly d = inject(PortfolioService).data;
  readonly state = inject(BookingState);
  /** Gói đang chọn. */
  readonly plan = input.required<PricingPlan>();
  readonly mobile = useMobileUi();
  /** Gói chỉ có 1 tuỳ chọn thêm giờ và không ghi chú → gọn 1 hàng. */
  readonly single = computed(() => this.plan().extraTimes.length === 1 && !stripRich(this.plan().extraTimes[0].note).trim());

  readonly max = MAX_EXTRA;
  readonly duration = durationText;
  /** Số phút thêm của từng tuỳ chọn thêm giờ (theo thứ tự trong gói). */
  private readonly extra = signal<number[]>([]);

  mins(k: number): number {
    return this.extra()[k] ?? 0;
  }

  step(k: number, dir: 1 | -1): void {
    const next = [...this.extra()];
    next[k] = Math.min(MAX_EXTRA, Math.max(0, this.mins(k) + dir * STEP));
    this.extra.set(next);
  }

  /** Tiền của 1 phần thêm giờ: số lần 30 phút × giá mỗi 30 phút. */
  costOf(k: number): string {
    const price = moneyOf(this.plan().extraTimes[k]?.price ?? '') ?? 0;
    return `${formatMoney((this.mins(k) / STEP) * price)}đ`;
  }

  /** Tổng tạm tính = giá gói + Σ (số lần 30 phút × giá mỗi 30 phút). Giá gói không phải số (vd "Liên hệ") → giữ chữ đó. */
  readonly total = computed(() => {
    const plan = this.plan();
    const base = moneyOf(plan.price);
    if (base === null) return stripRich(plan.price);
    let sum = base;
    plan.extraTimes.forEach((x, k) => (sum += ((this.extra()[k] ?? 0) / STEP) * (moneyOf(x.price) ?? 0)));
    return `${formatMoney(sum)}đ`;
  });

  /**
   * Nội dung tin nhắn từ mẫu trong admin: {service} = gói IN HOA, {extra} = "Thêm giờ:" rồi mỗi phần thêm 1 dòng
   * "- GHI CHÚ 1 giờ" (không thêm giờ nào thì dòng {extra} bị bỏ hẳn), {total} = tổng tạm tính.
   */
  message(): string {
    const plan = this.plan();
    const items = plan.extraTimes
      .map((x, k) => ({ x, m: this.extra()[k] ?? 0 }))
      .filter((e) => e.m > 0)
      .map((e) => `- ${[stripRich(e.x.note).trim(), durationText(e.m)].filter(Boolean).join(' ')}`);
    const NL = String.fromCharCode(10);
    // gói chỉ có 1 tuỳ chọn thêm giờ → 1 hàng, không ghi chú: "Thêm 1 giờ"
    const only = plan.extraTimes.length === 1 && items.length === 1;
    const extra = !items.length ? '' : only ? `Thêm ${durationText(this.extra()[0] ?? 0)}` : [`${stripRich(this.d().booking.extraLabel)}: `, ...items].join(NL);
    return stripRich(this.d().booking.messageTemplate)
      .split(NL)
      .filter((line) => !(line.trim() === '{extra}' && !extra))
      .join(NL)
      .replaceAll('{service}', this.state.service().toLocaleUpperCase('vi'))
      .replaceAll('{extra}', extra)
      .replaceAll('{total}', this.total())
      .replaceAll('{name}', '')
      .replaceAll('{start}', '')
      .replaceAll('{end}', '');
  }

  /**
   * Mở Messenger / Zalo với tin nhắn đã soạn. Trình duyệt không được phép tự bấm "Gửi" thay khách, nên:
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
  }
}
