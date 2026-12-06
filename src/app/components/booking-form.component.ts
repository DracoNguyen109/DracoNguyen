import { Component, Injectable, computed, inject, input, signal } from '@angular/core';
import { PortfolioService } from '../services/portfolio.service';
import { RichPipe, stripRich } from '../shared/rich-text';
import { loadAnime, prefersReducedMotion, useMotion } from '../animations/motion';
import { PricingPlan } from '../data/portfolio.data';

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

/** 1500000 → "1.500.000". */
export function formatMoney(n: number): string {
  return String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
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
  imports: [RichPipe],
  template: `
    @let b = d().booking;
    <div id="booking" class="glass box form">
      <div class="line">
        <span class="lbl"><span [innerHTML]="b.planLabel | rich"></span></span>
        <span class="val">{{ state.service() }}</span>
      </div>
      <!-- Thêm giờ: tiêu đề + mỗi tuỳ chọn 1 hàng: ghi chú · thời gian · mũi tên · tiền của phần thêm đó -->
      @if (plan().extraTimes.length) {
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
      <div class="send">
        @if (b.messengerUrl) {
          <button type="button" class="btn btn-light" (click)="send('messenger')"><span [innerHTML]="b.messengerLabel | rich"></span></button>
        }
        @if (b.zaloUrl) {
          <button type="button" class="btn btn-primary" (click)="send('zalo')"><span [innerHTML]="b.zaloLabel | rich"></span></button>
        }
      </div>
      @if (copied() && b.copiedNotice) {
        <p class="copied" role="status"><span [innerHTML]="b.copiedNotice | rich"></span></p>
      }
    </div>
  `,
  styles: `
    #booking { scroll-margin-top: 72px; }
    .box { padding: 28px; }
    .form { display: grid; gap: 18px; }
    .line { display: flex; align-items: center; justify-content: space-between; gap: 16px; min-height: 40px; }
    .lbl { font-size: 11px; font-weight: 500; letter-spacing: 0.18em; text-transform: uppercase; color: var(--label); }
    .val { text-align: right; overflow-wrap: anywhere; }
    .extras { display: grid; gap: 10px; }
    .extra { display: grid; grid-template-columns: minmax(0, 1fr) auto auto minmax(6.5em, auto); align-items: center; gap: 14px; min-height: 40px; }
    .note { min-width: 0; overflow-wrap: anywhere; color: var(--muted); }
    .dur { min-width: 7.5em; text-align: right; font-variant-numeric: tabular-nums; }
    .cost { text-align: right; font-variant-numeric: tabular-nums; }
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
    .sum { font-family: var(--font-display); font-size: clamp(1.15rem, 1.8vw, 1.4rem); font-weight: 300; letter-spacing: 0.02em; }
    .send { display: flex; flex-wrap: wrap; gap: 10px; }
    .send .btn { flex: 1 1 140px; justify-content: center; }
    .copied { margin: 0; font-size: 0.85rem; color: var(--muted); }
    @media (max-width: 720px) {
      .box { padding: 20px 16px; }
    }
  `,
})
export class BookingFormComponent {
  readonly d = inject(PortfolioService).data;
  readonly state = inject(BookingState);
  private readonly motion = useMotion();
  /** Gói đang chọn. */
  readonly plan = input.required<PricingPlan>();

  readonly max = MAX_EXTRA;
  readonly duration = durationText;
  /** Số phút thêm của từng tuỳ chọn thêm giờ (theo thứ tự trong gói). */
  private readonly extra = signal<number[]>([]);
  readonly copied = signal(false);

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
    const first = !this.copied();
    this.copied.set(true);
    if (first) this.popNotice();
  }

  /** Thông báo "đã lưu vào bộ nhớ tạm" hiện ra nhẹ (anime.js). */
  private async popNotice(): Promise<void> {
    if (prefersReducedMotion()) return;
    const { animate } = await loadAnime();
    await new Promise((r) => requestAnimationFrame(r)); // chờ thông báo được vẽ ra
    const el = document.querySelector<HTMLElement>('#booking .copied');
    if (!el || this.motion.destroyed) return;
    this.motion.add(animate(el, { opacity: [0, 1], translateY: [6, 0], duration: 260, ease: 'outQuart' }));
  }
}
