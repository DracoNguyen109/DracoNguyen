import { Component, effect, inject, input, signal, untracked } from '@angular/core';
import { AdminApiService, ClientFlag } from '../../services/admin-api.service';
import { driveImageUrl } from '../../shared/drive';

type AskFn = (o: { title: string; message: string; confirmLabel?: string }) => Promise<boolean>;

/** /admin → Khách hàng → 1 khách: ảnh / video khách đã gắn cờ trong kho ảnh (kèm ghi chú), gỡ được. */
@Component({
  selector: 'app-client-flags',
  host: { '[class.grid]': 'grid()' },
  template: `
    <div class="flags">
      <div class="head">
        <span class="muted">
          @if (state() === 'loading') {
            Đang tải...
          } @else if (state() === 'error') {
            {{ error() }}
          } @else {
            {{ flags().length }} ảnh đã gắn cờ
          }
        </span>
        <button type="button" class="btn btn-outline small reload" (click)="load()" [disabled]="!code().trim()">Tải lại</button>
      </div>
      @if (flags().length) {
        <ul class="list">
          @for (f of flags(); track f.id) {
            <li class="item">
              <a class="thumb" [href]="'https://drive.google.com/file/d/' + f.id + '/view'" target="_blank" rel="noopener noreferrer" title="Mở trên Google Drive">
                <img [src]="thumb(f.id)" [alt]="f.name" width="96" height="72" loading="lazy" decoding="async" />
                @if (f.kind === 'video') {
                  <span class="badge">video</span>
                }
              </a>
              <div class="info">
                <strong>{{ f.name || f.id }}</strong>
                @if (f.folder) {
                  <span class="muted">{{ f.folder }}</span>
                }
                @if (f.note) {
                  <p class="note">{{ f.note }}</p>
                }
              </div>
              <button type="button" class="btn btn-outline small remove" (click)="remove(f)">{{ grid() ? 'Gỡ cờ' : 'Gỡ' }}</button>
            </li>
          }
        </ul>
      }
    </div>
  `,
  styles: `
    .flags { display: grid; gap: 12px; }
    .head { display: flex; align-items: center; justify-content: space-between; gap: 12px; }
    .muted { color: var(--muted); font-size: 0.88rem; }
    .small { padding: 6px 14px; font-size: 0.85rem; }
    .list { list-style: none; margin: 0; padding: 0; display: grid; gap: 10px; max-height: 520px; overflow: auto; }
    .item {
      display: grid;
      grid-template-columns: 96px 1fr auto;
      gap: 12px;
      align-items: center;
      padding: 8px;
      border: 1px solid var(--border);
      border-radius: 12px;
      background: var(--surface);
    }
    .thumb { position: relative; display: block; width: 96px; height: 72px; border-radius: 8px; overflow: hidden; background: var(--bg); }
    .thumb img { width: 100%; height: 100%; object-fit: cover; display: block; }
    .badge { position: absolute; left: 4px; bottom: 4px; padding: 1px 6px; border-radius: 6px; background: var(--overlay); color: var(--text); font-size: 0.7rem; }
    .info { display: grid; gap: 2px; min-width: 0; }
    .info strong { overflow-wrap: anywhere; font-size: 0.92rem; }
    .note { margin: 4px 0 0; white-space: pre-wrap; color: var(--primary-light); font-size: 0.88rem; }
    /* Kiểu lưới 2 cột (admin điện thoại) */
    :host(.grid) .list { grid-template-columns: 1fr 1fr; gap: 10px; max-height: none; overflow: visible; }
    :host(.grid) .item { display: flex; flex-direction: column; align-items: stretch; gap: 0; padding: 0; border-radius: 14px; overflow: hidden; }
    :host(.grid) .thumb { width: 100%; height: auto; aspect-ratio: 4 / 3; border-radius: 0; }
    :host(.grid) .info { padding: 8px 10px 2px; }
    :host(.grid) .info strong { font-size: 0.85rem; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    :host(.grid) .info .muted { display: none; }
    :host(.grid) .note { font-size: 0.8rem; display: -webkit-box; -webkit-line-clamp: 3; -webkit-box-orient: vertical; overflow: hidden; }
    :host(.grid) .remove { align-self: flex-start; margin: 4px 0 6px; padding: 8px 10px; border: 0; background: none; color: var(--danger); font-size: 0.85rem; }
    :host(.grid) .reload { padding: 6px 0; border: 0; background: none; color: var(--primary-light); }
    :host(.grid) .head .muted { font-size: 0.9rem; }
    @media (max-width: 560px) {
      :host(:not(.grid)) .item { grid-template-columns: 72px 1fr; }
      :host(:not(.grid)) .thumb { width: 72px; height: 54px; }
      :host(:not(.grid)) .item .btn { grid-column: 1 / -1; justify-self: start; }
    }
  `,
})
export class ClientFlagsComponent {
  private readonly api = inject(AdminApiService);
  readonly code = input<string>('');
  readonly ask = input<AskFn | null>(null);
  /** Kiểu lưới 2 cột (admin điện thoại). */
  readonly grid = input(false);
  readonly flags = signal<ClientFlag[]>([]);
  readonly state = signal<'idle' | 'loading' | 'error'>('idle');
  readonly error = signal('');
  private timer: ReturnType<typeof setTimeout> | undefined;

  constructor() {
    // Đổi mã (đang gõ) → đợi 0.6 giây rồi mới tải lại.
    effect(() => {
      this.code();
      untracked(() => {
        clearTimeout(this.timer);
        this.timer = setTimeout(() => this.load(), 600);
      });
    });
  }

  thumb(id: string): string {
    return driveImageUrl(id, 200);
  }

  async load(): Promise<void> {
    const code = this.code().trim();
    if (!code) {
      this.flags.set([]);
      this.state.set('idle');
      return;
    }
    this.state.set('loading');
    try {
      const flags = await this.api.listFlags(code);
      if (code !== this.code().trim()) return;
      this.flags.set(flags);
      this.state.set('idle');
    } catch (e) {
      if (code !== this.code().trim()) return;
      const msg = (e as Error).message;
      // Mã mới chưa lưu thì server chưa biết mã này.
      this.error.set(/Không tìm thấy mã/.test(msg) ? 'Chưa có (mã chưa lưu hoặc chưa có ảnh gắn cờ).' : msg);
      this.flags.set([]);
      this.state.set('error');
    }
  }

  async remove(f: ClientFlag): Promise<void> {
    const ask = this.ask();
    if (ask && !(await ask({ title: 'Gỡ cờ ảnh này?', message: `"${f.name || f.id}" sẽ không còn trong danh sách ảnh khách đã gắn cờ.`, confirmLabel: 'Gỡ cờ' }))) return;
    try {
      this.flags.set(await this.api.removeFlags(this.code().trim(), [f.id]));
    } catch (e) {
      this.error.set((e as Error).message);
      this.state.set('error');
    }
  }
}
