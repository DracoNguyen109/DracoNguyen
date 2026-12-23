import { Component, ElementRef, HostListener, OnDestroy, OnInit, computed, effect, inject, signal, untracked, viewChild } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { PortfolioService } from '../services/portfolio.service';
import { UpdateService } from '../services/update.service';
import { loadAnime, loadGsap, prefersReducedMotion, useMotion } from '../animations/motion';
import { coverHole, introNavShow, onIntroNav } from '../shared/hole-camera';
import { pageLocked } from '../shared/page-transition';
import { useMobileUi } from '../shared/orbit';
import { coverOn } from '../shared/cover';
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
/** Khách đã từng mở khung chat trên máy này → nút mở chỉ còn vòng tròn ảnh đại diện. */
const OPENED_KEY = 'chatbot-opened';
/** Tên khách đã nhập (bắt buộc trước khi chat). */
const NAME_KEY = 'chatbot-name';
const MAX_NAME = 40;
const MAX_INPUT = 1000;
const POLL_OPEN_MS = 10_000; // đang mở khung chat: hỏi tin mới mỗi 10 giây
const POLL_CLOSED_MS = 60_000; // đang thu gọn: mỗi 60 giây (để hiện số tin mới trên nút)

/**
 * "Chat với Draco" ở góc dưới phải: nơi khách nhắn tin cho Draco trên web. Bot AI trả lời giúp cho tới khi Draco trả lời
 * từ /admin (bot tự tạm dừng); khách nói muốn nhắn trực tiếp với Draco thì server cũng tạm dừng bot (api/chat.js, HANDOFF).
 * Đầu khung chat có 2 nút Messenger / Zalo (link của booking) để liên hệ nhanh. Lời chào chỉ hiện khi mở khung chat.
 * Trình duyệt chỉ gọi /api/chat;
 * server mới giữ GEMINI_API_KEY và tự ghép nội dung trang + 2 file ở /admin cho Gemini.
 * Lịch sử trò chuyện được lưu trên server (admin xem ở /admin → Chatbot AI → Lịch sử trò chuyện).
 * Chủ trang trả lời từ /admin → hiện ở đây là tin nhắn trực tiếp từ chủ trang.
 * Ảnh đại diện trợ lý (dùng chung cho nút mở + khung chat), lời chào, gợi ý sửa ở /admin → Chatbot AI → Giao diện chatbot.
 * - Nút mở: nửa viên nang dính mép phải màn hình, trượt từ phải vào; lần đầu chỉ hiện SAU khi chữ hero đã hiện xong.
 * - Không bị khoá lúc chuyển cảnh: khi lớp .page-lock đang phủ thì nút + khung chat nổi lên trên lớp đó.
 * - Điện thoại: khung chat gần kín màn hình, nền web phía sau tối lại, không bấm / cuộn được và mọi chuyển động tạm dừng.
 */
