import { Component, computed, inject, input, output, signal } from '@angular/core';
import { AdminApiService } from '../../services/admin-api.service';
import { PortfolioData } from '../../data/portfolio.data';
import { ClientFlagsComponent } from './client-flags.component';
import { ChatInboxComponent } from './chat-inbox.component';

type AskFn = (o: { title: string; message: string; confirmLabel?: string }) => Promise<boolean>;
type NotifyFn = (text: string, error?: boolean) => void;

/** Ô số "300+" → phần chữ trước, số, phần chữ sau (để tăng / giảm số mà giữ nguyên "+"). */
function splitValue(v: string): { pre: string; n: number; post: string } | null {
  const m = /^(\D*)(\d+)(.*)$/.exec(String(v ?? '').trim());
  return m ? { pre: m[1], n: Number(m[2]), post: m[3] } : null;
}

/**
 * /admin trên ĐIỆN THOẠI: giao diện đơn giản, chỉ 3 việc.
 * 1. Kinh nghiệm: tăng / giảm số năm + từng ô số (− / + hoặc gõ số), rồi Lưu.
 * 2. Ảnh gắn cờ: chọn khách → xem ảnh khách đã gắn cờ kèm ghi chú (gỡ được).
 * 3. Tin nhắn: hộp thư chat với khách (dùng lại chat-inbox), trả lời trực tiếp / bật tắt bot AI.
 * Mọi việc khác chỉ làm trên máy tính.
 */
