import { Component } from '@angular/core';
import { PROFILE, SOCIALS } from '../data/portfolio.data';

@Component({
  selector: 'app-footer',
  template: `
    <footer>
      <div class="container inner">
        <span>© {{ year }} {{ name }}</span>
        <nav>
          @for (s of socials; track s.label) {
            <a [href]="s.url" target="_blank" rel="noopener">{{ s.label }}</a>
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
    nav { display: flex; gap: 20px; }
    nav a { color: var(--muted); }
    nav a:hover { color: var(--text); }
  `,
})
export class FooterComponent {
  readonly name = PROFILE.name;
  readonly socials = SOCIALS;
  readonly year = new Date().getFullYear();
}