import { EditedImgComponent } from '../shared/edited-img.component';
import { EditTargetDirective } from '../shared/edit-target.directive';
@Component({
  selector: 'app-chatbot',
  imports: [EditTargetDirective, FormsModule, RichPipe, PlainPipe, EditedImgComponent],
  template: `
    @if (open()) {
      @if (mobile()) {
        <div #backdrop class="backdrop" (click)="close()"></div>
      }
      <section #panel class="panel glass" [class.asking]="!name()" appEdit="chatbot" appEditLabel="chatbot" role="dialog" [attr.aria-modal]="mobile() || null" [class.over-lock]="locked()" [attr.aria-label]="c().title | plain" [class.raised]="updates.available()">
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
          </div>
          <button type="button" class="close" (click)="close()" [attr.aria-label]="c().closeLabel | plain" [title]="c().closeLabel | plain">✕</button>
        </header>

        <div #list class="messages" aria-live="polite">
          <!-- lời chào (1 tin, chữ cố định): Messenger / Zalo là link tím (mở web đó) -->
          <div class="row">
            <span class="mini bot" aria-hidden="true"></span>
            @if (greeted()) {
              <p class="msg model">@for (part of greetParts(); track $index) {@if (part.url) {<a class="link" [href]="part.url" target="_blank" rel="noopener">{{ part.text }}</a>} @else {<span>{{ part.text }}</span>}}</p>
            } @else {
              <p class="msg model typing" [innerHTML]="c().typingText | rich"></p>
            }
          </div>
          @for (m of messages(); track $index) {
            @if (m.role === 'user') {
              <p class="msg user" [class.pending]="m.pending">{{ m.text }}</p>
            } @else if (m.role === 'owner') {
              <div class="row">
                <span class="mini" [attr.aria-label]="ownerName() | plain">
                  @if (avatar()) {
                    <app-img [src]="avatar()" fit="cover" [width]="26" [height]="26" />
                  } @else {
                    {{ initial() }}
                  }
                </span>
                <p class="msg owner" [innerHTML]="m.text | rich"></p>
              </div>
            } @else {
              <div class="row">
                <span class="mini bot" aria-hidden="true"></span>
                <p class="msg model" [class.error]="m.error" [innerHTML]="m.text | rich"></p>
              </div>
            }
          }
          @if (loading()) {
            <div class="row">
              <span class="mini bot" aria-hidden="true"></span>
              <p class="msg model typing" [innerHTML]="c().typingText | rich"></p>
            </div>
          }
          @if (paused() && !loading() && c().pausedNotice) {
            <p class="notice" [innerHTML]="c().pausedNotice | rich"></p>
          }
          @if (greeted() && !messages().length && c().suggestions.length) {
            <div class="suggestions">
              @for (s of c().suggestions; track $index) {
                <button type="button" class="chip" (click)="send(stripText(s))" [innerHTML]="s | rich"></button>
              }
            </div>
          }
        </div>

        <!-- textarea (không phải input) + form autocomplete off: Chrome điện thoại không hiện thanh gợi ý mật khẩu / thẻ / địa chỉ trên bàn phím -->
        @if (!name()) {
          <!-- chưa có tên: lớp mờ đè lên TOÀN BỘ khung chat (nút ✕ vẫn nổi trên), nhập tên + Xác nhận mới vào chat (admin thấy "Tên - số phiên") -->
          <form #nameVeil class="name-veil" (ngSubmit)="saveName()" autocomplete="off">
            <label class="name-ask" for="chat-name"><span class="mini bot" aria-hidden="true"></span><span [innerHTML]="c().namePrompt | rich"></span></label>
            <input
              id="chat-name"
              #nameInput
              type="text"
              name="chat-name"
              autocomplete="off"
              autocapitalize="words"
              enterkeyhint="go"
              (focus)="scrollSoon()"
              [maxlength]="maxName"
              [attr.aria-label]="c().namePlaceholder | plain"
              [ngModel]="nameDraft()"
              (ngModelChange)="nameDraft.set($event)"
            />
            <button type="submit" class="btn btn-primary" [disabled]="!cleanName(nameDraft())" [innerHTML]="c().nameButton | rich"></button>
          </form>
        }
        <form (ngSubmit)="send()" autocomplete="off" [attr.inert]="name() ? null : ''">
          <textarea
            #input
            rows="1"
            name="chat-text"
            autocomplete="off"
            enterkeyhint="send"
            (keydown.enter)="onEnter($event)"
            (focus)="scrollSoon()"
            [maxlength]="maxInput"
            [placeholder]="c().placeholder | plain"
            [attr.aria-label]="c().placeholder | plain"
            [ngModel]="draft()"
            (ngModelChange)="draft.set($event)"
          ></textarea>
          <button type="submit" class="btn btn-primary" [disabled]="loading() || !draft().trim()" [innerHTML]="c().sendLabel | rich"></button>
        </form>
      </section>
    } @else if (ready() && !atCover()) {
      <button #launcher type="button" class="launcher" appEdit="chatbot" appEditLabel="chatbot" [class.dock-circle]="dockCircle()" [class.raised]="updates.available()" [class.over-lock]="locked()" [attr.aria-label]="c().launcherLabel | plain" (click)="toggle()">
        <span class="avatar">
          @if (avatar()) {
            <app-img [src]="avatar()" fit="cover" [width]="34" [height]="34" />
          } @else {
            {{ initial() }}
          }
        </span>
        <span class="launcher-text" [innerHTML]="c().launcherLabel | rich"></span>
        @if (unread()) {
          <!-- khung chat đang đóng mà bot / Draco trả lời → chấm tím nhỏ -->
          <span #dot class="dot" role="status" [attr.aria-label]="unread() + ' tin mới'"></span>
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
      bottom: calc(var(--chat-gap) + env(safe-area-inset-bottom, 0px)); /* iPhone: chừa thanh Home */
      z-index: 55;
    }
    /* Khi có thông báo bản cập nhật ở góc dưới phải thì đẩy chatbot lên trên. */
    .launcher.raised,
    .panel.raised {
      bottom: calc(var(--chat-gap) + 84px + env(safe-area-inset-bottom, 0px));
    }
    /* đang chuyển cảnh: nổi trên lớp chặn bấm .page-lock (site-layout) → vẫn bấm được */
    .launcher.over-lock,
    .panel.over-lock {
      z-index: 2147483001;
    }
    /* máy tính: nửa viên nang: chỉ bo tròn bên trái, bên phải liền mép màn hình */
    .launcher {
      right: 0;
      display: flex;
      align-items: center;
      gap: 10px;
      padding: 6px calc(16px + env(safe-area-inset-right)) 6px 6px;
      border: 1px solid var(--border-strong);
      border-right: 0;
      border-radius: 999px 0 0 999px;
      background: linear-gradient(var(--primary-soft), var(--primary-soft)), var(--nav-bg-solid);
      box-shadow: var(--hover-glow);
      color: var(--text);
      cursor: pointer;
      transition: box-shadow var(--ease-ui), border-color var(--ease-ui);
    }
    .launcher:hover {
      border-color: var(--primary-light);
      box-shadow: var(--glow);
    }
    .launcher:focus-visible {
      outline: 2px solid var(--text);
      outline-offset: 3px;
    }
    .launcher .avatar {
      width: 34px;
      height: 34px;
    }
    /* điện thoại / màn dọc: nút mở chỉ còn ảnh đại diện */
    :host-context(html.m-ui) .launcher-text,
    .launcher.dock-circle .launcher-text {
      display: none;
    }
    /* máy tính, khách đã mở khung chat 1 lần: vòng tròn 48px, cách mép phải 16px (như điện thoại) */
    .launcher.dock-circle {
      right: calc(16px + env(safe-area-inset-right));
      padding: 0;
      gap: 0;
      border-right: 1px solid var(--border-strong);
      border-radius: 50%;
      background: var(--nav-bg-solid);
    }
    .launcher.dock-circle:hover { border-color: var(--primary-light); } /* viền phải cũng sáng (không thiếu 1/4 vòng) */
    .launcher.dock-circle .avatar { width: 46px; height: 46px; border: 0; }

    /* điện thoại / màn dọc: chỉ 1 vòng tròn logo (không thẻ nửa viên nang) */
    :host-context(html.m-ui) .launcher {
      right: calc(16px + env(safe-area-inset-right));
      padding: 0;
      gap: 0;
      border: 1px solid var(--border-strong);
      border-radius: 50%;
      background: var(--nav-bg-solid);
    }
    :host-context(html.m-ui) .launcher .avatar {
      width: 52px;
      height: 52px;
      border: 0;
    }
    .launcher-text {
      font-family: var(--font-display);
      font-size: 0.78rem;
      letter-spacing: 0.04em;
      white-space: nowrap;
    }
    .backdrop {
      position: fixed;
      inset: 0;
      z-index: 1400;
      background: var(--chat-dim);
      touch-action: none;
    }
    .panel {
      display: flex;
      flex-direction: column;
      width: min(380px, calc(100vw - 2 * var(--chat-gap)));
      height: min(560px, calc(100dvh - 2 * var(--chat-gap) - 72px));
      background-color: var(--nav-bg-solid);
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
    .close {
      position: relative;
      z-index: 3; /* nổi trên lớp hỏi tên → vẫn đóng được */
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
    /* Tin của bot / của Draco: vòng tròn nhỏ (robot / ảnh đại diện) bên trái thẻ tin */
    .row {
      align-self: flex-start;
      display: flex;
      align-items: flex-end;
      gap: 8px;
      max-width: 92%;
      min-width: 0;
    }
    .row .msg {
      max-width: none;
      min-width: 0;
    }
    .mini {
      flex: none;
      display: grid;
      place-items: center;
      width: 26px;
      height: 26px;
      border-radius: 50%;
      overflow: hidden;
      font-size: 0.75rem;
      font-weight: 800;
      color: var(--primary-light);
      background: var(--primary-soft);
      border: 1px solid var(--border-strong);
    }
    .mini app-img {
      width: 100%;
      height: 100%;
    }
    /* avatar chatbot: máy màn hình mặt cười (public/icons/bot.svg, vẽ theo bản phác của chủ trang), đơn sắc tím bằng mask */
    /* kiểu ẢNH CHÂN DUNG: hình phủ kín vòng tròn, mặt nằm trọn bên trong, thân bị mép vòng tròn che */
    .mini.bot {
      position: relative;
    }
    .mini.bot::before {
      content: '';
      position: absolute;
      inset: 0;
      background: var(--primary-light);
      -webkit-mask: url('/icons/bot.svg') center / 100% 100% no-repeat;
      mask: url('/icons/bot.svg') center / 100% 100% no-repeat;
    }
    /* Tin Draco trả lời trực tiếp: thẻ viền tím */
    .msg.owner {
      border: 1px solid var(--primary);
      background: var(--primary-soft);
      box-shadow: var(--hover-glow);
      border-bottom-left-radius: 6px;
    }
    .msg .link {
      color: var(--primary-light);
      font-weight: 600;
      text-decoration: none;
    }
    .msg .link:hover {
      text-decoration: underline;
    }
    .notice {
      margin: 0;
      align-self: center;
      text-align: center;
      font-size: 0.8rem;
      color: var(--muted);
    }
    /* chấm báo tin mới: tròn tím nhỏ, viền màu nền để tách khỏi ảnh đại diện; nằm góc trên phải ảnh / vòng tròn */
    .dot {
      position: absolute;
      top: 4px;
      left: 32px; /* nút có chữ: góc trên phải ảnh đại diện 34px */
      width: 11px;
      height: 11px;
      border-radius: 50%;
      background: var(--primary-light);
      box-shadow: 0 0 0 2px var(--nav-bg-solid), var(--line-bright-glow);
      pointer-events: none;
    }
    .launcher.dock-circle .dot,
    :host-context(html.m-ui) .launcher .dot { left: auto; top: 1px; right: 1px; }
    .typing {
      color: var(--muted);
    }
    /* câu gợi ý: dồn xuống đáy khung tin (ngay trên ô nhập), canh phải như phía tin của khách */
    .suggestions {
      display: flex;
      flex-direction: column;
      align-items: flex-end;
      gap: 8px;
      margin-top: auto;
      padding-top: 4px;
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
    /* lớp hỏi tên: đè + làm mờ cả khung chat */
    .name-veil {
      position: absolute;
      inset: 0;
      z-index: 2;
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      gap: 22px;
      padding: 28px;
      border: 0;
      background: var(--chat-veil);
      text-align: center;
    }
    /* phía sau lớp hỏi tên: mờ nhoè (filter trên từng phần, không dùng backdrop-filter vì điện thoại đã tắt kính mờ) */
    .asking .messages,
    .asking > form:not(.name-veil),
    .asking header .avatar,
    .asking .head-text {
      filter: blur(4px);
      opacity: 0.55;
    }
    .name-ask {
      display: flex;
      align-items: center;
      gap: 10px;
      font-size: 1.05rem;
      color: var(--text);
    }
    /* ô nhập tên: không khung, chỉ gạch dưới */
    .name-veil input {
      flex: none;
      width: min(240px, 100%);
      padding: 6px 2px;
      border: 0;
      border-bottom: 1px solid var(--border-strong);
      border-radius: 0;
      background: transparent;
      color: var(--primary-light); /* tên gõ vào màu tím */
      caret-color: var(--primary-light);
      font: inherit;
      font-size: max(1rem, 16px); /* >= 16px để iPhone không tự phóng to khi gõ */
      text-align: center;
    }
    /* không khung vuông khi bấm vào: chỉ gạch dưới sáng tím */
    .name-veil input:focus,
    .name-veil input:focus-visible {
      outline: none;
      box-shadow: none;
      border-bottom-color: var(--primary-light);
    }
    textarea {
      resize: none;
      overflow: hidden;
      line-height: 1.4;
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
    textarea:focus {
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
    }
    /* Điện thoại: khung chat gần kín màn hình (chừa 12px mỗi mép), nền đặc; --vv-* = vùng còn thấy khi bàn phím mở */
    :host-context(html.m-ui) .panel {
      --edge: 12px;
      z-index: 1401;
      top: calc(var(--vv-top, 0px) + var(--edge) + env(safe-area-inset-top, 0px));
      bottom: auto;
      left: calc(var(--edge) + env(safe-area-inset-left, 0px));
      right: calc(var(--edge) + env(safe-area-inset-right, 0px));
      width: auto;
      /* trừ vùng an toàn trên (tai thỏ) + dưới (thanh Home) để ô nhập không nằm dưới thanh Home */
      height: calc(var(--vv-h, 100dvh) - 2 * var(--edge) - env(safe-area-inset-top, 0px) - env(safe-area-inset-bottom, 0px));
      background: var(--surface);
    }
    /* cảm ứng: vùng bấm ≥ 44px (nút đóng, câu gợi ý); dùng chuột giữ gọn */
    @media (pointer: coarse) {
      .close { min-width: 44px; min-height: 44px; }
      .suggestions .chip { min-height: 44px; }
    }
  `,
})
export class ChatbotComponent implements OnInit, OnDestroy {
  private readonly portfolio = inject(PortfolioService);
  readonly updates = inject(UpdateService);
  private readonly motion = useMotion();

