import { Component, ElementRef, HostListener, OnDestroy, OnInit, computed, inject, signal, viewChild } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { PortfolioService } from '../services/portfolio.service';
import { UpdateService } from '../services/update.service';
import { loadAnime, prefersReducedMotion, useMotion } from '../animations/motion';
import { PlainPipe, RichPipe, stripRich } from '../shared/rich-text';

interface ChatMessage {
  /** id trong database (0 = chưa lưu, vd: tin lỗi hoặc tin đang gửi). */
  id: number;
  role: 'user' | 'model' | 'owner';
  text: string;
  error?: boolean;
  pending?: boolean;
}

const HISTORY_KEY = 'chatbot-history-v2';
const CONVERSATION_KEY = 'chatbot-conversation';
const MAX_INPUT = 1000;
const POLL_OPEN_MS = 10_000; // đang mở khung chat: hỏi tin mới mỗi 10 giây
const POLL_CLOSED_MS = 60_000; // đang thu gọn: mỗi 60 giây (để hiện số tin mới trên nút)

/**
 * Chatbot AI ở góc dưới phải trang chủ. Trình duyệt chỉ gọi /api/chat;
 * server mới giữ GEMINI_API_KEY và tự ghép nội dung trang + 2 file ở /admin cho Gemini.
 * Lịch sử trò chuyện được lưu trên server (admin xem ở /admin → Chatbot AI → Lịch sử trò chuyện).
 * Chủ trang trả lời từ /admin → hiện ở đây là tin nhắn trực tiếp từ chủ trang.
 * Mọi chữ/ảnh trên khung chat sửa ở /admin → Chatbot AI → Giao diện chatbot.
 */
