import { AfterViewInit, Component, DestroyRef, ElementRef, computed, inject, signal } from '@angular/core';
import { introNavShow, onIntroNav } from '../shared/hole-camera';
import { NavigationEnd, Router, RouterLink } from '@angular/router';
import { deckGo, deckIndex } from '../shared/deck';
import { useOrbitMode } from '../shared/orbit';
import { PortfolioService } from '../services/portfolio.service';
import { PlainPipe, RichPipe } from '../shared/rich-text';
import { loadGsap, prefersReducedMotion, useMotion } from '../animations/motion';

import { EditedImgComponent } from '../shared/edited-img.component';
import { EditTargetDirective } from '../shared/edit-target.directive';
@Component({
  selector: 'app-navbar',
  imports: [EditTargetDirective, RichPipe, PlainPipe, RouterLink, EditedImgComponent],
  template: `
    <header class="navbar" [style.opacity]="introHidden ? 0 : null" [style.visibility]="introHidden ? 'hidden' : null" appEdit="site:logo,logoText|nav" appEditLabel="menu & logo">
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
              [fragment]="link.fragment"
              [class.active]="active() === link.id"
              [attr.aria-current]="active() === link.id ? 'page' : null"
              (click)="go(link.id)"
              ><span [innerHTML]="link.label | rich"></span
            ></a>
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
      font-family: var(--font-display); /* chữ công nghệ (Unbounded) */
      font-size: 0.8rem;
      font-weight: 400;
      letter-spacing: 0.04em;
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
  private readonly motion = useMotion();
  private readonly router = inject(Router);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  /** Intro trang Home: menu ẩn từ đầu, hiện cùng lúc với chữ hero (không có sẵn trước). */
  readonly introHidden = introNavShow() < 1;

  async ngAfterViewInit(): Promise<void> {
    if (this.introHidden) {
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
  /** Bảng giá là phần cuối trang Home (#pricing), không còn trang riêng. */
  readonly links = computed(() => {
    const nav = this.d().nav;
    return [
      { id: 'home', path: '/', fragment: undefined as string | undefined, label: nav.home },
      { id: 'pricing', path: '/', fragment: 'pricing' as string | undefined, label: nav.pricing },
      { id: 'gallery', path: '/anh-cua-ban', fragment: undefined as string | undefined, label: nav.gallery },
    ].filter((l) => l.label);
  });
  private readonly url = signal(this.router.url);
  private readonly deck = useOrbitMode();
  /** Tab đang xem: Ảnh của bạn theo địa chỉ; ở Home thì "Bảng giá" khi đang ở phần Bảng giá (slide) / địa chỉ có #pricing. */
  readonly active = computed(() => {
    const url = this.url();
    if (url.startsWith('/anh-cua-ban')) return 'gallery';
    const [path, frag] = url.split('#');
    if (path.split('?')[0] !== '/') return '';
    const onPricing = this.deck() ? deckIndex() === 3 : frag === 'pricing';
    return onPricing ? 'pricing' : 'home';
  });

  constructor() {
    const sub = this.router.events.subscribe((e) => {
      if (e instanceof NavigationEnd) this.url.set(e.urlAfterRedirects);
    });
    inject(DestroyRef).onDestroy(() => sub.unsubscribe());
  }

  /** Bấm tab: đang ở Home dạng slide thì chuyển phần luôn (bấm lại cùng #pricing địa chỉ không đổi). */
  go(id: string): void {
    this.open.set(false);
    const onHome = this.router.url.split(/[?#]/)[0] === '/';
    if (onHome && id === 'pricing') deckGo(3);
    else if (onHome && id === 'home') deckGo(0);
  }
}