  readonly mobile = useMobileUi();
  /** Máy tính: nút mở có chữ "Chat với Draco" cho tới lần đầu khách bấm mở; sau đó (cả lần vào sau) chỉ còn vòng tròn ảnh đại diện như điện thoại. */
  readonly dockCircle = signal(readOpened());
  /** Đang chuyển cảnh (màn hình bị khoá bấm) → nút mở + khung chat nổi lên trên lớp khoá. */
  readonly locked = pageLocked;
  /** Điện thoại / màn dọc đang ở tấm bìa (hero): KHÔNG hiện nút mở chat; rời bìa thì nút mới hiện dần. */
  readonly atCover = computed(() => this.mobile() && coverOn());
  /** Chữ hero đã hiện xong (hoặc không chạy intro) → nút mở mới trượt vào; sau đó không ẩn lại nữa. */
  readonly ready = signal(introNavShow() >= 1);

  readonly c = computed(() => this.portfolio.data().chatbot);
  readonly avatar = computed(() => this.c().avatar);
  readonly initial = computed(() => (stripRich(this.portfolio.data().profile.name) || '?').trim().charAt(0).toUpperCase());
  readonly ownerName = computed(() => this.portfolio.data().profile.name);
  readonly booking = computed(() => this.portfolio.data().booking);
  /** Link Messenger / Zalo (cùng link ở thẻ đặt lịch); chỉ nhận https. */
  readonly links = computed(() => {
    const ok = (u: string) => (/^https:\/\//i.test((u || '').trim()) ? u.trim() : '');
    return { messenger: ok(this.booking().messengerUrl), zalo: ok(this.booking().zaloUrl) };
  });
  /** Lời chào đã hiện: lần đầu mở khung chat (chưa có tin) thì "đang trả lời..." một chút rồi mới chào. */
  readonly greeted = signal(readHistory().length > 0);
  readonly maxInput = MAX_INPUT;
  readonly maxName = MAX_NAME;
  /** Tên khách (bắt buộc trước khi chat; lưu trên máy, gửi kèm mỗi tin để admin thấy "Tên - số phiên"). Trùng tên không sao. */
  readonly name = signal(readName());
  readonly nameDraft = signal('');
  readonly cleanName = cleanName;
  private naming = false;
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
  private readonly backdrop = viewChild<ElementRef<HTMLElement>>('backdrop');
  private readonly launcher = viewChild<ElementRef<HTMLElement>>('launcher');
  private readonly list = viewChild<ElementRef<HTMLElement>>('list');
  private readonly input = viewChild<ElementRef<HTMLTextAreaElement>>('input');
  private readonly nameInput = viewChild<ElementRef<HTMLInputElement>>('nameInput');
  private readonly nameVeil = viewChild<ElementRef<HTMLElement>>('nameVeil');
  private readonly dot = viewChild<ElementRef<HTMLElement>>('dot');

  constructor() {
    if (!this.ready()) {
      const off = onIntroNav((v) => {
        if (v < 1) return;
        off();
        this.ready.set(true);
      });
      this.motion.add({ kill: off });
    }
    effect(() => {
      const el = this.launcher()?.nativeElement;
      if (el) this.slideIn(el);
    });
    // chấm tin mới vừa hiện → bật lên nhẹ (anime.js)
    effect(() => {
      const el = this.dot()?.nativeElement;
      if (!el || prefersReducedMotion()) return;
      loadAnime()
        .then(({ animate }) => {
          if (!this.motion.destroyed && el.isConnected) this.motion.add(animate(el, { scale: [0, 1.35, 1], duration: 420, ease: 'outBack' }));
        })
        .catch(() => undefined);
    });
    effect((onCleanup) => {
      if (this.open() && this.mobile()) onCleanup(freezePage(() => this.scrollSoon()));
    });
    // điện thoại: quay lại tấm bìa (hero) thì đóng khung chat đang mở (bìa không có chat)
    effect(() => {
      if (this.atCover() && untracked(this.open)) this.close();
    });
  }

  /** Nút mở trượt từ ngoài mép phải vào. */
  private slid = false;
  /**
   * Nút mở trượt từ ngoài mép phải vào. Lần đầu: ngay khi chữ hero hiện xong; sau khi đóng khung chat: chờ ~1 giây
   * (ngoài màn hình) rồi mới trượt ra lại.
   */
  private async slideIn(el: HTMLElement): Promise<void> {
    if (prefersReducedMotion()) return;
    const delay = this.slid ? 500 : 0; // đóng khung chat → 0.5 giây sau nút mới hiện lại
    this.slid = true;
    // nút là 1 vòng tròn (điện thoại / màn dọc, hoặc máy tính sau lần mở chat đầu) → chỉ hiện mờ dần tại chỗ (không trượt từ mép phải)
    if (this.mobile() || this.dockCircle()) {
      el.style.opacity = '0';
      try {
        const { animate } = await loadAnime();
        if (this.motion.destroyed || !el.isConnected) return;
        await this.motion.add(animate(el, { opacity: [0, 1], duration: 450, delay, ease: 'outQuad' }));
      } finally {
        el.style.opacity = ''; // thư viện lỗi thì nút vẫn hiện
      }
      return;
    }
    // máy tính: nửa viên nang trượt từ ngoài mép phải vào
    const off = el.offsetWidth * 1.1;
    el.style.transform = `translateX(${off}px)`;
    try {
      const { animate } = await loadAnime();
      if (this.motion.destroyed || !el.isConnected) return;
      await this.motion.add(animate(el, { translateX: [off, 0], duration: 700, delay, ease: 'outQuart' }));
    } finally {
      el.style.transform = ''; // thư viện lỗi thì nút vẫn hiện
    }
  }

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
    if (!this.dockCircle()) {
      this.dockCircle.set(true);
      try {
        localStorage.setItem(OPENED_KEY, '1');
      } catch {}
    }
    if (this.name()) this.greet();
    this.unread.set(0);
    this.schedulePoll(POLL_OPEN_MS);
    requestAnimationFrame(() => {
      this.scrollToBottom();
      // điện thoại: không tự mở bàn phím, để khách đọc lời chào + câu gợi ý trước
      if (!this.mobile()) (this.name() ? this.input() : this.nameInput())?.nativeElement.focus();
      this.animatePanel(true);
    });
  }