import { EditedImgComponent } from '../shared/edited-img.component';
import { EditTargetDirective } from '../shared/edit-target.directive';
@Component({
  selector: 'app-chatbot',
  imports: [EditTargetDirective, FormsModule, RichPipe, PlainPipe, EditedImgComponent],
  template: `
    @if (open()) {
      <section #panel class="panel glass" appEdit="chatbot" appEditLabel="chatbot" role="dialog" [attr.aria-label]="c().title | plain" [class.raised]="updates.available()">
        <header>
          <span class="avatar">
            @if (avatar()) {
              <app-img [src]="avatar()" fit="cover" [width]="40" [height]="40" />
            } @else {
              {{ initial() }}
            }
          </span>
          <div class="head-text">
            <strong [innerHTML]="c().title | rich"></strong>
            @if (c().subtitle) {
              <small [innerHTML]="c().subtitle | rich"></small>
            }
          </div>
          <button type="button" class="close" (click)="close()" [attr.aria-label]="c().closeLabel | plain" [title]="c().closeLabel | plain">✕</button>
        </header>

        <div #list class="messages" aria-live="polite">
          @if (c().greeting) {
            <p class="msg model" [innerHTML]="c().greeting | rich"></p>
          }
          @for (m of messages(); track $index) {
            @if (m.role === 'user') {
              <p class="msg user" [class.pending]="m.pending">{{ m.text }}</p>
            } @else if (m.role === 'owner') {
              <div class="msg owner">
                <span class="owner-head">
                  <strong [innerHTML]="ownerName() | rich"></strong>
                  @if (c().ownerBadge) {
                    <span class="chip" [innerHTML]="c().ownerBadge | rich"></span>
                  }
                </span>
                <p [innerHTML]="m.text | rich"></p>
              </div>
            } @else {
              <p class="msg model" [class.error]="m.error" [innerHTML]="m.text | rich"></p>
            }
          }
          @if (loading()) {
            <p class="msg model typing" [innerHTML]="c().typingText | rich"></p>
          }
          @if (paused() && !loading() && c().pausedNotice) {
            <p class="notice" [innerHTML]="c().pausedNotice | rich"></p>
          }
          @if (!messages().length && c().suggestions.length) {
            <div class="suggestions">
              @for (s of c().suggestions; track $index) {
                <button type="button" class="chip" (click)="send(stripText(s))" [innerHTML]="s | rich"></button>
              }
            </div>
          }
        </div>

        <form (ngSubmit)="send()">
          <input
            #input
            type="text"
            name="message"
            autocomplete="off"
            [maxlength]="maxInput"
            [placeholder]="c().placeholder | plain"
            [attr.aria-label]="c().placeholder | plain"
            [ngModel]="draft()"
            (ngModelChange)="draft.set($event)"
          />
          <button type="submit" class="btn btn-primary" [disabled]="loading() || !draft().trim()" [innerHTML]="c().sendLabel | rich"></button>
        </form>
      </section>
    } @else {
      <button type="button" class="launcher btn btn-primary keep-pill" appEdit="chatbot" appEditLabel="chatbot" [class.raised]="updates.available()" (click)="toggle()">
        @if (c().launcherIcon) {
          <img [src]="c().launcherIcon" alt="" width="22" height="22" decoding="async" />
        }
        <span [innerHTML]="c().launcherLabel | rich"></span>
        @if (unread()) {
          <span class="badge" [attr.aria-label]="unread() + ' tin mới'">{{ unread() }}</span>
        }
      </button>
    }
  `,
  styles: `
    :host {
      --chat-gap: 24px;
    }
    .launcher,
    .panel {
      position: fixed;
      right: var(--chat-gap);
      bottom: var(--chat-gap);
      z-index: 55;
    }
    /* Khi có thông báo bản cập nhật ở góc dưới phải thì đẩy chatbot lên trên. */
    .launcher.raised,
    .panel.raised {
      bottom: calc(var(--chat-gap) + 84px);
    }
    .launcher {
      padding: 12px 20px;
    }
    .launcher img {
      display: block;
      object-fit: contain;
    }
    .panel {
      display: flex;
      flex-direction: column;
      width: min(380px, calc(100vw - 2 * var(--chat-gap)));
      height: min(560px, calc(100dvh - 2 * var(--chat-gap) - 72px));
      border-color: var(--border-strong);
      box-shadow: var(--glass-shadow), var(--glow);
      background-color: var(--nav-bg);
      overflow: hidden;
    }
    header {
      display: flex;
      align-items: center;
      gap: 12px;
      padding: 14px 14px 14px 16px;
      border-bottom: 1px solid var(--border);
    }
    .avatar {
      flex: none;
      display: grid;
      place-items: center;
      width: 40px;
      height: 40px;
      border-radius: 50%;
      overflow: hidden;
      font-weight: 800;
      color: var(--primary-light);
      background: var(--primary-soft);
      border: 1px solid var(--border-strong);
    }
    .avatar app-img {
      width: 100%;
      height: 100%;
      object-fit: cover;
    }
    .head-text {
      flex: 1;
      display: grid;
      min-width: 0;
      line-height: 1.3;
    }
    .head-text small {
      color: var(--muted);
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .close {
      border: none;
      background: none;
      color: var(--muted);
      font-size: 1rem;
      cursor: pointer;
      padding: 6px;
    }
    .close:hover {
      color: var(--text);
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
      margin: 0;
      max-width: 85%;
      padding: 10px 14px;
      border-radius: 16px;
      white-space: pre-wrap;
      overflow-wrap: anywhere;
      line-height: 1.5;
      font-size: 0.94rem;
    }
    .msg.model {
      align-self: flex-start;
      background: var(--bg-alt);
      border: 1px solid var(--border);
      border-bottom-left-radius: 6px;
    }
    .msg.user {
      align-self: flex-end;
      color: var(--text);
      background: var(--primary-soft);
      border: 1px solid var(--border-strong);
      border-bottom-right-radius: 6px;
    }
    .msg.error {
      color: var(--muted);
    }
    .msg.pending {
      opacity: 0.6;
    }
    /* Tin nhắn trực tiếp từ chủ trang: viền tím sáng để khác với bot */
    .msg.owner {
      align-self: flex-start;
      display: grid;
      gap: 6px;
      border: 1px solid var(--border-strong);
      background: var(--primary-soft);
      box-shadow: var(--hover-glow);
      border-bottom-left-radius: 6px;
    }
    .msg.owner p {
      margin: 0;
    }
    .owner-head {
      display: flex;
      align-items: center;
      gap: 8px;
      flex-wrap: wrap;
      font-size: 0.82rem;
    }
    .owner-head .chip {
      font-size: 0.7rem;
      padding: 1px 8px;
    }
    .notice {
      margin: 0;
      align-self: center;
      text-align: center;
      font-size: 0.8rem;
      color: var(--muted);
    }
    .badge {
      display: grid;
      place-items: center;
      min-width: 22px;
      height: 22px;
      padding: 0 6px;
      border-radius: 999px;
      font-size: 0.75rem;
      font-weight: 800;
      color: var(--primary-deep);
      background: var(--text);
    }
    .typing {
      color: var(--muted);
    }
    .suggestions {
      display: flex;
      flex-wrap: wrap;
      gap: 8px;
      margin-top: 4px;
    }
    .suggestions .chip {
      font: inherit;
      font-size: 0.82rem;
      cursor: pointer;
      text-align: left;
      transition: border-color 0.2s, box-shadow 0.2s;
    }
    .suggestions .chip:hover {
      border-color: var(--border-strong);
      box-shadow: var(--hover-glow);
    }
    form {
      display: flex;
      gap: 8px;
      padding: 12px;
      border-top: 1px solid var(--border);
    }
    input {
      flex: 1;
      min-width: 0;
      padding: 10px 14px;
      border-radius: 12px;
      border: 1px solid var(--border);
      background: var(--surface);
      color: var(--text);
      font: inherit;
      font-size: 16px; /* >= 16px để iPhone không tự phóng to khi gõ */
    }
    input:focus {
      outline: none;
      border-color: var(--border-strong);
      box-shadow: 0 0 0 3px var(--primary-soft);
    }
    form .btn {
      padding: 10px 18px;
    }
    form .btn:disabled {
      opacity: 0.5;
      cursor: default;
    }
    @media (max-width: 720px) {
      :host {
        --chat-gap: 16px;
      }
      .panel {
        height: min(560px, calc(100dvh - 2 * var(--chat-gap)));
      }
      .panel.raised {
        bottom: var(--chat-gap);
      }
    }
  `,
})
export class ChatbotComponent implements OnInit, OnDestroy {
  private readonly portfolio = inject(PortfolioService);
  readonly updates = inject(UpdateService);
  private readonly motion = useMotion();

