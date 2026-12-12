import { Component, computed, effect, input, output, signal, untracked } from '@angular/core';

/**
 * /admin → Khách hàng → ô "Mã khách hàng" dạng DHTN-0604-101226:
 *  - DHTN = (bạn ghi) 2 chữ viết tắt tên khách (DH = Diệp Hân) + loại chụp (TN tốt nghiệp · CP concept · SK sự kiện)
 *  - 101226 = (bạn ghi) ngày chụp ddmmyy (10/12/2026)
 *  - 0604 = (tự tính) |ngày − số thứ tự chữ 1| và |tháng − số thứ tự chữ 2| theo bảng chữ cái tiếng Anh (A = 1 … Z = 26),
 *    vd D = 04, H = 08; ngày 10, tháng 12 → |10 − 4| = 06, |12 − 8| = 04 → 0604.
 * Mã đầy đủ chỉ được ghi vào khách khi đã nhập đủ cả 2 phần; mã cũ (vd DN-XXXXXXXX) giữ nguyên cho tới lúc đó.
 */
@Component({
  selector: 'app-client-code',
  template: `
    <div class="cc">
      <div class="row">
        <input
          type="text"
          class="prefix"
          [value]="prefix()"
          (input)="setPrefix($any($event.target))"
          placeholder="DHTN"
          maxlength="8"
          autocapitalize="characters"
          spellcheck="false"
          aria-label="Chữ viết tắt tên khách + loại chụp (vd DHTN)"
        />
        <input
          type="text"
          class="date"
          inputmode="numeric"
          [value]="date()"
          (input)="setDate($any($event.target))"
          placeholder="101226"
          maxlength="6"
          aria-label="Ngày chụp ddmmyy (vd 101226)"
        />
      </div>
      <div class="row out">
        <span class="letters">
          @if (letters(); as l) {
            {{ l.text }}={{ l.num }}
          } @else {
            <span class="muted">Tên viết tắt = …</span>
          }
        </span>
        @if (full(); as c) {
          <button type="button" class="copy" (click)="copy(c)" title="Bấm để copy mã">
            Mã: <b>{{ c }}</b>
            <span class="muted">{{ copied() ? 'Đã copy' : 'copy' }}</span>
          </button>
        } @else {
          <span class="muted">{{ problem() }}</span>
        }
      </div>
      @if (code() && code() !== full()) {
        <p class="muted note">Mã đang lưu: {{ code() }}@if (!full()) { (giữ nguyên tới khi nhập đủ 2 ô)}</p>
      }
      @if (duplicate()) {
        <p class="warn">Mã này trùng với khách khác — mỗi khách phải có 1 mã riêng.</p>
      }
    </div>
  `,
  styles: `
    .cc { display: grid; gap: 8px; }
    .row { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; }
    .row input { width: auto; font-family: ui-monospace, Consolas, monospace; letter-spacing: 0.08em; text-transform: uppercase; }
    .prefix { flex: 0 1 140px; min-width: 100px; }
    .date { flex: 0 1 130px; min-width: 100px; }
    .out { justify-content: space-between; }
    .letters { font-family: ui-monospace, Consolas, monospace; letter-spacing: 0.06em; }
    .copy {
      display: inline-flex; align-items: baseline; gap: 8px; padding: 6px 12px; border-radius: 10px; cursor: pointer;
      border: 1px solid var(--border); background: var(--surface); color: var(--text); font: inherit;
    }
    .copy b { font-family: ui-monospace, Consolas, monospace; letter-spacing: 0.06em; }
    .copy:hover { border-color: var(--border-strong); }
    .muted { color: var(--muted); font-size: 0.85rem; }
    .note { margin: 0; }
    .warn { margin: 0; color: var(--warning); font-size: 0.85rem; }
  `,
})
export class ClientCodeComponent {
  /** Mã đang lưu của khách. */
  readonly code = input<string>('');
  /** Mã của các khách khác (để báo trùng). */
  readonly others = input<string[]>([]);
  readonly codeChange = output<string>();

  readonly prefix = signal('');
  readonly date = signal('');
  readonly copied = signal(false);
  private copiedTimer: ReturnType<typeof setTimeout> | undefined;

  constructor() {
    // mở khách / đổi khách: tách 2 phần từ mã đang lưu (chỉ khi đúng dạng XXXX-0000-ddmmyy và khác cái đang gõ)
    effect(() => {
      const m = /^([A-Z]{2,8})-\d{4}-(\d{6})$/.exec(this.code().trim().toUpperCase());
      untracked(() => {
        if (m && this.full() !== this.code().trim().toUpperCase()) {
          this.prefix.set(m[1]);
          this.date.set(m[2]);
        }
      });
    });
  }

  /** 2 chữ viết tắt tên + số thứ tự trong bảng chữ cái (D = 04, H = 08). */
  readonly letters = computed(() => {
    const p = this.prefix();
    if (p.length < 2) return null;
    const a = p.charCodeAt(0) - 64;
    const b = p.charCodeAt(1) - 64;
    return { text: p.slice(0, 2), a, b, num: pad(a) + pad(b) };
  });

  private readonly day = computed(() => {
    const d = this.date();
    if (!/^\d{6}$/.test(d)) return null;
    const dd = +d.slice(0, 2);
    const mm = +d.slice(2, 4);
    return dd >= 1 && dd <= 31 && mm >= 1 && mm <= 12 ? { dd, mm } : null;
  });

  readonly full = computed(() => {
    const l = this.letters();
    const d = this.day();
    if (!l || !d || this.prefix().length < 4) return '';
    return `${this.prefix()}-${pad(Math.abs(d.dd - l.a))}${pad(Math.abs(d.mm - l.b))}-${this.date()}`;
  });

  readonly problem = computed(() => {
    if (this.prefix().length < 4) return 'Ghi 2 chữ viết tắt tên + loại chụp (vd DHTN)';
    if (!/^\d{6}$/.test(this.date())) return 'Ghi ngày chụp 6 số ddmmyy (vd 101226)';
    return 'Ngày chụp không hợp lệ';
  });

  readonly duplicate = computed(() => {
    const c = (this.full() || this.code()).trim().toUpperCase();
    return !!c && this.others().some((o) => o.trim().toUpperCase() === c);
  });

  setPrefix(el: HTMLInputElement): void {
    // chỉ chữ cái tiếng Anh, IN HOA (bỏ dấu: Đ → D, Â → A…)
    const v = el.value
      .normalize('NFD')
      .replace(/[̀-ͯ]/g, '')
      .replace(/đ/gi, 'D')
      .toUpperCase()
      .replace(/[^A-Z]/g, '')
      .slice(0, 8);
    el.value = v;
    this.prefix.set(v);
    this.emit();
  }

  setDate(el: HTMLInputElement): void {
    const v = el.value.replace(/\D/g, '').slice(0, 6);
    el.value = v;
    this.date.set(v);
    this.emit();
  }

  private emit(): void {
    const c = this.full();
    if (c && c !== this.code()) this.codeChange.emit(c);
  }

  async copy(c: string): Promise<void> {
    try {
      await navigator.clipboard.writeText(c);
      this.copied.set(true);
      clearTimeout(this.copiedTimer);
      this.copiedTimer = setTimeout(() => this.copied.set(false), 1600);
    } catch {
      /* trình duyệt chặn bộ nhớ tạm: bỏ qua */
    }
  }
}

const pad = (n: number) => String(n).padStart(2, '0');