  /** Lần đầu (chưa có tin): "đang trả lời..." một chút rồi mới chào. */
  private greet(): void {
    if (this.greeted()) return;
    if (this.messages().length || prefersReducedMotion()) this.greeted.set(true);
    else
      setTimeout(() => {
        this.greeted.set(true);
        requestAnimationFrame(() => this.animateLastMessage());
      }, 900);
  }

  /** Khách nhập tên xong → lưu trên máy, hiện lời chào + ô chat. */
  async saveName(): Promise<void> {
    const n = cleanName(this.nameDraft());
    if (!n || this.naming) return;
    this.naming = true;
    // lớp hỏi tên mờ dần rồi mới gỡ
    const veil = this.nameVeil()?.nativeElement;
    if (veil && !prefersReducedMotion()) {
      try {
        const { animate } = await loadAnime();
        await this.motion.add(animate(veil, { opacity: [1, 0], duration: 280, ease: 'outQuad' }));
      } catch {
        /* thư viện lỗi → gỡ luôn */
      }
    }
    this.naming = false;
    this.name.set(n);
    try {
      localStorage.setItem(NAME_KEY, n);
    } catch {}
    this.greet();
    requestAnimationFrame(() => {
      this.scrollToBottom();
      if (!this.mobile()) this.input()?.nativeElement.focus();
    });
  }