  readonly c = computed(() => this.portfolio.data().chatbot);
  readonly avatar = computed(() => this.c().avatar || this.portfolio.data().profile.avatar);
  readonly initial = computed(() => (stripRich(this.portfolio.data().profile.name) || '?').trim().charAt(0).toUpperCase());
  readonly ownerName = computed(() => this.portfolio.data().profile.name);
  readonly maxInput = MAX_INPUT;
  readonly stripText = stripRich;

  readonly open = signal(false);
  readonly loading = signal(false);
  readonly draft = signal('');
  readonly messages = signal<ChatMessage[]>(readHistory());
  /** Số tin mới của chủ trang đến lúc khung chat đang thu gọn. */
  readonly unread = signal(0);
  /** Chủ trang đang tự trả lời (bot AI tạm dừng) → hiện thông báo "đã gửi tới chủ trang". */
  readonly paused = signal(false);

  private conversationId = localStorage.getItem(CONVERSATION_KEY) || '';
  private pollTimer?: ReturnType<typeof setTimeout>;
  private polling = false;
  private readonly onVisible = () => {
    if (document.visibilityState === 'visible') this.schedulePoll(0);
  };

  private readonly panel = viewChild<ElementRef<HTMLElement>>('panel');
  private readonly list = viewChild<ElementRef<HTMLElement>>('list');
  private readonly input = viewChild<ElementRef<HTMLInputElement>>('input');

