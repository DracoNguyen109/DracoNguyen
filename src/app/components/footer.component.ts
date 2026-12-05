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
    footer {
      position: relative;
      padding: 64px 0 0;
      color: var(--muted);
      font-size: 0.92rem;
      overflow: hidden;
      isolation: isolate;
    }
    /* vạch sáng + quầng tím mờ dưới chân trang */
    .line { position: absolute; top: 0; left: 50%; width: min(880px, 80%); height: 1px; transform: translateX(-50%); background: var(--divider); }
    footer::after {
      content: '';
      position: absolute;
      left: 50%;
      bottom: -160px;
      width: min(900px, 120vw);
      height: 260px;
      transform: translateX(-50%);
      border-radius: 50%;
      background: radial-gradient(closest-side, var(--halo-mid), transparent);
      pointer-events: none;
      z-index: -1;
    }
    .inner {
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 22px;
      text-align: center;
    }
    nav { display: flex; align-items: center; justify-content: center; gap: 10px; flex-wrap: wrap; }
    .social {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      padding: 8px 16px;
      border-radius: 999px;
      border: 1px solid var(--border);
      background: rgba(255, 255, 255, 0.025);
      color: var(--action);
      font-weight: 600;
      transition: border-color 0.2s, box-shadow 0.2s, color 0.2s;
    }
    .social:hover { color: var(--text); border-color: var(--border-strong); box-shadow: var(--hover-glow); }
    .social img { display: block; }
    .copy { font-size: 0.85rem; letter-spacing: 0.02em; }
    .wordmark {
      width: 100%;
      margin-top: 18px;
      overflow: hidden;
      font-family: var(--font-display);
      font-size: clamp(1.3rem, 6.4vw, 7.2rem);
      font-weight: 800;
      letter-spacing: 0.06em;
      line-height: 1;
      text-transform: uppercase;
      white-space: nowrap;
      background: linear-gradient(180deg, rgba(245, 243, 250, 0.22), rgba(245, 243, 250, 0) 90%);
      -webkit-background-clip: text;
      background-clip: text;
      color: transparent;
      user-select: none;
    }
  `,
})
export class FooterComponent {
  readonly d = inject(PortfolioService).data;
  readonly text = computed(() => this.d().footer.text.replace(/\{year\}/g, String(new Date().getFullYear())));
}