  /**
   * Lời chào tách thành chữ + link: {messenger} / {zalo} = chữ tím bấm mở web đó.
   * Thiếu 1 link thì bỏ "hoặc …" của link đó; thiếu cả 2 thì bỏ hẳn câu chứa link.
   */
  readonly greetParts = computed(() => {
    const b = this.booking();
    const urls = this.links();
    let text = this.c().greeting || '';
    if (!urls.messenger && !urls.zalo) text = text.replace(/[^.!?\n]*\{(messenger|zalo)\}[^.!?\n]*[.!?]?[ \t]*/g, '');
    else if (!urls.zalo) text = text.replace(/\s*hoặc\s*\{zalo\}/, '');
    else if (!urls.messenger) text = text.replace(/\{messenger\}\s*hoặc\s*/, '');
    return text
      .trim()
      .split(/(\{messenger\}|\{zalo\})/)
      .filter(Boolean)
      .map((t) => {
        if (t === '{messenger}') return { text: stripRich(b.messengerLabel), url: urls.messenger };
        if (t === '{zalo}') return { text: stripRich(b.zaloLabel), url: urls.zalo };
        return { text: t, url: '' };
      });
  });

  /** Enter = gửi, Shift + Enter = xuống dòng (đang gõ dấu tiếng Việt thì bỏ qua). */
  onEnter(e: Event): void {
    const k = e as KeyboardEvent;
    if (k.shiftKey || k.isComposing) return;
    k.preventDefault();
    this.send();
  }

