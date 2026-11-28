import { Component, computed, inject } from '@angular/core';
import { PortfolioService } from '../services/portfolio.service';

@Component({
  selector: 'app-footer',
  template: `
    <footer>
      <div class="container inner">
        <span>{{ text() }}</span>
        <nav>
          @for (s of d().footer.socials; track $index) {
            <a [href]="s.url" target="_blank" rel="noopener" [title]="s.label">
              @if (s.icon) {
                <img [src]="s.icon" [alt]="s.label" />
              } @else {
                {{ s.label }}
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
      padding: 28px 0;
      color: var(--muted);
    }
    .inner {
      display: flex;
      justify-content: space-between;
      align-items: center;
      flex-wrap: wrap;
      gap: 16px;
    }
    nav { display: flex; align-items: center; gap: 20px; }
    nav a { color: var(--muted); }
    nav a:hover { color: var(--text); }
    nav img { width: 24px; height: 24px; display: block; }
  `,
})
export class FooterComponent {
  readonly d = inject(PortfolioService).data;
  readonly text = computed(() => this.d().footer.text.replace(/\{year\}/g, String(new Date().getFullYear())));
}
