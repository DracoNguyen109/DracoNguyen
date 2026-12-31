import { Component, ElementRef, OnDestroy, OnInit, computed, inject, input, signal, viewChild } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { AdminApiService, ChatConversation, ChatMessageRow } from '../../services/admin-api.service';
import { PortfolioService } from '../../services/portfolio.service';
import { RichPipe } from '../../shared/rich-text';

const POLL_MS = 15_000;

/**
 * /admin → Chat → Tin nhắn.
 * Xem từng cuộc trò chuyện của khách với chatbot, trả lời trực tiếp (khách thấy là tin từ chủ trang),
 * tạm dừng/bật lại bot AI cho từng cuộc, xoá cuộc trò chuyện.
 */
@Component({
  selector: 'app-chat-inbox',
  imports: [FormsModule, RichPipe],
  template: `
    <div class="inbox" [class.has-active]="activeId()">
      <aside class="list glass">
        <div class="list-head">
          <span class="eyebrow">{{ conversations().length }} cuộc trò chuyện</span>
          <button type="button" class="link" (click)="refresh()" [disabled]="loadingList()">Làm mới</button>
        </div>
        @if (error()) {
          <p class="error">{{ error() }}</p>
        }
        @if (!conversations().length && !loadingList() && !error()) {
          <p class="empty">Chưa có ai nhắn tin.</p>
        }
        @for (c of conversations(); track c.id) {
          <button type="button" class="conv" [class.active]="c.id === activeId()" [class.unread]="c.unread_admin > 0" (click)="open(c.id)">
            <span class="conv-top">
              <strong>{{ label(c) }}</strong>
              <small>{{ timeAgo(c.updated_at) }}</small>
            </span>
            <span class="preview">{{ rolePrefix(c.last_role) }}{{ c.last_message }}</span>
            <span class="conv-meta">
              <small>{{ c.message_count }} tin</small>
              @if (c.bot_paused) {
                <span class="chip">Bạn đang trả lời</span>
              }
              @if (c.unread_admin > 0) {
                <span class="count">{{ c.unread_admin }}</span>
              }
            </span>
          </button>
        }
      </aside>

      <section class="thread glass">
        @if (active(); as c) {
          <header>
            <button type="button" class="link back" (click)="activeId.set(null)">← Danh sách</button>
            <div class="thread-title">
              <strong>{{ label(c) }}</strong>
              <small>Bắt đầu {{ fullTime(c.created_at) }}</small>
            </div>
            <button type="button" class="btn btn-outline bot-toggle" [class.on]="!botPaused() && !allOff()" (click)="toggleBot()" [disabled]="busy()"
              title="Khi tạm dừng, bot AI không tự trả lời cuộc trò chuyện này nữa">
              <span class="dot"></span>Bot AI: {{ allOff() ? 'Đang tắt hết' : botPaused() ? 'Đang tạm dừng' : 'Đang trả lời' }}
            </button>
            <button type="button" class="btn btn-outline danger" (click)="remove()" [disabled]="busy()">Xoá</button>
          </header>

          <div #scroller class="messages">
            @for (m of messages(); track m.id) {
              <div class="msg" [class]="'msg ' + m.role">
                <span class="who">{{ roleLabel(m.role) }} · {{ fullTime(m.created_at) }}</span>
                @if (m.role === 'user') {
                  <p>{{ m.text }}</p>
                } @else {
                  <p [innerHTML]="m.text | rich"></p>
                }
              </div>
            }
            @if (loadingThread() && !messages().length) {
              <p class="empty">Đang tải...</p>
            }
          </div>

          <form class="reply" (ngSubmit)="send()">
            <textarea
              name="reply"
              rows="3"
              maxlength="4000"
              placeholder="Trả lời trực tiếp với tư cách {{ ownerName() }}..."
              title="Ctrl+Enter để gửi, Ctrl+B/I/U để định dạng"
              [ngModel]="draft()"
              (ngModelChange)="draft.set($event)"
              (keydown.control.enter)="send()"
              (keydown.meta.enter)="send()"
            ></textarea>
            <div class="reply-foot">
              <small>Khách sẽ thấy tin này là tin trực tiếp từ bạn. Bot AI sẽ tự tạm dừng ở cuộc trò chuyện này.</small>
              <button type="submit" class="btn btn-primary" [disabled]="busy() || !draft().trim()">Gửi trả lời</button>
            </div>
          </form>
        } @else {
          <p class="empty center">Chọn một cuộc trò chuyện để xem.</p>
        }
      </section>
    </div>
  `,
  styles: `
    .inbox {
      display: grid;
      grid-template-columns: minmax(240px, 320px) 1fr;
      gap: 16px;
      margin-top: 20px;
      height: calc(100dvh - 190px);
      min-height: 480px;
    }
    .list,
    .thread {
      display: flex;
      flex-direction: column;
      min-height: 0;
      overflow: hidden;
    }
    .list {
      overflow-y: auto;
      padding: 10px;
      gap: 6px;
    }
    .list-head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      padding: 4px 6px 8px;
    }
    .link {
      border: none;
      background: none;
      color: var(--primary-hover);
      font: inherit;
      font-size: 0.85rem;
      cursor: pointer;
      padding: 4px;
    }
    .conv {
      display: grid;
      gap: 4px;
      width: 100%;
      text-align: left;
      padding: 10px 12px;
      border-radius: 12px;
      border: 1px solid transparent;
      background: none;
      color: var(--text);
      font: inherit;
      cursor: pointer;
      transition: border-color 0.2s, background-color 0.2s;
    }
    .conv:hover {
      border-color: var(--border);
      background: var(--bg-alt);
    }
    .conv.active {
      border-color: var(--border-strong);
      background: var(--primary-soft);
    }
    .conv-top,
    .conv-meta {
      display: flex;
      align-items: center;
      gap: 8px;
    }
    .conv-top strong {
      flex: 1;
      font-size: 0.92rem;
    }
    .conv.unread .conv-top strong::after {
      content: ' ●';
      color: var(--primary-light);
    }
    small {
      color: var(--muted);
      font-size: 0.76rem;
    }
    .preview {
      font-size: 0.84rem;
      color: var(--muted);
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .conv.unread .preview {
      color: var(--text);
    }
    .chip {
      font-size: 0.68rem;
      padding: 1px 8px;
    }
    .count {
      margin-left: auto;
      min-width: 20px;
      height: 20px;
      padding: 0 6px;
      border-radius: 999px;
      display: grid;
      place-items: center;
      font-size: 0.72rem;
      font-weight: 800;
      background: var(--primary);
      color: var(--text);
    }
    .thread header {
      display: flex;
      align-items: center;
      gap: 10px;
      flex-wrap: wrap;
      padding: 14px 16px;
      border-bottom: 1px solid var(--border);
    }
    .thread-title {
      flex: 1;
      display: grid;
      min-width: 140px;
    }
    .back {
      display: none;
    }
    .thread header .btn {
      padding: 8px 14px;
      font-size: 0.85rem;
    }
    .bot-toggle .dot {
      width: 8px;
      height: 8px;
      border-radius: 50%;
      background: var(--warning);
    }
    .bot-toggle.on .dot {
      background: var(--primary-light);
      box-shadow: var(--glow);
    }
    .danger {
      color: var(--danger);
    }
    .messages {
      flex: 1;
      overflow-y: auto;
      overscroll-behavior: contain;
      display: flex;
      flex-direction: column;
      gap: 10px;
      padding: 16px;
    }
    .msg {
      max-width: 80%;
      padding: 8px 12px;
      border-radius: 14px;
      border: 1px solid var(--border);
      background: var(--bg-alt);
    }
    .msg p {
      margin: 2px 0 0;
      white-space: pre-wrap;
      overflow-wrap: anywhere;
      font-size: 0.92rem;
      line-height: 1.5;
    }
    .msg .who {
      font-size: 0.72rem;
      color: var(--muted);
    }
    .msg.user {
      align-self: flex-start;
    }
    .msg.model {
      align-self: flex-end;
    }
    .msg.owner {
      align-self: flex-end;
      border-color: var(--border-strong);
      background: var(--primary-soft);
    }
    .reply {
      display: grid;
      gap: 8px;
      padding: 12px 16px 16px;
      border-top: 1px solid var(--border);
    }
    .reply textarea {
      width: 100%;
      resize: vertical;
      padding: 10px 14px;
      border-radius: 12px;
      border: 1px solid var(--border);
      background: var(--surface);
      color: var(--text);
      font: inherit;
    }
    .reply textarea:focus {
      outline: none;
      border-color: var(--border-strong);
      box-shadow: 0 0 0 3px var(--primary-soft);
    }
    .reply-foot {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      flex-wrap: wrap;
    }
    .empty {
      color: var(--muted);
      padding: 12px;
      font-size: 0.9rem;
    }
    .center {
      margin: auto;
    }
    .error {
      color: var(--danger);
      font-size: 0.86rem;
      padding: 0 6px;
    }
    @media (max-width: 860px) {
      .inbox {
        grid-template-columns: 1fr;
        height: auto;
      }
      .inbox.has-active .list {
        display: none;
      }
      .inbox:not(.has-active) .thread {
        display: none;
      }
      .thread {
        height: calc(100dvh - 170px);
      }
      /* điện thoại: chữ ≥ 16px để iPhone không tự phóng to khi bấm vào ô */
      .reply textarea {
        font-size: 16px;
      }
      .back {
        display: inline;
      }
    }
    /* admin điện thoại: vừa khoảng giữa thanh trên (60px) và thanh tab ở đáy */
    :host-context(.m-admin) .inbox { margin-top: 0; }
    :host-context(.m-admin) .thread { height: calc(100dvh - 60px - 62px - env(safe-area-inset-bottom) - 32px); }
  `,
})
export class ChatInboxComponent implements OnInit, OnDestroy {
  private readonly api = inject(AdminApiService);
  private readonly portfolio = inject(PortfolioService);
  /** Hộp xác nhận của trang admin (không dùng confirm() của trình duyệt). */
  readonly ask = input.required<(o: { title: string; message: string; confirmLabel?: string }) => Promise<boolean>>();
  /** Thông báo nhỏ của trang admin. */
  readonly notify = input.required<(text: string, error?: boolean) => void>();