  /** Cuộn tới tin mới nhất sau khi khung chat đổi cỡ (bàn phím điện thoại bật). */
  scrollSoon(): void {
    requestAnimationFrame(() => this.scrollToBottom());
    setTimeout(() => this.scrollToBottom(), 350);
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
        body: JSON.stringify({ conversationId: this.conversationId, text: question, after: this.lastId(), name: this.name() }),
        signal: AbortSignal.timeout(40000),
      });
      const json = res.headers.get('content-type')?.includes('application/json') ? await res.json() : null;
      if (res.ok && Array.isArray(json?.messages)) {
        // reset = admin đã xoá cuộc trò chuyện cũ → bỏ lịch sử cũ, chỉ giữ tin của cuộc mới
        this.messages.update((list) => (json.reset ? [] : list.filter((m) => !m.pending)));
        const replies = toMessages(json.messages);
        this.append(replies);
        // khách đã đóng khung chat trong lúc chờ → chấm tin mới ở nút
        if (!this.open()) this.unread.update((n) => n + replies.filter((m) => m.role !== 'user').length);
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

  /**
   * Admin đã xoá cuộc trò chuyện → bên khách mất MỌI THỨ của chat (tin, mã cuộc trò chuyện, tên, đã mở chat) như người mới:
   * mở chat lại phải nhập tên, nút máy tính lại có chữ "Chat với Draco".
   */
  private forgetConversation(): void {
    clearTimeout(this.pollTimer);
    this.conversationId = '';
    this.messages.set([]);
    this.paused.set(false);
    this.unread.set(0);
    this.name.set('');
    this.nameDraft.set('');
    this.greeted.set(false);
    if (!this.open()) this.dockCircle.set(false);
    try {
      [CONVERSATION_KEY, HISTORY_KEY, NAME_KEY, OPENED_KEY].forEach((k) => localStorage.removeItem(k));
    } catch {}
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
        if (json?.gone && this.messages().some((m) => m.id > 0)) {
          this.forgetConversation();
          return;
        }
        const items = toMessages(Array.isArray(json?.messages) ? json.messages : []);
        const before = this.lastId();
        this.append(items);
        if (typeof json?.botPaused === 'boolean') this.paused.set(json.botPaused);
        const fresh = items.filter((m) => m.role !== 'user' && m.id > before);
        if (fresh.some((m) => m.role === 'owner')) this.paused.set(true);
        // tin mới của Draco / bot lúc khung chat đang đóng → chấm tin mới ở nút
        if (fresh.length && !this.open()) this.unread.update((n) => n + fresh.length);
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
    const dim = this.backdrop()?.nativeElement;
    if (dim) this.motion.add(animate(dim, { opacity: show ? [0, 1] : [1, 0], duration: show ? 260 : 180, ease: 'linear' }));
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
    const all = this.list()?.nativeElement.querySelectorAll<HTMLElement>('.msg');
    const el = all?.[all.length - 1];
    if (!el || prefersReducedMotion()) return;
    const { animate } = await loadAnime();
    if (this.motion.destroyed) return;
    this.motion.add(animate(el, { opacity: [0, 1], translateY: [8, 0], duration: 260, ease: 'outQuad' }));
  }
}

