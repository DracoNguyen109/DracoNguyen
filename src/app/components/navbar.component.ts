import { Component, computed, inject, signal } from '@angular/core';
import { PortfolioService } from '../services/portfolio.service';

@Component({
  selector: 'app-navbar',
  template: `
    <header class="navbar">
      <div class="container inner">
        <a href="#home" class="logo">{{ d().site.logoText }}</a>

        <button class="toggle" (click)="open.set(!open())" aria-label="Menu">
          @if (d().nav.menuIcon) {
            <img [src]="d().nav.menuIcon" alt="" />
          } @else {
            ☰
          }
        </button>

        <nav [class.open]="open()">
          @for (link of links(); track link.id) {
            <a [href]="'#' + link.id" (click)="open.set(false)">{{ link.label }}</a>
          }
        </nav>
      </div>
    </header>
  `,
  styles: `
    .navbar {
      position: sticky;
      top: 0;
      z-index: 10;
      background: rgba(15, 23, 42, 0.85);
      backdrop-filter: blur(8px);
      border-bottom: 1px solid var(--border);
    }
    .inner {
      display: flex;
      align-items: center;
      justify-content: space-between;
      height: 64px;
    }
    .logo {
      font-weight: 700;
      font-size: 1.2rem;
      color: var(--text);
    }
    nav {
      display: flex;
      gap: 28px;
    }
    nav a {
      color: var(--muted);
      transition: color 0.2s;
    }
    nav a:hover {
      color: var(--text);
    }
    .toggle {
      display: none;
      background: none;
      border: none;
      color: var(--text);
      font-size: 1.5rem;
      cursor: pointer;
    }
    .toggle img {
      width: 24px;
      height: 24px;
      display: block;
    }
    @media (max-width: 720px) {
      .toggle { display: block; }
      nav {
        display: none;
        position: absolute;
        top: 64px;
        left: 0;
        right: 0;
        flex-direction: column;
        gap: 0;
        background: var(--bg-alt);
        border-bottom: 1px solid var(--border);
      }
      nav.open { display: flex; }
      nav a { padding: 14px 24px; }
    }
  `,
})
export class NavbarComponent {
  readonly d = inject(PortfolioService).data;
  readonly open = signal(false);
  readonly links = computed(() => {
    const nav = this.d().nav;
    return [
      { id: 'about', label: nav.about },
      { id: 'experience', label: nav.experience },
      { id: 'projects', label: nav.projects },
      { id: 'pricing', label: nav.pricing },
      { id: 'contact', label: nav.contact },
    ];
  });
}