  readonly conversations = signal<ChatConversation[]>([]);
  /** "Tên - số phiên" (vd "Toại Công - 100031"); trùng tên vẫn phân biệt bằng số. Khách cũ chưa nhập tên = "Khách". */
  label(c: ChatConversation): string {
    const num = c.seq ? String(c.seq) : '#' + c.id.slice(0, 6);
    return `${c.name?.trim() || 'Khách'} - ${num}`;
  }
  readonly activeId = signal<string | null>(null);
  readonly active = computed(() => this.conversations().find((c) => c.id === this.activeId()) ?? null);
  readonly messages = signal<ChatMessageRow[]>([]);
  readonly botPaused = signal(false);
  /** Bot đang bị tắt cho mọi cuộc trò chuyện (nút ở Chat → Chatbot). */
  readonly allOff = computed(() => Boolean(this.portfolio.data().chatbot.botOff));
  readonly draft = signal('');
  readonly busy = signal(false);
  readonly loadingList = signal(false);
  readonly loadingThread = signal(false);
  readonly error = signal('');
  readonly ownerName = computed(() => this.portfolio.data().profile.name.replace(/\*\*|__|\*/g, ''));

  private readonly scroller = viewChild<ElementRef<HTMLElement>>('scroller');
  private timer?: ReturnType<typeof setInterval>;
  private readonly onVisible = () => {
    if (document.visibilityState === 'visible') this.tick();
  };

