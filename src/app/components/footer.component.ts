import { Component, computed, inject } from '@angular/core';
import { PortfolioService } from '../services/portfolio.service';
import { RichPipe, PlainPipe } from '../shared/rich-text';
import { EditTargetDirective } from '../shared/edit-target.directive';

@Component({
  selector: 'app-footer',
  imports: [EditTargetDirective, RichPipe, PlainPipe],
  template: `
    <footer appEdit="footer" appEditLabel="chân trang" appEditAdd="footer/socials" appEditAddLabel="Thêm mạng xã hội">
      <!-- vạch sáng mờ phía trên chân trang -->
      <div class="line" aria-hidden="true"></div>
      <div class="container inner">
        <nav>
          @for (s of d().footer.socials; track $index) {
            <a class="social" [href]="s.url" target="_blank" rel="noopener" [title]="s.label | plain">
              @if (s.icon) {
                <img [src]="s.icon" [alt]="s.label | plain" width="20" height="20" loading="lazy" />
              } @else {
                <span [innerHTML]="s.label | rich"></span>
              }
            </a>
          }
        </nav>
        <span class="copy"><span [innerHTML]="text() | rich"></span></span>
        <!-- tên cỡ lớn mờ dần (chữ rộng như tên ở phần mở đầu), lấy từ Thông tin cá nhân -->
        <div class="wordmark" aria-hidden="true">{{ d().profile.name | plain }}</div>
      </div>
    </footer>
  `,
  styles: `
    /* Chân trang 1 dòng: viền trên mảnh, chữ xám 50%; vệt sáng indigo mờ từ đáy trang */
    footer {
      position: relative;
      padding: 28px 0 calc(var(--chat-safe) + 12px); /* chừa chỗ nút chatbot cố định ở góc dưới phải */
      color: var(--label);
      font-size: 0.85rem;
      overflow: hidden;
      isolation: isolate;
    }
    .line { position: absolute; top: 0; left: 50%; width: min(calc(var(--max-width) - 48px), calc(100% - 48px)); height: 1px; transform: translateX(-50%); background: var(--divider); }
    footer::after {
      content: '';
      position: absolute;
      left: 50%;
      bottom: 0;
      width: min(1400px, 160vw);
      height: 320px;
      transform: translateX(-50%);
      background: radial-gradient(50% 100% at 50% 100%, rgba(139, 92, 246, 0.28), rgba(76, 29, 149, 0.12) 50%, transparent 100%);
      pointer-events: none;
      z-index: -1;
    }
    .inner {
      /* iPhone xoay ngang: chừa tai thỏ 2 bên */
      padding-left: max(24px, env(safe-area-inset-left, 0px));
      padding-right: max(24px, env(safe-area-inset-right, 0px));
      display: flex;
      flex-direction: row-reverse;
      align-items: center;
      justify-content: space-between;
      gap: 16px 24px;
      flex-wrap: wrap;
    }
    nav { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
    /* link mạng xã hội: chỉ có chữ, không khung; rê chuột thì sáng lên */
    .social {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      padding: 6px 8px;
      color: var(--muted);
      font-size: 0.82rem;
      font-weight: 500;
      transition: color var(--ease-ui);
    }
    .social:hover { color: var(--text); }
    @media (pointer: coarse) { .social { min-width: 44px; min-height: 44px; justify-content: center; } } /* cảm ứng: vùng bấm ≥ 44px, chữ vẫn nhỏ */
    .social img { display: block; }
    .copy { font-size: 0.82rem; letter-spacing: 0.02em; }
    /* Gọn (nằm cuối phần Bảng giá của trang Home dạng slide): không vệt sáng đáy; vẫn chừa chỗ nút chat ở đáy để
       link mạng xã hội (canh phải) cuộn lên được trên nút, không bị che */
    :host(.compact) footer { padding: 14px 0 var(--chat-safe); }
    :host(.compact) footer::after { display: none; }
    /* (phong cách 1 dòng: tên cỡ lớn mờ dần được ẩn đi) */
    .wordmark { display: none; }
    @media (max-width: 767px) {
      .inner { flex-direction: column; text-align: center; }
      nav { justify-content: center; }
    }
  `,
})
export class FooterComponent {
  readonly d = inject(PortfolioService).data;
  readonly text = computed(() => this.d().footer.text.replace(/\{year\}/g, String(new Date().getFullYear())));
}