@Component({
  selector: 'app-admin-mobile',
  imports: [ClientFlagsComponent, ChatInboxComponent],
  template: `
    <div class="m-admin" [class.chat]="tab() === 'chat'">
      <header class="top">
        <h2>Quản trị</h2>
        <button type="button" class="link" (click)="logout.emit()">Đăng xuất</button>
      </header>
      <nav class="tabs" role="tablist">
        <button type="button" role="tab" [class.active]="tab() === 'exp'" [attr.aria-selected]="tab() === 'exp'" (click)="tab.set('exp')">Kinh nghiệm</button>
        <button type="button" role="tab" [class.active]="tab() === 'flags'" [attr.aria-selected]="tab() === 'flags'" (click)="tab.set('flags')">Ảnh gắn cờ</button>
        <button type="button" role="tab" [class.active]="tab() === 'chat'" [attr.aria-selected]="tab() === 'chat'" (click)="tab.set('chat')">
          Tin nhắn
          @if (unread()) {
            <span class="badge">{{ unread() }}</span>
          }
        </button>
      </nav>

      @if (tab() === 'exp') {
        @let ex = draft().experience;
        <div class="rows">
          <div class="row">
            <span class="label">{{ ex.yearsLabel || 'Năm kinh nghiệm' }}</span>
            <span class="stepper">
              <button type="button" (click)="setYears(ex.years - 1)" aria-label="Giảm">−</button>
              <input type="number" inputmode="numeric" min="0" [value]="ex.years" (change)="setYears($any($event.target).value)" />
              <button type="button" (click)="setYears(ex.years + 1)" aria-label="Tăng">+</button>
            </span>
          </div>
          @for (h of ex.highlights; track $index) {
            @let parts = split(h.value);
            <div class="row">
              <span class="label">{{ h.label || '—' }}</span>
              @if (parts) {
                <span class="stepper">
                  <button type="button" (click)="setValue(h, parts.n - 1)" aria-label="Giảm">−</button>
                  <input type="number" inputmode="numeric" min="0" [value]="parts.n" (change)="setValue(h, $any($event.target).value)" />
                  <button type="button" (click)="setValue(h, parts.n + 1)" aria-label="Tăng">+</button>
                  @if (parts.pre || parts.post) {
                    <span class="affix">{{ parts.pre }}…{{ parts.post }}</span>
                  }
                </span>
              } @else {
                <input class="text" [value]="h.value" (change)="setText(h, $any($event.target).value)" />
              }
            </div>
          }
        </div>
        <div class="save-bar">
          @if (dirty()) {
            <span class="dirty">● Chưa lưu</span>
          }
          <button type="button" class="btn btn-primary" (click)="save.emit()" [disabled]="!dirty() || busy()">{{ busy() ? 'Đang lưu...' : 'Lưu' }}</button>
        </div>
      } @else if (tab() === 'chat') {
        @if (ask() && notify()) {
          <app-chat-inbox [ask]="ask()!" [notify]="notify()!" />
        }
      } @else {
        <input class="search" type="search" placeholder="Tìm khách (tên hoặc mã)" [value]="query()" (input)="query.set($any($event.target).value)" />
        @if (!clients().length) {
          <p class="muted">Không có khách nào.</p>
        }
        <ul class="clients">
          @for (c of clients(); track c.code) {
            <li>
              <button type="button" class="client" [class.open]="open() === c.code" (click)="open.set(open() === c.code ? '' : c.code)">
                <strong>{{ c.name || 'Khách' }}</strong>
                <span class="muted">{{ c.code }}</span>
              </button>
              @if (open() === c.code) {
                <div class="flags"><app-client-flags [code]="c.code" [ask]="ask()" /></div>
              }
            </li>
          }
        </ul>
      }
    </div>
  `,
  styles: `
    .m-admin { min-height: 100svh; padding: 14px 14px calc(96px + env(safe-area-inset-bottom)); display: grid; align-content: start; gap: 16px; }
    .top { display: flex; align-items: center; justify-content: space-between; }
    .top h2 { margin: 0; font-size: 1.2rem; }
    .link { border: 0; background: none; color: var(--muted); font: inherit; font-size: 0.9rem; padding: 8px 0; cursor: pointer; }
    .tabs { display: grid; grid-template-columns: 1fr 1fr 1fr; gap: 6px; padding: 4px; border: 1px solid var(--border); border-radius: 999px; }
    .tabs button { display: inline-flex; align-items: center; justify-content: center; gap: 6px; padding: 10px 6px; white-space: nowrap; border: 0; border-radius: 999px; background: none; color: var(--muted); font: inherit; font-weight: 600; cursor: pointer; }
    .badge { min-width: 18px; height: 18px; padding: 0 5px; border-radius: 999px; display: grid; place-items: center; font-size: 0.7rem; font-weight: 800; background: var(--primary); color: var(--text); }
    /* tab Tin nhắn: không có thanh Lưu ở đáy → bớt khoảng trống dưới */
    .m-admin.chat { padding-bottom: calc(14px + env(safe-area-inset-bottom)); }
    .tabs button.active { background: var(--primary-soft); color: var(--text); }
    .rows { display: grid; gap: 10px; }
    .row { display: grid; gap: 8px; padding: 14px; border: 1px solid var(--border); border-radius: 14px; background: var(--surface); }
    .label { font-weight: 600; }
    .stepper { display: flex; align-items: center; gap: 8px; }
    .stepper button { flex: none; width: 48px; height: 48px; border: 1px solid var(--border-strong); border-radius: 12px; background: var(--bg); color: var(--text); font-size: 1.4rem; cursor: pointer; }
    .stepper input { width: 90px; height: 48px; text-align: center; font-size: 1.15rem; }
    .affix { color: var(--muted); font-size: 0.85rem; }
    .text { width: 100%; }
    .save-bar { position: fixed; left: 0; right: 0; bottom: 0; display: flex; align-items: center; justify-content: flex-end; gap: 14px; padding: 12px 14px calc(12px + env(safe-area-inset-bottom)); background: var(--bg); border-top: 1px solid var(--border); }
    .save-bar .btn { min-width: 120px; }
    .dirty { color: var(--warning); font-size: 0.9rem; }
    .search { width: 100%; }
    .muted { color: var(--muted); font-size: 0.85rem; }
    .clients { list-style: none; margin: 0; padding: 0; display: grid; gap: 8px; }
    .client { width: 100%; display: flex; align-items: baseline; justify-content: space-between; gap: 12px; padding: 14px; border: 1px solid var(--border); border-radius: 14px; background: var(--surface); color: var(--text); font: inherit; text-align: left; cursor: pointer; }
    .client.open { border-color: var(--border-strong); }
    .flags { padding: 10px 2px 4px; }
  `,
})
export class AdminMobileComponent {
  /** Bản nháp của /admin (sửa trực tiếp qua `edit`). */
  readonly draft = input.required<PortfolioData>();
  readonly dirty = input(false);
  readonly busy = input(false);
  readonly ask = input<AskFn | null>(null);
  readonly notify = input<NotifyFn | null>(null);
  /** Số tin khách gửi chưa đọc (admin tự hỏi lại mỗi phút). */
  readonly unread = inject(AdminApiService).chatUnread;
  readonly edit = output<{ obj: object; key: string; value: unknown }>();
  readonly save = output<void>();
  readonly logout = output<void>();

  readonly tab = signal<'exp' | 'flags' | 'chat'>('exp');
  readonly query = signal('');
  readonly open = signal('');

  /** Khách có mã, lọc theo tên / mã (không phân biệt dấu, hoa thường). */
  readonly clients = computed(() => {
    const q = fold(this.query());
    return this.draft()
      .clients.items.filter((c) => c.code.trim())
      .filter((c) => !q || fold(`${c.name} ${c.code}`).includes(q));
  });

  split = splitValue;

  setYears(v: unknown): void {
    this.edit.emit({ obj: this.draft().experience, key: 'years', value: Math.max(0, Math.round(Number(v) || 0)) });
  }

  setValue(h: { value: string }, v: unknown): void {
    const p = splitValue(h.value);
    if (!p) return;
    const n = Math.max(0, Math.round(Number(v) || 0));
    this.edit.emit({ obj: h, key: 'value', value: `${p.pre}${n}${p.post}` });
  }

  setText(h: { value: string }, v: string): void {
    this.edit.emit({ obj: h, key: 'value', value: v });
  }
}

function fold(s: string): string {
  return s.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/gi, 'd').toLowerCase().trim();
}
