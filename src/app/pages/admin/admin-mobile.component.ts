import { Component, computed, inject, input, output, signal } from '@angular/core';
import { AdminApiService } from '../../services/admin-api.service';
import { PortfolioData } from '../../data/portfolio.data';
import { ClientFlagsComponent } from './client-flags.component';
import { ChatInboxComponent } from './chat-inbox.component';
import { IpRulesComponent } from './ip-rules.component';

type AskFn = (o: { title: string; message: string; confirmLabel?: string }) => Promise<boolean>;
type NotifyFn = (text: string, error?: boolean) => void;
type Tab = 'exp' | 'flags' | 'chat' | 'ip';

/** Ô số "300+" → phần chữ trước, số, phần chữ sau (để tăng / giảm số mà giữ nguyên "+"). */
function splitValue(v: string): { pre: string; n: number; post: string } | null {
  const m = /^(\D*)(\d+)(.*)$/.exec(String(v ?? '').trim());
  return m ? { pre: m[1], n: Number(m[2]), post: m[3] } : null;
}

const TABS: { id: Tab; label: string }[] = [
  { id: 'exp', label: 'Kinh nghiệm' },
  { id: 'flags', label: 'Ảnh gắn cờ' },
  { id: 'chat', label: 'Tin nhắn' },
  { id: 'ip', label: 'Chặn IP' },
];

/**
 * /admin trên ĐIỆN THOẠI (≤ 760px): giao diện kiểu ứng dụng, thanh tab cố định ở đáy, 4 việc:
 * 1. Kinh nghiệm: tăng / giảm số năm + từng ô số (− / + hoặc gõ số); thanh Lưu chỉ hiện khi có thay đổi.
 * 2. Ảnh gắn cờ: tìm khách → bấm 1 khách = trang riêng, lưới ảnh khách đã gắn cờ kèm ghi chú (gỡ được).
 * 3. Tin nhắn: hộp thư chat với khách (dùng lại chat-inbox).
 * 4. Chặn IP: IP đang bị tự chặn (mở chặn) + IP an toàn (dùng lại ip-rules).
 * Mọi việc khác chỉ làm trên máy tính.
 */