  @HostListener('document:keydown.escape')
  onEscape(): void {
    if (this.open()) this.close();
  }

  ngOnInit(): void {
    if (this.conversationId) this.schedulePoll(0); // khách cũ quay lại → lấy tin chủ trang trả lời khi vắng mặt
    document.addEventListener('visibilitychange', this.onVisible);
  }

  ngOnDestroy(): void {
    clearTimeout(this.pollTimer);
    document.removeEventListener('visibilitychange', this.onVisible);
  }

  toggle(): void {
    this.open.set(true);
    this.unread.set(0);
    this.schedulePoll(POLL_OPEN_MS);
    requestAnimationFrame(() => {
      this.scrollToBottom();
      this.input()?.nativeElement.focus();
      this.animatePanel(true);
    });
  }

  async close(): Promise<void> {
    await this.animatePanel(false);
    this.open.set(false);
    this.schedulePoll(POLL_CLOSED_MS);
  }

  async send(text = this.draft()): Promise<void> {
    const question = text.trim().slice(0, MAX_INPUT);
    if (!question || this.loading()) return;
    this.draft.set('');
    if (!this.conversationId) {
      this.conversationId = newConversationId();
      localStorage.setItem(CONVERSATION_KEY, this.conversationId);
    }
    this.append([{ id: 0, role: 'user', text: question, pending: true }]);
    this.loading.set(true);

    try {
      const res = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ conversationId: this.conversationId, text: question, after: this.lastId() }),
        signal: AbortSignal.timeout(40000),
      });
      const json = res.headers.get('content-type')?.includes('application/json') ? await res.json() : null;
      if (res.ok && Array.isArray(json?.messages)) {
        this.messages.update((list) => list.filter((m) => !m.pending));
        this.append(toMessages(json.messages));
        this.paused.set(Boolean(json.botPaused));
      } else {
        this.markSent();
        this.append([{ id: 0, role: 'model', text: res.status === 429 && json?.error ? json.error : this.c().errorMessage, error: true }]);
      }
    } catch {
      this.markSent();
      this.append([{ id: 0, role: 'model', text: this.c().errorMessage, error: true }]);
    }
    this.loading.set(false);
    this.input()?.nativeElement.focus();
  }

  /** id lớn nhất đã có → chỉ hỏi server các tin mới hơn. */
  private lastId(): number {
    return this.messages().reduce((max, m) => Math.max(max, m.id), 0);
  }

  private markSent(): void {
    this.messages.update((list) => list.map((m) => (m.pending ? { ...m, pending: false } : m)));
  }

  /** Thêm tin mới (bỏ tin trùng id), lưu vào máy khách để lần sau mở trang hiện ngay. */
  private append(items: ChatMessage[]): void {
    if (!items.length) return;
    const known = new Set(this.messages().filter((m) => m.id).map((m) => m.id));
    const fresh = items.filter((m) => !m.id || !known.has(m.id));
    if (!fresh.length) return;
    this.messages.update((list) => [...list, ...fresh]);
    try {
      localStorage.setItem(HISTORY_KEY, JSON.stringify(this.messages().filter((m) => !m.error && !m.pending).slice(-50)));
    } catch {
      /* hết chỗ lưu → bỏ qua */
    }
    requestAnimationFrame(() => {
      this.scrollToBottom();
      this.animateLastMessage();
    });
  }

  /** Hỏi server có tin mới không (chủ trang trả lời từ /admin). Chỉ chạy khi tab đang hiển thị. */
  private schedulePoll(delay: number): void {
    clearTimeout(this.pollTimer);
    if (!this.conversationId) return;
    this.pollTimer = setTimeout(() => this.poll(), delay);
  }

  private async poll(): Promise<void> {
    if (this.polling || document.visibilityState !== 'visible' || this.loading()) {
      this.schedulePoll(this.open() ? POLL_OPEN_MS : POLL_CLOSED_MS);
      return;
    }
    this.polling = true;
    try {
      const res = await fetch(`/api/chat?c=${encodeURIComponent(this.conversationId)}&after=${this.lastId()}`, {
        cache: 'no-store',
        signal: AbortSignal.timeout(15000),
      });
      if (res.ok) {
        const json = await res.json();
        const items = toMessages(Array.isArray(json?.messages) ? json.messages : []);
        const before = this.lastId();
        this.append(items);
        const ownerNew = items.filter((m) => m.role === 'owner' && m.id > before).length;
        if (ownerNew) {
          this.paused.set(true);
          if (!this.open()) this.unread.update((n) => n + ownerNew);
        }
      }
    } catch {
      /* mạng lỗi → thử lại lần sau */
    } finally {
      this.polling = false;
      this.schedulePoll(this.open() ? POLL_OPEN_MS : POLL_CLOSED_MS);
    }
  }

  private scrollToBottom(): void {
    const el = this.list()?.nativeElement;
    if (el) el.scrollTop = el.scrollHeight;
  }

  /** Mở/đóng khung chat (anime.js, chỉ animate transform + opacity). */
  private async animatePanel(show: boolean): Promise<void> {
    const el = this.panel()?.nativeElement;
    if (!el || prefersReducedMotion()) return;
    const { animate } = await loadAnime();
    if (this.motion.destroyed) return;
    const anim = this.motion.add(
      animate(el, {
        opacity: show ? [0, 1] : [1, 0],
        translateY: show ? [24, 0] : [0, 16],
        scale: show ? [0.96, 1] : [1, 0.97],
        duration: show ? 320 : 180,
        ease: show ? 'outQuart' : 'inQuad',
      }),
    );
    if (!show) await anim.then(() => undefined);
  }

  private async animateLastMessage(): Promise<void> {
    const el = this.list()?.nativeElement.querySelector<HTMLElement>('.msg:last-of-type');
    if (!el || prefersReducedMotion()) return;
    const { animate } = await loadAnime();
    if (this.motion.destroyed) return;
    this.motion.add(animate(el, { opacity: [0, 1], translateY: [8, 0], duration: 260, ease: 'outQuad' }));
  }
}

