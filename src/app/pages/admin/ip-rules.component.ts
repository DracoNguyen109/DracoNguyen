import { Component, OnInit, computed, inject, input, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { AdminApiService, IpRule } from '../../services/admin-api.service';

/**
 * /admin → Cài đặt khác → Chặn IP.
 * Server tự chặn IP (api/_lib.js: dội request, spam, sai mật khẩu nhiều lần) → admin xem + mở chặn bằng tay.
 * "IP an toàn" (vd: IP nhà / điện thoại của chủ trang) không bao giờ bị chặn.
 */
@Component({
  selector: 'app-ip-rules',
  imports: [FormsModule],
  template: `
    <p class="lead">
      Server tự chặn 1 IP trong {{ banHours() }} giờ khi: gửi hơn 300 yêu cầu / phút, bị giới hạn mà vẫn cố gửi tiếp hơn 20 lần / 10 phút,
      hoặc sai mật khẩu admin 10 lần / giờ. IP an toàn và lúc đã đăng nhập admin thì không bao giờ bị chặn.
    </p>
    @if (error()) {
      <p class="error">{{ error() }}</p>
    }

    <h2 class="title">
      IP an toàn
      <button type="button" class="add" (click)="adding.set(!adding())" title="Thêm IP an toàn" aria-label="Thêm IP an toàn">+</button>
    </h2>
    <div class="panel glass">
      @if (myIp() && !isAllowed(myIp())) {
        <div class="row mine">
          <span>IP bạn đang dùng: <code>{{ myIp() }}</code></span>
          <button type="button" class="btn btn-primary small" (click)="allow(myIp(), 'IP của tôi')" [disabled]="busy()">Thêm IP của tôi</button>
        </div>
      }
      @if (adding()) {
        <form class="row add-form" (ngSubmit)="allow(newIp(), newNote())">
          <input name="ip" [ngModel]="newIp()" (ngModelChange)="newIp.set($event)" placeholder="Địa chỉ IP" autocomplete="off" />
          <input name="note" [ngModel]="newNote()" (ngModelChange)="newNote.set($event)" placeholder="Ghi chú" autocomplete="off" />
          <button type="submit" class="btn btn-light small" [disabled]="busy() || !newIp().trim()">Thêm</button>
        </form>
      }
      @for (r of allowed(); track r.ip) {
        <div class="row">
          <code>{{ r.ip }}</code>
          <span class="muted grow">{{ r.reason }}</span>
          @if (r.ip === myIp()) {
            <span class="chip">IP hiện tại</span>
          }
          <button type="button" class="del" (click)="disallow(r)" [disabled]="busy()" title="Bỏ khỏi danh sách an toàn" aria-label="Bỏ khỏi danh sách an toàn">✕</button>
        </div>
      } @empty {
        @if (!loading()) {
          <p class="empty">Chưa có IP an toàn. Nên thêm IP nhà / điện thoại của bạn.</p>
        }
      }
    </div>

    <h2 class="title">
      Đang bị chặn ({{ banned().length }})
      <span class="actions">
        <button type="button" class="link" (click)="load()" [disabled]="loading()">Làm mới</button>
        @if (banned().length > 1) {
          <button type="button" class="link danger" (click)="unbanAll()" [disabled]="busy()">Mở chặn tất cả</button>
        }
      </span>
    </h2>
    <div class="panel glass">
      @for (r of banned(); track r.ip) {
        <div class="row ban">
          <code>{{ r.ip }}</code>
          <span class="grow">
            {{ r.reason }}
            <small class="muted">Chặn lúc {{ time(r.created_at) }} · {{ left(r.expires_at) }}@if (r.hits > 1) { · bị chặn {{ r.hits }} lần}</small>
          </span>
          <button type="button" class="btn btn-outline small" (click)="unban(r)" [disabled]="busy()">Mở chặn</button>
        </div>
      } @empty {
        <p class="empty">{{ loading() ? 'Đang tải...' : 'Chưa có IP nào bị chặn.' }}</p>
      }
    </div>
  `,
  styles: [
    `
      :host { display: block; max-width: 900px; }
      .lead { color: var(--muted); font-size: 0.9rem; margin: 0 0 18px; line-height: 1.6; }
      .error { color: var(--danger); }
      .title { display: flex; align-items: center; gap: 10px; font-size: 1.05rem; margin: 22px 0 10px; }
      .actions { margin-left: auto; display: flex; gap: 14px; }
      .add {
        width: 26px; height: 26px; border-radius: 50%; border: 1px solid var(--border); background: transparent;
        color: var(--text, #fff); cursor: pointer; font-size: 1rem; line-height: 1;
      }
      .add:hover { border-color: var(--border-strong); }
      .panel { padding: 6px 16px; border-radius: 14px; }
      .row { display: flex; align-items: center; gap: 14px; padding: 12px 0; border-bottom: 1px solid var(--border); }
      .row:last-child { border-bottom: 0; }
      .row.mine span { flex: 1; color: var(--muted); }
      .grow { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 3px; }
      code { font-family: ui-monospace, Consolas, monospace; font-size: 0.9rem; min-width: 150px; }
      small, .muted { color: var(--muted); }
      small { font-size: 0.8rem; }
      .add-form input {
        flex: 1; min-width: 0; height: 40px; padding: 0 12px;
        border: 1px solid var(--border); border-radius: 10px; background: var(--bg);
        color: var(--text); font: inherit; outline: none;
      }
      .add-form input:focus { border-color: var(--border-strong); }
      .add-form input::placeholder { color: var(--faint); }
      .small { height: 34px; padding: 0 14px; font-size: 0.85rem; }
      .del { background: none; border: 0; color: var(--muted); cursor: pointer; font-size: 1rem; padding: 4px 6px; }
      .del:hover { color: var(--danger); }
      .link { background: none; border: 0; color: var(--muted); cursor: pointer; font-size: 0.85rem; padding: 0; }
      .link:hover { color: var(--text, #fff); }
      .link.danger:hover { color: var(--danger); }
      .empty { color: var(--muted); padding: 14px 0; margin: 0; }
      @media (max-width: 640px) {
        .lead { font-size: 0.82rem; }
        .title { margin-top: 18px; }
        .row { flex-wrap: wrap; gap: 10px; }
        code { min-width: 0; }
        .add-form input { flex-basis: 100%; height: 44px; font-size: 16px; }
        .add-form .btn { width: 100%; height: 42px; }
        .row.mine .btn { width: 100%; height: 42px; }
        .row.ban { display: grid; grid-template-columns: 1fr auto; align-items: center; }
        .row.ban .grow { grid-column: 1 / -1; grid-row: 2; }
        .del { padding: 8px 10px; }
      }
      /* admin điện thoại: tiêu đề trang đã ở thanh trên */
      :host-context(.m-admin) { max-width: none; }
    `,
  ],
})
export class IpRulesComponent implements OnInit {
  private readonly api = inject(AdminApiService);
  readonly ask = input.required<(o: { title: string; message: string; confirmLabel?: string }) => Promise<boolean>>();
  readonly notify = input.required<(text: string, error?: boolean) => void>();

  readonly rules = signal<IpRule[]>([]);
  readonly myIp = signal('');
  readonly banHours = signal(24);
  readonly loading = signal(false);
  readonly busy = signal(false);
  readonly error = signal('');
  readonly adding = signal(false);
  readonly newIp = signal('');
  readonly newNote = signal('');

  readonly allowed = computed(() => this.rules().filter((r) => r.kind === 'allow'));
  readonly banned = computed(() => this.rules().filter((r) => r.kind === 'ban'));
  private readonly allowSet = computed(() => new Set(this.allowed().map((r) => r.ip)));

  ngOnInit(): void {
    this.load();
  }

  isAllowed(ip: string): boolean {
    return this.allowSet().has(ip);
  }

  async load(): Promise<void> {
    this.loading.set(true);
    try {
      const res = await this.api.getIpRules();
      this.rules.set(res.rules);
      this.myIp.set(res.myIp);
      this.banHours.set(res.banHours);
      this.error.set('');
    } catch (e) {
      this.error.set((e as Error).message);
    } finally {
      this.loading.set(false);
    }
  }

  private async run(fn: () => Promise<void>, done: string): Promise<void> {
    this.busy.set(true);
    try {
      await fn();
      this.notify()(done);
      await this.load();
    } catch (e) {
      this.notify()((e as Error).message, true);
    } finally {
      this.busy.set(false);
    }
  }

  allow(ip: string, note: string): Promise<void> {
    const value = ip.trim();
    return this.run(async () => {
      await this.api.ipRuleAction('allow', value, note.trim());
      this.newIp.set('');
      this.newNote.set('');
      this.adding.set(false);
    }, `Đã thêm ${value} vào IP an toàn.`);
  }

  async disallow(r: IpRule): Promise<void> {
    const ok = await this.ask()({
      title: 'Bỏ IP an toàn?',
      message: `IP ${r.ip} sẽ có thể bị tự chặn như mọi IP khác.`,
      confirmLabel: 'Bỏ',
    });
    if (ok) await this.run(() => this.api.ipRuleAction('disallow', r.ip), `Đã bỏ ${r.ip} khỏi IP an toàn.`);
  }

  unban(r: IpRule): Promise<void> {
    return this.run(() => this.api.ipRuleAction('unban', r.ip), `Đã mở chặn ${r.ip}.`);
  }

  async unbanAll(): Promise<void> {
    const ok = await this.ask()({
      title: 'Mở chặn tất cả?',
      message: `Mở chặn ${this.banned().length} IP đang bị chặn.`,
      confirmLabel: 'Mở chặn hết',
    });
    if (ok) await this.run(() => this.api.ipRuleAction('unbanAll'), 'Đã mở chặn mọi IP.');
  }

  time(iso: string): string {
    const d = new Date(iso);
    const p = (n: number) => String(n).padStart(2, '0');
    return `${p(d.getHours())}:${p(d.getMinutes())} ${p(d.getDate())}/${p(d.getMonth() + 1)}`;
  }

  left(iso: string | null): string {
    if (!iso) return 'không hết hạn';
    const ms = Date.parse(iso) - Date.now();
    if (ms <= 0) return 'đã hết hạn';
    const h = Math.floor(ms / 3600000);
    const m = Math.ceil((ms % 3600000) / 60000);
    return h ? `còn ${h} giờ ${m} phút` : `còn ${m} phút`;
  }
}
