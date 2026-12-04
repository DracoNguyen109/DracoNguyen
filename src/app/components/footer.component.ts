import { Component, computed, inject } from '@angular/core';
import { PortfolioService } from '../services/portfolio.service';
import { RichPipe, PlainPipe } from '../shared/rich-text';
import { EditTargetDirective } from '../shared/edit-target.directive';

@Component({
  selector: 'app-footer',
  imports: [EditTargetDirective, RichPipe, PlainPipe],
  template: `
    <footer appEdit="footer" appEditLabel="chân trang" appEditAdd="footer/socials" appEditAddLabel="Thêm mạng xã hội">
      <div class="container inner">
        <span><span [innerHTML]="text() | rich"></span></span>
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
      </div>
    </footer>
  `,
  styles: `
    footer {
      border-top: 1px solid var(--border);
      padding: 32px 0;
      color: var(--muted);
      font-size: 0.92rem;
    }
    .inner {
      display: flex;
      justify-content: space-between;
      align-items: center;
      flex-wrap: wrap;
      gap: 16px;
    }
    nav { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
    .social {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      padding: 7px 14px;
      border-radius: 999px;
      border: 1px solid var(--border);
      background: rgba(255, 255, 255, 0.025);
      color: var(--muted);
      font-weight: 600;
      transition: border-color 0.2s, box-shadow 0.2s, color 0.2s;
    }
    .social:hover { color: var(--text); border-color: var(--border-strong); box-shadow: var(--hover-glow); }
    .social img { display: block; }
  `,
})
export class FooterComponent {
  readonly d = inject(PortfolioService).data;
  readonly text = computed(() => this.d().footer.text.replace(/\{year\}/g, String(new Date().getFullYear())));
}
