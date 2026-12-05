import { AfterViewInit, Component, DestroyRef, ElementRef, computed, inject, signal, viewChild } from '@angular/core';
import { NavigationEnd, Router, RouterLink, RouterLinkActive } from '@angular/router';
import { PortfolioService } from '../services/portfolio.service';
import { PlainPipe, RichPipe } from '../shared/rich-text';
import { loadGsap, prefersReducedMotion, useMotion } from '../animations/motion';

import { EditedImgComponent } from '../shared/edited-img.component';
import { EditTargetDirective } from '../shared/edit-target.directive';
@Component({
  selector: 'app-navbar',
  imports: [EditTargetDirective, RichPipe, PlainPipe, RouterLink, RouterLinkActive, EditedImgComponent],
  template: `
    <header class="navbar" appEdit="site:logo,logoText|nav" appEditLabel="menu & logo">
      <div class="container inner">
        <a routerLink="/" class="logo" [attr.aria-label]="d().site.logoText | plain">
          @if (d().site.logo) {
            <!-- Logo ngang (tỉ lệ ~4.6:1): giữ chỗ bằng width/height để không nhảy bố cục -->
            <app-img class="logo-img" [src]="d().site.logo" [alt]="d().site.logoText | plain" fit="natural" [width]="120" [height]="26" [priority]="true" />
          } @else {
            <span [innerHTML]="d().site.logoText | rich"></span>
          }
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
            <a
              class="tab"
              [routerLink]="link.path"
              routerLinkActive="active"
              ariaCurrentWhenActive="page"
              [routerLinkActiveOptions]="{ exact: link.exact }"
              (click)="open.set(false)"
              ><span [innerHTML]="link.label | rich"></span
            ></a>
          }
        </nav>
      </div>
      <!-- vạch tiến độ cuộn: chỉ hiện ở trang Home -->
      <div class="progress" #progress [hidden]="!isHome()"></div>
    </header>
  `,
  styles: `
    /* Thanh menu NỔI bo tròn (như mẫu landing page): cách mép trên 12px, dính theo khi cuộn.
       Logo trái · các tab bên phải (tab đang xem là viên trắng, chữ tối) · nút ☰ bên phải (điện thoại). */
    .navbar {
      position: fixed;
      top: 12px;
      left: clamp(10px, 2.5vw, 32px);
      right: clamp(10px, 2.5vw, 32px);
      z-index: 20;
      border-radius: 999px;
      border: 1px solid var(--border);
      background: var(--nav-bg);
      backdrop-filter: blur(12px) saturate(140%);
      -webkit-backdrop-filter: blur(12px) saturate(140%);
      box-shadow: var(--glass-shadow);
    }
    .inner {
      display: grid;
      grid-template-columns: auto 1fr;
      column-gap: clamp(20px, 3vw, 40px);
      align-items: center;
      height: 56px;
      max-width: none;
      padding: 0 10px 0 22px;
    }
    /* Vạch tiến độ cuộn (chỉ trang Home): chạy dọc mép dưới thanh menu */
    .progress {
      position: absolute;
      left: 28px;
      right: 28px;
      bottom: -1px;
      height: 1px;
      border-radius: 1px;
      transform: scaleX(0);
      transform-origin: left center;
      background: linear-gradient(90deg, var(--violet-deep), var(--electric), var(--halo-core));
      pointer-events: none;
    }
    .logo-img {
      height: 22px;
      max-width: 40vw;
      --img-w: auto;
      --img-h: 22px;
      transition: filter 0.2s;
    }
    .logo:hover .logo-img { filter: drop-shadow(var(--logo-glow)); }
    .logo {
      justify-self: start;
      display: flex;
      align-items: center;
      font-family: var(--font-display);
      font-weight: 400;
      font-size: 0.95rem;
      letter-spacing: 0.14em;
      text-transform: uppercase;
      color: var(--text);
    }
    nav {
      grid-column: 2;
      justify-self: end;
      display: flex;
      align-items: center;
      gap: 4px;
      padding: 4px;
      border-radius: 999px;
      background: var(--card);
      border: 1px solid var(--border);
    }
    .tab {
      display: flex;
      align-items: center;
      padding: 7px 18px;
      border-radius: 999px;
      color: var(--muted);
      font-size: 0.875rem;
      font-weight: 500;
      white-space: nowrap;
      transition: color var(--ease-ui), background-color var(--ease-ui);
    }
    .tab:hover { color: var(--text); }
    /* trang đang xem: viên trong suốt, viền sáng */
    .tab.active { background: transparent; color: var(--text); box-shadow: inset 0 0 0 1px rgba(255, 255, 255, 0.6), 0 0 18px rgba(139, 92, 246, 0.35); }
    .toggle {
      display: none;
      justify-self: end;
      grid-column: 3;
      width: 42px;
      height: 42px;
      border-radius: 999px;
      border: 1px solid var(--border);
      background: var(--card);
      color: var(--text);
      font-size: 1.15rem;
      cursor: pointer;
    }
    .toggle img { display: block; margin: auto; }
    @media (max-width: 767px) {
      .inner { grid-template-columns: 1fr auto; padding: 0 8px 0 18px; }
      .toggle { display: block; grid-column: 2; }
      nav {
        display: none;
        position: absolute;
        top: calc(100% + 10px);
        left: 0;
        right: 0;
        flex-direction: column;
        gap: 6px;
        padding: 10px;
        border-radius: 24px;
        background: var(--nav-bg-solid);
        backdrop-filter: blur(12px);
        -webkit-backdrop-filter: blur(12px);
      }
      nav.open { display: flex; }
      .tab { justify-content: center; padding: 12px 18px; }
    }
  `,
})
export class NavbarComponent implements AfterViewInit {
  readonly d = inject(PortfolioService).data;
  readonly open = signal(false);
  private readonly progress = viewChild.required<ElementRef<HTMLElement>>('progress');
  private readonly motion = useMotion();
  private readonly router = inject(Router);
  readonly isHome = signal(this.router.url.split(/[?#]/)[0] === '/');
  constructor() {
    const sub = this.router.events.subscribe((e) => {
      if (e instanceof NavigationEnd) this.isHome.set(e.urlAfterRedirects.split(/[?#]/)[0] === '/');
    });
    inject(DestroyRef).onDestroy(() => sub.unsubscribe());
  }

  async ngAfterViewInit(): Promise<void> {
    if (prefersReducedMotion()) return;
    const { gsap, ScrollTrigger } = await loadGsap();
    if (this.motion.destroyed) return;
    const bar = this.progress().nativeElement;
    this.motion.add(
      gsap.context(() => {
        gsap.to(bar, {
          scaleX: 1,
          ease: 'none',
          scrollTrigger: { trigger: document.documentElement, start: 'top top', end: 'bottom bottom', scrub: 0.3 },
        });
      }),
    );
    // Chuyển trang thì chiều cao trang đổi → tính lại vạch tiến độ và các hiệu ứng cuộn.
    const sub = this.router.events.subscribe((e) => {
      if (e instanceof NavigationEnd) requestAnimationFrame(() => ScrollTrigger.refresh());
    });
    this.motion.add({ cancel: () => sub.unsubscribe() });
  }
  readonly links = computed(() => {
    const nav = this.d().nav;
    return [
      { id: 'home', path: '/', exact: true, label: nav.home },
      { id: 'pricing', path: '/bang-gia', exact: false, label: nav.pricing },
      { id: 'gallery', path: '/anh-cua-ban', exact: false, label: nav.gallery },
    ].filter((l) => l.label);
  });
}