@Component({
  selector: 'app-admin-mobile',
  imports: [ClientFlagsComponent, ChatInboxComponent, IpRulesComponent],
  template: `
    <div class="m-admin" [class.has-save]="tab() === 'exp' && (dirty() || busy())">
      <header class="top">
        @if (tab() === 'flags' && openClient(); as c) {
          <button type="button" class="back ico-btn" (click)="open.set('')" aria-label="Quay lại danh sách khách"><span class="ico ico-prev" aria-hidden="true"></span></button>
          <div class="title">
            <h1>{{ c.name || 'Khách' }}</h1>
            <small>{{ c.code }}</small>
          </div>
        } @else {
          <div class="title"><h1>{{ tabLabel() }}</h1></div>
        }
        <button type="button" class="text-btn" (click)="logout.emit()">Đăng xuất</button>
      </header>

      <main class="body">
        @switch (tab()) {
          @case ('exp') {
            @let ex = draft().experience;
            <section class="group">
              <div class="row">
                <span class="label">{{ ex.yearsLabel || 'Năm kinh nghiệm' }}</span>
                <span class="stepper">
                  <button type="button" (click)="setYears(ex.years - 1)" [disabled]="ex.years <= 0" aria-label="Giảm">−</button>
                  <input type="number" inputmode="numeric" min="0" [value]="ex.years" (change)="setYears($any($event.target).value)" aria-label="Số năm" />
                  <button type="button" (click)="setYears(ex.years + 1)" aria-label="Tăng">+</button>
                </span>
              </div>
              @for (h of ex.highlights; track $index) {
                @let parts = split(h.value);
                <div class="row">
                  <span class="label">
                    {{ h.label || '—' }}
                    @if (parts && (parts.pre || parts.post)) {
                      <small>Hiện trên web: {{ h.value }}</small>
                    }
                  </span>
                  @if (parts) {
                    <span class="stepper">
                      <button type="button" (click)="setValue(h, parts.n - 1)" [disabled]="parts.n <= 0" aria-label="Giảm">−</button>
                      <input type="number" inputmode="numeric" min="0" [value]="parts.n" (change)="setValue(h, $any($event.target).value)" [attr.aria-label]="h.label" />
                      <button type="button" (click)="setValue(h, parts.n + 1)" aria-label="Tăng">+</button>
                    </span>
                  } @else {
                    <input class="field small" [value]="h.value" (change)="setText(h, $any($event.target).value)" [attr.aria-label]="h.label" />
                  }
                </div>
              }
            </section>
            @if (dirty() || busy()) {
              <div class="save-bar">
                <span>Có thay đổi chưa lưu</span>
                <button type="button" class="primary" (click)="save.emit()" [disabled]="busy()">{{ busy() ? 'Đang lưu...' : 'Lưu' }}</button>
              </div>
            }
          }
          @case ('flags') {
            @if (openClient(); as c) {
              <app-client-flags [code]="c.code" [ask]="ask()" [grid]="true" />
            } @else {
              <input class="field search" type="search" placeholder="Tìm khách theo tên hoặc mã" [value]="query()" (input)="query.set($any($event.target).value)" aria-label="Tìm khách" />
              @if (!clients().length) {
                <p class="empty">Không có khách nào.</p>
              } @else {
                <section class="group">
                  @for (c of clients(); track c.code) {
                    <button type="button" class="row link-row" (click)="open.set(c.code)">
                      <span class="label">
                        {{ c.name || 'Khách' }}
                        <small>{{ c.code }}</small>
                      </span>
                      <span class="ico ico-next chev" aria-hidden="true"></span>
                    </button>
                  }
                </section>
              }
            }
          }
          @case ('chat') {
            @if (ask() && notify()) {
              <app-chat-inbox [ask]="ask()!" [notify]="notify()!" />
            }
          }
          @case ('ip') {
            @if (ask() && notify()) {
              <app-ip-rules [ask]="ask()!" [notify]="notify()!" />
            }
          }
        }
      </main>

      <nav class="tabbar" role="tablist">
        @for (t of tabs; track t.id) {
          <button type="button" role="tab" [class.active]="tab() === t.id" [attr.aria-selected]="tab() === t.id" (click)="go(t.id)">
            <span class="tab-label">{{ t.label }}</span>
            @if (t.id === 'chat' && unread()) {
              <span class="badge">{{ unread() }}</span>
            }
          </button>
        }
      </nav>
    </div>
  `,
  styles: `
    :host { display: block; }
    .m-admin {
      --tabbar-h: calc(62px + env(safe-area-inset-bottom));
      min-height: 100svh;
      padding-bottom: calc(var(--tabbar-h) + 16px);
    }
    .m-admin.has-save { padding-bottom: calc(var(--tabbar-h) + 88px); }

    /* ---------- Thanh trên ---------- */
    .top {
      position: sticky; top: 0; z-index: 5;
      display: flex; align-items: center; gap: 8px;
      min-height: 60px; padding: 8px 16px;
      background: var(--bg); border-bottom: 1px solid var(--border);
    }
    .title { flex: 1; min-width: 0; }
    .title h1 { margin: 0; font-size: 1.25rem; font-weight: 700; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .title small { display: block; color: var(--muted); font-size: 0.8rem; margin-top: 2px; }
    .back {
      flex: none; width: 40px; height: 40px; margin-left: -8px;
      border: 0; border-radius: 50%; background: none; color: var(--text);
      font-size: 1.1rem; cursor: pointer;
    }
    .back:active { background: var(--primary-soft); }
    .text-btn { flex: none; border: 0; background: none; color: var(--muted); font: inherit; font-size: 0.9rem; padding: 10px 4px; cursor: pointer; }

    .body { padding: 16px; display: grid; gap: 14px; }

    /* ---------- Nhóm dòng (kiểu cài đặt điện thoại) ---------- */
    .group { border: 1px solid var(--border); border-radius: 16px; background: var(--surface); overflow: hidden; }
    .row {
      display: flex; align-items: center; justify-content: space-between; gap: 12px;
      width: 100%; min-height: 64px; padding: 10px 14px 10px 16px;
      border: 0; border-bottom: 1px solid var(--border); background: none; color: var(--text);
      font: inherit; text-align: left;
    }
    .row:last-child { border-bottom: 0; }
    .label { flex: 1; min-width: 0; font-weight: 600; font-size: 0.98rem; line-height: 1.3; }
    .label::first-letter { text-transform: uppercase; }
    .label small { display: block; margin-top: 3px; color: var(--muted); font-weight: 400; font-size: 0.8rem; }
    .link-row { cursor: pointer; }
    .link-row:active { background: var(--primary-soft); }
    .chev { color: var(--muted); font-size: 0.85rem; }

    /* ---------- Bộ tăng / giảm ---------- */
    .stepper {
      flex: none; display: inline-flex; align-items: center;
      height: 42px; border: 1px solid var(--border); border-radius: 999px; background: var(--bg);
    }
    .stepper button {
      width: 42px; height: 42px; border: 0; border-radius: 50%; background: none;
      color: var(--primary-light); font-size: 1.35rem; line-height: 1; cursor: pointer;
    }
    .stepper button:active:not(:disabled) { background: var(--primary-soft); }
    .stepper button:disabled { color: var(--faint); cursor: default; }
    .stepper input {
      width: 52px; height: 42px; padding: 0; border: 0; background: none; outline: none;
      color: var(--text); font: inherit; font-size: 16px; font-weight: 700; text-align: center;
      -moz-appearance: textfield; appearance: textfield;
    }
    .stepper input::-webkit-outer-spin-button, .stepper input::-webkit-inner-spin-button { -webkit-appearance: none; margin: 0; }

    /* ---------- Ô nhập ---------- */
    .field {
      width: 100%; height: 46px; padding: 0 14px;
      border: 1px solid var(--border); border-radius: 12px; background: var(--surface);
      color: var(--text); font: inherit; font-size: 16px; outline: none;
    }
    .field:focus { border-color: var(--border-strong); }
    .field::placeholder { color: var(--faint); }
    .field.small { width: 120px; height: 40px; }
    .empty { margin: 8px 2px; color: var(--muted); }

    /* ---------- Thanh Lưu (chỉ khi có thay đổi) ---------- */
    .save-bar {
      position: fixed; left: 12px; right: 12px; bottom: calc(var(--tabbar-h) + 10px); z-index: 6;
      display: flex; align-items: center; justify-content: space-between; gap: 12px;
      padding: 10px 10px 10px 16px; border: 1px solid var(--border-strong); border-radius: 16px;
      background: var(--surface); box-shadow: var(--glow);
    }
    .save-bar span { color: var(--muted); font-size: 0.9rem; }
    .primary {
      min-width: 96px; height: 42px; padding: 0 20px; border: 0; border-radius: 999px;
      background: var(--primary); color: var(--text); font: inherit; font-weight: 700; cursor: pointer;
    }
    .primary:disabled { opacity: 0.6; }

    /* ---------- Thanh tab ở đáy ---------- */
    .tabbar {
      position: fixed; left: 0; right: 0; bottom: 0; z-index: 7;
      display: grid; grid-template-columns: repeat(4, 1fr);
      height: var(--tabbar-h); padding-bottom: env(safe-area-inset-bottom);
      background: var(--bg); border-top: 1px solid var(--border);
    }
    .tabbar button {
      position: relative; display: flex; align-items: center; justify-content: center; gap: 5px;
      border: 0; background: none; color: var(--muted); font: inherit; font-size: 0.82rem; font-weight: 600;
      cursor: pointer; -webkit-tap-highlight-color: transparent;
    }
    .tabbar button.active { color: var(--text); }
    .tabbar button.active::before {
      content: ''; position: absolute; top: 0; left: 22%; right: 22%; height: 3px;
      border-radius: 0 0 3px 3px; background: var(--primary);
    }
    .tab-label { white-space: nowrap; }
    .badge {
      min-width: 18px; height: 18px; padding: 0 5px; border-radius: 999px; display: grid; place-items: center;
      background: var(--primary); color: var(--text); font-size: 0.68rem; font-weight: 800;
    }
    @media (max-width: 360px) {
      .tabbar button { font-size: 0.74rem; }
    }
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

  readonly tabs = TABS;
  readonly tab = signal<Tab>('exp');
  readonly query = signal('');
  readonly open = signal('');
  readonly tabLabel = computed(() => TABS.find((t) => t.id === this.tab())!.label);

  /** Khách có mã, lọc theo tên / mã (không phân biệt dấu, hoa thường). */
  readonly clients = computed(() => {
    const q = fold(this.query());
    return this.draft()
      .clients.items.filter((c) => c.code.trim())
      .filter((c) => !q || fold(`${c.name} ${c.code}`).includes(q));
  });

  /** Khách đang mở ở tab Ảnh gắn cờ. */
  readonly openClient = computed(() => this.draft().clients.items.find((c) => c.code === this.open()) ?? null);

  split = splitValue;

  go(t: Tab): void {
    if (t === this.tab() && t === 'flags') this.open.set(''); // bấm lại tab đang mở = về danh sách khách
    this.tab.set(t);
    window.scrollTo({ top: 0, behavior: 'instant' });
  }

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