  ngOnInit(): void {
    this.refresh();
    this.timer = setInterval(() => this.tick(), POLL_MS);
    document.addEventListener('visibilitychange', this.onVisible);
  }

  ngOnDestroy(): void {
    clearInterval(this.timer);
    document.removeEventListener('visibilitychange', this.onVisible);
  }

  /** Tự cập nhật khi tab đang hiển thị: danh sách + cuộc trò chuyện đang mở. */
  private tick(): void {
    if (document.visibilityState !== 'visible' || this.busy()) return;
    this.refresh(true);
    const id = this.activeId();
    if (id) this.loadThread(id, true);
  }

  async refresh(silent = false): Promise<void> {
    if (!silent) this.loadingList.set(true);
    try {
      this.conversations.set(await this.api.listChats());
      this.error.set('');
    } catch (e) {
      this.error.set(e instanceof Error ? e.message : String(e));
    } finally {
      this.loadingList.set(false);
    }
  }

  async open(id: string): Promise<void> {
    this.activeId.set(id);
    this.messages.set([]);
    this.draft.set('');
    await this.loadThread(id);
  }

  private async loadThread(id: string, silent = false): Promise<void> {
    if (!silent) this.loadingThread.set(true);
    try {
      const res = await this.api.getChat(id);
      if (this.activeId() !== id) return;
      const changed = res.messages.length !== this.messages().length;
      this.messages.set(res.messages);
      this.botPaused.set(res.botPaused);
      // Đã đọc → bỏ dấu chưa đọc ở danh sách + giảm số trên menu.
      const conv = this.conversations().find((c) => c.id === id);
      if (conv?.unread_admin) {
        this.api.chatUnread.update((n) => Math.max(0, n - conv.unread_admin));
        this.conversations.update((list) => list.map((c) => (c.id === id ? { ...c, unread_admin: 0 } : c)));
      }
      if (changed) this.scrollToBottom();
    } catch (e) {
      if (!silent) this.notify()(e instanceof Error ? e.message : String(e), true);
    } finally {
      this.loadingThread.set(false);
    }
  }