/**
 * Điện thoại đang mở khung chat: khoá cuộn trang, tạm dừng mọi chuyển động phía sau (hố đen, nền sao, dãy album qua
 * coverHole; hiệu ứng GSAP qua globalTimeline — khung chat dùng anime.js nên không bị ảnh hưởng) và theo dõi vùng còn
 * thấy khi bàn phím mở. Trả về hàm khôi phục.
 */
function freezePage(onResize: () => void): () => void {
  const root = document.documentElement;
  let active = true;
  root.classList.add('chat-open');
  coverHole(true);
  loadGsap().then(({ gsap }) => {
    if (active) gsap.globalTimeline.pause();
  });

  const vv = window.visualViewport;
  const fit = () => {
    if (!vv) return;
    root.style.setProperty('--vv-h', `${vv.height}px`);
    root.style.setProperty('--vv-top', `${vv.offsetTop}px`);
    onResize(); // bàn phím bật / tắt: khung chat co lại, cuộn tới tin mới nhất
  };
  fit();
  vv?.addEventListener('resize', fit);
  vv?.addEventListener('scroll', fit);

  return () => {
    active = false;
    root.classList.remove('chat-open');
    coverHole(false);
    loadGsap().then(({ gsap }) => {
      if (!root.classList.contains('chat-open')) gsap.globalTimeline.resume();
    });
    vv?.removeEventListener('resize', fit);
    vv?.removeEventListener('scroll', fit);
    root.style.removeProperty('--vv-h');
    root.style.removeProperty('--vv-top');
  };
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

function readOpened(): boolean {
  try {
    return localStorage.getItem(OPENED_KEY) === '1';
  } catch {
    return false;
  }
}

/** Tên gọn: bỏ ký tự điều khiển, gộp khoảng trắng, tối đa 40 ký tự. */
function cleanName(v: string): string {
  return (v || '').replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, MAX_NAME);
}

function readName(): string {
  try {
    return cleanName(localStorage.getItem(NAME_KEY) || '');
  } catch {
    return '';
  }
}
