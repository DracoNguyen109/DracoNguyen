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
    /* Header dính trên cùng, đi theo khi cuộn trang */
    .navbar {
      position: fixed;
      top: 0;
      left: 0;
      right: 0;
      z-index: 20;
      background: var(--nav-bg);
      backdrop-filter: blur(16px) saturate(160%);
      -webkit-backdrop-filter: blur(16px) saturate(160%);
      border-bottom: 1px solid var(--border);
    }
    /* Chia 2 bên: tên sát trái, các nút sát phải (tràn hết chiều ngang, không bó vào container) */
    .inner {
      display: flex;
      align-items: center;
      justify-content: space-between;
      height: 72px;
      max-width: none;
      padding: 0 clamp(20px, 3vw, 40px);
    }
    /* Vạch tiến độ cuộn: GSAP chỉnh scaleX từ 0 → 1 (mặc định ẩn, chỉ là trang trí) */
    .progress {
      position: absolute;
      left: 0;
      right: 0;
      bottom: -1px;
      height: 2px;
      transform: scaleX(0);
      transform-origin: left center;
      background: linear-gradient(90deg, var(--primary-deep), var(--primary-light));
      box-shadow: var(--glow);
      pointer-events: none;
    }
    .logo-img {
      height: 26px;
      max-width: 50vw;
      --img-w: auto;
      --img-h: 26px;
      transition: filter 0.2s;
    }
    .logo:hover .logo-img { filter: drop-shadow(var(--logo-glow)); }
    .logo {
      display: flex;
      align-items: center;
      font-weight: 800;
      font-size: 1.2rem;
      letter-spacing: -0.01em;
      color: var(--text);
    }
    /* Menu dạng tab chữ: chữ xám, trang đang xem chữ trắng đậm + gạch chân ở mép dưới thanh menu */
    nav {
      display: flex;
      align-self: stretch;
      gap: 6px;
    }
    .tab {
      position: relative;
      display: flex;
      align-items: center;
      padding: 0 14px;
      color: var(--muted);
      font-size: 0.95rem;
      font-weight: 500;
      white-space: nowrap;
      transition: color 0.2s;
    }
    .tab:hover { color: var(--text); }
    .tab::after {
      content: '';
      position: absolute;
      left: 14px;
      right: 14px;
      bottom: 0;
      height: 3px;
      border-radius: 3px 3px 0 0;
      background: var(--text);
      opacity: 0;
      transition: opacity 0.2s;
    }
    .tab.active { color: var(--text); font-weight: 700; }
    .tab.active::after { opacity: 1; }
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
      .tab { justify-content: center; padding: 12px 18px; }
      .tab::after { left: 50%; right: auto; width: 28px; margin-left: -14px; bottom: 4px; border-radius: 3px; }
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
