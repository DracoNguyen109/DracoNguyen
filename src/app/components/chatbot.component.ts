import { Component, ElementRef, HostListener, computed, inject, signal, viewChild } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { PortfolioService } from '../services/portfolio.service';
import { UpdateService } from '../services/update.service';
import { loadAnime, prefersReducedMotion, useMotion } from '../animations/motion';
import { PlainPipe, RichPipe, stripRich } from '../shared/rich-text';

interface ChatMessage {
  role: 'user' | 'model';
  text: string;
  error?: boolean;
}

const STORAGE_KEY = 'chatbot-history';
const MAX_INPUT = 1000;

/**
 * Chatbot AI ở góc dưới phải trang chủ. Trình duyệt chỉ gọi /api/chat;
 * server mới giữ GEMINI_API_KEY và tự ghép nội dung trang + 2 file ở /admin cho Gemini.
 * Mọi chữ/ảnh trên khung chat sửa ở /admin → Chatbot AI → Giao diện chatbot.
 */
@Component({
  selector: 'app-chatbot',
  imports: [FormsModule, RichPipe, PlainPipe],
  template: `
    @if (open()) {
      <section #panel class="panel glass" role="dialog" [attr.aria-label]="c().title | plain" [class.raised]="updates.available()">
        <header>
          <span class="avatar">
            @if (avatar()) {
              <img [src]="avatar()" alt="" width="40" height="40" decoding="async" />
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
              <p class="msg user">{{ m.text }}</p>
            } @else {
              <p class="msg model" [class.error]="m.error" [innerHTML]="m.text | rich"></p>
            }
          }
          @if (loading()) {
            <p class="msg model typing" [innerHTML]="c().typingText | rich"></p>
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
      <button type="button" class="launcher btn btn-primary" [class.raised]="updates.available()" (click)="toggle()">
        @if (c().launcherIcon) {
          <img [src]="c().launcherIcon" alt="" width="22" height="22" decoding="async" />
        }
        <span [innerHTML]="c().launcherLabel | rich"></span>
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
    .avatar img {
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
export class ChatbotComponent {
  private readonly portfolio = inject(PortfolioService);
  readonly updates = inject(UpdateService);
  private readonly motion = useMotion();

  readonly c = computed(() => this.portfolio.data().chatbot);
  readonly avatar = computed(() => this.c().avatar || this.portfolio.data().profile.avatar);
  readonly initial = computed(() => (stripRich(this.portfolio.data().profile.name) || '?').trim().charAt(0).toUpperCase());
  readonly maxInput = MAX_INPUT;
  readonly stripText = stripRich;

  readonly open = signal(false);
  readonly loading = signal(false);
  readonly draft = signal('');
  readonly messages = signal<ChatMessage[]>(readHistory());

  private readonly panel = viewChild<ElementRef<HTMLElement>>('panel');
  private readonly list = viewChild<ElementRef<HTMLElement>>('list');
  private readonly input = viewChild<ElementRef<HTMLInputElement>>('input');

  @HostListener('document:keydown.escape')
  onEscape(): void {
    if (this.open()) this.close();
  }

  toggle(): void {
    this.open.set(true);
    requestAnimationFrame(() => {
      this.scrollToBottom();
      this.input()?.nativeElement.focus();
      this.animatePanel(true);
    });
  }

  async close(): Promise<void> {
    await this.animatePanel(false);
    this.open.set(false);
  }

  async send(text = this.draft()): Promise<void> {
    const question = text.trim().slice(0, MAX_INPUT);
    if (!question || this.loading()) return;
    this.draft.set('');
    this.push({ role: 'user', text: question });
    this.loading.set(true);

    let reply: ChatMessage;
    try {
      const history = this.messages()
        .filter((m) => !m.error)
        .map(({ role, text }) => ({ role, text }));
      const res = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ messages: history }),
        signal: AbortSignal.timeout(40000),
      });
      const json = res.headers.get('content-type')?.includes('application/json') ? await res.json() : null;
      reply =
        res.ok && json?.reply
          ? { role: 'model', text: plainText(json.reply) }
          : { role: 'model', text: res.status === 429 && json?.error ? json.error : this.c().errorMessage, error: true };
    } catch {
      reply = { role: 'model', text: this.c().errorMessage, error: true };
    }
    this.loading.set(false);
    this.push(reply);
    this.input()?.nativeElement.focus();
  }

  private push(message: ChatMessage): void {
    this.messages.update((list) => [...list, message]);
    try {
      sessionStorage.setItem(STORAGE_KEY, JSON.stringify(this.messages().filter((m) => !m.error).slice(-30)));
    } catch {
      /* hết chỗ lưu → bỏ qua */
    }
    requestAnimationFrame(() => {
      this.scrollToBottom();
      this.animateLastMessage();
    });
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
    const saved = JSON.parse(sessionStorage.getItem(STORAGE_KEY) || '[]');
    return Array.isArray(saved)
      ? saved.filter((m) => (m?.role === 'user' || m?.role === 'model') && typeof m.text === 'string')
      : [];
  } catch {
    return [];
  }
}

/** Bỏ ký hiệu Markdown không hỗ trợ (# tiêu đề, "* " đầu dòng). **đậm** và *nghiêng* vẫn được hiển thị. */
function plainText(text: string): string {
  return text
    .replace(/^#{1,6}\s+/gm, '')
    .replace(/^\s*\*\s+/gm, '- ')
    .trim();
}
