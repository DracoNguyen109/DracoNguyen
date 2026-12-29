import { AfterViewInit, Component, DestroyRef, ElementRef, computed, inject, signal } from '@angular/core';
import { introNavShow, onIntroNav } from '../shared/hole-camera';
import { NavigationEnd, Router, RouterLink } from '@angular/router';
import { deckGo } from '../shared/deck';
import { useMobileUi } from '../shared/orbit';
import { openCover } from '../shared/cover';
import { PortfolioService } from '../services/portfolio.service';
import { PlainPipe } from '../shared/rich-text';
import { loadGsap, prefersReducedMotion, useMotion } from '../animations/motion';

import { EditedImgComponent } from '../shared/edited-img.component';
import { EditTargetDirective } from '../shared/edit-target.directive';
import { TabLineDirective } from '../shared/ui-motion';
@Component({
  selector: 'app-navbar',
  imports: [TabLineDirective, EditTargetDirective, PlainPipe, RouterLink, EditedImgComponent],
  template: `
    <header class="navbar" [style.opacity]="introHidden ? 0 : null" [style.visibility]="introHidden ? 'hidden' : null" appEdit="site:logo" appEditLabel="logo">
      <div class="container inner">
        <!-- Logo chỉ là ảnh (admin → menu & logo); chưa có ảnh thì để trống (vẫn giữ chỗ, bấm về Home) -->
        <a routerLink="/" class="logo" [attr.aria-label]="d().profile.name | plain" (click)="logo()">
          @if (d().site.logo) {
            <!-- Logo ngang (tỉ lệ ~4.6:1): giữ chỗ bằng width/height để không nhảy bố cục -->
            <app-img class="logo-img" [src]="d().site.logo" [alt]="d().profile.name | plain" fit="natural" [width]="120" [height]="26" [priority]="true" />
          }
        </a>

        <button class="toggle" (click)="open.set(!open())" aria-label="Menu" [attr.aria-expanded]="open()">
          ☰
        </button>

        <nav appTabLine [class.open]="open()">
          @for (link of links; track link.id) {
            <a
              class="tab"
              [routerLink]="link.path"
              [class.active]="active() === link.id"
              [attr.aria-current]="active() === link.id ? 'page' : null"
              (click)="go(link.id)"
              >{{ link.label }}</a
            >
          }
        </nav>
      </div>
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
    }
    /* tab: chỉ chữ (không viên nang); tab đang xem = chữ sáng nhấp nháy + gạch dưới */
    .tab {
      --pad-x: 18px;
      position: relative;
      display: flex;
      align-items: center;
      padding: 7px var(--pad-x);
      border-radius: 999px;
      color: var(--muted);
      font-family: var(--font-display); /* chữ công nghệ (Unbounded) */
      font-size: 0.8rem;
      font-weight: 400;
      letter-spacing: 0.04em;
      white-space: nowrap;
      transition: color var(--ease-ui), background-color var(--ease-ui);
    }
    .tab:hover { color: var(--text); }
    /* trang đang xem: viên trong suốt, viền sáng */
    .tab.active { color: var(--text); text-shadow: var(--neon); }
    .tab.active::after { content: ''; position: absolute; left: var(--pad-x); right: var(--pad-x); bottom: 2px; height: 1px; background: var(--toggle-line); box-shadow: var(--toggle-line-glow); }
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
    /* Giao diện điện thoại (html.m-ui): thanh NGANG trọn màn hình dính mép trên (không còn viên thuốc), logo nhỏ,
       2 tab hiện luôn (không giấu trong ☰), tab đang xem sáng như máy tính */
    :host-context(html.m-ui) .navbar { top: 0; left: 0; right: 0; border-radius: 0; border-width: 0 0 1px; padding-top: env(safe-area-inset-top, 0px); } /* iPhone: thanh nằm dưới tai thỏ, nền vẫn phủ lên vùng đó */
    :host-context(html.m-ui) .inner { height: 52px; padding: 0 max(8px, env(safe-area-inset-right, 0px)) 0 max(16px, env(safe-area-inset-left, 0px)); grid-template-columns: auto 1fr; column-gap: 12px; }
    :host-context(html.m-ui) .logo-img { height: 15px; --img-h: 15px; max-width: 34vw; }
    :host-context(html.m-ui) .toggle { display: none !important; }
    :host-context(html.m-ui) nav {
      display: flex !important;
      position: relative;
      inset: auto;
      flex-direction: row;
      gap: 2px;
      padding: 0;
      border-radius: 0;
      background: none;
      border: 0;
    }
    :host-context(html.m-ui) .tab { --pad-x: 12px; padding: 8px var(--pad-x); font-size: 0.8rem; }
    /* màn cảm ứng: vùng bấm ≥ 44 × 44 (logo ảnh nhỏ, tab); dùng chuột thì giữ gọn */
    @media (pointer: coarse) {
      .logo { min-width: 44px; min-height: 44px; }
      .tab { min-height: 44px; }
    }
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
  private readonly mobile = useMobileUi();
  private readonly motion = useMotion();
  private readonly router = inject(Router);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  /** Intro trang Home: menu ẩn từ đầu, hiện cùng lúc với chữ hero (không có sẵn trước). */
  readonly introHidden = introNavShow() < 1;

  async ngAfterViewInit(): Promise<void> {
    // luôn theo tín hiệu hiện / ẩn menu: intro trang Home, và lúc rời Ảnh của bạn về Home (shared/page-transition.ts)
    {
      const bar = this.host.nativeElement.querySelector<HTMLElement>('.navbar');
      // hero đẩy tiến độ theo timeline GSAP của intro → menu mờ nhoè → rõ, trượt xuống nhẹ, đồng nhịp với chữ hero
      const apply = (v: number) => {
        if (!bar) return;
        bar.style.opacity = v.toFixed(3);
        bar.style.visibility = v < 0.01 ? 'hidden' : '';
        bar.style.filter = v < 0.99 ? `blur(${((1 - v) * 10).toFixed(1)}px)` : '';
        bar.style.transform = v < 0.99 ? `translate3d(0, ${((v - 1) * 14).toFixed(1)}px, 0)` : '';
      };
      const off = onIntroNav(apply);
      this.motion.add({ cancel: () => off() });
      apply(introNavShow());
    }
    if (prefersReducedMotion()) return;
    const { ScrollTrigger } = await loadGsap();
    if (this.motion.destroyed) return;
    // Chuyển trang thì chiều cao trang đổi → tính lại các hiệu ứng cuộn.
    const sub = this.router.events.subscribe((e) => {
      if (e instanceof NavigationEnd) requestAnimationFrame(() => ScrollTrigger.refresh());
    });
    this.motion.add({ cancel: () => sub.unsubscribe() });
  }
  /** Các tab: chữ cố định (không tuỳ chỉnh ở admin). */
  readonly links = [
    { id: 'home', path: '/', label: 'Home' },
    { id: 'gallery', path: '/anh-cua-ban', label: 'Ảnh của bạn' },
  ];
  private readonly url = signal(this.router.url);
  /** Tab đang xem theo địa chỉ. */
  readonly active = computed(() => {
    const url = this.url();
    if (url.startsWith('/anh-cua-ban')) return 'gallery';
    return url.split(/[?#]/)[0] === '/' ? 'home' : '';
  });

  constructor() {
    const sub = this.router.events.subscribe((e) => {
      if (e instanceof NavigationEnd) this.url.set(e.urlAfterRedirects);
    });
    inject(DestroyRef).onDestroy(() => sub.unsubscribe());
  }

  /** Bấm logo: điện thoại → mở lại tấm bìa (hero) của Home (shared/cover.ts). */
  logo(): void {
    this.open.set(false);
    if (this.mobile()) openCover();
    else if (this.router.url.split(/[?#]/)[0] === '/') deckGo(0);
  }

  /** Bấm tab: đang ở Home dạng slide mà bấm "Home" thì về phần Mở đầu. */
  go(id: string): void {
    this.open.set(false);
    if (id === 'home' && this.router.url.split(/[?#]/)[0] === '/') deckGo(0);
  }
}