function readHistory(): ChatMessage[] {
  try {
    const saved = JSON.parse(localStorage.getItem(HISTORY_KEY) || '[]');
    return Array.isArray(saved) ? toMessages(saved) : [];
  } catch {
    return [];
  }
}

function toMessages(raw: unknown[]): ChatMessage[] {
  return raw
    .filter((m: any) => ['user', 'model', 'owner'].includes(m?.role) && typeof m.text === 'string')
    .map((m: any) => ({
      id: Number(m.id) || 0,
      role: m.role,
      text: m.role === 'model' ? plainText(m.text) : m.text,
    }));
}

function newConversationId(): string {
  if (typeof crypto.randomUUID === 'function') return crypto.randomUUID();
  const b = crypto.getRandomValues(new Uint8Array(16));
  b[6] = (b[6] & 0x0f) | 0x40;
  b[8] = (b[8] & 0x3f) | 0x80;
  const h = [...b].map((x) => x.toString(16).padStart(2, '0')).join('');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

/** Bỏ ký hiệu Markdown không hỗ trợ (# tiêu đề, "* " đầu dòng). **đậm** và *nghiêng* vẫn được hiển thị. */
function plainText(text: string): string {
  return text
    .replace(/^#{1,6}\s+/gm, '')
    .replace(/^\s*\*\s+/gm, '- ')
    .trim();
}