  async send(): Promise<void> {
    const id = this.activeId();
    const text = this.draft().trim();
    if (!id || !text || this.busy()) return;
    this.busy.set(true);
    try {
      const res = await this.api.replyChat(id, text);
      this.draft.set('');
      this.messages.update((list) => [...list, res.message]);
      this.botPaused.set(res.botPaused);
      this.conversations.update((list) =>
        list.map((c) =>
          c.id === id ? { ...c, last_message: text, last_role: 'owner', message_count: c.message_count + 1, bot_paused: res.botPaused, updated_at: new Date().toISOString() } : c,
        ),
      );
      this.scrollToBottom();
    } catch (e) {
      this.notify()(e instanceof Error ? e.message : String(e), true);
    } finally {
      this.busy.set(false);
    }
  }

  async toggleBot(): Promise<void> {
    const id = this.activeId();
    if (!id) return;
    const next = !this.botPaused();
    this.busy.set(true);
    try {
      await this.api.setBotPaused(id, next);
      this.botPaused.set(next);
      this.conversations.update((list) => list.map((c) => (c.id === id ? { ...c, bot_paused: next } : c)));
      this.notify()(next ? 'Đã tạm dừng bot AI ở cuộc trò chuyện này.' : 'Bot AI sẽ tiếp tục trả lời cuộc trò chuyện này.');
    } catch (e) {
      this.notify()(e instanceof Error ? e.message : String(e), true);
    } finally {
      this.busy.set(false);
    }
  }

  async remove(): Promise<void> {
    const c = this.active();
    if (!c) return;
    const ok = await this.ask()({
      title: 'Xoá cuộc trò chuyện?',
      message: `Xoá vĩnh viễn cuộc trò chuyện với ${this.label(c)} (${c.message_count} tin). Không thể hoàn tác.`,
      confirmLabel: 'Xoá',
    });
    if (!ok) return;
    this.busy.set(true);
    try {
      await this.api.deleteChat(c.id);
      this.api.chatUnread.update((n) => Math.max(0, n - c.unread_admin));
      this.conversations.update((list) => list.filter((x) => x.id !== c.id));
      this.activeId.set(null);
      this.notify()('Đã xoá cuộc trò chuyện.');
    } catch (e) {
      this.notify()(e instanceof Error ? e.message : String(e), true);
    } finally {
      this.busy.set(false);
    }
  }

  roleLabel(role: ChatMessageRow['role']): string {
    return role === 'user' ? 'Khách' : role === 'owner' ? `${this.ownerName()} (bạn)` : 'Bot AI';
  }

  rolePrefix(role: ChatMessageRow['role']): string {
    return role === 'user' ? '' : role === 'owner' ? 'Bạn: ' : 'Bot: ';
  }

  timeAgo(iso: string): string {
    const diff = (Date.now() - new Date(iso).getTime()) / 1000;
    if (diff < 60) return 'vừa xong';
    if (diff < 3600) return `${Math.floor(diff / 60)} phút trước`;
    if (diff < 86400) return `${Math.floor(diff / 3600)} giờ trước`;
    return this.fullTime(iso);
  }

  fullTime(iso: string): string {
    return new Date(iso).toLocaleString('vi-VN', { hour: '2-digit', minute: '2-digit', day: '2-digit', month: '2-digit' });
  }

  private scrollToBottom(): void {
    requestAnimationFrame(() => {
      const el = this.scroller()?.nativeElement;
      if (el) el.scrollTop = el.scrollHeight;
    });
  }
}
