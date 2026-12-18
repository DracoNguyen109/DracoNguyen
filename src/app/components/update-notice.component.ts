import { Component, inject } from '@angular/core';
import { PortfolioService } from '../services/portfolio.service';
import { UpdateService } from '../services/update.service';
import { RichPipe } from '../shared/rich-text';

/** Thông báo "Có bản cập nhật mới" ở góc dưới phải (trang chủ + trang admin). */
@Component({
  selector: 'app-update-notice',
  imports: [RichPipe],
  template: `
    @if (updates.available()) {
      <div class="notice glass" role="status">
        <div class="text">
          <strong [innerHTML]="d().site.updateMessage | rich"></strong>
          @if (isAdmin()) {
            <small>Tải lại sẽ đăng xuất admin. Hãy lưu thay đổi trước.</small>
          }
        </div>
        <button type="button" class="btn btn-light" (click)="updates.reload()"><span [innerHTML]="d().site.updateButton | rich"></span></button>
        <button type="button" class="close" (click)="updates.dismiss()" aria-label="Đóng">✕</button>
      </div>
    }
  `,
  styles: `
    .notice {
      position: fixed;
      right: 24px;
      bottom: 24px;
      z-index: 60;
      display: flex;
      align-items: center;
      gap: 14px;
      max-width: calc(100vw - 32px);
      padding: 12px 12px 12px 20px;
      border-color: var(--border-strong);
      box-shadow: var(--glass-shadow), var(--glow);
      animation: slide-in 0.25s ease-out;
    }
    .text { display: grid; gap: 2px; }
    small { color: var(--muted); }
    .btn { padding: 9px 18px; white-space: nowrap; }
    .close {
      border: none;
      background: none;
      color: var(--muted);
      font-size: 1rem;
      cursor: pointer;
      padding: 4px;
    }
    .close:hover { color: var(--text); }
    @keyframes slide-in {
      from { opacity: 0; transform: translateY(16px); }
      to { opacity: 1; transform: translateY(0); }
    }
    @media (max-width: 720px) {
      .notice { right: 16px; left: 16px; bottom: 16px; }
      .text { flex: 1; }
    }
  `,
})
export class UpdateNoticeComponent {
  readonly updates = inject(UpdateService);
  readonly d = inject(PortfolioService).data;

  isAdmin(): boolean {
    return location.pathname.startsWith('/setting');
  }
}
