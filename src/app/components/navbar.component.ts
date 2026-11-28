import { Component, computed, inject, signal } from '@angular/core';
import { PortfolioService } from '../services/portfolio.service';

@Component({
  selector: 'app-navbar',
  template: `
    <header class="navbar">
      <div class="container inner">
        <a href="#home" class="logo">
          <span class="logo-dot"></span>
          {{ d().site.logoText }}
        </a>

        <button class="toggle" (click)="open.set(!open())" aria-label="Menu" [attr.aria-expanded]="open()">
          @if (d().nav.menuIcon) {
            <img [src]="d().nav.menuIcon" alt="" width="22" height="22" />
          } @else {
            ☰
          }
        </button>

        <nav [class.open]="open()">
          @for (link of links(); track link.id) {
            <a class="pill" [href]="'#' + link.id" (click)="open.set(false)">{{ link.label }}</a>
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
      background: var(--nav-bg);
      backdrop-filter: blur(14px);
      -webkit-backdrop-filter: blur(14px);
      border-bottom: 1px solid var(--border);
    }
    .inner {
      display: flex;
      align-items: center;
      justify-content: space-between;
      height: 72px;
    }
    .logo {
      display: flex;
      align-items: center;
      gap: 10px;
      font-weight: 800;
      font-size: 1.15rem;
      letter-spacing: -0.01em;
      color: var(--text);
    }
    .logo-dot {
      width: 10px;
      height: 10px;
      border-radius: 50%;
      background: var(--primary-hover);
      box-shadow: var(--glow-strong);
    }
    nav {
      display: flex;
      gap: 8px;
    }
    .pill {
      padding: 8px 18px;
      border-radius: 999px;
      border: 1px solid var(--border);
      background: rgba(255, 255, 255, 0.025);
      color: var(--text);
      font-size: 0.92rem;
      font-weight: 600;
      transition: border-color 0.2s, box-shadow 0.2s;
    }
    .pill:hover {
      border-color: var(--border-strong);
      box-shadow: var(--hover-glow);
    }
    .toggle {
      display: none;
      width: 44px;
      height: 44px;
      border-radius: 999px;
      border: 1px solid var(--border);
      background: rgba(255, 255, 255, 0.03);
      color: var(--text);
      font-size: 1.2rem;
      cursor: pointer;
    }
    .toggle img {
      display: block;
      margin: auto;
    }
    @media (max-width: 820px) {
      .toggle { display: block; }
      nav {
        display: none;
        position: absolute;
        top: 72px;
        left: 0;
        right: 0;
        flex-direction: column;
        gap: 8px;
        padding: 16px 24px 20px;
        background: var(--nav-bg-solid);
        backdrop-filter: blur(14px);
        -webkit-backdrop-filter: blur(14px);
        border-bottom: 1px solid var(--border);
      }
      nav.open { display: flex; }
      .pill { text-align: center; padding: 12px 18px; }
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
